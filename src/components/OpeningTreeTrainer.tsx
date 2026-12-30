import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  Flame,
  GitBranch,
  Lightbulb,
  Loader2,
  RotateCcw,
  Swords,
  Undo2,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useStockfish } from '../hooks/useStockfish';
import {
  BOARD_THEMES,
  type BoardShape,
  type EvalInfo,
  type HintState,
  type MoveClassification,
} from '../types/chess';
import type { OpeningCourse, OpeningLine, OpeningSide } from '../types/openings';
import { evaluateMove } from '../utils/moveEvaluation';
import {
  buildOpeningTree,
  normalizeFenKey,
  pickWeightedOpponentEdge,
  type OpeningTree,
  type OpeningTreeEdge,
} from '../utils/openingTree';
import { playChessMoveSound, playSanMoveSound, playSound } from '../utils/sound';
import { safeChess } from '../utils/safeChess';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { useI18n } from '../i18n/locales';

type Engine = ReturnType<typeof useStockfish>;

interface TreeSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
  promotion?: 'q' | 'r' | 'b' | 'n';
  note?: string;
  shapes?: BoardShape[];
  lineTitle?: string;
}

interface TreeMistakeReview {
  rollbackIndex: number;
  playedSan: string;
  expectedMove: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' };
  expectedSan: string;
  evalText: string;
  message: string;
  isCheckingEngine: boolean;
  refutationPv: string[];
  refutationIndex: number;
}

interface OpeningTreeTrainerProps {
  course: OpeningCourse;
  lines: OpeningLine[];
  sessionTitle: string;
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onExit: () => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: OpeningSide,
    startFen?: string
  ) => void;
}

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: (uci.length > 4 ? uci[4] : undefined) as 'q' | 'r' | 'b' | 'n' | undefined,
  };
}

function formatEvalScore(ev: EvalInfo): string {
  if (ev.type === 'mate') {
    return ev.value > 0 ? `+M${Math.abs(ev.value)}` : `-M${Math.abs(ev.value)}`;
  }
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

function buildRootStartSnapshots(tree: OpeningTree, rootMoves?: string[]): TreeSnapshot[] {
  const chess = new Chess();
  const list: TreeSnapshot[] = [{ fen: chess.fen(), san: null, from: null, to: null }];
  if (!rootMoves || rootMoves.length === 0) return list;

  for (const uci of rootMoves) {
    const node = tree.nodes[normalizeFenKey(chess.fen())];
    const edge = node?.edges.find((e) => e.uci === uci);
    if (!edge) break;
    try {
      const mv = chess.move(parseUci(uci));
      list.push({
        fen: chess.fen(),
        san: mv.san,
        from: mv.from,
        to: mv.to,
        promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        note: edge.note,
        shapes: edge.shapes,
        lineTitle: edge.lineTitles[0],
      });
    } catch {
      break;
    }
  }

  return list;
}

export function OpeningTreeTrainer({
  course,
  lines,
  sessionTitle,
  settings,
  engine,
  isEngineReady,
  onExit,
  onPlayVsBot,
}: OpeningTreeTrainerProps) {
  const { t } = useI18n();
  const { evalInfo, evaluatePosition, evaluateFenOnce } = engine;

  const tree = useMemo(() => buildOpeningTree(course, lines), [course, lines]);
  const hasRootMoves = Boolean(course.rootMoves && course.rootMoves.length > 0);

  const [fromMoveOne, setFromMoveOne] = useState(false);
  const [snapshots, setSnapshots] = useState<TreeSnapshot[]>(() =>
    buildRootStartSnapshots(tree, course.rootMoves)
  );
  const [viewIndex, setViewIndex] = useState(() =>
    Math.max(0, buildRootStartSnapshots(tree, course.rootMoves).length - 1)
  );
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>(() =>
    course.side === 'b' ? 'black' : 'white'
  );
  const [roundStatus, setRoundStatus] = useState<'playing' | 'completed'>('playing');

  const goToViewIndex = useCallback(
    (nextIndex: number) => {
      const target = Math.max(0, Math.min(snapshots.length - 1, nextIndex));
      if (target !== viewIndex) {
        playSanMoveSound(snapshots[target]?.san ?? null, settings.soundEnabled);
        setViewIndex(target);
      }
    },
    [settings.soundEnabled, snapshots, viewIndex]
  );
  const [streak, setStreak] = useState(0);
  const [matchedLineTitle, setMatchedLineTitle] = useState<string | null>(null);
  const [altMessage, setAltMessage] = useState<string | null>(null);
  const [mistakeReview, setMistakeReview] = useState<TreeMistakeReview | null>(null);
  const [lastFeedback, setLastFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [isAutoReplying, setIsAutoReplying] = useState(false);
  const [showEval, setShowEval] = useState(false);
  const [isRollingBack, setIsRollingBack] = useState(false);

  const sessionRef = useRef(0);
  const wrongCheckIdRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const visitedEdgesRef = useRef<Set<string>>(new Set());
  const lastPickedEdgeRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(settings.soundEnabled);

  const mobileMovesScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMobileMoveRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = mobileMovesScrollRef.current;
    const active = activeMobileMoveRef.current;
    if (!container || !active) return;

    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [viewIndex, snapshots.length]);

  useEffect(() => {
    soundEnabledRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const triggerOpponentIfNeeded = useCallback(
    (currentSnaps: TreeSnapshot[], sessionId: number, currentTitle: string | null) => {
      const lastSnap = currentSnaps[currentSnaps.length - 1];
      if (!lastSnap) return;

      const node = tree.nodes[normalizeFenKey(lastSnap.fen)];
      if (!node || node.edges.length === 0) {
        setRoundStatus('completed');
        setMatchedLineTitle(currentTitle ?? lastSnap.lineTitle ?? null);
        setStreak((prev: number) => prev + 1);
        playSound('solved', soundEnabledRef.current);
        return;
      }

      if (node.turn === course.side) {
        return;
      }

      const edge = pickWeightedOpponentEdge(
        node,
        visitedEdgesRef.current,
        lastPickedEdgeRef.current
      );
      if (!edge) {
        setRoundStatus('completed');
        setMatchedLineTitle(currentTitle ?? lastSnap.lineTitle ?? null);
        setStreak((prev: number) => prev + 1);
        playSound('solved', soundEnabledRef.current);
        return;
      }

      const edgeKey = `${node.id}->${edge.uci}`;
      visitedEdgesRef.current.add(edgeKey);
      lastPickedEdgeRef.current = edgeKey;

      setIsAutoReplying(true);
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const chess = new Chess(lastSnap.fen);
        try {
          const mv = chess.move(parseUci(edge.uci));
          playChessMoveSound(chess, mv, soundEnabledRef.current, true);
          const nextSnap: TreeSnapshot = {
            fen: chess.fen(),
            san: mv.san,
            from: mv.from,
            to: mv.to,
            promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
            note: edge.note,
            shapes: edge.shapes,
            lineTitle: edge.lineTitles[0],
          };
          const updated = [...currentSnaps, nextSnap];
          setSnapshots(updated);
          setViewIndex(updated.length - 1);
          setLastFeedback('none');
          setIsAutoReplying(false);

          const nextNode = tree.nodes[normalizeFenKey(nextSnap.fen)];
          if (!nextNode || nextNode.edges.length === 0) {
            setRoundStatus('completed');
            setMatchedLineTitle(edge.lineTitles[0] ?? currentTitle ?? null);
            setStreak((prev: number) => prev + 1);
            scheduleTimer(() => {
              if (sessionRef.current === sessionId) {
                playSound('solved', soundEnabledRef.current);
              }
            }, 200);
          } else if (nextNode.turn !== course.side) {
            triggerOpponentIfNeeded(updated, sessionId, edge.lineTitles[0] ?? currentTitle);
          }
        } catch {
          setIsAutoReplying(false);
        }
      }, 340);
    },
    [course.side, scheduleTimer, tree.nodes]
  );

  const startRound = useCallback(
    (playFromMoveOne: boolean) => {
      clearTimers();
      const sessionId = ++sessionRef.current;
      wrongCheckIdRef.current += 1;

      const initialSnaps = playFromMoveOne
        ? buildRootStartSnapshots(tree)
        : buildRootStartSnapshots(tree, course.rootMoves);
      const startView = initialSnaps.length - 1;

      setSnapshots(initialSnaps);
      setViewIndex(startView);
      setBoardOrientation(course.side === 'b' ? 'black' : 'white');
      setRoundStatus('playing');
      setMatchedLineTitle(null);
      setAltMessage(null);
      setMistakeReview(null);
      setLastFeedback('none');
      setHintState(null);
      setIsAutoReplying(false);
      setIsRollingBack(false);

      const startTitle = initialSnaps[startView]?.lineTitle ?? null;
      triggerOpponentIfNeeded(initialSnaps, sessionId, startTitle);
    },
    [clearTimers, course.rootMoves, course.side, tree, triggerOpponentIfNeeded]
  );

  useEffect(() => {
    visitedEdgesRef.current = new Set();
    lastPickedEdgeRef.current = null;
    setStreak(0);
    startRound(fromMoveOne);
  }, [fromMoveOne, startRound]);

  useEffect(() => {
    if (
      !isEngineReady ||
      roundStatus !== 'playing' ||
      isAutoReplying ||
      mistakeReview !== null ||
      viewIndex !== snapshots.length - 1
    ) {
      return;
    }
    const activeSnap = snapshots[snapshots.length - 1];
    if (!activeSnap) return;
    const node = tree.nodes[normalizeFenKey(activeSnap.fen)];
    if (!node || node.turn !== course.side || node.edges.length === 0) return;
    void evaluateFenOnce(activeSnap.fen);
  }, [
    course.side,
    evaluateFenOnce,
    isAutoReplying,
    isEngineReady,
    mistakeReview,
    roundStatus,
    snapshots,
    tree.nodes,
    viewIndex,
  ]);

  const handleMistakeUndo = useCallback(() => {
    if (!mistakeReview) return;
    wrongCheckIdRef.current += 1;
    const targetIdx = mistakeReview.rollbackIndex;
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setMistakeReview(null);
    setLastFeedback('none');
  }, [mistakeReview]);

  const handleMistakeShowExpected = useCallback(() => {
    if (!mistakeReview) return;
    wrongCheckIdRef.current += 1;
    const targetIdx = mistakeReview.rollbackIndex;
    const targetSnap = snapshots[targetIdx];
    const expected = mistakeReview.expectedMove;
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setMistakeReview(null);
    setLastFeedback('none');
    if (targetSnap) {
      setHintState({
        fen: targetSnap.fen,
        from: expected.from,
        to: expected.to,
        stage: 2,
      });
    }
  }, [mistakeReview, snapshots]);

  const handleMistakeStepRefutation = useCallback(() => {
    if (!mistakeReview || mistakeReview.refutationIndex >= mistakeReview.refutationPv.length) {
      return;
    }
    const lastSnap = snapshots[snapshots.length - 1];
    if (!lastSnap) return;

    const uci = mistakeReview.refutationPv[mistakeReview.refutationIndex];
    if (!uci) return;

    const chess = new Chess(lastSnap.fen);
    try {
      const mv = chess.move(parseUci(uci));
      const isOpponentReply = mistakeReview.refutationIndex % 2 === 0;
      playChessMoveSound(chess, mv, soundEnabledRef.current, isOpponentReply);
      const updated: TreeSnapshot[] = [
        ...snapshots,
        {
          fen: chess.fen(),
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        },
      ];
      setSnapshots(updated);
      setViewIndex(updated.length - 1);
      setMistakeReview((prev) =>
        prev ? { ...prev, refutationIndex: prev.refutationIndex + 1 } : null
      );
    } catch {
      return;
    }
  }, [mistakeReview, snapshots]);

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (
        roundStatus !== 'playing' ||
        isAutoReplying ||
        isRollingBack ||
        mistakeReview !== null ||
        viewIndex !== snapshots.length - 1
      ) {
        return false;
      }

      const currentSnap = snapshots[snapshots.length - 1];
      if (!currentSnap) return false;

      const node = tree.nodes[normalizeFenKey(currentSnap.fen)];
      if (!node || node.turn !== course.side || node.edges.length === 0) return false;

      const chess = new Chess(currentSnap.fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const nextFen = chess.fen();
      const nextFenKey = normalizeFenKey(nextFen);
      const sessionId = sessionRef.current;

      const matchedEdge: OpeningTreeEdge | undefined = node.edges.find(
        (e) => e.uci === playedUci
      );

      if (matchedEdge) {
        wrongCheckIdRef.current += 1;
        setAltMessage(null);
        setHintState(null);
        setLastFeedback('correct');
        const nextSnap: TreeSnapshot = {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
          note: matchedEdge.note,
          shapes: matchedEdge.shapes,
          lineTitle: matchedEdge.lineTitles[0],
        };
        const updated = [...snapshots, nextSnap];
        setSnapshots(updated);
        setViewIndex(updated.length - 1);
        playChessMoveSound(chess, mv, soundEnabledRef.current, false);
        triggerOpponentIfNeeded(updated, sessionId, matchedEdge.lineTitles[0] ?? null);
        return true;
      }

      let knownMistakeNote: string | undefined;
      for (const edge of node.edges) {
        if (edge.mistakeNotes?.[playedUci]) {
          knownMistakeNote = edge.mistakeNotes[playedUci];
          break;
        }
      }

      const transposedNode = !knownMistakeNote ? tree.nodes[nextFenKey] : undefined;
      if (transposedNode) {
        wrongCheckIdRef.current += 1;
        setHintState(null);
        setLastFeedback('correct');
        setAltMessage(t('Transposed via {move} into another branch of your repertoire.', { move: mv.san }));
        const nextSnap: TreeSnapshot = {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
          note: t('Transposed via {move} into a known repertoire position.', { move: mv.san }),
        };
        const updated = [...snapshots, nextSnap];
        setSnapshots(updated);
        setViewIndex(updated.length - 1);
        playChessMoveSound(chess, mv, soundEnabledRef.current, false);
        triggerOpponentIfNeeded(updated, sessionId, null);
        return true;
      }

      const primaryEdge = node.edges[0];
      const expectedMove = parseUci(primaryEdge.uci);
      const rollbackIndex = snapshots.length - 1;
      const isAltMove = node.edges.some((e) => e.altValidUcis?.includes(playedUci));

      if (isAltMove) {
        wrongCheckIdRef.current += 1;
        setAltMessage(
          t('{move} is also playable, though your repertoire continues with {expected}.', { move: mv.san, expected: primaryEdge.san })
        );
        setIsRollingBack(true);
        const updated: TreeSnapshot[] = [
          ...snapshots,
          {
            fen: nextFen,
            san: mv.san,
            from: mv.from,
            to: mv.to,
            promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
          },
        ];
        setSnapshots(updated);
        setViewIndex(updated.length - 1);
        playChessMoveSound(chess, mv, soundEnabledRef.current, false);

        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setSnapshots((prev) => prev.slice(0, rollbackIndex + 1));
          setViewIndex(rollbackIndex);
          setIsRollingBack(false);
          setHintState({
            fen: currentSnap.fen,
            from: expectedMove.from,
            to: expectedMove.to,
            stage: 2,
          });
        }, 620);

        return true;
      }

      const checkId = ++wrongCheckIdRef.current;
      setAltMessage(null);
      setHintState(null);

      const updated: TreeSnapshot[] = [
        ...snapshots,
        {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        },
      ];
      setSnapshots(updated);
      setViewIndex(updated.length - 1);

      if (knownMistakeNote) {
        setStreak(0);
        setLastFeedback('wrong');
        playSound('wrong', soundEnabledRef.current);
        setMistakeReview({
          rollbackIndex,
          playedSan: mv.san,
          expectedMove,
          expectedSan: primaryEdge.san,
          evalText: '',
          message: `${mv.san}: ${knownMistakeNote}`,
          isCheckingEngine: false,
          refutationPv: [],
          refutationIndex: 0,
        });

        if (isEngineReady) {
          void evaluateFenOnce(nextFen).then((afterCached) => {
            if (sessionRef.current !== sessionId || wrongCheckIdRef.current !== checkId) return;
            if (!afterCached) return;
            setMistakeReview((prev) =>
              prev
                ? {
                    ...prev,
                    evalText: formatEvalScore(afterCached.evalInfo),
                    refutationPv: afterCached.pv,
                  }
                : null
            );
          });
        }
        return true;
      }

      if (!isEngineReady) {
        setStreak(0);
        setLastFeedback('wrong');
        playSound('wrong', soundEnabledRef.current);
        setMistakeReview({
          rollbackIndex,
          playedSan: mv.san,
          expectedMove,
          expectedSan: primaryEdge.san,
          evalText: '',
          message: t('Not {move} - repertoire move is {expected}.', { move: mv.san, expected: primaryEdge.san }),
          isCheckingEngine: false,
          refutationPv: [],
          refutationIndex: 0,
        });
        return true;
      }

      playChessMoveSound(chess, mv, soundEnabledRef.current, false);
      setMistakeReview({
        rollbackIndex,
        playedSan: mv.san,
        expectedMove,
        expectedSan: primaryEdge.san,
        evalText: '',
        message: t('Evaluating {move} with Stockfish…', { move: mv.san }),
        isCheckingEngine: true,
        refutationPv: [],
        refutationIndex: 0,
      });

      void (async () => {
        const beforeCached = await evaluateFenOnce(currentSnap.fen);
        if (sessionRef.current !== sessionId || wrongCheckIdRef.current !== checkId) return;
        const afterCached = await evaluateFenOnce(nextFen);
        if (sessionRef.current !== sessionId || wrongCheckIdRef.current !== checkId) return;

        if (!beforeCached || !afterCached) {
          setStreak(0);
          setLastFeedback('wrong');
          playSound('wrong', soundEnabledRef.current);
          setMistakeReview({
            rollbackIndex,
            playedSan: mv.san,
            expectedMove,
            expectedSan: primaryEdge.san,
            evalText: '',
            message: t('Not {move} - repertoire move is {expected}.', { move: mv.san, expected: primaryEdge.san }),
            isCheckingEngine: false,
            refutationPv: [],
            refutationIndex: 0,
          });
          return;
        }

        const evalRes = evaluateMove({
          fenBefore: currentSnap.fen,
          fenAfter: nextFen,
          playedFrom: mv.from,
          playedTo: mv.to,
          playedPromotion: mv.promotion,
          playedSan: mv.san,
          playerColor: course.side,
          before: beforeCached,
          after: afterCached,
          openingName: null,
        });

        const evalText = formatEvalScore(afterCached.evalInfo);

        if (evalRes.classification === 'best' || evalRes.classification === 'excellent') {
          setSnapshots((prev) => prev.slice(0, rollbackIndex + 1));
          setViewIndex(rollbackIndex);
          setMistakeReview(null);
          setLastFeedback('none');
          setAltMessage(
            t('Strong move ({eval}), though your repertoire plays {expected}.', { eval: evalText, expected: primaryEdge.san })
          );
          setHintState({
            fen: currentSnap.fen,
            from: expectedMove.from,
            to: expectedMove.to,
            stage: 2,
          });
          return;
        }

        setStreak(0);
        setLastFeedback('wrong');
        playSound('wrong', soundEnabledRef.current);
        const cleanReason = evalRes.reason.replace(/\s*·\s*Best was .*$/, '');
        const msg =
          evalRes.classification === 'good'
            ? t('{move} ({eval}) is playable, though your repertoire plays {expected}.', { move: mv.san, eval: evalText, expected: primaryEdge.san })
            : t('{move} ({eval}): {reason}. Repertoire move is {expected}.', { move: mv.san, eval: evalText, reason: cleanReason, expected: primaryEdge.san });

        setMistakeReview({
          rollbackIndex,
          playedSan: mv.san,
          expectedMove,
          expectedSan: primaryEdge.san,
          evalText,
          message: msg,
          isCheckingEngine: false,
          refutationPv: afterCached.pv,
          refutationIndex: 0,
        });
      })();

      return true;
    },
    [
      course.side,
      evaluateFenOnce,
      isAutoReplying,
      isEngineReady,
      mistakeReview,
      roundStatus,
      scheduleTimer,
      snapshots,
      tree.nodes,
      triggerOpponentIfNeeded,
      viewIndex,
    ]
  );

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (roundStatus !== 'completed') return false;
      const baseSnap = snapshots[viewIndex];
      if (!baseSnap) return false;

      const chess = new Chess(baseSnap.fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const nextFen = chess.fen();
      playChessMoveSound(chess, mv, soundEnabledRef.current);
      const existingNext = snapshots[viewIndex + 1];
      if (existingNext && existingNext.fen === nextFen) {
        setViewIndex(viewIndex + 1);
        return true;
      }

      const kept = snapshots.slice(0, viewIndex + 1);
      setSnapshots([
        ...kept,
        {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        },
      ]);
      setViewIndex(kept.length);
      return true;
    },
    [roundStatus, snapshots, viewIndex]
  );

  const handleHint = useCallback(() => {
    if (
      roundStatus !== 'playing' ||
      mistakeReview !== null ||
      isAutoReplying ||
      isRollingBack ||
      viewIndex !== snapshots.length - 1
    ) {
      return;
    }
    const activeSnap = snapshots[viewIndex];
    if (!activeSnap) return;
    const node = tree.nodes[normalizeFenKey(activeSnap.fen)];
    const primaryEdge = node?.edges[0];
    if (!node || node.turn !== course.side || !primaryEdge) return;

    const { from, to } = parseUci(primaryEdge.uci);
    setStreak(0);

    if (hintState && hintState.fen === activeSnap.fen) {
      if (hintState.stage === 1) {
        setHintState({ ...hintState, stage: 2 });
      }
      return;
    }

    setHintState({ fen: activeSnap.fen, from, to, stage: 1 });
  }, [course.side, hintState, isAutoReplying, isRollingBack, mistakeReview, roundStatus, snapshots, tree.nodes, viewIndex]);

  const handlePlayVsBot = useCallback(() => {
    if (!onPlayVsBot) return;
    const moves = snapshots
      .slice(1, viewIndex + 1)
      .filter((s): s is TreeSnapshot & { from: string; to: string } => Boolean(s.from && s.to))
      .map((s) => ({ from: s.from, to: s.to, promotion: s.promotion }));
    onPlayVsBot(moves, course.side, snapshots[0]?.fen);
  }, [course.side, onPlayVsBot, snapshots, viewIndex]);

  useEffect(() => {
    if (isAutoReplying || isRollingBack) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (mistakeReview && (e.key === 'Escape' || e.key === 'Backspace')) {
        e.preventDefault();
        handleMistakeUndo();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToViewIndex(viewIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToViewIndex(viewIndex + 1);
      } else if ((e.key === ' ' || e.key === 'Enter') && roundStatus === 'completed') {
        e.preventDefault();
        startRound(fromMoveOne);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    fromMoveOne,
    goToViewIndex,
    handleMistakeUndo,
    isAutoReplying,
    isRollingBack,
    mistakeReview,
    roundStatus,
    snapshots.length,
    startRound,
    viewIndex,
  ]);

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const displayedFen = activeSnap?.fen ?? new Chess().fen();
  const displayedChess = useMemo(() => safeChess(displayedFen), [displayedFen]);

  useEffect(() => {
    if (isEngineReady && showEval) {
      evaluatePosition(displayedFen, true);
    }
  }, [displayedFen, evaluatePosition, isEngineReady, showEval]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!showEval) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return evalInfo;
  }, [displayedChess, evalInfo, showEval]);

  const isAtLatest = viewIndex === snapshots.length - 1;

  const boardShapes = useMemo<BoardShape[]>(() => {
    if (
      mistakeReview &&
      !mistakeReview.isCheckingEngine &&
      mistakeReview.refutationIndex < mistakeReview.refutationPv.length &&
      isAtLatest
    ) {
      const refUci = mistakeReview.refutationPv[mistakeReview.refutationIndex];
      if (refUci && refUci.length >= 4) {
        return [{ orig: refUci.slice(0, 2), dest: refUci.slice(2, 4), brush: 'red' }];
      }
    }
    return [];
  }, [isAtLatest, mistakeReview]);

  const boardTheme =
    BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardDisabled =
    isAutoReplying ||
    isRollingBack ||
    mistakeReview !== null ||
    (roundStatus === 'playing' && !isAtLatest);

  const lastMove =
    activeSnap && activeSnap.from && activeSnap.to
      ? { from: activeSnap.from, to: activeSnap.to }
      : null;

  const lastMoveClassification: MoveClassification | null = mistakeReview
    ? mistakeReview.isCheckingEngine || mistakeReview.refutationIndex > 0
      ? null
      : 'blunder'
    : isAtLatest && (lastFeedback === 'correct' || roundStatus === 'completed')
      ? 'best'
      : null;

  const currentNode = activeSnap ? tree.nodes[normalizeFenKey(activeSnap.fen)] : undefined;

  const hasNextRefutationMove = Boolean(
    mistakeReview &&
      !mistakeReview.isCheckingEngine &&
      mistakeReview.refutationIndex < mistakeReview.refutationPv.length
  );

  return (
    <div className={`lm-game lm-game--opening lm-game--sheet ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
      <div className="lm-game-main">
        <BoardTopBar
          className="lm-mobile-only"
          title={sessionTitle}
          subtitle={
            roundStatus === 'completed' && matchedLineTitle
              ? matchedLineTitle
              : t('Random opponent branches weighted by frequency')
          }
          badge={
            <span className="lm-rating">
              {t('{count} lines', { count: tree.totalBranches })}
            </span>
          }
          onBack={onExit}
          right={
            <>
              <span className="lm-puzzle-mobile-streak">
                <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                {streak}
              </span>
              <button
                type="button"
                onClick={() => setShowEval((prev) => !prev)}
                className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
                title={t('Toggle eval bar')}
                aria-label={t('Toggle eval bar')}
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
                }
                className="lm-icon-btn"
                title={t('Flip board')}
                aria-label={t('Flip board')}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
              </button>
            </>
          }
        />
        <div className="lm-player lm-desktop-only">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              <GitBranch className="h-4 w-4 text-[var(--green)]" />
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">{sessionTitle}</span>
                <span className="lm-rating">{t('{count} lines', { count: tree.totalBranches })}</span>
              </div>
              <div className="lm-player-sub">
                {roundStatus === 'completed' && matchedLineTitle
                  ? matchedLineTitle
                  : t('Random opponent branches weighted by frequency')}
              </div>
            </div>
          </div>

          <div className="lm-player-right">
            <span className="lm-puzzle-mobile-streak">
              <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
              {streak}
            </span>
            <button
              type="button"
              onClick={() => setShowEval((prev) => !prev)}
              className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
              title={t('Toggle eval bar')}
              aria-label={t('Toggle eval bar')}
            >
              <Cpu className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
              }
              className="lm-icon-btn"
              title={t('Flip board')}
              aria-label={t('Flip board')}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="lm-btn lm-btn-sm"
              title={t('Back to course')}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Course')}</span>
            </button>
          </div>
        </div>

        <div className="lm-panel lm-learn-mobile-moves" aria-label={t('Opening moves')}>
          <div ref={mobileMovesScrollRef} className="lm-mobile-moves-scroll">
            {snapshots.length <= 1 ? (
              <span className="lm-mobile-moves-empty">{t('Make your move on the board.')}</span>
            ) : (
              snapshots.slice(1).map((snap, idx) => {
                const ply = idx + 1;
                const active = viewIndex === ply;
                const moveNum = Math.ceil(ply / 2);
                const isWhite = ply % 2 === 1;
                return (
                  <span key={`${ply}-${snap.fen}`} className="lm-mobile-move-wrap">
                    {isWhite && <span className="lm-var-num">{moveNum}.</span>}
                    <button
                      ref={active ? activeMobileMoveRef : null}
                      type="button"
                      disabled={isAutoReplying || isRollingBack}
                      onClick={() => goToViewIndex(ply)}
                      className={`lm-var-move ${active ? 'active' : ''}`}
                    >
                      {snap.san}
                    </button>
                  </span>
                );
              })
            )}
          </div>
          <div className="lm-learn-mobile-nav">
            {roundStatus === 'playing' && !mistakeReview && !isAtLatest && (
              <button
                type="button"
                onClick={() => goToViewIndex(snapshots.length - 1)}
                className="lm-mobile-live-btn mr-1"
              >
                {t('Active')}
              </button>
            )}
            <button
              type="button"
              onClick={() => goToViewIndex(viewIndex - 1)}
              disabled={viewIndex <= 0 || isAutoReplying || isRollingBack}
              className="lm-icon-btn"
              aria-label={t('Previous move')}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => goToViewIndex(viewIndex + 1)}
              disabled={viewIndex >= snapshots.length - 1 || isAutoReplying || isRollingBack}
              className="lm-icon-btn"
              aria-label={t('Next move')}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="lm-board-row">
          {showEval && settings.showEvalBar && (
            <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
          )}

          <div className="lm-board-holder">
            <ChessBoardPanel
              fen={displayedFen}
              playerColor={course.side}
              boardOrientation={boardOrientation}
              disabled={boardDisabled}
              lastMove={lastMove}
              lastMoveClassification={lastMoveClassification}
              hint={roundStatus === 'playing' && !mistakeReview ? hintState : null}
              boardShapes={boardShapes}
              onMove={roundStatus === 'completed' ? handleAnalysisMove : handleMove}
              boardTheme={boardTheme}
              premovesEnabled={false}
              analysisMode={roundStatus === 'completed'}
              showCoordinates={settings.showCoordinates}
              pieceAnimation={settings.pieceAnimation}
              highlightLastMove={settings.highlightLastMove}
              autoQueen={settings.autoQueen}
              soundEnabled={settings.soundEnabled}
            />
          </div>
        </div>
      </div>

      <section
        className={`lm-panel lm-opening-mobile-coach ${
            mistakeReview && !mistakeReview.isCheckingEngine
              ? 'lm-opening-mobile-coach--error'
              : roundStatus === 'completed'
                ? 'lm-opening-mobile-coach--success'
                : ''
          }`.trim()}
          aria-live="polite"
        >
          <div className="lm-opening-coach-head">
            <div className="lm-opening-coach-status">
              <span
                className="lm-puzzle-turn-swatch"
                style={{
                  backgroundColor: course.side === 'w' ? '#ffffff' : '#1f1f1f',
                }}
              />
              <span>
                {roundStatus === 'completed'
                  ? t('Branch complete!')
                  : isAutoReplying
                    ? t('Opponent is choosing a branch…')
                    : t('Your move')}
              </span>
            </div>

            <div className="lm-opening-coach-tools">
              {roundStatus === 'playing' && !mistakeReview && (
                <button
                  type="button"
                  onClick={handleHint}
                  disabled={!isAtLatest || isAutoReplying || isRollingBack}
                  className={`lm-icon-btn ${hintState?.stage === 1 ? 'lm-icon-btn--hint' : ''}`}
                  title={hintState?.stage === 1 ? t('Arrow') : t('Hint')}
                  aria-label={hintState?.stage === 1 ? t('Arrow') : t('Hint')}
                >
                  <Lightbulb className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => startRound(fromMoveOne)}
                disabled={isAutoReplying || isRollingBack}
                className="lm-icon-btn"
                title={t('New')}
                aria-label={t('New')}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-opening-coach-body">
            {roundStatus === 'completed' ? (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {matchedLineTitle
                      ? t('Branch cleared: {title}', { title: t(matchedLineTitle) })
                      : t('Branch cleared cleanly!')}
                  </span>
                </div>
                {activeSnap?.note && <p className="lm-opening-coach-prompt">{t(activeSnap.note)}</p>}
              </>
            ) : mistakeReview ? (
              <>
                <div
                  className={`lm-puzzle-banner ${
                    mistakeReview.isCheckingEngine ? '' : 'lm-puzzle-banner--error'
                  }`}
                >
                  {mistakeReview.isCheckingEngine ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  ) : (
                    <X className="h-4 w-4 shrink-0" />
                  )}
                  <span>{mistakeReview.message}</span>
                </div>
              </>
            ) : (
              <>
                {altMessage && (
                  <div className="lm-puzzle-banner">
                    <span>{altMessage}</span>
                  </div>
                )}
                <p className="lm-opening-coach-prompt">
                  {isAutoReplying
                    ? t('Opponent is choosing a branch…')
                    : t("Play {side}'s move from memory.", {
                        side: course.side === 'w' ? t('White') : t('Black'),
                      })}
                  {currentNode && currentNode.edges.length > 1
                    ? ` · ${t('{count} possible replies in this position.', { count: currentNode.edges.length })}`
                    : ''}
                </p>
                {activeSnap?.san && activeSnap?.note ? (
                  <div className="lm-opening-coach-prev">
                    <span className="lm-san">{activeSnap.san}</span>
                    <span>{t(activeSnap.note)}</span>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {roundStatus === 'completed' && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={() => startRound(fromMoveOne)}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>{t('Next branch')}</span>
              </button>
              {onPlayVsBot && viewIndex > 0 && (
                <button
                  type="button"
                  onClick={handlePlayVsBot}
                  className="lm-btn lm-btn-sm"
                >
                  <Swords className="h-3.5 w-3.5" />
                  <span>{t('Play vs Bot from here')}</span>
                </button>
              )}
            </div>
          )}

          {mistakeReview && !mistakeReview.isCheckingEngine && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={handleMistakeUndo}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{t('Try again')}</span>
              </button>
              <button
                type="button"
                onClick={handleMistakeShowExpected}
                className="lm-btn lm-btn-sm"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>{t('Show move ({move})', { move: mistakeReview.expectedSan })}</span>
              </button>
              {hasNextRefutationMove && (
                <button
                  type="button"
                  onClick={handleMistakeStepRefutation}
                  className="lm-btn lm-btn-sm"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t('Show refutation')}</span>
                </button>
              )}
            </div>
          )}

          {roundStatus === 'playing' && !mistakeReview && hasRootMoves && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={() => setFromMoveOne((prev) => !prev)}
                className="lm-link-btn"
              >
                {fromMoveOne
                  ? t('Start: From move 1 (click to start after setup)')
                  : t('Start: After opening setup (click for move 1)')}
              </button>
            </div>
          )}
      </section>
    </div>
  );
}
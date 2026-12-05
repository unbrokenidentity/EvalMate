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
import { playChessMoveSound, playSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';

type Engine = ReturnType<typeof useStockfish>;

interface TreeSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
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
    side: OpeningSide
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
  const [roundsCompleted, setRoundsCompleted] = useState(0);
  const [streak, setStreak] = useState(0);
  const [matchedLineTitle, setMatchedLineTitle] = useState<string | null>(null);
  const [altMessage, setAltMessage] = useState<string | null>(null);
  const [mistakeReview, setMistakeReview] = useState<TreeMistakeReview | null>(null);
  const [lastFeedback, setLastFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [isAutoReplying, setIsAutoReplying] = useState(false);
  const [showEval, setShowEval] = useState(false);

  const sessionRef = useRef(0);
  const wrongCheckIdRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const visitedEdgesRef = useRef<Set<string>>(new Set());
  const lastPickedEdgeRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(settings.soundEnabled);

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
        setRoundsCompleted((prev) => prev + 1);
        setStreak((prev) => prev + 1);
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
        setRoundsCompleted((prev) => prev + 1);
        setStreak((prev) => prev + 1);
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
            setRoundsCompleted((prev) => prev + 1);
            setStreak((prev) => prev + 1);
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

      const startTitle = initialSnaps[startView]?.lineTitle ?? null;
      triggerOpponentIfNeeded(initialSnaps, sessionId, startTitle);
    },
    [clearTimers, course.rootMoves, course.side, tree, triggerOpponentIfNeeded]
  );

  useEffect(() => {
    visitedEdgesRef.current = new Set();
    lastPickedEdgeRef.current = null;
    setRoundsCompleted(0);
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
        { fen: chess.fen(), san: mv.san, from: mv.from, to: mv.to },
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
        setAltMessage(`Transposed via ${mv.san} into another branch of your repertoire.`);
        const nextSnap: TreeSnapshot = {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          note: `Transposed via ${mv.san} into a known repertoire position.`,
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
          `${mv.san} is also playable, though your repertoire continues with ${primaryEdge.san}.`
        );
        const updated: TreeSnapshot[] = [
          ...snapshots,
          { fen: nextFen, san: mv.san, from: mv.from, to: mv.to },
        ];
        setSnapshots(updated);
        setViewIndex(updated.length - 1);
        playChessMoveSound(chess, mv, soundEnabledRef.current, false);

        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setSnapshots((prev) => prev.slice(0, rollbackIndex + 1));
          setViewIndex(rollbackIndex);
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
        { fen: nextFen, san: mv.san, from: mv.from, to: mv.to },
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
          message: `Not ${mv.san} - repertoire move is ${primaryEdge.san}.`,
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
        message: `Evaluating ${mv.san} with Stockfish…`,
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
            message: `Not ${mv.san} - repertoire move is ${primaryEdge.san}.`,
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
            `Strong move (${evalText}), though your repertoire plays ${primaryEdge.san}.`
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
            ? `${mv.san} (${evalText}) is playable, though your repertoire plays ${primaryEdge.san}.`
            : `${mv.san} (${evalText}): ${cleanReason}. Repertoire move is ${primaryEdge.san}.`;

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
      setSnapshots([...kept, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }]);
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
  }, [course.side, hintState, isAutoReplying, mistakeReview, roundStatus, snapshots, tree.nodes, viewIndex]);

  const handlePlayVsBot = useCallback(() => {
    if (!onPlayVsBot) return;
    const moves = snapshots
      .slice(1, viewIndex + 1)
      .filter((s): s is TreeSnapshot & { from: string; to: string } => Boolean(s.from && s.to))
      .map((s) => ({ from: s.from, to: s.to }));
    onPlayVsBot(moves, course.side);
  }, [course.side, onPlayVsBot, snapshots, viewIndex]);

  useEffect(() => {
    if (isAutoReplying) return;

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
        setViewIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1));
      } else if ((e.key === ' ' || e.key === 'Enter') && roundStatus === 'completed') {
        e.preventDefault();
        startRound(fromMoveOne);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    fromMoveOne,
    handleMistakeUndo,
    isAutoReplying,
    mistakeReview,
    roundStatus,
    snapshots.length,
    startRound,
  ]);

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const displayedFen = activeSnap?.fen ?? new Chess().fen();
  const displayedChess = useMemo(() => new Chess(displayedFen), [displayedFen]);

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
  const opponentMoveNote =
    activeSnap?.san && activeSnap?.note ? `${activeSnap.san}: ${activeSnap.note}` : null;

  const hasNextRefutationMove = Boolean(
    mistakeReview &&
      !mistakeReview.isCheckingEngine &&
      mistakeReview.refutationIndex < mistakeReview.refutationPv.length
  );

  const bannerText =
    roundStatus === 'completed'
      ? matchedLineTitle
        ? `Branch complete (${matchedLineTitle})!`
        : 'Branch complete!'
      : mistakeReview
        ? mistakeReview.message
        : altMessage
          ? altMessage
          : isAutoReplying
            ? 'Opponent is choosing a branch…'
            : opponentMoveNote
              ? opponentMoveNote
              : `Play ${course.side === 'w' ? 'White' : 'Black'}'s move from memory.`;

  return (
    <div className={`lm-game ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
      <div className="lm-game-main">
        <div className="lm-player">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              <GitBranch className="h-4 w-4 text-[var(--green)]" />
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">{sessionTitle}</span>
                <span className="lm-rating">{tree.totalBranches} lines</span>
              </div>
              <div className="lm-player-sub">
                {roundStatus === 'completed' && matchedLineTitle
                  ? matchedLineTitle
                  : 'Random opponent branches weighted by frequency'}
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
              onClick={onExit}
              className="lm-btn lm-btn-sm"
              title="Back to course"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Course</span>
            </button>
          </div>
        </div>

        <div
          className={`lm-panel lm-learn-mobile-prompt ${
            mistakeReview && !mistakeReview.isCheckingEngine
              ? 'lm-learn-mobile-prompt--error'
              : roundStatus === 'completed'
                ? 'lm-learn-mobile-prompt--success'
                : ''
          }`.trim()}
        >
          <div className="lm-learn-mobile-prompt-text">{bannerText}</div>

          <div className="lm-learn-mobile-prompt-actions">
            {mistakeReview && !mistakeReview.isCheckingEngine && (
              <>
                <button
                  type="button"
                  onClick={handleMistakeUndo}
                  className="lm-mobile-live-btn"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={handleMistakeShowExpected}
                  className="lm-icon-btn"
                  title="Show repertoire move"
                  aria-label="Show repertoire move"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                </button>
                {hasNextRefutationMove && (
                  <button
                    type="button"
                    onClick={handleMistakeStepRefutation}
                    className="lm-icon-btn"
                    title="Show refutation"
                    aria-label="Show refutation"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
            {roundStatus === 'completed' && (
              <button
                type="button"
                onClick={() => startRound(fromMoveOne)}
                className="lm-mobile-live-btn"
              >
                Next
              </button>
            )}
            {roundStatus === 'playing' && !mistakeReview && !isAtLatest && (
              <button
                type="button"
                onClick={() => setViewIndex(snapshots.length - 1)}
                className="lm-mobile-live-btn"
              >
                Active
              </button>
            )}
            {onPlayVsBot && viewIndex > 0 && roundStatus === 'completed' && (
              <button
                type="button"
                onClick={handlePlayVsBot}
                className="lm-icon-btn"
                title="Play vs Bot from here"
                aria-label="Play vs Bot from here"
              >
                <Swords className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowEval((prev) => !prev)}
              className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
              title="Toggle eval bar"
              aria-label="Toggle eval bar"
            >
              <Cpu className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {snapshots.length > 1 && (
          <div className="lm-panel lm-learn-mobile-moves" aria-label="Opening moves">
            <div className="lm-mobile-moves-scroll">
              {snapshots.slice(1).map((snap, idx) => {
                const ply = idx + 1;
                const active = viewIndex === ply;
                const moveNum = Math.ceil(ply / 2);
                const isWhite = ply % 2 === 1;
                return (
                  <span key={`${ply}-${snap.fen}`} className="lm-mobile-move-wrap">
                    {isWhite && <span className="lm-var-num">{moveNum}.</span>}
                    <button
                      type="button"
                      disabled={isAutoReplying}
                      onClick={() => setViewIndex(ply)}
                      className={`lm-var-move ${active ? 'active' : ''}`}
                    >
                      {snap.san}
                    </button>
                  </span>
                );
              })}
            </div>
            <div className="lm-learn-mobile-nav">
              <button
                type="button"
                onClick={() => setViewIndex((prev) => Math.max(0, prev - 1))}
                disabled={viewIndex <= 0 || isAutoReplying}
                className="lm-icon-btn"
                aria-label="Previous move"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1))}
                disabled={viewIndex >= snapshots.length - 1 || isAutoReplying}
                className="lm-icon-btn"
                aria-label="Next move"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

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

        <div className="lm-panel lm-toolbar">
          <div className="lm-toolbar-actions">
            {mistakeReview ? (
              <button
                type="button"
                onClick={handleMistakeUndo}
                disabled={mistakeReview.isCheckingEngine}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Try again</span>
              </button>
            ) : roundStatus === 'completed' ? (
              <button
                type="button"
                onClick={() => startRound(fromMoveOne)}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>Next branch</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleHint}
                disabled={!isAtLatest || isAutoReplying}
                className="lm-btn lm-btn-sm"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>{hintState?.stage === 1 ? 'Arrow' : 'Hint'}</span>
              </button>
            )}

            {mistakeReview ? (
              <button
                type="button"
                onClick={handleMistakeShowExpected}
                disabled={mistakeReview.isCheckingEngine}
                className="lm-btn lm-btn-sm"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Show</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startRound(fromMoveOne)}
                disabled={isAutoReplying}
                className="lm-btn lm-btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
              }
              className="lm-btn lm-btn-sm"
              title="Flip board"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Flip</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="lm-btn lm-btn-sm"
              title="Exit sparring"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Exit</span>
            </button>
          </div>
        </div>
      </div>

      <aside className="lm-game-side">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>Tree Sparring</span>
            <span className="lm-rating normal-case tracking-normal">
              {roundsCompleted} cleared · {streak} streak
            </span>
          </div>

          <div className="lm-panel-body lm-learn-card-body">
            {hasRootMoves && (
              <button
                type="button"
                onClick={() => setFromMoveOne((prev) => !prev)}
                className="lm-link-btn self-start"
              >
                {fromMoveOne
                  ? 'Start: From move 1 (click to start after setup)'
                  : 'Start: After opening setup (click for move 1)'}
              </button>
            )}

            {roundStatus === 'completed' ? (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {matchedLineTitle
                      ? `Branch cleared: ${matchedLineTitle}`
                      : 'Branch cleared cleanly!'}
                  </span>
                </div>
                {activeSnap?.note && <p className="lm-learn-text">{activeSnap.note}</p>}
                <button
                  type="button"
                  onClick={() => startRound(fromMoveOne)}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <ArrowRight className="h-4 w-4" />
                  <span>Next random branch (Space)</span>
                </button>
              </>
            ) : mistakeReview ? (
              <>
                <div
                  className={`lm-puzzle-banner ${
                    mistakeReview.isCheckingEngine ? '' : 'lm-puzzle-banner--error'
                  }`}
                >
                  {!mistakeReview.isCheckingEngine && <X className="h-4 w-4 shrink-0" />}
                  <span>{mistakeReview.message}</span>
                </div>
                {!mistakeReview.isCheckingEngine && (
                  <div className="lm-learn-coach-actions">
                    <button
                      type="button"
                      onClick={handleMistakeUndo}
                      className="lm-btn lm-btn-primary lm-btn-block"
                    >
                      <Undo2 className="h-4 w-4" />
                      <span>Try again</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleMistakeShowExpected}
                      className="lm-btn lm-btn-sm lm-btn-block"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>Show move ({mistakeReview.expectedSan})</span>
                    </button>
                    {hasNextRefutationMove && (
                      <button
                        type="button"
                        onClick={handleMistakeStepRefutation}
                        className="lm-btn lm-btn-sm lm-btn-block"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Show refutation</span>
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                {altMessage && (
                  <div className="lm-puzzle-banner">
                    <span>{altMessage}</span>
                  </div>
                )}

                <div className="lm-puzzle-banner">
                  <span
                    className="lm-puzzle-turn-swatch"
                    style={{
                      backgroundColor: course.side === 'w' ? '#ffffff' : '#1f1f1f',
                    }}
                  />
                  <span>
                    {opponentMoveNote
                      ? opponentMoveNote
                      : `Play ${course.side === 'w' ? 'White' : 'Black'}'s move from memory.`}
                  </span>
                </div>

                {currentNode && currentNode.edges.length > 1 && (
                  <p className="lm-muted text-xs">
                    {currentNode.edges.length} possible replies in this position.
                  </p>
                )}

                {!isAtLatest && (
                  <button
                    type="button"
                    onClick={() => setViewIndex(snapshots.length - 1)}
                    className="lm-btn lm-btn-sm lm-btn-block"
                  >
                    Return to active position
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleHint}
                  disabled={!isAtLatest || isAutoReplying}
                  className="lm-btn lm-btn-sm lm-btn-block"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{hintState?.stage === 1 ? 'Show arrow' : 'Hint'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowEval((prev) => !prev)}
              className={`lm-btn lm-btn-sm lm-btn-block ${showEval ? 'lm-btn-primary' : ''}`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>{showEval ? 'Stockfish eval: On' : 'Analyze with Stockfish'}</span>
            </button>

            {onPlayVsBot && viewIndex > 0 && (
              <button
                type="button"
                onClick={handlePlayVsBot}
                className="lm-btn lm-btn-sm lm-btn-block"
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Play vs Bot from here</span>
              </button>
            )}
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>Moves</span>
            <div className="lm-move-nav">
              <button
                type="button"
                onClick={() => setViewIndex((prev) => Math.max(0, prev - 1))}
                disabled={viewIndex <= 0 || isAutoReplying}
                className="lm-icon-btn"
                title="Previous move"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1))}
                disabled={viewIndex >= snapshots.length - 1 || isAutoReplying}
                className="lm-icon-btn"
                title="Next move"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-puzzle-line">
            {snapshots.length <= 1 ? (
              <span className="lm-muted">Make your move on the board.</span>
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
                      type="button"
                      disabled={isAutoReplying}
                      onClick={() => setViewIndex(ply)}
                      className={`lm-var-move ${active ? 'active' : ''}`}
                    >
                      {snap.san}
                    </button>
                  </span>
                );
              })
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
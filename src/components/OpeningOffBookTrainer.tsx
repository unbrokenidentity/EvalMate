import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Eye,
  Lightbulb,
  RotateCcw,
  ShieldAlert,
  Swords,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useStockfish } from '../hooks/useStockfish';
import {
  BOARD_THEMES,
  type BestMove,
  type BoardShape,
  type EvalInfo,
  type HintState,
  type MoveClassification,
} from '../types/chess';
import { INTERNAL_SPARRING_BOT as SPARRING_BOT } from '../types/bots';
import type { OpeningCourse, OpeningSide } from '../types/openings';
import { getPrincipleTip } from '../utils/offBookPrinciples';
import { evaluateMove } from '../utils/moveEvaluation';
import { buildOpeningTree, normalizeFenKey, type OpeningTree } from '../utils/openingTree';
import { playChessMoveSound, playSanMoveSound, playSound } from '../utils/sound';
import { safeChess } from '../utils/safeChess';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { useI18n } from '../i18n/locales';

type Engine = ReturnType<typeof useStockfish>;

interface OffBookSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

interface CoachMistakeState {
  rollbackIndex: number;
  playedSan: string;
  evalText: string;
  bestMove: BestMove | null;
  refutationPv: string[];
  refutationIndex: number;
  reason: string;
  principleTip: string | null;
}

interface OpeningOffBookTrainerProps {
  course: OpeningCourse;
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

const TARGET_SURVIVAL_MOVES = 6;
const PIECE_VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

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

function buildInitialSetupSnapshots(course: OpeningCourse): OffBookSnapshot[] {
  const chess = new Chess();
  const list: OffBookSnapshot[] = [{ fen: chess.fen(), san: null, from: null, to: null }];

  let seedMoves = course.rootMoves ?? [];
  if (seedMoves.length < 2) {
    const firstLine = course.sections[0]?.lines[0];
    if (firstLine) {
      const combined = [
        ...(firstLine.setupMoves ?? []),
        ...firstLine.steps.map((s) => s.uci),
      ];
      seedMoves = combined.slice(0, Math.min(3, combined.length));
    }
  }

  for (const uci of seedMoves) {
    try {
      const mv = chess.move(parseUci(uci));
      list.push({
        fen: chess.fen(),
        san: mv.san,
        from: mv.from,
        to: mv.to,
        promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
      });
    } catch {
      break;
    }
  }

  return list;
}

function isFreeBlunder(fenBefore: string, move: Move): boolean {
  const sim = new Chess(fenBefore);
  try {
    sim.move(move);
  } catch {
    return true;
  }
  const mvVal = PIECE_VAL[move.piece] ?? 0;
  const capVal = move.captured ? (PIECE_VAL[move.captured] ?? 0) : 0;
  const oppCaptures = sim.moves({ verbose: true }).filter((c) => c.to === move.to);
  if (oppCaptures.length === 0) return false;

  let cheapest = oppCaptures[0];
  let cheapestVal = cheapest.piece === 'k' ? 100 : (PIECE_VAL[cheapest.piece] ?? 0);
  for (const c of oppCaptures) {
    const val = c.piece === 'k' ? 100 : (PIECE_VAL[c.piece] ?? 0);
    if (val < cheapestVal) {
      cheapestVal = val;
      cheapest = c;
    }
  }

  const sim2 = new Chess(sim.fen());
  try {
    sim2.move(cheapest);
  } catch {
    return false;
  }
  const canRecapture = sim2.moves({ verbose: true }).some((r) => r.to === move.to);
  if (!canRecapture) {
    return mvVal - capVal >= 2;
  }
  if (cheapestVal >= 100) return false;
  return mvVal - cheapestVal - capVal >= 2;
}

function pickOffBookDeviation(fen: string, tree: OpeningTree): Move | null {
  const chess = new Chess(fen);
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) return null;

  const theoryUcis = new Set((tree.nodes[normalizeFenKey(fen)]?.edges ?? []).map((e) => e.uci));
  const nonBook = legalMoves.filter(
    (m) => !theoryUcis.has(`${m.from}${m.to}${m.promotion ?? ''}`)
  );
  if (nonBook.length === 0) return null;

  const safeNonBook = nonBook.filter((m) => !isFreeBlunder(fen, m));
  const pool = safeNonBook.length > 0 ? safeNonBook : nonBook;

  const weighted = pool.map((m) => {
    let w = 2;
    if (m.piece === 'q' && chess.moveNumber() <= 6) {
      w = 4;
    } else if (m.piece === 'p' && (m.from[0] === 'a' || m.from[0] === 'h' || m.to[1] === '3' || m.to[1] === '6')) {
      w = 4;
    } else if (m.piece === 'n' || m.piece === 'b') {
      w = 4;
    }
    return { move: m, weight: w };
  });

  const total = weighted.reduce((acc, item) => acc + item.weight, 0);
  let roll = Math.random() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.move;
  }
  return weighted[0].move;
}

export function OpeningOffBookTrainer({
  course,
  settings,
  engine,
  isEngineReady,
  onExit,
  onPlayVsBot,
}: OpeningOffBookTrainerProps) {
  const { t } = useI18n();
  const { evalInfo, evaluatePosition, evaluateFenOnce, requestBotMove, cancelBotMove } = engine;

  const tree = useMemo(
    () => buildOpeningTree(course, course.sections.flatMap((s) => s.lines)),
    [course]
  );

  const [snapshots, setSnapshots] = useState<OffBookSnapshot[]>(() =>
    buildInitialSetupSnapshots(course)
  );
  const [viewIndex, setViewIndex] = useState(() =>
    Math.max(0, buildInitialSetupSnapshots(course).length - 1)
  );
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>(() =>
    course.side === 'b' ? 'black' : 'white'
  );
  const [phase, setPhase] = useState<'playing' | 'passed'>('playing');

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

  const [leftTheory, setLeftTheory] = useState(false);
  const [deviationMoveSan, setDeviationMoveSan] = useState<string | null>(null);
  const [survivalMoves, setSurvivalMoves] = useState(0);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [coachMistake, setCoachMistake] = useState<CoachMistakeState | null>(null);
  const [coachHint, setCoachHint] = useState<HintState | null>(null);
  const [showEval, setShowEval] = useState(false);

  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);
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

  const stopAsyncWork = useCallback(() => {
    sessionRef.current += 1;
    clearTimers();
    cancelBotMove();
    setIsBotThinking(false);
  }, [cancelBotMove, clearTimers]);

  useEffect(() => {
    return () => {
      stopAsyncWork();
    };
  }, [stopAsyncWork]);

  const performDeviationFrom = useCallback(
    (baseSnaps: OffBookSnapshot[], sessionId: number) => {
      const lastSnap = baseSnaps[baseSnaps.length - 1];
      if (!lastSnap) return;

      const devMove = pickOffBookDeviation(lastSnap.fen, tree);
      if (devMove) {
        setIsBotThinking(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          const chess = new Chess(lastSnap.fen);
          try {
            const mv = chess.move(devMove);
            playChessMoveSound(chess, mv, soundEnabledRef.current, true);
            const updated = [
              ...baseSnaps,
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
            setLeftTheory(true);
            setDeviationMoveSan(mv.san);
          } catch {
          }
          setIsBotThinking(false);
        }, 420);
        return;
      }

      setIsBotThinking(true);
      requestBotMove(
        lastSnap.fen,
        SPARRING_BOT,
        (botFrom, botTo, botPromo) => {
          if (sessionRef.current !== sessionId) return;
          const chess = new Chess(lastSnap.fen);
          try {
            const mv = chess.move({
              from: botFrom,
              to: botTo,
              promotion: (botPromo as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
            });
            playChessMoveSound(chess, mv, soundEnabledRef.current, true);
            const updated = [
              ...baseSnaps,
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
            setLeftTheory(true);
            setDeviationMoveSan(mv.san);
          } catch {
          }
          setIsBotThinking(false);
        },
        { minDelayMs: 320 }
      );
    },
    [requestBotMove, scheduleTimer, tree]
  );

  const startRound = useCallback(() => {
    stopAsyncWork();
    const sessionId = sessionRef.current;
    const baseSnaps = buildInitialSetupSnapshots(course);
    const startView = baseSnaps.length - 1;

    setSnapshots(baseSnaps);
    setViewIndex(startView);
    setBoardOrientation(course.side === 'b' ? 'black' : 'white');
    setPhase('playing');
    setLeftTheory(false);
    setDeviationMoveSan(null);
    setSurvivalMoves(0);
    setCoachMistake(null);
    setCoachHint(null);

    const startFen = baseSnaps[startView]?.fen;
    if (!startFen) return;

    const chess = new Chess(startFen);
    if (chess.turn() !== course.side && !chess.isGameOver()) {
      performDeviationFrom(baseSnaps, sessionId);
    }
  }, [course, performDeviationFrom, stopAsyncWork]);

  useEffect(() => {
    startRound();
  }, [startRound]);

  useEffect(() => {
    if (
      !isEngineReady ||
      phase !== 'playing' ||
      isBotThinking ||
      coachMistake !== null ||
      viewIndex !== snapshots.length - 1
    ) {
      return;
    }
    const lastSnap = snapshots[snapshots.length - 1];
    if (!lastSnap) return;
    const chess = new Chess(lastSnap.fen);
    if (chess.turn() === course.side && !chess.isGameOver()) {
      void evaluateFenOnce(lastSnap.fen);
    }
  }, [
    coachMistake,
    course.side,
    evaluateFenOnce,
    isBotThinking,
    isEngineReady,
    phase,
    snapshots,
    viewIndex,
  ]);

  const handleCoachUndo = useCallback(() => {
    if (!coachMistake) return;
    stopAsyncWork();
    const targetIdx = coachMistake.rollbackIndex;
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setCoachMistake(null);
    setCoachHint(null);
  }, [coachMistake, stopAsyncWork]);

  const handleCoachShowBestMove = useCallback(() => {
    if (!coachMistake) return;
    const best = coachMistake.bestMove;
    const targetIdx = coachMistake.rollbackIndex;
    const targetSnap = snapshots[targetIdx];
    stopAsyncWork();
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setCoachMistake(null);
    if (best && targetSnap) {
      setCoachHint({
        fen: targetSnap.fen,
        from: best.from,
        to: best.to,
        stage: 2,
      });
    }
  }, [coachMistake, snapshots, stopAsyncWork]);

  const handleCoachStepRefutation = useCallback(() => {
    if (!coachMistake || coachMistake.refutationPv.length === 0) return;
    const currentLast = snapshots[snapshots.length - 1];
    if (!currentLast) return;

    let nextIdx = coachMistake.refutationIndex;
    if (nextIdx === 0 && currentLast.from && currentLast.to) {
      const lastUci = `${currentLast.from}${currentLast.to}`;
      if (coachMistake.refutationPv[0]?.startsWith(lastUci)) {
        nextIdx = 1;
      }
    }

    const uci = coachMistake.refutationPv[nextIdx];
    if (!uci) return;

    const chess = new Chess(currentLast.fen);
    try {
      const mv = chess.move(parseUci(uci));
      playChessMoveSound(chess, mv, soundEnabledRef.current, true);
      const updated = [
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
      setCoachMistake((prev) =>
        prev ? { ...prev, refutationIndex: nextIdx + 1 } : null
      );
    } catch {
      return;
    }
  }, [coachMistake, snapshots]);

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (
        phase !== 'playing' ||
        isBotThinking ||
        coachMistake !== null ||
        !isEngineReady ||
        viewIndex !== snapshots.length - 1
      ) {
        return false;
      }

      const currentSnap = snapshots[snapshots.length - 1];
      if (!currentSnap) return false;

      const chess = new Chess(currentSnap.fen);
      if (chess.turn() !== course.side) return false;

      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const rollbackIndex = snapshots.length - 1;
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;
      const nextSnapshots = [
        ...snapshots,
        {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        },
      ];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      setCoachHint(null);

      if (chess.isCheckmate()) {
        setPhase('passed');
        playSound('win', soundEnabledRef.current);
        return true;
      }

      if (chess.isStalemate() || chess.isDraw()) {
        playSound('wrong', soundEnabledRef.current);
        setCoachMistake({
          rollbackIndex,
          playedSan: mv.san,
          evalText: '0.0',
          bestMove: null,
          refutationPv: [],
          refutationIndex: 0,
          reason: chess.isStalemate()
            ? t('Stalemate! Your move left the opponent with no legal moves.')
            : t('Allows an immediate draw.'),
          principleTip: null,
        });
        void evaluateFenOnce(currentSnap.fen).then((beforeRes) => {
          if (sessionRef.current !== sessionId || !beforeRes?.bestMove) return;
          setCoachMistake((prev) => (prev ? { ...prev, bestMove: beforeRes.bestMove } : null));
        });
        return true;
      }

      playChessMoveSound(chess, mv, soundEnabledRef.current, false);
      setIsBotThinking(true);

      const wasAlreadyOut = leftTheory;

      void (async () => {
        const beforeCached = await evaluateFenOnce(currentSnap.fen);
        if (sessionRef.current !== sessionId) return;
        const afterCached = await evaluateFenOnce(nextFen);
        if (sessionRef.current !== sessionId) return;

        const evalRes =
          beforeCached && afterCached
            ? evaluateMove({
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
              })
            : null;

        const isCoachMistake = Boolean(
          evalRes &&
            (evalRes.classification === 'inaccuracy' ||
              evalRes.classification === 'mistake' ||
              evalRes.classification === 'miss' ||
              evalRes.classification === 'blunder')
        );

        const ev = afterCached?.evalInfo ?? null;
        const signedCp =
          ev === null
            ? 0
            : ev.type === 'mate'
              ? (course.side === 'w' ? ev.value : -ev.value) > 0
                ? 2000
                : -2000
              : course.side === 'w'
                ? ev.value
                : -ev.value;

        const triggerReply = (
          onReplied: (replyChess: Chess, replyMv: Move) => void
        ) => {
          if (!wasAlreadyOut && !isCoachMistake) {
            const devMove = pickOffBookDeviation(nextFen, tree);
            if (devMove) {
              scheduleTimer(() => {
                if (sessionRef.current !== sessionId) return;
                const replyChess = new Chess(nextFen);
                try {
                  const replyMv = replyChess.move(devMove);
                  setLeftTheory(true);
                  setDeviationMoveSan(replyMv.san);
                  onReplied(replyChess, replyMv);
                } catch {
                  setIsBotThinking(false);
                }
              }, 300);
              return;
            }
          }

          requestBotMove(
            nextFen,
            SPARRING_BOT,
            (botFrom, botTo, botPromo) => {
              if (sessionRef.current !== sessionId) return;
              const replyChess = new Chess(nextFen);
              try {
                const replyMv = replyChess.move({
                  from: botFrom,
                  to: botTo,
                  promotion: (botPromo as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
                });
                if (!wasAlreadyOut) {
                  setLeftTheory(true);
                  setDeviationMoveSan(replyMv.san);
                }
                onReplied(replyChess, replyMv);
              } catch {
                setIsBotThinking(false);
              }
            },
            { minDelayMs: 260 }
          );
        };

        triggerReply((replyChess, replyMv) => {
          const updated = [
            ...nextSnapshots,
            {
              fen: replyChess.fen(),
              san: replyMv.san,
              from: replyMv.from,
              to: replyMv.to,
              promotion: (replyMv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
            },
          ];
          setSnapshots(updated);
          setViewIndex(updated.length - 1);
          setIsBotThinking(false);

          const replyMatchesPv = Boolean(
            afterCached?.pv[0]?.startsWith(`${replyMv.from}${replyMv.to}`)
          );
          const refutationPv = replyMatchesPv ? (afterCached?.pv ?? []) : [];

          if (replyChess.isCheckmate() || isCoachMistake) {
            playChessMoveSound(replyChess, replyMv, soundEnabledRef.current, true);
            const tip = getPrincipleTip(
              currentSnap.fen,
              mv,
              evalRes?.bestMoveSan ?? null,
              course.side
            );
            setCoachMistake({
              rollbackIndex,
              playedSan: mv.san,
              evalText: ev ? formatEvalScore(ev) : '',
              bestMove: beforeCached?.bestMove ?? null,
              refutationPv,
              refutationIndex: 0,
              reason: replyChess.isCheckmate()
                ? t('Allows checkmate · Best was {move}', { move: evalRes?.bestMoveSan ?? '' })
                : (evalRes?.reason ?? t('Weakens your position.')),
              principleTip: tip,
            });
            scheduleTimer(() => {
              if (sessionRef.current === sessionId) {
                playSound('wrong', soundEnabledRef.current);
              }
            }, 180);
            return;
          }

          playChessMoveSound(replyChess, replyMv, soundEnabledRef.current, true);
          const nextCount = survivalMoves + 1;
          setSurvivalMoves(nextCount);

          if (
            (wasAlreadyOut && nextCount >= TARGET_SURVIVAL_MOVES) ||
            (wasAlreadyOut && nextCount >= 3 && signedCp >= 300)
          ) {
            setPhase('passed');
            scheduleTimer(() => {
              if (sessionRef.current === sessionId) {
                playSound('solved', soundEnabledRef.current);
              }
            }, 180);
          }
        });
      })();

      return true;
    },
    [
      coachMistake,
      course.side,
      evaluateFenOnce,
      isBotThinking,
      isEngineReady,
      leftTheory,
      phase,
      requestBotMove,
      scheduleTimer,
      snapshots,
      survivalMoves,
      tree,
      viewIndex,
    ]
  );

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (phase !== 'passed') return false;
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
    [phase, snapshots, viewIndex]
  );

  const handlePlayVsBot = useCallback(() => {
    if (!onPlayVsBot) return;
    const moves = snapshots
      .slice(1, viewIndex + 1)
      .filter((s): s is OffBookSnapshot & { from: string; to: string } => Boolean(s.from && s.to))
      .map((s) => ({ from: s.from, to: s.to, promotion: s.promotion }));
    onPlayVsBot(moves, course.side, snapshots[0]?.fen);
  }, [course.side, onPlayVsBot, snapshots, viewIndex]);

  useEffect(() => {
    if (isBotThinking) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (coachMistake && (e.key === 'Escape' || e.key === 'Backspace')) {
        e.preventDefault();
        handleCoachUndo();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToViewIndex(viewIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToViewIndex(viewIndex + 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [coachMistake, goToViewIndex, handleCoachUndo, isBotThinking, snapshots.length, viewIndex]);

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
    if (coachMistake && coachMistake.refutationPv.length > 0 && isAtLatest) {
      const last = snapshots[snapshots.length - 1];
      let idx = coachMistake.refutationIndex;
      if (idx === 0 && last?.from && last?.to && coachMistake.refutationPv[0]?.startsWith(`${last.from}${last.to}`)) {
        idx = 1;
      }
      const uci = coachMistake.refutationPv[idx];
      if (uci && uci.length >= 4) {
        return [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush: 'red' }];
      }
    }
    return [];
  }, [coachMistake, isAtLatest, snapshots]);

  const boardTheme =
    BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardDisabled =
    !isEngineReady ||
    isBotThinking ||
    coachMistake !== null ||
    (phase === 'playing' && !isAtLatest);

  const lastMove =
    activeSnap && activeSnap.from && activeSnap.to
      ? { from: activeSnap.from, to: activeSnap.to }
      : null;

  const lastMoveClassification: MoveClassification | null =
    isAtLatest && coachMistake !== null ? 'blunder' : null;

  const hasNextRefutationMove = Boolean(
    coachMistake &&
      coachMistake.refutationPv.length > 0 &&
      (() => {
        const last = snapshots[snapshots.length - 1];
        let idx = coachMistake.refutationIndex;
        if (idx === 0 && last?.from && last?.to && coachMistake.refutationPv[0]?.startsWith(`${last.from}${last.to}`)) {
          idx = 1;
        }
        return Boolean(coachMistake.refutationPv[idx]);
      })()
  );

  const activeBoardHint =
    phase === 'playing' && coachHint && coachHint.fen === displayedFen ? coachHint : null;

  return (
    <div className={`lm-game lm-game--opening lm-game--sheet ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
      <div className="lm-game-main">
        <BoardTopBar
          className="lm-mobile-only"
          title={t(course.title)}
          subtitle={
            leftTheory
              ? t('Opponent deviated with {move} · {current}/{target} moves', { move: deviationMoveSan ?? '', current: Math.min(survivalMoves, TARGET_SURVIVAL_MOVES), target: TARGET_SURVIVAL_MOVES })
              : t('Waiting for opponent deviation…')
          }
          badge={<span className="lm-rating">{t('Off-book')}</span>}
          onBack={onExit}
          right={
            <>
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
              <ShieldAlert className="h-4 w-4 text-[var(--amber)]" />
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">{t(course.title)}</span>
                <span className="lm-rating">{t('Off-book')}</span>
              </div>
              <div className="lm-player-sub">
                {leftTheory
                  ? t('Opponent deviated with {move} · {current}/{target} moves', { move: deviationMoveSan ?? '', current: Math.min(survivalMoves, TARGET_SURVIVAL_MOVES), target: TARGET_SURVIVAL_MOVES })
                  : t('Waiting for opponent deviation…')}
              </div>
            </div>
          </div>

          <div className="lm-player-right">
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

        <div className="lm-opening-mobile-progress" aria-hidden="true">
          <div
            className="lm-opening-mobile-progress-bar"
            style={{ width: `${Math.min(100, Math.round((survivalMoves / TARGET_SURVIVAL_MOVES) * 100))}%` }}
          />
        </div>

        <div className="lm-panel lm-learn-mobile-moves" aria-label={t('Sparring moves')}>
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
                      disabled={isBotThinking}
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
            {phase === 'playing' && !coachMistake && !isAtLatest && (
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
              disabled={viewIndex <= 0 || isBotThinking}
              className="lm-icon-btn"
              aria-label={t('Previous move')}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => goToViewIndex(viewIndex + 1)}
              disabled={viewIndex >= snapshots.length - 1 || isBotThinking}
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
              hint={activeBoardHint}
              boardShapes={boardShapes}
              onMove={phase === 'passed' ? handleAnalysisMove : handleMove}
              boardTheme={boardTheme}
              premovesEnabled={false}
              analysisMode={phase === 'passed'}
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
            coachMistake !== null
              ? 'lm-opening-mobile-coach--error'
              : phase === 'passed'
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
                {phase === 'passed'
                  ? t('Completed!')
                  : isBotThinking
                    ? t('Opponent is thinking…')
                    : leftTheory
                      ? t('Out of book!')
                      : t('Your move')}
              </span>
            </div>

            <div className="lm-opening-coach-tools">
              <button
                type="button"
                onClick={startRound}
                className="lm-icon-btn"
                title={t('Try a new deviation')}
                aria-label={t('Try a new deviation')}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-opening-coach-body">
            {phase === 'passed' ? (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>
                    {t('Off-book survival complete! You navigated the deviation cleanly.')}
                  </span>
                </div>
              </>
            ) : coachMistake ? (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>{coachMistake.playedSan}</strong>
                    {coachMistake.evalText ? ` (${coachMistake.evalText})` : ''} -{' '}
                    {coachMistake.reason}
                  </span>
                </div>

                {coachMistake.principleTip && (
                  <div className="lm-opening-coach-idea">
                    <Compass className="h-4 w-4 shrink-0 text-[var(--green)]" />
                    <span>{coachMistake.principleTip}</span>
                  </div>
                )}

              </>
            ) : leftTheory ? (
              <div className="lm-puzzle-banner">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--amber)]" />
                <span>
                  {t('Opponent played {move}. Play {count} solid moves using opening principles.', {
                    move: deviationMoveSan ?? '',
                    count: TARGET_SURVIVAL_MOVES,
                  })}
                </span>
              </div>
            ) : (
              <p className="lm-opening-coach-prompt">
                {isBotThinking
                  ? t('Opponent is choosing a deviation...')
                  : t('Make your opening move - Stockfish Coach is watching.')}
              </p>
            )}
          </div>

          {phase === 'passed' && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={startRound}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('Try another deviation')}</span>
              </button>
              {onPlayVsBot && (
                <button
                  type="button"
                  onClick={handlePlayVsBot}
                  className="lm-btn lm-btn-sm"
                >
                  <Swords className="h-3.5 w-3.5" />
                  <span>{t('Continue full game vs Bot')}</span>
                </button>
              )}
            </div>
          )}

          {coachMistake && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={handleCoachUndo}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{t('Undo & try again')}</span>
              </button>
              {coachMistake.bestMove && (
                <button
                  type="button"
                  onClick={handleCoachShowBestMove}
                  className="lm-btn lm-btn-sm"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{t('Show best move')}</span>
                </button>
              )}
              {hasNextRefutationMove && (
                <button
                  type="button"
                  onClick={handleCoachStepRefutation}
                  className="lm-btn lm-btn-sm"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t('Show refutation')}</span>
                </button>
              )}
            </div>
          )}
      </section>
    </div>
  );
}
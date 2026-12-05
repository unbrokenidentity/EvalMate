import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  GraduationCap,
  Lightbulb,
  Play,
  RotateCcw,
  Swords,
  Trophy,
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
import type { OpeningIntroSlide, OpeningLine, OpeningSide } from '../types/openings';
import { normalizeFenKey } from '../utils/openingTree';
import { playChessMoveSound, playSound } from '../utils/sound';
import { evaluateMove } from '../utils/moveEvaluation';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';

type Engine = ReturnType<typeof useStockfish>;

export interface TrainerQueueItem {
  courseId: string;
  courseTitle: string;
  side: OpeningSide;
  line: OpeningLine;
  startMode: 'guided' | 'drill';
}

export interface CourseIntroConfig {
  courseId: string;
  courseTitle: string;
  side: OpeningSide;
  previewFen: string;
  previewLastMove?: { from: string; to: string };
  slides: OpeningIntroSlide[];
}

interface TrainerSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
  note?: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

interface TrainerMistakeReview {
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

type TrainerPhase =
  | 'course-ideas'
  | 'guided'
  | 'guided-done'
  | 'drill'
  | 'line-passed'
  | 'line-retry'
  | 'session-done';

interface OpeningTrainerProps {
  items: TrainerQueueItem[];
  sessionTitle: string;
  courseIntro?: CourseIntroConfig | null;
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onRecordReview: (courseId: string, lineId: string, cleanAttempt: boolean) => void;
  onIntroCompleted?: (courseId: string) => void;
  onExit: () => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: OpeningSide
  ) => void;
  knownCourseFens?: Set<string>;
}

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: (uci.length > 4 ? uci[4] : undefined) as 'q' | 'r' | 'b' | 'n' | undefined,
  };
}

function buildInitialSnapshots(
  setupMoves?: string[],
  setupNotes?: Array<string | undefined>
): TrainerSnapshot[] {
  const chess = new Chess();
  const list: TrainerSnapshot[] = [{ fen: chess.fen(), san: null, from: null, to: null }];
  if (!setupMoves || setupMoves.length === 0) return list;

  for (let i = 0; i < setupMoves.length; i++) {
    const uci = setupMoves[i];
    try {
      const mv = chess.move(parseUci(uci));
      list.push({
        fen: chess.fen(),
        san: mv.san,
        from: mv.from,
        to: mv.to,
        note: setupNotes?.[i],
      });
    } catch {
      break;
    }
  }
  return list;
}

function formatEvalScore(ev: EvalInfo): string {
  if (ev.type === 'mate') {
    return ev.value > 0 ? `+M${Math.abs(ev.value)}` : `-M${Math.abs(ev.value)}`;
  }
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

export function OpeningTrainer({
  items,
  sessionTitle,
  courseIntro = null,
  settings,
  engine,
  isEngineReady,
  onRecordReview,
  onIntroCompleted,
  onExit,
  onPlayVsBot,
  knownCourseFens,
}: OpeningTrainerProps) {
  const { evalInfo, evaluatePosition, evaluateFenOnce } = engine;

  const [queue, setQueue] = useState<TrainerQueueItem[]>(items);
  const [queueIndex, setQueueIndex] = useState(0);
  const [completedLines, setCompletedLines] = useState(0);
  const [ideaIndex, setIdeaIndex] = useState(0);
  const [phase, setPhase] = useState<TrainerPhase>(() =>
    courseIntro && courseIntro.slides.length > 0
      ? 'course-ideas'
      : items[0]?.startMode === 'drill'
        ? 'drill'
        : 'guided'
  );
  const [snapshots, setSnapshots] = useState<TrainerSnapshot[]>(() =>
    buildInitialSnapshots(items[0]?.line.setupMoves, items[0]?.line.setupNotes)
  );
  const [viewIndex, setViewIndex] = useState(() =>
    Math.max(0, buildInitialSnapshots(items[0]?.line.setupMoves, items[0]?.line.setupNotes).length - 1)
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>(() =>
    (courseIntro?.side ?? items[0]?.side) === 'b' ? 'black' : 'white'
  );
  const [lastFeedback, setLastFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [wrongMessage, setWrongMessage] = useState<string | null>(null);
  const [altMessage, setAltMessage] = useState<string | null>(null);
  const [mistakeReview, setMistakeReview] = useState<TrainerMistakeReview | null>(null);
  const [checkpointSelected, setCheckpointSelected] = useState<number | null>(null);
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [hadMistakeInAttempt, setHadMistakeInAttempt] = useState(false);
  const [isAutoReplying, setIsAutoReplying] = useState(false);
  const [showEval, setShowEval] = useState(false);

  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const failedLineKeysRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(settings.soundEnabled);
  const wrongCheckIdRef = useRef(0);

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

  const currentItem = queue[queueIndex] ?? null;

  const handlePlayVsBot = useCallback(() => {
    if (!onPlayVsBot || !currentItem) return;
    const moves = snapshots
      .slice(1, viewIndex + 1)
      .filter(
        (s): s is TrainerSnapshot & { from: string; to: string } =>
          Boolean(s.from && s.to)
      )
      .map((s) => ({ from: s.from, to: s.to }));
    onPlayVsBot(moves, currentItem.side);
  }, [currentItem, onPlayVsBot, snapshots, viewIndex]);

  const startCourseIntroRun = useCallback(
    (intro: CourseIntroConfig) => {
      clearTimers();
      sessionRef.current += 1;
      setIdeaIndex(0);
      setPhase('course-ideas');
      setSnapshots([{ fen: intro.previewFen, san: null, from: null, to: null }]);
      setViewIndex(0);
      setStepIndex(0);
      setBoardOrientation(intro.side === 'b' ? 'black' : 'white');
      setLastFeedback('none');
      setWrongMessage(null);
      setAltMessage(null);
      setMistakeReview(null);
      setCheckpointSelected(null);
      setHintState(null);
      setHadMistakeInAttempt(false);
      setIsAutoReplying(false);
      wrongCheckIdRef.current += 1;
    },
    [clearTimers]
  );

  const startLineRun = useCallback(
    (item: TrainerQueueItem, targetMode: 'guided' | 'drill') => {
      clearTimers();
      const sessionId = ++sessionRef.current;
      const baseSnaps = buildInitialSnapshots(item.line.setupMoves, item.line.setupNotes);
      const startView = baseSnaps.length - 1;

      setPhase(targetMode);
      setSnapshots(baseSnaps);
      setViewIndex(startView);
      setStepIndex(0);
      setBoardOrientation(item.side === 'b' ? 'black' : 'white');
      setLastFeedback('none');
      setWrongMessage(null);
      setAltMessage(null);
      setMistakeReview(null);
      setCheckpointSelected(null);
      setHintState(null);
      setHadMistakeInAttempt(false);
      setIsAutoReplying(false);
      wrongCheckIdRef.current += 1;

      const firstStep = item.line.steps[0];
      if (!firstStep) {
        setPhase(targetMode === 'guided' ? 'guided-done' : 'line-passed');
        return;
      }

      if (firstStep.actor === 'opponent') {
        setIsAutoReplying(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          const chess = new Chess(baseSnaps[startView].fen);
          try {
            const mv = chess.move(parseUci(firstStep.uci));
            playChessMoveSound(chess, mv, soundEnabledRef.current, true);
            const updated: TrainerSnapshot[] = [
              ...baseSnaps,
              { fen: chess.fen(), san: mv.san, from: mv.from, to: mv.to, note: firstStep.note },
            ];
            setSnapshots(updated);
            setViewIndex(updated.length - 1);
            if (item.line.steps.length <= 1) {
              setPhase(targetMode === 'guided' ? 'guided-done' : 'line-passed');
            } else {
              setStepIndex(1);
            }
          } catch {
          }
          setIsAutoReplying(false);
        }, 360);
      }
    },
    [clearTimers, scheduleTimer]
  );

  const handleFinishIntro = useCallback(() => {
    if (courseIntro) {
      onIntroCompleted?.(courseIntro.courseId);
    }
    if (queue[0]) {
      setQueueIndex(0);
      startLineRun(queue[0], queue[0].startMode);
    } else {
      onExit();
    }
  }, [courseIntro, onExit, onIntroCompleted, queue, startLineRun]);

  useEffect(() => {
    setQueue(items);
    setQueueIndex(0);
    setCompletedLines(0);
    failedLineKeysRef.current = new Set();

    if (courseIntro && courseIntro.slides.length > 0) {
      startCourseIntroRun(courseIntro);
    } else if (items[0]) {
      startLineRun(items[0], items[0].startMode);
    } else {
      setPhase('session-done');
    }
  }, [courseIntro, items, startCourseIntroRun, startLineRun]);

  useEffect(() => {
    if (
      !isEngineReady ||
      phase !== 'drill' ||
      isAutoReplying ||
      mistakeReview !== null ||
      viewIndex !== snapshots.length - 1 ||
      !currentItem
    ) {
      return;
    }
    const step = currentItem.line.steps[stepIndex];
    if (!step || step.actor !== 'player') return;
    const activeSnap = snapshots[snapshots.length - 1];
    if (!activeSnap) return;
    void evaluateFenOnce(activeSnap.fen);
  }, [
    currentItem,
    evaluateFenOnce,
    isAutoReplying,
    isEngineReady,
    mistakeReview,
    phase,
    snapshots,
    stepIndex,
    viewIndex,
  ]);

  const completeLine = useCallback(
    (item: TrainerQueueItem, mode: 'guided' | 'drill', hadMistake: boolean) => {
      if (mode === 'guided') {
        setPhase('guided-done');
        playSound('move-self', soundEnabledRef.current);
        return;
      }

      const lineKey = `${item.courseId}:${item.line.id}`;
      if (!hadMistake) {
        if (!failedLineKeysRef.current.has(lineKey)) {
          onRecordReview(item.courseId, item.line.id, true);
        }
        setCompletedLines((prev) => prev + 1);
        setPhase('line-passed');
        playSound('solved', soundEnabledRef.current);
      } else {
        if (!failedLineKeysRef.current.has(lineKey)) {
          failedLineKeysRef.current.add(lineKey);
          onRecordReview(item.courseId, item.line.id, false);
        }
        setQueue((prev) => [...prev, { ...item, startMode: 'drill' }]);
        setPhase('line-retry');
        playSound('wrong', soundEnabledRef.current);
      }
    },
    [onRecordReview]
  );

  const handleStartDrillFromGuided = useCallback(() => {
    if (!currentItem) return;
    startLineRun(currentItem, 'drill');
  }, [currentItem, startLineRun]);

  const handleSwitchToGuided = useCallback(() => {
    if (!currentItem) return;
    startLineRun(currentItem, 'guided');
  }, [currentItem, startLineRun]);

  const removeRetryDuplicate = useCallback(() => {
    if (!currentItem) return;
    const lineKey = `${currentItem.courseId}:${currentItem.line.id}`;
    setQueue((prev) => {
      const idx = prev.findLastIndex((item) => `${item.courseId}:${item.line.id}` === lineKey);
      if (idx > queueIndex) {
        return prev.filter((_, i) => i !== idx);
      }
      return prev;
    });
  }, [currentItem, queueIndex]);

  const handleAdvanceQueue = useCallback(() => {
    const nextIdx = queueIndex + 1;
    if (nextIdx >= queue.length) {
      setPhase('session-done');
      return;
    }
    setQueueIndex(nextIdx);
    startLineRun(queue[nextIdx], queue[nextIdx].startMode);
  }, [queue, queueIndex, startLineRun]);

  const handleMistakeUndo = useCallback(() => {
    if (!mistakeReview) return;
    wrongCheckIdRef.current += 1;
    const targetIdx = mistakeReview.rollbackIndex;
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setMistakeReview(null);
    setWrongMessage(null);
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
    setWrongMessage(null);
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
      const updated: TrainerSnapshot[] = [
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

  const handleTrainerMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!currentItem) return false;
      if (phase === 'course-ideas' || mistakeReview !== null) return false;
      if (isAutoReplying || viewIndex !== snapshots.length - 1) return false;

      const step = currentItem.line.steps[stepIndex];
      const currentSnap = snapshots[snapshots.length - 1];
      if (!step || !currentSnap || step.actor !== 'player') return false;

      const chess = new Chess(currentSnap.fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        setLastFeedback('none');
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const isLastStep = stepIndex === currentItem.line.steps.length - 1;
      const isExactMatch =
        playedUci === step.uci ||
        (isLastStep && Boolean(step.altValidUcis?.includes(playedUci)));
      const isAltMove =
        !isExactMatch && Boolean(step.altValidUcis?.includes(playedUci));
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;

      if (isAltMove) {
        wrongCheckIdRef.current += 1;
        setWrongMessage(null);
        setAltMessage(`${mv.san} is also playable, but this line continues with ${step.san}.`);
        const rollbackLen = snapshots.length;
        setSnapshots((prev) => [
          ...prev,
          {
            fen: nextFen,
            san: mv.san,
            from: mv.from,
            to: mv.to,
            promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
          },
        ]);
        setViewIndex(rollbackLen);
        playChessMoveSound(chess, mv, soundEnabledRef.current, false);

        const expectedMove = parseUci(step.uci);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setSnapshots((prev) => (prev.length <= 1 ? prev : prev.slice(0, -1)));
          setViewIndex(Math.max(0, rollbackLen - 1));
          setHintState({
            fen: currentSnap.fen,
            from: expectedMove.from,
            to: expectedMove.to,
            stage: 2,
          });
        }, 620);

        return true;
      }

      if (!isExactMatch && !step.mistakeNotes?.[playedUci] && phase === 'drill' && knownCourseFens?.has(normalizeFenKey(nextFen))) {
        wrongCheckIdRef.current += 1;
        setWrongMessage(null);
        setAltMessage(`${mv.san} transposes into another branch of this opening, though this card drills ${step.san}.`);
        const rollbackLen = snapshots.length;
        setSnapshots((prev) => [
          ...prev,
          {
            fen: nextFen,
            san: mv.san,
            from: mv.from,
            to: mv.to,
            promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
          },
        ]);
        setViewIndex(rollbackLen);
        playChessMoveSound(chess, mv, soundEnabledRef.current, false);

        const expectedMove = parseUci(step.uci);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setSnapshots((prev) => (prev.length <= 1 ? prev : prev.slice(0, -1)));
          setViewIndex(Math.max(0, rollbackLen - 1));
          setHintState({
            fen: currentSnap.fen,
            from: expectedMove.from,
            to: expectedMove.to,
            stage: 2,
          });
        }, 620);

        return true;
      }

      if (!isExactMatch) {
        const checkId = ++wrongCheckIdRef.current;
        const knownMistakeNote = step.mistakeNotes?.[playedUci];
        const expectedMove = parseUci(step.uci);
        const rollbackIndex = snapshots.length - 1;

        setAltMessage(null);
        setHintState(null);

        if (knownMistakeNote) {
          setLastFeedback('wrong');
          setWrongMessage(`${mv.san}: ${knownMistakeNote}`);
          if (phase === 'drill') {
            setHadMistakeInAttempt(true);
          }
          const updated: TrainerSnapshot[] = [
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
          playSound('wrong', soundEnabledRef.current);

          setMistakeReview({
            rollbackIndex,
            playedSan: mv.san,
            expectedMove,
            expectedSan: step.san,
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
              const evalText = formatEvalScore(afterCached.evalInfo);
              setMistakeReview((prev) =>
                prev
                  ? {
                      ...prev,
                      evalText,
                      refutationPv: afterCached.pv,
                    }
                  : null
              );
            });
          }

          return true;
        }

        if (phase === 'guided') {
          setLastFeedback('wrong');
          setWrongMessage(`Follow the green arrow: play ${step.san}.`);
          const rollbackLen = snapshots.length;
          setSnapshots((prev) => [
            ...prev,
            {
              fen: nextFen,
              san: mv.san,
              from: mv.from,
              to: mv.to,
              promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
            },
          ]);
          setViewIndex(rollbackLen);
          playSound('wrong', soundEnabledRef.current);

          scheduleTimer(() => {
            if (sessionRef.current !== sessionId) return;
            setSnapshots((prev) => (prev.length <= 1 ? prev : prev.slice(0, -1)));
            setViewIndex(Math.max(0, rollbackLen - 1));
            setLastFeedback('none');
          }, 520);

          return true;
        }

        const updated: TrainerSnapshot[] = [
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

        if (!isEngineReady) {
          setLastFeedback('wrong');
          setHadMistakeInAttempt(true);
          setWrongMessage(`Not ${mv.san} - the line move is ${step.san}.`);
          playSound('wrong', soundEnabledRef.current);
          setMistakeReview({
            rollbackIndex,
            playedSan: mv.san,
            expectedMove,
            expectedSan: step.san,
            evalText: '',
            message: `Not ${mv.san} - the repertoire move is ${step.san}.`,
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
          expectedSan: step.san,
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
            setLastFeedback('wrong');
            setHadMistakeInAttempt(true);
            setWrongMessage(`Not ${mv.san} - the line move is ${step.san}.`);
            playSound('wrong', soundEnabledRef.current);
            setMistakeReview({
              rollbackIndex,
              playedSan: mv.san,
              expectedMove,
              expectedSan: step.san,
              evalText: '',
              message: `Not ${mv.san} - the repertoire move is ${step.san}.`,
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
            playerColor: currentItem.side,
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
            setWrongMessage(null);
            setAltMessage(
              `Strong move (${evalText}), though this line plays ${step.san}.`
            );
            setHintState({
              fen: currentSnap.fen,
              from: expectedMove.from,
              to: expectedMove.to,
              stage: 2,
            });
            return;
          }

          setLastFeedback('wrong');
          setHadMistakeInAttempt(true);
          playSound('wrong', soundEnabledRef.current);

          const cleanReason = evalRes.reason.replace(/\s*·\s*Best was .*$/, '');
          const nextMsg =
            evalRes.classification === 'good'
              ? `${mv.san} (${evalText}) is playable, but this line continues with ${step.san}.`
              : `${mv.san} (${evalText}): ${cleanReason}. Repertoire move is ${step.san}.`;

          setWrongMessage(nextMsg);
          setMistakeReview({
            rollbackIndex,
            playedSan: mv.san,
            expectedMove,
            expectedSan: step.san,
            evalText,
            message: nextMsg,
            isCheckingEngine: false,
            refutationPv: afterCached.pv,
            refutationIndex: 0,
          });
        })();

        return true;
      }

      wrongCheckIdRef.current += 1;
      setAltMessage(null);
      setHintState(null);
      setWrongMessage(null);
      setMistakeReview(null);
      setLastFeedback('correct');
      const nextSnapshots: TrainerSnapshot[] = [
        ...snapshots,
        {
          fen: nextFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
          note: step.note,
        },
      ];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      playChessMoveSound(chess, mv, soundEnabledRef.current, false);

      const nextIdx = stepIndex + 1;
      if (nextIdx >= currentItem.line.steps.length) {
        const mistakeFlag = hadMistakeInAttempt;
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setLastFeedback('none');
          if (phase === 'guided' || phase === 'drill') {
            completeLine(currentItem, phase, mistakeFlag);
          }
        }, 280);
        return true;
      }

      const nextStep = currentItem.line.steps[nextIdx];
      if (nextStep.actor === 'opponent') {
        setIsAutoReplying(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          const replyChess = new Chess(nextFen);
          try {
            const replyMv = replyChess.move(parseUci(nextStep.uci));
            playChessMoveSound(replyChess, replyMv, soundEnabledRef.current, true);
            const updated: TrainerSnapshot[] = [
              ...nextSnapshots,
              {
                fen: replyChess.fen(),
                san: replyMv.san,
                from: replyMv.from,
                to: replyMv.to,
                promotion: (replyMv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
                note: nextStep.note,
              },
            ];
            setSnapshots(updated);
            setViewIndex(updated.length - 1);
            setLastFeedback('none');
            setIsAutoReplying(false);

            const afterReplyIdx = nextIdx + 1;
            if (afterReplyIdx >= currentItem.line.steps.length) {
              if (phase === 'guided' || phase === 'drill') {
                completeLine(currentItem, phase, hadMistakeInAttempt);
              }
            } else {
              setStepIndex(afterReplyIdx);
            }
          } catch {
            setIsAutoReplying(false);
            setLastFeedback('none');
          }
        }, 320);
        return true;
      }

      setStepIndex(nextIdx);
      scheduleTimer(() => {
        if (sessionRef.current === sessionId) {
          setLastFeedback('none');
        }
      }, 240);
      return true;
    },
    [
      completeLine,
      currentItem,
      evaluateFenOnce,
      hadMistakeInAttempt,
      isAutoReplying,
      isEngineReady,
      knownCourseFens,
      mistakeReview,
      phase,
      scheduleTimer,
      snapshots,
      stepIndex,
      viewIndex,
    ]
  );

  const isPostLineAnalysis =
    phase === 'line-passed' || phase === 'line-retry' || phase === 'session-done';

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!isPostLineAnalysis) return false;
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
    [isPostLineAnalysis, snapshots, viewIndex]
  );

  const handleHint = useCallback(() => {
    if (!currentItem || phase !== 'drill' || mistakeReview !== null || viewIndex !== snapshots.length - 1) {
      return;
    }
    const step = currentItem.line.steps[stepIndex];
    const activeSnap = snapshots[viewIndex];
    if (!step || !activeSnap || step.actor !== 'player') return;

    const { from, to } = parseUci(step.uci);
    setHadMistakeInAttempt(true);

    if (hintState && hintState.fen === activeSnap.fen) {
      if (hintState.stage === 1) {
        setHintState({ ...hintState, stage: 2 });
      }
      return;
    }

    setHintState({ fen: activeSnap.fen, from, to, stage: 1 });
  }, [currentItem, hintState, mistakeReview, phase, snapshots, stepIndex, viewIndex]);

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

      if (phase === 'course-ideas' && courseIntro) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setIdeaIndex((prev) => Math.max(0, prev - 1));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setIdeaIndex((prev) => Math.min(courseIntro.slides.length - 1, prev + 1));
        } else if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (ideaIndex < courseIntro.slides.length - 1) {
            setIdeaIndex((prev) => prev + 1);
          } else {
            handleFinishIntro();
          }
        }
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
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (phase === 'guided-done') {
          e.preventDefault();
          handleStartDrillFromGuided();
        } else if (phase === 'line-passed' || phase === 'line-retry') {
          e.preventDefault();
          handleAdvanceQueue();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    courseIntro,
    handleAdvanceQueue,
    handleFinishIntro,
    handleMistakeUndo,
    handleStartDrillFromGuided,
    ideaIndex,
    isAutoReplying,
    mistakeReview,
    phase,
    snapshots.length,
  ]);

  const activeIdeaSlide =
    phase === 'course-ideas' && courseIntro ? (courseIntro.slides[ideaIndex] ?? null) : null;

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const displayedFen = activeIdeaSlide
    ? (activeIdeaSlide.fen ?? courseIntro?.previewFen ?? new Chess().fen())
    : (activeSnap?.fen ?? new Chess().fen());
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
    if (phase === 'course-ideas') {
      return activeIdeaSlide?.shapes ?? [];
    }
    if (mistakeReview) {
      if (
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
    }
    if (!currentItem || phase !== 'guided') return [];
    if (!isAtLatest || lastFeedback === 'wrong') return [];
    const step = currentItem.line.steps[stepIndex];
    if (!step || step.actor !== 'player') return [];
    const arrow: BoardShape = {
      orig: step.uci.slice(0, 2),
      dest: step.uci.slice(2, 4),
      brush: 'green',
    };
    return [...(step.shapes ?? []), arrow];
  }, [
    activeIdeaSlide,
    currentItem,
    isAtLatest,
    lastFeedback,
    mistakeReview,
    phase,
    stepIndex,
  ]);

  const boardTheme =
    BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardDisabled =
    phase === 'course-ideas' ||
    isAutoReplying ||
    mistakeReview !== null ||
    (!isPostLineAnalysis && (!isAtLatest || (phase !== 'guided' && phase !== 'drill'))) ||
    (!isPostLineAnalysis && lastFeedback !== 'none');

  const lastMove =
    phase === 'course-ideas'
      ? (activeIdeaSlide?.lastMove ?? (activeIdeaSlide?.fen ? null : (courseIntro?.previewLastMove ?? null)))
      : activeSnap && activeSnap.from && activeSnap.to
        ? { from: activeSnap.from, to: activeSnap.to }
        : null;

  const lastMoveClassification: MoveClassification | null =
    phase === 'course-ideas'
      ? null
      : mistakeReview
        ? mistakeReview.isCheckingEngine || mistakeReview.refutationIndex > 0
          ? null
          : 'blunder'
        : isAtLatest && lastFeedback === 'wrong'
          ? 'blunder'
          : isAtLatest && (lastFeedback === 'correct' || phase === 'line-passed')
            ? 'best'
            : null;

  const currentStep = currentItem?.line.steps[stepIndex] ?? null;
  const currentCheckpoint = currentItem?.line.checkpoint ?? null;
  const selectedCheckpointOption =
    currentCheckpoint && checkpointSelected !== null
      ? currentCheckpoint.options[checkpointSelected] ?? null
      : null;
  const lastNote = activeSnap?.note ?? currentStep?.note ?? null;

  const opponentMoveNote =
    activeSnap?.san && activeSnap?.note
      ? `${activeSnap.san}: ${activeSnap.note}`
      : null;

  const guidedPlayerNote =
    currentStep?.note ??
    (currentStep && currentStep.actor === 'player'
      ? `Follow the arrow: play ${currentStep.san}.`
      : 'Watch opponent move…');

  const hasNextRefutationMove = Boolean(
    mistakeReview &&
      !mistakeReview.isCheckingEngine &&
      mistakeReview.refutationIndex < mistakeReview.refutationPv.length
  );

  const phaseBannerText =
    phase === 'course-ideas' && activeIdeaSlide
      ? activeIdeaSlide.text
      : phase === 'session-done'
        ? `Session complete! You mastered ${completedLines} ${completedLines === 1 ? 'line' : 'lines'}.`
        : phase === 'line-passed'
          ? lastNote
            ? `Line completed cleanly! ${lastNote}`
            : 'Line completed cleanly from memory!'
          : phase === 'line-retry'
            ? 'Mistake made - this line has been queued again so you pass it cleanly.'
            : phase === 'guided-done'
              ? lastNote
                ? `Guided walkthrough complete! ${lastNote}`
                : 'Guided walkthrough complete! Ready to test from memory?'
              : mistakeReview
                ? mistakeReview.message
                : altMessage
                  ? altMessage
                  : wrongMessage
                    ? wrongMessage
                    : phase === 'guided'
                      ? opponentMoveNote
                        ? `${opponentMoveNote} - Next: ${guidedPlayerNote}`
                        : guidedPlayerNote
                      : isAutoReplying
                        ? 'Opponent is playing…'
                        : opponentMoveNote
                          ? opponentMoveNote
                          : currentItem
                            ? `Play the ${currentItem.side === 'w' ? 'White' : 'Black'} move from memory.`
                            : '';

  const totalUniqueCount = items.length;
  const lineNumberLabel = Math.min(queueIndex + 1, queue.length);

  const isLastIntroSlide = Boolean(
    courseIntro && ideaIndex >= courseIntro.slides.length - 1
  );

  const headerSubtitle =
    phase === 'course-ideas'
      ? 'Opening overview & core moves'
      : phase === 'drill'
        ? `Find the repertoire move${
            currentItem?.line.frequencyPct !== undefined
              ? ` · ${currentItem.line.frequencyPct}% games`
              : ''
          }`
        : currentItem
          ? `${currentItem.line.title}${
              currentItem.line.frequencyPct !== undefined
                ? ` · ${currentItem.line.frequencyPct}%`
                : ''
            }`
          : sessionTitle;

  return (
    <div className={`lm-game ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
      <div className="lm-game-main">
        <div className="lm-player">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              {phase === 'course-ideas' || phase === 'guided' || phase === 'guided-done' ? (
                <BookOpen className="h-4 w-4 text-[var(--green)]" />
              ) : (
                <GraduationCap className="h-4 w-4 text-[var(--text-muted)]" />
              )}
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">
                  {phase === 'course-ideas' && courseIntro
                    ? courseIntro.courseTitle
                    : currentItem
                      ? currentItem.courseTitle
                      : sessionTitle}
                </span>
                {!(phase === 'course-ideas' && queue.length === 0) && (
                  <span className="lm-rating">
                    {phase === 'course-ideas' && courseIntro
                      ? `${ideaIndex + 1}/${courseIntro.slides.length}`
                      : `${lineNumberLabel}/${queue.length}`}
                  </span>
                )}
                {phase === 'course-ideas' && courseIntro && queue.length === 0 && (
                  <span className="lm-rating">
                    {ideaIndex + 1}/{courseIntro.slides.length}
                  </span>
                )}
              </div>
              <div className="lm-player-sub">{headerSubtitle}</div>
            </div>
          </div>

          <div className="lm-player-right">
            <span className="lm-learn-focus-pill lm-desktop-only">
              {phase === 'course-ideas'
                ? 'Overview'
                : phase === 'guided' || phase === 'guided-done'
                  ? 'Guided'
                  : 'Memory drill'}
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
            (mistakeReview && !mistakeReview.isCheckingEngine) || wrongMessage || phase === 'line-retry'
              ? 'lm-learn-mobile-prompt--error'
              : phase === 'line-passed' || phase === 'session-done' || phase === 'guided-done'
                ? 'lm-learn-mobile-prompt--success'
                : ''
          }`.trim()}
        >
          <div className="lm-learn-mobile-prompt-text">{phaseBannerText}</div>

          <div className="lm-learn-mobile-prompt-actions">
            {phase === 'course-ideas' && (
              <button
                type="button"
                onClick={handleFinishIntro}
                className="lm-mobile-live-btn"
              >
                {isLastIntroSlide ? (queue.length > 0 ? 'Start' : 'Done') : 'Skip'}
              </button>
            )}
            {mistakeReview && !mistakeReview.isCheckingEngine && (
              <>
                <button
                  type="button"
                  onClick={handleMistakeUndo}
                  className="lm-mobile-live-btn"
                  title="Undo and try again"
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
            {phase === 'guided-done' && (
              <button
                type="button"
                onClick={handleStartDrillFromGuided}
                className="lm-mobile-live-btn"
              >
                Test
              </button>
            )}
            {(phase === 'line-passed' || phase === 'line-retry') && (
              <button
                type="button"
                onClick={handleAdvanceQueue}
                className="lm-mobile-live-btn"
              >
                Next
              </button>
            )}
            {phase === 'session-done' && (
              <button type="button" onClick={onExit} className="lm-mobile-live-btn">
                Done
              </button>
            )}
            {phase === 'drill' && !mistakeReview && !isAtLatest && (
              <button
                type="button"
                onClick={() => setViewIndex(snapshots.length - 1)}
                className="lm-mobile-live-btn"
              >
                Active
              </button>
            )}
            {onPlayVsBot && viewIndex > 0 && (phase === 'line-passed' || phase === 'guided-done' || phase === 'session-done') && (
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

        {phase !== 'course-ideas' && snapshots.length > 1 && (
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

        {phase === 'guided-done' && currentCheckpoint && (
          <div className="lm-panel lm-learn-mobile-checkpoint">
            <div className="lm-learn-checkpoint-opts">
              {currentCheckpoint.options.map((opt, idx) => {
                const selected = checkpointSelected === idx;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setCheckpointSelected(idx);
                      playSound(opt.correct ? 'move' : 'wrong', soundEnabledRef.current);
                    }}
                    className={`lm-learn-checkpoint-opt ${
                      selected
                        ? opt.correct
                          ? 'lm-learn-checkpoint-opt--correct'
                          : 'lm-learn-checkpoint-opt--wrong'
                        : ''
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {selectedCheckpointOption && (
              <div
                className={`lm-puzzle-banner ${
                  selectedCheckpointOption.correct
                    ? 'lm-puzzle-banner--success'
                    : 'lm-puzzle-banner--error'
                }`}
              >
                {selectedCheckpointOption.correct ? (
                  <Check className="h-4 w-4 shrink-0" />
                ) : (
                  <X className="h-4 w-4 shrink-0" />
                )}
                <span>{selectedCheckpointOption.feedback}</span>
              </div>
            )}
          </div>
        )}

        <div className="lm-board-row">
          {showEval && settings.showEvalBar && (
            <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
          )}

          <div className="lm-board-holder">
            <ChessBoardPanel
              fen={displayedFen}
              playerColor={(phase === 'course-ideas' ? courseIntro?.side : currentItem?.side) ?? 'w'}
              boardOrientation={boardOrientation}
              disabled={boardDisabled}
              lastMove={lastMove}
              lastMoveClassification={lastMoveClassification}
              hint={phase === 'drill' && !mistakeReview ? hintState : null}
              boardShapes={boardShapes}
              onMove={isPostLineAnalysis ? handleAnalysisMove : handleTrainerMove}
              boardTheme={boardTheme}
              premovesEnabled={false}
              analysisMode={isPostLineAnalysis}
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
            {phase === 'course-ideas' && courseIntro ? (
              <>
                <button
                  type="button"
                  onClick={() => setIdeaIndex((prev) => Math.max(0, prev - 1))}
                  disabled={ideaIndex <= 0}
                  className="lm-btn lm-btn-sm"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                {isLastIntroSlide ? (
                  <button
                    type="button"
                    onClick={handleFinishIntro}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    {queue.length > 0 ? (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>{queue.length > 0 ? 'Start' : 'Done'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setIdeaIndex((prev) => Math.min(courseIntro.slides.length - 1, prev + 1))
                    }
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleFinishIntro}
                  className="lm-btn lm-btn-sm"
                >
                  <span>Skip</span>
                </button>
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
              </>
            ) : (
              <>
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
                ) : phase === 'guided-done' ? (
                  <button
                    type="button"
                    onClick={handleStartDrillFromGuided}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Test</span>
                  </button>
                ) : phase === 'line-passed' || phase === 'line-retry' ? (
                  <button
                    type="button"
                    onClick={handleAdvanceQueue}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>{queueIndex + 1 >= queue.length ? 'Finish' : 'Next'}</span>
                  </button>
                ) : phase === 'session-done' ? (
                  <button
                    type="button"
                    onClick={onExit}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Done</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={phase !== 'drill' || !isAtLatest || isAutoReplying}
                    className="lm-btn lm-btn-sm"
                    title="Show piece or move arrow"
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
                    title="Show repertoire move"
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>Show</span>
                  </button>
                ) : phase === 'drill' ? (
                  <button
                    type="button"
                    onClick={handleSwitchToGuided}
                    disabled={isAutoReplying}
                    className="lm-btn lm-btn-sm"
                    title="Show guided arrows again"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Arrows</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => currentItem && startLineRun(currentItem, 'drill')}
                    disabled={!currentItem || isAutoReplying}
                    className="lm-btn lm-btn-sm"
                    title="Retry line from memory"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Retry</span>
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
                  title="Exit trainer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Exit</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <aside className="lm-game-side">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>
              {phase === 'course-ideas'
                ? 'Opening overview'
                : phase === 'guided' || phase === 'guided-done'
                  ? 'Guided learning'
                  : phase === 'session-done'
                    ? 'Session complete'
                    : 'Memory drill'}
            </span>
            <span className="lm-rating normal-case tracking-normal">
              {phase === 'course-ideas' && courseIntro
                ? `${ideaIndex + 1} / ${courseIntro.slides.length}`
                : `${completedLines} / ${totalUniqueCount} cleared`}
            </span>
          </div>

          <div className="lm-panel-body lm-learn-card-body">
            {phase === 'course-ideas' && courseIntro && (
              <>
                <div className="lm-progress">
                  <div
                    className="lm-progress-bar"
                    style={{
                      width: `${Math.round(((ideaIndex + 1) / Math.max(1, courseIntro.slides.length)) * 100)}%`,
                    }}
                  />
                </div>

                <p className="lm-learn-text">{activeIdeaSlide?.text}</p>

                <div className="lm-win-row">
                  <button
                    type="button"
                    onClick={() => setIdeaIndex((prev) => Math.max(0, prev - 1))}
                    disabled={ideaIndex <= 0}
                    className="lm-btn lm-btn-sm"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Prev</span>
                  </button>

                  {isLastIntroSlide ? (
                    <button
                      type="button"
                      onClick={handleFinishIntro}
                      className="lm-btn lm-btn-primary lm-btn-sm"
                    >
                      {queue.length > 0 ? (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>{queue.length > 0 ? 'Start' : 'Done'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setIdeaIndex((prev) => Math.min(courseIntro.slides.length - 1, prev + 1))
                      }
                      className="lm-btn lm-btn-primary lm-btn-sm"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={handleFinishIntro}
                    className="lm-btn lm-btn-ghost lm-btn-sm lm-btn-block"
                  >
                    <span>Skip intro</span>
                  </button>
                )}
              </>
            )}

            {phase !== 'course-ideas' && currentItem && (
              <div className="lm-learn-progress-wrap">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="lm-muted">
                    {phase === 'drill' ? 'Line hidden during drill' : currentItem.line.title}
                  </span>
                  <span className="lm-mono">
                    {Math.min(stepIndex, currentItem.line.steps.length)} /{' '}
                    {currentItem.line.steps.length}
                  </span>
                </div>
                <div className="lm-progress">
                  <div
                    className="lm-progress-bar"
                    style={{
                      width: `${Math.round(
                        (Math.min(
                          isPostLineAnalysis || phase === 'guided-done'
                            ? currentItem.line.steps.length
                            : stepIndex,
                          currentItem.line.steps.length
                        ) /
                          Math.max(1, currentItem.line.steps.length)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {phase === 'guided' && (
              <>
                {currentItem?.line.idea && (
                  <div className="lm-puzzle-banner">
                    <span>{currentItem.line.idea}</span>
                  </div>
                )}

                {opponentMoveNote && (
                  <div className="lm-puzzle-banner">
                    <span>
                      <strong>Opponent</strong> · {opponentMoveNote}
                    </span>
                  </div>
                )}

                {mistakeReview ? (
                  <>
                    <div className="lm-puzzle-banner lm-puzzle-banner--error">
                      <X className="h-4 w-4 shrink-0" />
                      <span>{mistakeReview.message}</span>
                    </div>
                    <div className="lm-learn-coach-actions">
                      <button
                        type="button"
                        onClick={handleMistakeUndo}
                        className="lm-btn lm-btn-primary lm-btn-block"
                      >
                        <Undo2 className="h-4 w-4" />
                        <span>Try again</span>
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
                  </>
                ) : (
                  <>
                    <p className="lm-learn-text">{guidedPlayerNote}</p>
                    {wrongMessage && (
                      <div className="lm-puzzle-banner lm-puzzle-banner--error">
                        <X className="h-4 w-4 shrink-0" />
                        <span>{wrongMessage}</span>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {phase === 'guided-done' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Guided walkthrough finished!</span>
                </div>
                {lastNote && <p className="lm-learn-text">{lastNote}</p>}
                {currentCheckpoint && (
                  <div className="lm-learn-coach-actions">
                    <p className="lm-learn-text font-medium">{currentCheckpoint.question}</p>
                    <div className="lm-learn-checkpoint-opts">
                      {currentCheckpoint.options.map((opt, idx) => {
                        const selected = checkpointSelected === idx;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => {
                              setCheckpointSelected(idx);
                              playSound(opt.correct ? 'move' : 'wrong', soundEnabledRef.current);
                            }}
                            className={`lm-learn-checkpoint-opt ${
                              selected
                                ? opt.correct
                                  ? 'lm-learn-checkpoint-opt--correct'
                                  : 'lm-learn-checkpoint-opt--wrong'
                                : ''
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    {selectedCheckpointOption && (
                      <div
                        className={`lm-puzzle-banner ${
                          selectedCheckpointOption.correct
                            ? 'lm-puzzle-banner--success'
                            : 'lm-puzzle-banner--error'
                        }`}
                      >
                        {selectedCheckpointOption.correct ? (
                          <Check className="h-4 w-4 shrink-0" />
                        ) : (
                          <X className="h-4 w-4 shrink-0" />
                        )}
                        <span>{selectedCheckpointOption.feedback}</span>
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleStartDrillFromGuided}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Test from memory</span>
                </button>
              </>
            )}

            {phase === 'drill' && (
              <>
                {mistakeReview ? (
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
                    {altMessage ? (
                      <div className="lm-puzzle-banner">
                        <span>{altMessage}</span>
                      </div>
                    ) : wrongMessage ? (
                      <div className="lm-puzzle-banner lm-puzzle-banner--error">
                        <X className="h-4 w-4 shrink-0" />
                        <span>{wrongMessage}</span>
                      </div>
                    ) : (
                      <div className="lm-puzzle-banner">
                        <span
                          className="lm-puzzle-turn-swatch"
                          style={{
                            backgroundColor: currentItem?.side === 'w' ? '#ffffff' : '#1f1f1f',
                          }}
                        />
                        <span>
                          {hadMistakeInAttempt
                            ? 'Mistake recorded - finish this line, then repeat cleanly.'
                            : opponentMoveNote
                              ? opponentMoveNote
                              : `Play ${currentItem?.side === 'w' ? 'White' : 'Black'}'s move from memory.`}
                        </span>
                      </div>
                    )}

                    {!isAtLatest && (
                      <button
                        type="button"
                        onClick={() => setViewIndex(snapshots.length - 1)}
                        className="lm-btn lm-btn-sm lm-btn-block"
                      >
                        Return to active move
                      </button>
                    )}

                    <div className="lm-win-row">
                      <button
                        type="button"
                        onClick={handleHint}
                        disabled={!isAtLatest || isAutoReplying}
                        className="lm-btn lm-btn-sm"
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        <span>{hintState?.stage === 1 ? 'Show arrow' : 'Hint'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSwitchToGuided}
                        disabled={isAutoReplying}
                        className="lm-btn lm-btn-sm"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Show arrows</span>
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {phase === 'line-passed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Clean pass! Scheduled for spaced repetition.</span>
                </div>
                {currentItem?.line.idea && (
                  <p className="lm-learn-text">{currentItem.line.idea}</p>
                )}
                {lastNote && <p className="lm-learn-text">{lastNote}</p>}
                <div className="lm-puzzle-post-actions">
                  <button
                    type="button"
                    onClick={handleAdvanceQueue}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>{queueIndex + 1 >= queue.length ? 'Finish session' : 'Next line'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      removeRetryDuplicate();
                      if (currentItem) startLineRun(currentItem, 'drill');
                    }}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Drill again</span>
                  </button>
                </div>
              </>
            )}

            {phase === 'line-retry' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>
                    You made a mistake in this line. It's queued again until you solve it cleanly!
                  </span>
                </div>
                {currentItem?.line.idea && (
                  <p className="lm-learn-text">{currentItem.line.idea}</p>
                )}
                <div className="lm-puzzle-post-actions">
                  <button
                    type="button"
                    onClick={handleAdvanceQueue}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>Continue</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      removeRetryDuplicate();
                      if (currentItem) startLineRun(currentItem, 'drill');
                    }}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Retry immediately</span>
                  </button>
                </div>
              </>
            )}

            {phase === 'session-done' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>
                    All {completedLines} {completedLines === 1 ? 'line' : 'lines'} mastered!
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onExit}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to repertoire</span>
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

            {phase !== 'course-ideas' && onPlayVsBot && viewIndex > 0 && (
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

        {phase !== 'course-ideas' && (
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
        )}
      </aside>
    </div>
  );
}
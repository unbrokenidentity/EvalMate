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
  Loader2,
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
import { playChessMoveSound, playSanMoveSound, playSound } from '../utils/sound';
import { safeChess } from '../utils/safeChess';
import { evaluateMove } from '../utils/moveEvaluation';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { ChessCommentText } from './ChessCommentText';
import { useI18n } from '../i18n/locales';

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
    side: OpeningSide,
    startFen?: string
  ) => void;
  knownCourseFens?: Set<string>;
  sessionScope?: 'full' | 'main' | 'subset';
  courseLinesTotal?: number;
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
        promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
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
  sessionScope = 'subset',
  courseLinesTotal,
}: OpeningTrainerProps) {
  const { t } = useI18n();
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

  const [wrongMessage, setWrongMessage] = useState<string | null>(null);
  const [altMessage, setAltMessage] = useState<string | null>(null);
  const [mistakeReview, setMistakeReview] = useState<TrainerMistakeReview | null>(null);
  const [checkpointSelected, setCheckpointSelected] = useState<number | null>(null);
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [hadMistakeInAttempt, setHadMistakeInAttempt] = useState(false);
  const [isAutoReplying, setIsAutoReplying] = useState(false);
  const [showEval, setShowEval] = useState(false);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [commentHighlight, setCommentHighlight] = useState<BoardShape[]>([]);

  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const failedLineKeysRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(settings.soundEnabled);
  const wrongCheckIdRef = useRef(0);

  const mobileMovesScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMobileMoveRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = mobileMovesScrollRef.current;
    const active = activeMobileMoveRef.current;
    if (!container || !active) return;

    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [viewIndex, snapshots.length, phase]);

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
      .map((s) => ({ from: s.from, to: s.to, promotion: s.promotion }));
    onPlayVsBot(moves, currentItem.side, snapshots[0]?.fen);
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
      setIsRollingBack(false);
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
      setIsRollingBack(false);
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
              {
                fen: chess.fen(),
                san: mv.san,
                from: mv.from,
                to: mv.to,
                promotion: (mv.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
                note: firstStep.note,
              },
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

  const handleTrainerMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!currentItem) return false;
      if (phase === 'course-ideas' || mistakeReview !== null) return false;
      if (isAutoReplying || isRollingBack || viewIndex !== snapshots.length - 1) return false;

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
        setAltMessage(t('{move} is also playable, but this line continues with {expected}.', { move: mv.san, expected: step.san }));
        const rollbackLen = snapshots.length;
        setIsRollingBack(true);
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

      if (!isExactMatch && !step.mistakeNotes?.[playedUci] && phase === 'drill' && knownCourseFens?.has(normalizeFenKey(nextFen))) {
        wrongCheckIdRef.current += 1;
        setWrongMessage(null);
        setAltMessage(t('{move} transposes into another branch of this opening, though this card drills {expected}.', { move: mv.san, expected: step.san }));
        const rollbackLen = snapshots.length;
        setIsRollingBack(true);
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
          setWrongMessage(t('Follow the green arrow: play {move}.', { move: step.san }));
          const rollbackLen = snapshots.length;
          setIsRollingBack(true);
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
            setIsRollingBack(false);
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
          setWrongMessage(t('Not {move} - the line move is {expected}.', { move: mv.san, expected: step.san }));
          playSound('wrong', soundEnabledRef.current);
          setMistakeReview({
            rollbackIndex,
            playedSan: mv.san,
            expectedMove,
            expectedSan: step.san,
            evalText: '',
            message: t('Not {move} - the repertoire move is {expected}.', { move: mv.san, expected: step.san }),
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
            setLastFeedback('wrong');
            setHadMistakeInAttempt(true);
            setWrongMessage(t('Not {move} - the line move is {expected}.', { move: mv.san, expected: step.san }));
            playSound('wrong', soundEnabledRef.current);
            setMistakeReview({
              rollbackIndex,
              playedSan: mv.san,
              expectedMove,
              expectedSan: step.san,
              evalText: '',
              message: t('Not {move} - the repertoire move is {expected}.', { move: mv.san, expected: step.san }),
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
              t('Strong move ({eval}), though this line plays {expected}.', { eval: evalText, expected: step.san })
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
              ? t('{move} ({eval}) is playable, but this line continues with {expected}.', { move: mv.san, eval: evalText, expected: step.san })
              : t('{move} ({eval}): {reason}. Repertoire move is {expected}.', { move: mv.san, eval: evalText, reason: cleanReason, expected: step.san });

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
    if (
      !currentItem ||
      phase !== 'drill' ||
      mistakeReview !== null ||
      isAutoReplying ||
      isRollingBack ||
      viewIndex !== snapshots.length - 1
    ) {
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
  }, [currentItem, hintState, isAutoReplying, isRollingBack, mistakeReview, phase, snapshots, stepIndex, viewIndex]);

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
        goToViewIndex(viewIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToViewIndex(viewIndex + 1);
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
    goToViewIndex,
    handleAdvanceQueue,
    handleFinishIntro,
    handleMistakeUndo,
    handleStartDrillFromGuided,
    ideaIndex,
    isAutoReplying,
    isRollingBack,
    mistakeReview,
    phase,
    snapshots.length,
    viewIndex,
  ]);

  const activeIdeaSlide =
    phase === 'course-ideas' && courseIntro ? (courseIntro.slides[ideaIndex] ?? null) : null;

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const displayedFen = activeIdeaSlide
    ? (activeIdeaSlide.fen ?? courseIntro?.previewFen ?? new Chess().fen())
    : (activeSnap?.fen ?? new Chess().fen());
  const displayedChess = useMemo(() => safeChess(displayedFen), [displayedFen]);

  useEffect(() => {
    setCommentHighlight([]);
  }, [displayedFen, phase, stepIndex, ideaIndex, queueIndex]);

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
    const baseShapes: BoardShape[] = [];
    if (phase === 'course-ideas') {
      baseShapes.push(...(activeIdeaSlide?.shapes ?? []));
    } else if (mistakeReview) {
      if (
        !mistakeReview.isCheckingEngine &&
        mistakeReview.refutationIndex < mistakeReview.refutationPv.length &&
        isAtLatest
      ) {
        const refUci = mistakeReview.refutationPv[mistakeReview.refutationIndex];
        if (refUci && refUci.length >= 4) {
          baseShapes.push({ orig: refUci.slice(0, 2), dest: refUci.slice(2, 4), brush: 'red' });
        }
      }
    } else if (currentItem && phase === 'guided') {
      if (isAtLatest && lastFeedback !== 'wrong') {
        const step = currentItem.line.steps[stepIndex];
        if (step && step.actor === 'player') {
          const arrow: BoardShape = {
            orig: step.uci.slice(0, 2),
            dest: step.uci.slice(2, 4),
            brush: 'green',
          };
          baseShapes.push(...(step.shapes ?? []), arrow);
        }
      }
    }
    // Merge comment highlights (from ChessCommentText hover/tap)
    return [...baseShapes, ...commentHighlight];
  }, [
    activeIdeaSlide,
    currentItem,
    isAtLatest,
    lastFeedback,
    mistakeReview,
    phase,
    stepIndex,
    commentHighlight,
  ]);

  const boardTheme =
    BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardDisabled =
    phase === 'course-ideas' ||
    isAutoReplying ||
    isRollingBack ||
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
  const setupCount = currentItem?.line.setupMoves?.length ?? 0;

  const prevStepNote =
    activeSnap?.san && activeSnap?.note
      ? { san: activeSnap.san, note: t(activeSnap.note) }
      : null;

  const guidedPlayerNote = currentStep?.note
    ? t(currentStep.note)
    : currentStep && currentStep.actor === 'player'
      ? t('Follow the arrow: play {move}.', { move: currentStep.san })
      : t('Watch opponent move…');

  const hasNextRefutationMove = Boolean(
    mistakeReview &&
      !mistakeReview.isCheckingEngine &&
      mistakeReview.refutationIndex < mistakeReview.refutationPv.length
  );

  const progressPct =
    phase === 'course-ideas' && courseIntro
      ? Math.round(((ideaIndex + 1) / Math.max(1, courseIntro.slides.length)) * 100)
      : currentItem
        ? Math.round(
            (Math.min(
              isPostLineAnalysis || phase === 'guided-done'
                ? currentItem.line.steps.length
                : stepIndex,
              currentItem.line.steps.length
            ) /
              Math.max(1, currentItem.line.steps.length)) *
              100
          )
        : 0;

  const lineNumberLabel = Math.min(queueIndex + 1, queue.length);

  const isLastIntroSlide = Boolean(
    courseIntro && ideaIndex >= courseIntro.slides.length - 1
  );

  const headerSubtitle =
    phase === 'course-ideas'
      ? t('Opening overview & core moves')
      : phase === 'drill'
        ? t('Find the repertoire move')
        : currentItem
          ? t(currentItem.line.title)
          : sessionTitle;

  return (
    <div
      className={`lm-game lm-game--opening lm-game--sheet ${
        showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'
      }`.trim()}
    >
      <div className="lm-game-main">
        <BoardTopBar
          className="lm-mobile-only"
          title={
            phase === 'course-ideas' && courseIntro
              ? t(courseIntro.courseTitle)
              : currentItem
                ? t(currentItem.courseTitle)
                : sessionTitle
          }
          subtitle={headerSubtitle}
          badge={
            <span className="lm-rating">
              {phase === 'course-ideas' && courseIntro
                ? `${ideaIndex + 1}/${courseIntro.slides.length}`
                : `${lineNumberLabel}/${queue.length}`}
            </span>
          }
          onBack={onExit}
          right={
            <>
              <span className="lm-learn-focus-pill">
                {phase === 'course-ideas'
                  ? t('Overview')
                  : phase === 'guided' || phase === 'guided-done'
                    ? t('Guided')
                    : t('Memory drill')}
              </span>
              <button
                type="button"
                onClick={() => setShowEval((prev) => !prev)}
                className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
                title={t('Toggle eval bar')}
                aria-label={t('Toggle eval bar')}
              >
                <Cpu className="h-4 w-4" />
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
                <ArrowUpDown className="h-4 w-4" />
              </button>
            </>
          }
        />
        <div className="lm-player lm-desktop-only">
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
                    ? t(courseIntro.courseTitle)
                    : currentItem
                      ? t(currentItem.courseTitle)
                      : sessionTitle}
                </span>
                <span className="lm-rating">
                  {phase === 'course-ideas' && courseIntro
                    ? `${ideaIndex + 1}/${courseIntro.slides.length}`
                    : `${lineNumberLabel}/${queue.length}`}
                </span>
              </div>
              <div className="lm-player-sub">{headerSubtitle}</div>
            </div>
          </div>

          <div className="lm-player-right">
            <span className="lm-learn-focus-pill">
              {phase === 'course-ideas'
                ? t('Overview')
                : phase === 'guided' || phase === 'guided-done'
                  ? t('Guided')
                  : t('Memory drill')}
            </span>
            <button
              type="button"
              onClick={() => setShowEval((prev) => !prev)}
              className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
              title={t('Toggle eval bar')}
              aria-label={t('Toggle eval bar')}
            >
              <Cpu className="h-4 w-4" />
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
              <ArrowUpDown className="h-4 w-4" />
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
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="lm-panel lm-learn-mobile-moves" aria-label={t('Opening moves')}>
            <div ref={mobileMovesScrollRef} className="lm-mobile-moves-scroll">
              {snapshots.length <= 1 ? (
                <span className="lm-mobile-moves-empty">
                  {phase === 'course-ideas' ? t('Opening overview') : t('Make your move')}
                </span>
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
              {phase === 'drill' && !mistakeReview && !isAtLatest && (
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
      </div>

      <section
        className={`lm-panel lm-opening-mobile-coach ${
            (mistakeReview && !mistakeReview.isCheckingEngine) || wrongMessage || phase === 'line-retry'
              ? 'lm-opening-mobile-coach--error'
              : phase === 'line-passed' || phase === 'session-done' || phase === 'guided-done'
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
                  backgroundColor:
                    (phase === 'course-ideas' ? courseIntro?.side : currentItem?.side) === 'w'
                      ? '#ffffff'
                      : '#1f1f1f',
                }}
              />
              <span>
                {phase === 'course-ideas'
                  ? t('Opening overview')
                  : phase === 'guided'
                    ? t('Guided learning')
                    : phase === 'guided-done'
                      ? t('Guided walkthrough finished!')
                      : phase === 'drill'
                        ? isAutoReplying
                          ? t('Opponent is playing…')
                          : t('Your move')
                        : phase === 'line-passed'
                          ? t('Completed!')
                          : phase === 'line-retry'
                            ? t('Retry')
                            : t('Session complete')}
              </span>
            </div>

            {phase !== 'course-ideas' && (
              <div className="lm-opening-coach-tools">
                {phase === 'drill' && !mistakeReview && (
                  <>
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
                    <button
                      type="button"
                      onClick={handleSwitchToGuided}
                      disabled={isAutoReplying || isRollingBack}
                      className="lm-icon-btn"
                      title={t('Show guided arrows again')}
                      aria-label={t('Show guided arrows again')}
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </>
                )}

                {phase === 'guided' && !mistakeReview && (
                  <>
                    <button
                      type="button"
                      onClick={() => currentItem && startLineRun(currentItem, 'guided')}
                      disabled={!currentItem || isAutoReplying || isRollingBack}
                      className="lm-icon-btn"
                      title={t('Restart')}
                      aria-label={t('Restart')}
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleStartDrillFromGuided}
                      disabled={!currentItem || isAutoReplying || isRollingBack}
                      className="lm-icon-btn"
                      title={t('Test from memory')}
                      aria-label={t('Test from memory')}
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  </>
                )}

                {(phase === 'line-passed' || phase === 'line-retry') && (
                  <button
                    type="button"
                    onClick={() => {
                      removeRetryDuplicate();
                      if (currentItem) startLineRun(currentItem, 'drill');
                    }}
                    disabled={!currentItem || isAutoReplying || isRollingBack}
                    className="lm-icon-btn"
                    title={t('Retry line from memory')}
                    aria-label={t('Retry line from memory')}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lm-opening-coach-body">
            {phase === 'course-ideas' && activeIdeaSlide && courseIntro && (
              <>
                <ChessCommentText
                  text={t(activeIdeaSlide.text)}
                  fen={displayedFen}
                  onHighlight={setCommentHighlight}
                  onClearHighlight={() => setCommentHighlight([])}
                  figurineNotation={settings.figurineNotation}
                  turnColor={courseIntro.side}
                  instanceId="course-ideas"
                />
              </>
            )}

            {phase === 'guided' && (
              <>
                {mistakeReview ? (
                  <>
                    <div className="lm-puzzle-banner lm-puzzle-banner--error">
                      <X className="h-4 w-4 shrink-0" />
                      <span>{mistakeReview.message}</span>
                    </div>
                  </>
                ) : (
                  <>
                    {wrongMessage && (
                      <div className="lm-puzzle-banner lm-puzzle-banner--error">
                        <X className="h-4 w-4 shrink-0" />
                        <span>{wrongMessage}</span>
                      </div>
                    )}
                    {altMessage && (
                      <div className="lm-puzzle-banner">
                        <span>{altMessage}</span>
                      </div>
                    )}
                    <ChessCommentText
                      text={guidedPlayerNote}
                      fen={displayedFen}
                      onHighlight={setCommentHighlight}
                      onClearHighlight={() => setCommentHighlight([])}
                      figurineNotation={settings.figurineNotation}
                      turnColor={currentItem?.side ?? 'w'}
                      instanceId="guided-player"
                    />

                    {prevStepNote && (
                      <ChessCommentText
                        text={prevStepNote.note}
                        fen={displayedFen}
                        onHighlight={setCommentHighlight}
                        onClearHighlight={() => setCommentHighlight([])}
                        figurineNotation={settings.figurineNotation}
                        turnColor={currentItem?.side ?? 'w'}
                        instanceId="guided-prev"
                        className="lm-opening-coach-prev"
                      />
                    )}

                    {currentItem?.line.idea && viewIndex <= setupCount + 1 && (
                      <ChessCommentText
                        text={t('Line idea: {idea}', { idea: t(currentItem.line.idea) })}
                        fen={displayedFen}
                        onHighlight={setCommentHighlight}
                        onClearHighlight={() => setCommentHighlight([])}
                        figurineNotation={settings.figurineNotation}
                        turnColor={currentItem?.side ?? 'w'}
                        instanceId="guided-idea"
                        className="lm-opening-coach-idea"
                      />
                    )}
                  </>
                )}
              </>
            )}

            {phase === 'guided-done' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{t('Guided walkthrough finished!')}</span>
                </div>
                {lastNote && (
                  <ChessCommentText
                    text={t(lastNote)}
                    fen={displayedFen}
                    onHighlight={setCommentHighlight}
                    onClearHighlight={() => setCommentHighlight([])}
                    figurineNotation={settings.figurineNotation}
                    turnColor={currentItem?.side ?? 'w'}
                    instanceId="guided-done-last"
                  />
                )}
                {currentCheckpoint && (
                  <div className="lm-learn-coach-actions">
                    <ChessCommentText
                      text={t(currentCheckpoint.question)}
                      fen={displayedFen}
                      onHighlight={setCommentHighlight}
                      onClearHighlight={() => setCommentHighlight([])}
                      figurineNotation={settings.figurineNotation}
                      turnColor={currentItem?.side ?? 'w'}
                      instanceId="guided-done-checkpoint-q"
                      className="lm-learn-text font-medium"
                    />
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
                            <ChessCommentText
                              text={t(opt.label)}
                              fen={displayedFen}
                              onHighlight={setCommentHighlight}
                              onClearHighlight={() => setCommentHighlight([])}
                              figurineNotation={settings.figurineNotation}
                              turnColor={currentItem?.side ?? 'w'}
                              instanceId={`guided-done-checkpoint-opt-${idx}`}
                            />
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
                        <ChessCommentText
                          text={t(selectedCheckpointOption.feedback)}
                          fen={displayedFen}
                          onHighlight={setCommentHighlight}
                          onClearHighlight={() => setCommentHighlight([])}
                          figurineNotation={settings.figurineNotation}
                          turnColor={currentItem?.side ?? 'w'}
                          instanceId="guided-done-checkpoint-feedback"
                        />
                      </div>
                    )}
                  </div>
                )}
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
                    <ChessCommentText
                      text={
                        isAutoReplying
                          ? t('Opponent is playing…')
                          : hadMistakeInAttempt
                          ? t('Mistake recorded - finish this line, then repeat cleanly.')
                          : t('Play the {side} move from memory.', {
                              side: currentItem?.side === 'w' ? t('White') : t('Black'),
                            })
                      }
                      fen={displayedFen}
                      onHighlight={setCommentHighlight}
                      onClearHighlight={() => setCommentHighlight([])}
                      figurineNotation={settings.figurineNotation}
                      turnColor={currentItem?.side ?? 'w'}
                      instanceId="drill-prompt"
                    />

                    {altMessage ? (
                      <div className="lm-puzzle-banner">
                        <span>{altMessage}</span>
                      </div>
                    ) : wrongMessage ? (
                      <div className="lm-puzzle-banner lm-puzzle-banner--error">
                        <X className="h-4 w-4 shrink-0" />
                        <span>{wrongMessage}</span>
                      </div>
                    ) : null}

                    {prevStepNote && (
                      <ChessCommentText
                        text={prevStepNote.note}
                        fen={displayedFen}
                        onHighlight={setCommentHighlight}
                        onClearHighlight={() => setCommentHighlight([])}
                        figurineNotation={settings.figurineNotation}
                        turnColor={currentItem?.side ?? 'w'}
                        instanceId="drill-prev"
                        className="lm-opening-coach-prev"
                      />
                    )}
                  </>
                )}
              </>
            )}

            {phase === 'line-passed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{t('Clean pass! Scheduled for spaced repetition.')}</span>
                </div>
                {lastNote && (
                  <ChessCommentText
                    text={t(lastNote)}
                    fen={displayedFen}
                    onHighlight={setCommentHighlight}
                    onClearHighlight={() => setCommentHighlight([])}
                    figurineNotation={settings.figurineNotation}
                    turnColor={currentItem?.side ?? 'w'}
                    instanceId="line-passed-last"
                  />
                )}
                {currentItem?.line.idea && !lastNote && (
                  <ChessCommentText
                    text={t(currentItem.line.idea)}
                    fen={displayedFen}
                    onHighlight={setCommentHighlight}
                    onClearHighlight={() => setCommentHighlight([])}
                    figurineNotation={settings.figurineNotation}
                    turnColor={currentItem?.side ?? 'w'}
                    instanceId="line-passed-idea"
                  />
                )}
              </>
            )}

            {phase === 'line-retry' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>
                    {t("You made a mistake in this line. It's queued again until you solve it cleanly!")}
                  </span>
                </div>
                {currentItem?.line.idea && (
                  <ChessCommentText
                    text={t(currentItem.line.idea)}
                    fen={displayedFen}
                    onHighlight={setCommentHighlight}
                    onClearHighlight={() => setCommentHighlight([])}
                    figurineNotation={settings.figurineNotation}
                    turnColor={currentItem?.side ?? 'w'}
                    instanceId="line-retry-idea"
                  />
                )}
              </>
            )}

            {phase === 'session-done' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>
                    {sessionScope === 'full'
                      ? t('All {count} lines mastered!', {
                          count: courseLinesTotal ?? completedLines,
                        })
                      : sessionScope === 'main'
                        ? t('All {count} main lines studied!', { count: completedLines })
                        : t('Session complete! You mastered {count} lines.', {
                            count: completedLines,
                          })}
                  </span>
                </div>
              </>
            )}
          </div>

          {phase === 'course-ideas' && activeIdeaSlide && courseIntro && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={() => setIdeaIndex((prev) => Math.max(0, prev - 1))}
                disabled={ideaIndex <= 0}
                className="lm-btn lm-btn-sm"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{t('Prev')}</span>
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
                  <span>{queue.length > 0 ? t('Start') : t('Done')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setIdeaIndex((prev) => Math.min(courseIntro.slides.length - 1, prev + 1))
                  }
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <span>{t('Next')}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleFinishIntro}
                className="lm-btn lm-btn-sm"
              >
                <span>{t('Skip')}</span>
              </button>
            </div>
          )}

          {phase === 'guided' && mistakeReview && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={handleMistakeUndo}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{t('Try again')}</span>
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

          {phase === 'guided-done' && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={handleStartDrillFromGuided}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{t('Test from memory')}</span>
              </button>
              <button
                type="button"
                onClick={() => currentItem && startLineRun(currentItem, 'guided')}
                className="lm-btn lm-btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('Restart')}</span>
              </button>
            </div>
          )}

          {phase === 'drill' && mistakeReview && !mistakeReview.isCheckingEngine && (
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

          {phase === 'line-passed' && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={handleAdvanceQueue}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>{queueIndex + 1 >= queue.length ? t('Finish') : t('Next')}</span>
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

          {phase === 'line-retry' && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={handleAdvanceQueue}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>{queueIndex + 1 >= queue.length ? t('Finish') : t('Next')}</span>
              </button>
            </div>
          )}

          {phase === 'session-done' && (
            <div className="lm-opening-coach-actions lm-opening-coach-actions--footer">
              <button
                type="button"
                onClick={onExit}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{t('Done')}</span>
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
      </section>
    </div>
  );
}
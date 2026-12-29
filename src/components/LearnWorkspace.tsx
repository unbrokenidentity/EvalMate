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
  Flag,
  GraduationCap,
  Lightbulb,
  Play,
  RotateCcw,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { useLearnProgress } from '../hooks/useLearnProgress';
import type { useStockfish } from '../hooks/useStockfish';
import type { CachedEval } from '../engine/evalCache';
import { tr, useI18n } from '../i18n/locales';
import {
  BOARD_THEMES,
  BOT_PRESETS,
  type BestMove,
  type BoardShape,
  type EvalInfo,
  type HintState,
  type LearnGoal,
  type LearnLesson,
  type LearnLevel,
  type LearnLevelFocus,
  type LearnStep,
  type MoveClassification,
} from '../types/chess';
import { LEARN_CATEGORIES } from '../lessons';
import { getLocalizedLessons } from '../i18n/lessons';
import { evalToWinPct, evaluateMove } from '../utils/moveEvaluation';
import { playChessMoveSound, playSanMoveSound, playSound } from '../utils/sound';
import { safeChess } from '../utils/safeChess';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';

type Engine = ReturnType<typeof useStockfish>;

type LevelPhase = 'intro' | 'checkpoint' | 'guided' | 'practice' | 'passed' | 'failed';

interface LearnSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
}

interface ActiveMistakeDemo {
  rollbackIndex: number;
  shapes: BoardShape[];
  message: string;
}

interface CoachMistakeState {
  rollbackIndex: number;
  playedSan: string;
  evalText: string;
  bestMove: BestMove | null;
  refutationPv: string[];
  refutationIndex: number;
  reason: string;
}

interface LearnWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  routeCategoryId?: string | null;
  routeLessonId?: string | null;
  routeLevelId?: string | null;
  onLearnRouteChange?: (
    categoryId: string | null,
    lessonId: string | null,
    levelId: string | null
  ) => void;
  onGoBack?: (fallbackPath: string) => void;
  onLessonActiveChange?: (active: boolean) => void;
}

const TITAN_BOT = BOT_PRESETS.find((b) => b.id === 'titan') ?? BOT_PRESETS[BOT_PRESETS.length - 1];

const FOCUS_LABELS: Record<LearnLevelFocus, string> = {
  theory: 'Theory',
  basics: 'Basics',
  technique: 'Technique',
  defense: 'Defense',
  challenge: 'Challenge',
};

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
  return { from, to, promotion: promo };
}

function formatEvalText(ev: EvalInfo): string {
  if (ev.type === 'mate') {
    const prefix = ev.value > 0 ? '+' : '-';
    return `${prefix}M${Math.abs(ev.value)}`;
  }
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

function isDrawHeld(ev: EvalInfo, playerColor: 'w' | 'b'): boolean {
  const signed = playerColor === 'w' ? ev.value : -ev.value;
  if (ev.type === 'mate') return signed > 0;
  return signed >= -110;
}

function isDrawLost(
  afterEv: EvalInfo,
  beforeEv: EvalInfo | null,
  playerColor: 'w' | 'b',
  isTopMove: boolean
): boolean {
  if (isTopMove) return false;
  const signedAfter = playerColor === 'w' ? afterEv.value : -afterEv.value;
  if (afterEv.type === 'mate') return signedAfter < 0;
  if (signedAfter <= -160) return true;
  if (signedAfter <= -125 && beforeEv) {
    const signedBefore =
      beforeEv.type === 'mate'
        ? beforeEv.value > 0
          ? 2000
          : -2000
        : playerColor === 'w'
          ? beforeEv.value
          : -beforeEv.value;
    if (signedBefore - signedAfter >= 50) return true;
  }
  return false;
}

function isWinLost(
  afterEv: EvalInfo,
  beforeEv: EvalInfo | null,
  playerColor: 'w' | 'b',
  isTopMove: boolean
): boolean {
  if (isTopMove) return false;
  const signedAfter = playerColor === 'w' ? afterEv.value : -afterEv.value;
  if (afterEv.type === 'mate') return signedAfter < 0;

  if (beforeEv) {
    const signedBefore = playerColor === 'w' ? beforeEv.value : -beforeEv.value;
    if (beforeEv.type === 'mate' && signedBefore > 0) {
      return signedAfter < 300;
    }
    const winBefore = evalToWinPct(beforeEv, playerColor);
    const winAfter = evalToWinPct(afterEv, playerColor);
    const winLoss = winBefore - winAfter;

    if (signedAfter < 95) {
      return signedBefore >= 110 || winLoss >= 6;
    }
    if (signedAfter < 350 && winLoss >= 14) {
      return true;
    }
    return false;
  }

  return signedAfter < 95;
}

function buildCoachReason(params: {
  fenBefore: string;
  fenAfter: string;
  mv: Move;
  playerColor: 'w' | 'b';
  goal: LearnGoal;
  failureHint: string;
  rollbackIndex: number;
  beforeCached: CachedEval | null;
  afterCached: CachedEval | null;
  replyChess?: Chess;
}): string {
  const {
    fenBefore,
    fenAfter,
    mv,
    playerColor,
    goal,
    failureHint,
    rollbackIndex,
    beforeCached,
    afterCached,
    replyChess,
  } = params;

  const evalResult =
    beforeCached && afterCached
      ? evaluateMove({
          fenBefore,
          fenAfter,
          playedFrom: mv.from,
          playedTo: mv.to,
          playedPromotion: mv.promotion,
          playedSan: mv.san,
          playerColor,
          before: beforeCached,
          after: afterCached,
          openingName: null,
        })
      : null;

  const bestSan = evalResult?.bestMoveSan ?? null;
  const bestSuffix = bestSan && bestSan !== mv.san ? tr(' · Best was {move}', { move: bestSan }) : '';

  if (replyChess?.isCheckmate()) {
    return `${tr('Allows checkmate')}${bestSuffix}`;
  }
  if (replyChess?.isStalemate()) {
    return `${tr('Allows stalemate')}${bestSuffix}`;
  }
  if (replyChess?.isDraw()) {
    return `${tr('Allows a draw')}${bestSuffix}`;
  }

  if (rollbackIndex === 0) {
    return bestSan && bestSan !== mv.san
      ? `${failureHint} (${tr('Best: {move}', { move: bestSan })})`
      : failureHint;
  }

  if (
    evalResult &&
    (evalResult.classification === 'blunder' ||
      evalResult.classification === 'mistake' ||
      evalResult.classification === 'miss' ||
      evalResult.classification === 'inaccuracy')
  ) {
    return evalResult.reason;
  }

  if (bestSuffix) {
    return goal === 'draw'
      ? `${tr('Weakens your defense')}${bestSuffix}`
      : `${tr('Loses winning chances')}${bestSuffix}`;
  }

  return failureHint;
}

function hasOnlyKing(chess: Chess, color: 'w' | 'b'): boolean {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (piece && piece.color === color && piece.type !== 'k') {
        return false;
      }
    }
  }
  return true;
}

function getLegalStepHintShapes(fen: string, step: LearnStep): BoardShape[] {
  const chess = new Chess(fen);
  const legalUcis = new Set(
    chess.moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`)
  );
  const legalMatch = step.expectedMoves.find((uci) => legalUcis.has(uci));
  if (!legalMatch || legalMatch === step.expectedMoves[0]) {
    return step.shapes;
  }
  return [{ orig: legalMatch.slice(0, 2), dest: legalMatch.slice(2, 4), brush: 'green' }];
}

export function LearnWorkspace({
  settings,
  engine,
  isEngineReady,
  routeCategoryId = null,
  routeLessonId = null,
  routeLevelId = null,
  onLearnRouteChange,
  onGoBack,
  onLessonActiveChange,
}: LearnWorkspaceProps) {
  const { lang, t } = useI18n();
  const lessons = useMemo(() => getLocalizedLessons(lang), [lang]);
  const { evalInfo, evaluatePosition, evaluateFenOnce, requestBotMove, cancelBotMove, cancelReview } =
    engine;
  const { isLevelCompleted, markLevelCompleted } = useLearnProgress();

  const startGuidedNextRef = useRef(false);

  const selectedCategory = useMemo(
    () =>
      routeCategoryId
        ? (LEARN_CATEGORIES.find((c) => c.id === routeCategoryId) ?? null)
        : null,
    [routeCategoryId]
  );

  const selectedLesson = useMemo(
    () =>
      routeLessonId
        ? (lessons.find((l) => l.id === routeLessonId) ?? null)
        : null,
    [lessons, routeLessonId]
  );

  const selectedLevel = useMemo(
    () =>
      selectedLesson && routeLevelId
        ? (selectedLesson.levels.find((lv) => lv.id === routeLevelId) ?? null)
        : null,
    [routeLevelId, selectedLesson]
  );

  const [phase, setPhase] = useState<LevelPhase>('intro');
  const [stepIndex, setStepIndex] = useState(0);
  const [showStepHint, setShowStepHint] = useState(false);
  const [snapshots, setSnapshots] = useState<LearnSnapshot[]>([]);
  const [viewIndex, setViewIndex] = useState(0);
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [lastFeedback, setLastFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [wrongMessage, setWrongMessage] = useState<string | null>(null);
  const [activeMistakeDemo, setActiveMistakeDemo] = useState<ActiveMistakeDemo | null>(null);
  const [antiExampleActive, setAntiExampleActive] = useState(false);
  const [isPlayingAntiExample, setIsPlayingAntiExample] = useState(false);
  const [checkpointSelected, setCheckpointSelected] = useState<number | null>(null);
  const [isAnimatingReply, setIsAnimatingReply] = useState(false);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [practiceMoves, setPracticeMoves] = useState(0);
  const [practiceFeedback, setPracticeFeedback] = useState<string | null>(null);
  const [showPracticeEval, setShowPracticeEval] = useState(false);
  const [coachMistake, setCoachMistake] = useState<CoachMistakeState | null>(null);
  const [coachHint, setCoachHint] = useState<HintState | null>(null);
  const [challengeBestMove, setChallengeBestMove] = useState<BestMove | null>(null);

  const selectedLessonId = selectedLesson?.id ?? null;
  const selectedLevelId = selectedLevel?.id ?? null;
  const selectedLessonRef = useRef(selectedLesson);
  const selectedLevelRef = useRef(selectedLevel);
  selectedLessonRef.current = selectedLesson;
  selectedLevelRef.current = selectedLevel;

  useEffect(() => {
    onLessonActiveChange?.(selectedLevel !== null);
    return () => onLessonActiveChange?.(false);
  }, [onLessonActiveChange, selectedLevel]);

  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);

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
    cancelReview();
    setIsAnimatingReply(false);
    setIsBotThinking(false);
    setIsPlayingAntiExample(false);
  }, [cancelBotMove, cancelReview, clearTimers]);

  useEffect(() => {
    return () => {
      stopAsyncWork();
    };
  }, [stopAsyncWork]);

  useEffect(() => {
    stopAsyncWork();
    const currentLesson = selectedLessonRef.current;
    const currentLevel = selectedLevelRef.current;
    if (!currentLesson || !currentLevel) {
      startGuidedNextRef.current = false;
      return;
    }

    const startGuidedImmediately = startGuidedNextRef.current;
    startGuidedNextRef.current = false;

    setStepIndex(0);
    setShowStepHint(false);
    setLastFeedback('none');
    setWrongMessage(null);
    setActiveMistakeDemo(null);
    setAntiExampleActive(false);
    setCheckpointSelected(null);
    setPracticeMoves(0);
    setPracticeFeedback(null);
    setShowPracticeEval(false);
    setCoachMistake(null);
    setCoachHint(null);
    setChallengeBestMove(null);
    setBoardOrientation(currentLevel.boardOrientation);

    if (currentLevel.kind === 'theory') {
      const startFen = startGuidedImmediately
        ? currentLevel.guidedStartFen
        : currentLevel.introFen;
      setPhase(startGuidedImmediately ? 'guided' : 'intro');
      setSnapshots([{ fen: startFen, san: null, from: null, to: null }]);
      setViewIndex(0);
    } else {
      setPhase('practice');
      setSnapshots([{ fen: currentLevel.startFen, san: null, from: null, to: null }]);
      setViewIndex(0);
    }
  }, [selectedLessonId, selectedLevelId, stopAsyncWork]);

  const openLevel = useCallback(
    (lesson: LearnLesson, level: LearnLevel, startGuidedImmediately = false) => {
      startGuidedNextRef.current = startGuidedImmediately;
      onLearnRouteChange?.(lesson.categoryId, lesson.id, level.id);
    },
    [onLearnRouteChange]
  );

  const startGuided = useCallback(() => {
    if (!selectedLevel || selectedLevel.kind !== 'theory') return;
    stopAsyncWork();
    setPhase('guided');
    setStepIndex(0);
    setShowStepHint(false);
    setSnapshots([{ fen: selectedLevel.guidedStartFen, san: null, from: null, to: null }]);
    setViewIndex(0);
    setBoardOrientation(selectedLevel.boardOrientation);
    setLastFeedback('none');
    setWrongMessage(null);
    setActiveMistakeDemo(null);
    setAntiExampleActive(false);
    setShowPracticeEval(false);
  }, [selectedLevel, stopAsyncWork]);

  const proceedFromIntro = useCallback(() => {
    if (!selectedLevel || selectedLevel.kind !== 'theory') return;
    if (selectedLevel.checkpoint) {
      stopAsyncWork();
      setAntiExampleActive(false);
      setCheckpointSelected(null);
      setPhase('checkpoint');
      setSnapshots([{ fen: selectedLevel.guidedStartFen, san: null, from: null, to: null }]);
      setViewIndex(0);
      return;
    }
    startGuided();
  }, [selectedLevel, startGuided, stopAsyncWork]);

  const playAntiExample = useCallback(() => {
    if (!selectedLevel || selectedLevel.kind !== 'theory' || !selectedLevel.antiExample) return;
    stopAsyncWork();
    const sessionId = sessionRef.current;
    const anti = selectedLevel.antiExample;
    const startFen = anti.fen ?? selectedLevel.introFen;
    setAntiExampleActive(true);
    setIsPlayingAntiExample(true);
    setSnapshots([{ fen: startFen, san: null, from: null, to: null }]);
    setViewIndex(0);

    const simChess = new Chess(startFen);
    let running: LearnSnapshot[] = [{ fen: startFen, san: null, from: null, to: null }];

    anti.moves.forEach((uci, idx) => {
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
          try {
            const mv = simChess.move(parseUci(uci));
            playChessMoveSound(simChess, mv, settings.soundEnabled, true);
          running = [...running, { fen: simChess.fen(), san: mv.san, from: mv.from, to: mv.to }];
          setSnapshots(running);
          setViewIndex(running.length - 1);
          if (idx === anti.moves.length - 1) {
            setIsPlayingAntiExample(false);
          }
        } catch {
          setIsPlayingAntiExample(false);
        }
      }, 550 * (idx + 1));
    });
  }, [scheduleTimer, selectedLevel, settings.soundEnabled, stopAsyncWork]);

  const resetIntro = useCallback(() => {
    if (!selectedLevel || selectedLevel.kind !== 'theory') return;
    stopAsyncWork();
    setAntiExampleActive(false);
    setSnapshots([{ fen: selectedLevel.introFen, san: null, from: null, to: null }]);
    setViewIndex(0);
  }, [selectedLevel, stopAsyncWork]);

  const restartPractice = useCallback(() => {
    if (!selectedLevel || selectedLevel.kind !== 'practice') return;
    stopAsyncWork();
    setPhase('practice');
    setSnapshots([{ fen: selectedLevel.startFen, san: null, from: null, to: null }]);
    setViewIndex(0);
    setBoardOrientation(selectedLevel.boardOrientation);
    setLastFeedback('none');
    setWrongMessage(null);
    setPracticeMoves(0);
    setPracticeFeedback(null);
    setShowPracticeEval(false);
    setCoachMistake(null);
    setCoachHint(null);
    setChallengeBestMove(null);
  }, [selectedLevel, stopAsyncWork]);

  const openTheoryLevel = useCallback(() => {
    if (!selectedLesson) return;
    const theoryLevel = selectedLesson.levels.find((lv) => lv.kind === 'theory');
    if (theoryLevel) {
      openLevel(selectedLesson, theoryLevel, true);
    }
  }, [openLevel, selectedLesson]);

  const backToLevels = useCallback(() => {
    stopAsyncWork();
    onGoBack
      ? onGoBack(selectedLesson ? `learn/${selectedLesson.categoryId}/${selectedLesson.id}` : 'learn')
      : onLearnRouteChange?.(selectedLesson?.categoryId ?? null, selectedLesson?.id ?? null, null);
  }, [stopAsyncWork, onGoBack, onLearnRouteChange, selectedLesson]);

  const backToLessons = useCallback(() => {
    stopAsyncWork();
    onGoBack
      ? onGoBack(selectedCategory ? `learn/${selectedCategory.id}` : 'learn')
      : onLearnRouteChange?.(selectedCategory?.id ?? null, null, null);
  }, [stopAsyncWork, onGoBack, onLearnRouteChange, selectedCategory]);

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const fallbackFen =
    selectedLevel?.kind === 'theory'
      ? selectedLevel.introFen
      : selectedLevel?.kind === 'practice'
        ? selectedLevel.startFen
        : new Chess().fen();
  const displayedFen = activeSnap?.fen ?? fallbackFen;
  const displayedChess = useMemo(() => safeChess(displayedFen), [displayedFen]);

  const isPracticeLevel = selectedLevel?.kind === 'practice';
  const isPostPractice = isPracticeLevel && (phase === 'passed' || phase === 'failed');
  const showEvalNow =
    isEngineReady &&
    isPracticeLevel &&
    ((phase === 'practice' && showPracticeEval) || (isPostPractice && showPracticeEval));

  useEffect(() => {
    if (showEvalNow) {
      evaluatePosition(displayedFen, true);
    }
  }, [displayedFen, evaluatePosition, showEvalNow]);

  useEffect(() => {
    if (
      !isEngineReady ||
      !selectedLevel ||
      selectedLevel.kind !== 'practice' ||
      phase !== 'practice' ||
      isBotThinking ||
      coachMistake !== null ||
      viewIndex !== snapshots.length - 1
    ) {
      return;
    }
    if (displayedChess.turn() === selectedLevel.playerColor && !displayedChess.isGameOver()) {
      void evaluateFenOnce(displayedFen);
    }
  }, [
    coachMistake,
    displayedChess,
    displayedFen,
    evaluateFenOnce,
    isBotThinking,
    isEngineReady,
    phase,
    selectedLevel,
    snapshots.length,
    viewIndex,
  ]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!showEvalNow) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return evalInfo;
  }, [displayedChess, evalInfo, showEvalNow]);

  const handleDismissMistakeDemo = useCallback(() => {
    if (!activeMistakeDemo) return;
    stopAsyncWork();
    const targetIdx = activeMistakeDemo.rollbackIndex;
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setActiveMistakeDemo(null);
    setWrongMessage(null);
    setLastFeedback('none');
  }, [activeMistakeDemo, stopAsyncWork]);

  const handleCoachUndo = useCallback(() => {
    if (!coachMistake) return;
    stopAsyncWork();
    const targetIdx = coachMistake.rollbackIndex;
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setPracticeMoves((prev) => Math.max(0, prev - 1));
    setCoachMistake(null);
    setCoachHint(null);
    setLastFeedback('none');
    setPracticeFeedback(null);
  }, [coachMistake, stopAsyncWork]);

  const handleCoachShowBestMove = useCallback(() => {
    if (!coachMistake) return;
    const best = coachMistake.bestMove;
    const targetIdx = coachMistake.rollbackIndex;
    const targetSnap = snapshots[targetIdx];
    stopAsyncWork();
    setSnapshots((prev) => prev.slice(0, targetIdx + 1));
    setViewIndex(targetIdx);
    setPracticeMoves((prev) => Math.max(0, prev - 1));
    setCoachMistake(null);
    setLastFeedback('none');
    setPracticeFeedback(null);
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
      playChessMoveSound(chess, mv, settings.soundEnabled, true);
      const updated = [
        ...snapshots,
        { fen: chess.fen(), san: mv.san, from: mv.from, to: mv.to },
      ];
      setSnapshots(updated);
      setViewIndex(updated.length - 1);
      setCoachMistake((prev) =>
        prev ? { ...prev, refutationIndex: nextIdx + 1 } : null
      );
    } catch {
      return;
    }
  }, [coachMistake, settings.soundEnabled, snapshots]);

  const handleGuidedMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!selectedLesson || !selectedLevel || selectedLevel.kind !== 'theory') return false;
      if (phase !== 'guided' || isAnimatingReply || activeMistakeDemo) return false;
      if (viewIndex !== snapshots.length - 1) return false;

      const step = selectedLevel.steps[stepIndex];
      const currentSnap = snapshots[snapshots.length - 1];
      if (!step || !currentSnap) return false;

      const chess = new Chess(currentSnap.fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;
      const rollbackIndex = snapshots.length - 1;

      if (!step.expectedMoves.includes(playedUci)) {
        const demo = step.mistakeDemos?.[playedUci];
        if (demo) {
          const afterPlayer: LearnSnapshot[] = [
            ...snapshots,
            { fen: nextFen, san: mv.san, from: mv.from, to: mv.to },
          ];
          setSnapshots(afterPlayer);
          setViewIndex(afterPlayer.length - 1);
          setLastFeedback('wrong');
          setWrongMessage(demo.message);
          playSound('wrong', settings.soundEnabled);

              if (demo.replyMove) {
                setIsAnimatingReply(true);
                scheduleTimer(() => {
                  if (sessionRef.current !== sessionId) return;
                  const replyChess = new Chess(nextFen);
                  try {
                    const replyMv = replyChess.move(parseUci(demo.replyMove!));
                    playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
                const updated = [
                  ...afterPlayer,
                  { fen: replyChess.fen(), san: replyMv.san, from: replyMv.from, to: replyMv.to },
                ];
                setSnapshots(updated);
                setViewIndex(updated.length - 1);
              } catch {
                // ignore illegal demo reply
              }
              setIsAnimatingReply(false);
              setActiveMistakeDemo({
                rollbackIndex,
                shapes: demo.shapes ?? [],
                message: demo.message,
              });
            }, 340);
          } else {
            setActiveMistakeDemo({
              rollbackIndex,
              shapes: demo.shapes ?? [],
              message: demo.message,
            });
          }
          return true;
        }

        setLastFeedback('wrong');
        setWrongMessage(step.wrongHint);
        setShowStepHint(true);
        setSnapshots((prev) => [...prev, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }]);
        setViewIndex((prev) => prev + 1);
        playSound('wrong', settings.soundEnabled);

        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setSnapshots((prev) => {
            if (prev.length <= 1) return prev;
            const rollback = prev.slice(0, -1);
            setViewIndex(rollback.length - 1);
            return rollback;
          });
          setLastFeedback('none');
        }, 620);

        return true;
      }

      setWrongMessage(null);
      setActiveMistakeDemo(null);
      setShowStepHint(false);
      setLastFeedback('correct');
      const nextSnapshots = [...snapshots, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      playChessMoveSound(chess, mv, settings.soundEnabled, false);

      const isLastStep = stepIndex >= selectedLevel.steps.length - 1;

      if (step.replyMove) {
        setIsAnimatingReply(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          const replyChess = new Chess(nextFen);
          try {
            const replyMv = replyChess.move(parseUci(step.replyMove!));
            const afterReplyFen = replyChess.fen();
            playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
            const updated = [
              ...nextSnapshots,
              { fen: afterReplyFen, san: replyMv.san, from: replyMv.from, to: replyMv.to },
            ];
            setSnapshots(updated);
            setViewIndex(updated.length - 1);
            setLastFeedback('none');
            setIsAnimatingReply(false);
            if (isLastStep) {
              setPhase('passed');
              markLevelCompleted(selectedLesson.id, selectedLevel.id);
              playSound('solved', settings.soundEnabled);
            } else {
              setStepIndex((prev) => prev + 1);
            }
          } catch {
            setIsAnimatingReply(false);
          }
        }, 320);
        return true;
      }

      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        setLastFeedback('none');
        if (isLastStep) {
          setPhase('passed');
          markLevelCompleted(selectedLesson.id, selectedLevel.id);
          playSound('solved', settings.soundEnabled);
        } else {
          setStepIndex((prev) => prev + 1);
        }
      }, 360);

      return true;
    },
    [
      activeMistakeDemo,
      isAnimatingReply,
      markLevelCompleted,
      phase,
      scheduleTimer,
      selectedLesson,
      selectedLevel,
      settings.soundEnabled,
      snapshots,
      stepIndex,
      viewIndex,
    ]
  );

  const handlePracticeMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!selectedLesson || !selectedLevel || selectedLevel.kind !== 'practice') return false;
      if (phase !== 'practice' || isBotThinking || coachMistake !== null || !isEngineReady) return false;
      if (viewIndex !== snapshots.length - 1) return false;

      const currentSnap = snapshots[snapshots.length - 1];
      if (!currentSnap) return false;

      const chess = new Chess(currentSnap.fen);
      if (chess.turn() !== selectedLevel.playerColor) return false;

      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const rollbackIndex = snapshots.length - 1;
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;
      const nextSnapshots = [...snapshots, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      setLastFeedback('none');
      setPracticeFeedback(null);
      setCoachHint(null);

      const isCoachMode = selectedLevel.focus !== 'challenge';

      if (chess.isCheckmate()) {
        const playerWon = chess.turn() !== selectedLevel.playerColor;
        if (selectedLevel.goal === 'win' && playerWon) {
          setPhase('passed');
          setPracticeFeedback(selectedLevel.successText);
          markLevelCompleted(selectedLesson.id, selectedLevel.id);
          playSound('win', settings.soundEnabled);
        } else if (isCoachMode) {
          playSound('wrong', settings.soundEnabled);
          setPracticeMoves((prev) => prev + 1);
          setCoachMistake({
            rollbackIndex,
            playedSan: mv.san,
            evalText: '0.0',
            bestMove: null,
            refutationPv: [],
            refutationIndex: 0,
            reason: selectedLevel.failureHint,
          });
          void evaluateFenOnce(currentSnap.fen).then((beforeRes) => {
            if (sessionRef.current !== sessionId || !beforeRes?.bestMove) return;
            setCoachMistake((prev) => (prev ? { ...prev, bestMove: beforeRes.bestMove } : null));
          });
        } else {
          setPhase('failed');
          setPracticeFeedback(selectedLevel.failureHint);
          playSound('loss', settings.soundEnabled);
        }
        return true;
      }

      if (chess.isStalemate() || chess.isDraw()) {
        if (selectedLevel.goal === 'draw') {
          setPhase('passed');
          setPracticeFeedback(selectedLevel.successText);
          markLevelCompleted(selectedLesson.id, selectedLevel.id);
          playSound('solved', settings.soundEnabled);
        } else if (isCoachMode) {
          playSound('wrong', settings.soundEnabled);
          setPracticeMoves((prev) => prev + 1);
          setCoachMistake({
            rollbackIndex,
            playedSan: mv.san,
            evalText: '0.0',
            bestMove: null,
            refutationPv: [],
            refutationIndex: 0,
            reason: chess.isStalemate()
              ? t('Stalemate! Your move left the opponent with no legal moves.')
              : selectedLevel.failureHint,
          });
          void evaluateFenOnce(currentSnap.fen).then((beforeRes) => {
            if (sessionRef.current !== sessionId || !beforeRes?.bestMove) return;
            setCoachMistake((prev) => (prev ? { ...prev, bestMove: beforeRes.bestMove } : null));
          });
        } else {
          setPhase('failed');
          setPracticeFeedback(selectedLevel.failureHint);
          playSound('draw', settings.soundEnabled);
        }
        return true;
      }

      playChessMoveSound(chess, mv, settings.soundEnabled, false);
      setIsBotThinking(true);

      const nextMoveCount = practiceMoves + 1;
      setPracticeMoves(nextMoveCount);

      void (async () => {
        const beforeCached = await evaluateFenOnce(currentSnap.fen);
        if (sessionRef.current !== sessionId) return;
        const afterCached = await evaluateFenOnce(nextFen);
        if (sessionRef.current !== sessionId) return;

        const ev = afterCached?.evalInfo ?? null;
        const oppColor: 'w' | 'b' = selectedLevel.playerColor === 'w' ? 'b' : 'w';
        const signedCp =
          ev === null
            ? null
            : ev.type === 'mate'
              ? (selectedLevel.playerColor === 'w' ? ev.value : -ev.value) > 0
                ? 2000
                : -2000
              : selectedLevel.playerColor === 'w'
                ? ev.value
                : -ev.value;

        if (selectedLevel.winOnSafePromotion && (mv.promotion === 'q' || mv.promotion === 'r')) {
          const oppCanCapture = chess.moves({ verbose: true }).some((m) => m.to === mv.to);
          const evSafe = signedCp === null ? !oppCanCapture : signedCp >= 350;

          if (!oppCanCapture && evSafe) {
            setIsBotThinking(false);
            setPhase('passed');
            setPracticeFeedback(selectedLevel.successText);
            markLevelCompleted(selectedLesson.id, selectedLevel.id);
            playSound('win', settings.soundEnabled);
            return;
          }
        }

        const oppStartedWithOnlyKing = hasOnlyKing(new Chess(selectedLevel.startFen), oppColor);

        if (
          selectedLevel.winOnSafePromotion &&
          !oppStartedWithOnlyKing &&
          hasOnlyKing(chess, oppColor) &&
          signedCp !== null &&
          signedCp >= 450
        ) {
          setIsBotThinking(false);
          setPhase('passed');
          setPracticeFeedback(selectedLevel.successText);
          markLevelCompleted(selectedLesson.id, selectedLevel.id);
          playSound('win', settings.soundEnabled);
          return;
        }

        const best = beforeCached?.bestMove ?? null;
        const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
        const bestUci = best ? `${best.from}${best.to}${best.promotion ?? ''}` : '';
        const isTopMove = Boolean(best && playedUci === bestUci);

        let blundered = false;
        if (ev) {
          if (selectedLevel.goal === 'draw') {
            if (isDrawLost(ev, beforeCached?.evalInfo ?? null, selectedLevel.playerColor, isTopMove)) {
              blundered = true;
            } else {
              const target = selectedLevel.drawTargetMoves ?? 10;
              if (nextMoveCount >= target && isDrawHeld(ev, selectedLevel.playerColor)) {
                setIsBotThinking(false);
                setPhase('passed');
                setPracticeFeedback(selectedLevel.successText);
                markLevelCompleted(selectedLesson.id, selectedLevel.id);
                playSound('solved', settings.soundEnabled);
                return;
              }
            }
          } else if (
            isWinLost(ev, beforeCached?.evalInfo ?? null, selectedLevel.playerColor, isTopMove)
          ) {
            blundered = true;
          }
        }

        requestBotMove(
          nextFen,
          TITAN_BOT,
          (botFrom, botTo, botPromo) => {
            if (sessionRef.current !== sessionId) return;

            const replyChess = new Chess(nextFen);
            try {
              const replyMv = replyChess.move({
                from: botFrom,
                to: botTo,
                promotion: (botPromo as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
              });
              const afterReplyFen = replyChess.fen();
              const updated = [
                ...nextSnapshots,
                { fen: afterReplyFen, san: replyMv.san, from: replyMv.from, to: replyMv.to },
              ];
              setSnapshots(updated);
              setViewIndex(updated.length - 1);
              setIsBotThinking(false);

              const replyMatchesPv = Boolean(
                afterCached?.pv[0]?.startsWith(`${replyMv.from}${replyMv.to}`)
              );
              const refutationPv = replyMatchesPv ? (afterCached?.pv ?? []) : [];

              if (replyChess.isCheckmate()) {
                if (isCoachMode) {
                  playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
                  setCoachMistake({
                    rollbackIndex,
                    playedSan: mv.san,
                    evalText: ev ? formatEvalText(ev) : '',
                    bestMove: beforeCached?.bestMove ?? null,
                    refutationPv,
                    refutationIndex: 0,
                    reason: buildCoachReason({
                      fenBefore: currentSnap.fen,
                      fenAfter: nextFen,
                      mv,
                      playerColor: selectedLevel.playerColor,
                      goal: selectedLevel.goal,
                      failureHint: selectedLevel.failureHint,
                      rollbackIndex,
                      beforeCached,
                      afterCached,
                      replyChess,
                    }),
                  });
                  scheduleTimer(() => {
                    if (sessionRef.current === sessionId) {
                      playSound('wrong', settings.soundEnabled);
                    }
                  }, 180);
                } else {
                  setPhase('failed');
                  setChallengeBestMove(beforeCached?.bestMove ?? null);
                  setPracticeFeedback(selectedLevel.failureHint);
                  playSound('loss', settings.soundEnabled);
                }
              } else if (replyChess.isStalemate() || replyChess.isDraw()) {
                if (selectedLevel.goal === 'draw') {
                  setPhase('passed');
                  setPracticeFeedback(selectedLevel.successText);
                  markLevelCompleted(selectedLesson.id, selectedLevel.id);
                  playSound('solved', settings.soundEnabled);
                } else if (isCoachMode) {
                  playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
                  setCoachMistake({
                    rollbackIndex,
                    playedSan: mv.san,
                    evalText: '0.0',
                    bestMove: beforeCached?.bestMove ?? null,
                    refutationPv,
                    refutationIndex: 0,
                    reason: buildCoachReason({
                      fenBefore: currentSnap.fen,
                      fenAfter: nextFen,
                      mv,
                      playerColor: selectedLevel.playerColor,
                      goal: selectedLevel.goal,
                      failureHint: selectedLevel.failureHint,
                      rollbackIndex,
                      beforeCached,
                      afterCached,
                      replyChess,
                    }),
                  });
                  scheduleTimer(() => {
                    if (sessionRef.current === sessionId) {
                      playSound('wrong', settings.soundEnabled);
                    }
                  }, 180);
                } else {
                  setPhase('failed');
                  setChallengeBestMove(beforeCached?.bestMove ?? null);
                  setPracticeFeedback(selectedLevel.failureHint);
                  playSound('draw', settings.soundEnabled);
                }
              } else if (blundered) {
                playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
                if (isCoachMode) {
                  setCoachMistake({
                    rollbackIndex,
                    playedSan: mv.san,
                    evalText: ev ? formatEvalText(ev) : '',
                    bestMove: beforeCached?.bestMove ?? null,
                    refutationPv,
                    refutationIndex: 0,
                    reason: buildCoachReason({
                      fenBefore: currentSnap.fen,
                      fenAfter: nextFen,
                      mv,
                      playerColor: selectedLevel.playerColor,
                      goal: selectedLevel.goal,
                      failureHint: selectedLevel.failureHint,
                      rollbackIndex,
                      beforeCached,
                      afterCached,
                    }),
                  });
                } else {
                  setPhase('failed');
                  setChallengeBestMove(beforeCached?.bestMove ?? null);
                  setPracticeFeedback(selectedLevel.failureHint);
                }
                scheduleTimer(() => {
                  if (sessionRef.current === sessionId) {
                    playSound('wrong', settings.soundEnabled);
                  }
                }, 200);
              } else {
                playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
              }
            } catch {
              setIsBotThinking(false);
              if (blundered) {
                if (isCoachMode) {
                  setCoachMistake({
                    rollbackIndex,
                    playedSan: mv.san,
                    evalText: ev ? formatEvalText(ev) : '',
                    bestMove: beforeCached?.bestMove ?? null,
                    refutationPv: [],
                    refutationIndex: 0,
                    reason: buildCoachReason({
                      fenBefore: currentSnap.fen,
                      fenAfter: nextFen,
                      mv,
                      playerColor: selectedLevel.playerColor,
                      goal: selectedLevel.goal,
                      failureHint: selectedLevel.failureHint,
                      rollbackIndex,
                      beforeCached,
                      afterCached,
                    }),
                  });
                } else {
                  setPhase('failed');
                  setChallengeBestMove(beforeCached?.bestMove ?? null);
                  setPracticeFeedback(selectedLevel.failureHint);
                }
                playSound('wrong', settings.soundEnabled);
              }
            }
          },
          { minDelayMs: 250 }
        );
      })();

      return true;
    },
    [
      coachMistake,
      evaluateFenOnce,
      isBotThinking,
      isEngineReady,
      markLevelCompleted,
      phase,
      practiceMoves,
      requestBotMove,
      scheduleTimer,
      selectedLesson,
      selectedLevel,
      settings.soundEnabled,
      snapshots,
      viewIndex,
    ]
  );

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

  useEffect(() => {
    if (!selectedLevel || isAnimatingReply || isPlayingAntiExample) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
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
  }, [
    goToViewIndex,
    isAnimatingReply,
    isPlayingAntiExample,
    selectedLevel,
    snapshots.length,
    viewIndex,
  ]);

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardShapes = useMemo<BoardShape[]>(() => {
    if (!selectedLevel || selectedLevel.kind !== 'theory') return [];
    if (phase === 'intro') {
      if (antiExampleActive) {
        return isPlayingAntiExample ? [] : (selectedLevel.antiExample?.shapes ?? []);
      }
      if (viewIndex === 0) {
        return selectedLevel.introShapes ?? [];
      }
      return [];
    }
    if (phase === 'checkpoint') {
      return selectedLevel.introShapes ?? [];
    }
    if (phase === 'guided') {
      if (activeMistakeDemo) {
        return activeMistakeDemo.shapes;
      }
      if (viewIndex === snapshots.length - 1 && lastFeedback !== 'wrong') {
        const step = selectedLevel.steps[stepIndex];
        if (!step) return [];
        const context = step.contextShapes ?? [];
        const hintShapes = showStepHint ? getLegalStepHintShapes(displayedFen, step) : [];
        return [...context, ...hintShapes];
      }
    }
    return [];
  }, [
    activeMistakeDemo,
    antiExampleActive,
    displayedFen,
    isPlayingAntiExample,
    lastFeedback,
    phase,
    selectedLevel,
    showStepHint,
    snapshots.length,
    stepIndex,
    viewIndex,
  ]);

  const totalLevelsAll = useMemo(
    () => lessons.reduce((acc, lesson) => acc + lesson.levels.length, 0),
    [lessons]
  );
  const completedLevelsAll = useMemo(
    () =>
      lessons.reduce(
        (acc, lesson) =>
          acc + lesson.levels.filter((lv) => isLevelCompleted(lesson.id, lv.id)).length,
        0
      ),
    [isLevelCompleted, lessons]
  );

  if (!selectedLesson) {
    const activeCategory = selectedCategory;

    if (!activeCategory) {
      return (
        <div className="lm-learn">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Learn')}</span>
              <span className="lm-rating normal-case tracking-normal">
                {t('{done} / {total} completed', { done: completedLevelsAll, total: totalLevelsAll })}
              </span>
            </div>

            <div className="lm-lobby-top">
              <div>
                <h1 className="lm-lobby-title">{t('Interactive Chess Lessons')}</h1>
                <p className="lm-lobby-sub">
                  {t('Choose a section to master essential concepts step by step, then test yourself across progressive positions against Stockfish.')}
                </p>
              </div>
            </div>
          </section>

          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Sections')}</span>
              <span className="lm-muted normal-case tracking-normal">
                {t('{count} sections', { count: LEARN_CATEGORIES.length })}
              </span>
            </div>

            <ul className="lm-bot-list">
              {LEARN_CATEGORIES.map((category) => {
                const categoryLessons = lessons.filter((l) => l.categoryId === category.id);
                const totalCount = categoryLessons.reduce((acc, l) => acc + l.levels.length, 0);
                const doneCount = categoryLessons.reduce(
                  (acc, l) =>
                    acc + l.levels.filter((lv) => isLevelCompleted(l.id, lv.id)).length,
                  0
                );
                const allDone = totalCount > 0 && doneCount === totalCount;

                return (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => onLearnRouteChange?.(category.id, null, null)}
                      className="lm-bot-row lm-learn-cat-row"
                    >
                      <div className={`lm-learn-icon ${allDone ? 'lm-learn-icon--done' : ''}`}>
                        {category.id === 'rook-endgames' ? (
                          <BookOpen className="h-5 w-5" />
                        ) : (
                          <GraduationCap className="h-5 w-5" />
                        )}
                      </div>

                      <div className="lm-bot-info">
                        <div className="lm-bot-name">
                          <span>{t(category.title)}</span>
                          <span className="lm-rating">
                            {doneCount} / {totalCount}
                          </span>
                          {allDone && <span className="lm-learn-done-pill">{t('Completed')}</span>}
                        </div>
                        <div className="lm-bot-desc">{t(category.description)}</div>
                      </div>

                      <div className="lm-bot-meta">
                        <span className="lm-bot-style">{t('{count} topics', { count: categoryLessons.length })}</span>
                        <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      );
    }

    const categoryLessons = lessons.filter((l) => l.categoryId === activeCategory.id);
    const catTotal = categoryLessons.reduce((acc, l) => acc + l.levels.length, 0);
    const catDone = categoryLessons.reduce(
      (acc, l) => acc + l.levels.filter((lv) => isLevelCompleted(l.id, lv.id)).length,
      0
    );

    return (
      <div className="lm-learn lm-tab-enter">
        <section className="lm-panel">
            <div className="lm-panel-header">
              <button
                type="button"
                onClick={() => (onGoBack ? onGoBack('learn') : onLearnRouteChange?.(null, null, null))}
                className="lm-btn lm-btn-sm"
              >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('All sections')}</span>
            </button>
            <span className="lm-rating normal-case tracking-normal">
              {t('{done} / {total} completed', { done: catDone, total: catTotal })}
            </span>
          </div>

          <div className="lm-lobby-top">
            <div>
              <h1 className="lm-lobby-title">{t(activeCategory.title)}</h1>
              <p className="lm-lobby-sub">{t(activeCategory.description)}</p>
            </div>
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Topics')}</span>
            <span className="lm-muted normal-case tracking-normal">
              {t('{count} topics', { count: categoryLessons.length })}
            </span>
          </div>

          <ul className="lm-bot-list">
            {categoryLessons.map((lesson) => {
              const totalLevels = lesson.levels.length;
              const doneLevels = lesson.levels.filter((lv) =>
                isLevelCompleted(lesson.id, lv.id)
              ).length;
              const completed = totalLevels > 0 && doneLevels === totalLevels;

              return (
                <li key={lesson.id}>
                  <button
                    type="button"
                    onClick={() => onLearnRouteChange?.(lesson.categoryId, lesson.id, null)}
                    className="lm-bot-row lm-learn-cat-row"
                  >
                    <div className={`lm-learn-icon ${completed ? 'lm-learn-icon--done' : ''}`}>
                      {completed ? (
                        <Check className="h-5 w-5" />
                      ) : (
                        <GraduationCap className="h-5 w-5" />
                      )}
                    </div>

                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{t(lesson.title)}</span>
                        <span className="lm-rating">
                          {doneLevels} / {totalLevels}
                        </span>
                        {completed && <span className="lm-learn-done-pill">{t('Completed')}</span>}
                      </div>
                      <div className="lm-bot-desc">{t(lesson.subtitle)}</div>
                    </div>

                    <div className="lm-bot-meta">
                      <span className="lm-bot-style">{t(lesson.goalLabel)}</span>
                      <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    );
  }

  if (!selectedLevel) {
    const totalLevels = selectedLesson.levels.length;
    const doneLevels = selectedLesson.levels.filter((lv) =>
      isLevelCompleted(selectedLesson.id, lv.id)
    ).length;
    const progressPct = totalLevels > 0 ? Math.round((doneLevels / totalLevels) * 100) : 0;
    const categoryTitle =
      LEARN_CATEGORIES.find((c) => c.id === selectedLesson.categoryId)?.title ?? t('Topics');

    return (
      <div className="lm-learn lm-tab-enter">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <button
              type="button"
              onClick={backToLessons}
              className="lm-btn lm-btn-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t(categoryTitle)}</span>
            </button>
            <span className="lm-rating normal-case tracking-normal">
              {t('{done} / {total} completed', { done: doneLevels, total: totalLevels })}
            </span>
          </div>

          <div className="lm-lobby-top">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="lm-lobby-title">{t(selectedLesson.title)}</h1>
                <span className="lm-rating">{selectedLesson.badge}</span>
              </div>
              <p className="lm-lobby-sub">{t(selectedLesson.summary)}</p>
              <div className="lm-learn-summary-bar">
                <div className="lm-progress">
                  <div className="lm-progress-bar" style={{ width: `${progressPct}%` }} />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Levels')}</span>
            <span className="lm-muted normal-case tracking-normal">
              {t('Explanation & {count} positions', { count: Math.max(0, totalLevels - 1) })}
            </span>
          </div>

          <ul className="lm-bot-list">
            {selectedLesson.levels.map((level, idx) => {
              const completed = isLevelCompleted(selectedLesson.id, level.id);
              const isTheory = level.kind === 'theory';

              return (
                <li key={level.id} className="lm-bot-row">
                  <div className={`lm-learn-icon ${completed ? 'lm-learn-icon--done' : ''}`}>
                    {completed ? (
                      <Check className="h-5 w-5" />
                    ) : isTheory ? (
                      <BookOpen className="h-5 w-5" />
                    ) : (
                      <span className="lm-learn-level-num">{idx + 1}</span>
                    )}
                  </div>

                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>{t('Level {num} · {title}', { num: idx + 1, title: level.title })}</span>
                      <span className={`lm-learn-focus-pill ${isTheory ? 'lm-learn-focus-pill--theory' : ''}`}>
                        {t(FOCUS_LABELS[level.focus])}
                      </span>
                      {completed && <span className="lm-learn-done-pill">{t('Completed')}</span>}
                    </div>
                    <div className="lm-bot-desc">{t(level.subtitle)}</div>
                  </div>

                  <div className="lm-bot-meta">
                    <button
                      type="button"
                      onClick={() => openLevel(selectedLesson, level)}
                      className={`lm-btn lm-btn-sm ${!completed ? 'lm-btn-primary' : ''}`}
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{completed ? t('Replay') : isTheory ? t('Learn') : t('Play')}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    );
  }

  const currentLevelIndex = selectedLesson.levels.findIndex((lv) => lv.id === selectedLevel.id);
  const nextLevel =
    currentLevelIndex >= 0 && currentLevelIndex < selectedLesson.levels.length - 1
      ? selectedLesson.levels[currentLevelIndex + 1]
      : null;

  const isAtLatest = viewIndex === snapshots.length - 1;
  const activePlayerColor = selectedLevel.playerColor;

  const boardDisabled =
    !isAtLatest ||
    isAnimatingReply ||
    isPlayingAntiExample ||
    isBotThinking ||
    phase === 'intro' ||
    phase === 'checkpoint' ||
    phase === 'passed' ||
    phase === 'failed' ||
    activeMistakeDemo !== null ||
    coachMistake !== null ||
    (phase === 'guided' && lastFeedback === 'wrong') ||
    (phase === 'practice' && !isEngineReady);

  const lastMove =
    activeSnap && activeSnap.from && activeSnap.to
      ? { from: activeSnap.from, to: activeSnap.to }
      : null;

  const lastMoveClassification: MoveClassification | null =
    isAtLatest && (lastFeedback === 'wrong' || coachMistake !== null)
      ? 'blunder'
      : isAtLatest && lastFeedback === 'correct'
        ? 'best'
        : null;

  const currentStep = selectedLevel.kind === 'theory' ? selectedLevel.steps[stepIndex] : null;
  const checkpoint = selectedLevel.kind === 'theory' ? selectedLevel.checkpoint : undefined;
  const checkpointOption =
    checkpoint && checkpointSelected !== null ? checkpoint.options[checkpointSelected] : null;

  const drawTarget =
    selectedLevel.kind === 'practice' ? (selectedLevel.drawTargetMoves ?? 10) : 10;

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

  const phaseLabel =
    selectedLevel.kind === 'theory'
      ? phase === 'intro'
        ? t('Level {num} · Introduction', { num: currentLevelIndex + 1 })
        : phase === 'checkpoint'
          ? t('Level {num} · Quick Check', { num: currentLevelIndex + 1 })
          : phase === 'guided'
            ? t('Step {current} of {total}', {
                current: stepIndex + 1,
                total: selectedLevel.steps.length,
              })
            : t('Theory completed!')
      : coachMistake
        ? t('Coach review ({move})', { move: coachMistake.playedSan })
        : phase === 'practice'
          ? isBotThinking
            ? t('Stockfish is thinking…')
            : selectedLevel.objectiveText
          : phase === 'passed'
            ? t('Level completed!')
            : t('Position lost');

  const activeBoardHint =
    phase === 'practice' && coachHint && coachHint.fen === displayedFen ? coachHint : null;

  return (
    <div
      className={`lm-game lm-game--learn ${
        showEvalNow && settings.showEvalBar ? '' : 'lm-game--no-eval'
      } ${phase === 'checkpoint' ? 'lm-game--checkpoint' : ''}`.trim()}
    >
      <div className="lm-game-main">
        <div className="lm-player">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              {selectedLevel.kind === 'theory' ? (
                <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
              ) : (
                <GraduationCap className="h-4 w-4 text-[var(--text-muted)]" />
              )}
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">
                  {selectedLesson.title} · {currentLevelIndex + 1}/{selectedLesson.levels.length}
                </span>
                <span className="lm-rating">{t(FOCUS_LABELS[selectedLevel.focus])}</span>
              </div>
              <div className="lm-player-sub">{phaseLabel}</div>
            </div>
          </div>

          <div className="lm-player-right">
            {selectedLevel.kind === 'practice' &&
            phase === 'practice' &&
            selectedLevel.goal === 'draw' && (
              <span className="lm-rating">
                {practiceMoves >= drawTarget
                  ? t('Hold eval')
                  : t('{current} / {target} moves', { current: practiceMoves, target: drawTarget })}
              </span>
            )}
            <button
              type="button"
              onClick={backToLevels}
              className="lm-btn lm-btn-sm"
              title={t('Back to levels')}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Levels')}</span>
            </button>
          </div>
        </div>

        <div
          className={`lm-panel lm-learn-mobile-prompt ${
            wrongMessage || phase === 'failed' || coachMistake !== null
              ? 'lm-learn-mobile-prompt--error'
              : phase === 'passed' || checkpointOption?.correct
                ? 'lm-learn-mobile-prompt--success'
                : ''
          }`.trim()}
        >
           <div className="lm-learn-mobile-prompt-text">
            {selectedLevel.kind === 'theory' && phase === 'intro' && (
              antiExampleActive && selectedLevel.antiExample
                ? selectedLevel.antiExample.explanation
                : selectedLevel.introText
            )}
            {selectedLevel.kind === 'theory' && phase === 'checkpoint' && checkpoint && (
              checkpointOption ? checkpointOption.feedback : checkpoint.question
            )}
            {selectedLevel.kind === 'theory' &&
              phase === 'guided' &&
              (activeMistakeDemo?.message ?? wrongMessage ?? currentStep?.prompt)}
            {selectedLevel.kind === 'theory' &&
              phase === 'passed' &&
              t('Theory complete! Continue to the practice levels.')}
            {selectedLevel.kind === 'practice' &&
              phase === 'practice' &&
              (coachMistake
                ? `${coachMistake.playedSan}${coachMistake.evalText ? ` (${coachMistake.evalText})` : ''}: ${coachMistake.reason}`
                : selectedLevel.objectiveText)}
            {selectedLevel.kind === 'practice' &&
              phase === 'passed' &&
              (practiceFeedback ?? selectedLevel.successText)}
            {selectedLevel.kind === 'practice' &&
              phase === 'failed' &&
              (practiceFeedback ?? selectedLevel.failureHint)}
          </div>

          <div className="lm-learn-mobile-prompt-actions">
            {activeMistakeDemo && (
              <button
                type="button"
                onClick={handleDismissMistakeDemo}
                className="lm-mobile-live-btn"
              >
                {t('Try again')}
              </button>
            )}
            {coachMistake && (
              <>
                <button
                  type="button"
                  onClick={handleCoachUndo}
                  className="lm-mobile-live-btn"
                  title={t('Undo move and try again')}
                >
                  {t('Undo')}
                </button>
                {coachMistake.bestMove && (
                  <button
                    type="button"
                    onClick={handleCoachShowBestMove}
                    className="lm-icon-btn"
                    title={t('Show best move')}
                    aria-label={t('Show best move')}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                  </button>
                )}
                {hasNextRefutationMove && (
                  <button
                    type="button"
                    onClick={handleCoachStepRefutation}
                    className="lm-icon-btn"
                    title={t('Show refutation')}
                    aria-label={t('Show refutation')}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
             {(phase === 'guided' || phase === 'practice') && !activeMistakeDemo && !isAtLatest && (
              <button
                type="button"
                onClick={() => setViewIndex(snapshots.length - 1)}
                className="lm-mobile-live-btn"
              >
                {t('Active')}
              </button>
            )}
            {phase === 'guided' && !activeMistakeDemo && isAtLatest && !showStepHint && (
              <button
                type="button"
                onClick={() => setShowStepHint(true)}
                className="lm-icon-btn"
                title={t('Show move arrow')}
                aria-label={t('Show move arrow')}
              >
                <Lightbulb className="h-3.5 w-3.5" />
              </button>
            )}
            {isPracticeLevel && (
              <button
                type="button"
                onClick={() => setShowPracticeEval((prev) => !prev)}
                className={`lm-icon-btn ${showPracticeEval ? 'lm-icon-btn--active' : ''}`}
                title={showPracticeEval ? t('Eval bar: On') : t('Show eval bar')}
                aria-label={t('Toggle eval bar')}
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {selectedLevel.kind === 'theory' && phase === 'checkpoint' && checkpoint && (
          <div className="lm-panel lm-learn-mobile-checkpoint">
            <div className="lm-learn-checkpoint-opts">
              {checkpoint.options.map((opt, idx) => {
                const selected = checkpointSelected === idx;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setCheckpointSelected(idx);
                      playSound(opt.correct ? 'move' : 'wrong', settings.soundEnabled);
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
          </div>
        )}

        {snapshots.length > 1 && (
          <div className="lm-panel lm-learn-mobile-moves" aria-label={t('Lesson moves')}>
            <div className="lm-mobile-moves-scroll">
              {snapshots.slice(1).map((snap, idx) => {
                const ply = idx + 1;
                const active = viewIndex === ply;
                return (
                  <button
                    key={`${ply}-${snap.fen}`}
                    type="button"
                    disabled={isAnimatingReply || isPlayingAntiExample}
                    onClick={() => goToViewIndex(ply)}
                    className={`lm-var-move ${active ? 'active' : ''}`}
                  >
                    {snap.san}
                  </button>
                );
              })}
            </div>
            <div className="lm-learn-mobile-nav">
              <button
                type="button"
                onClick={() => goToViewIndex(viewIndex - 1)}
                disabled={viewIndex <= 0 || isAnimatingReply || isPlayingAntiExample}
                className="lm-icon-btn"
                title={t('Previous move')}
                aria-label={t('Previous move')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => goToViewIndex(viewIndex + 1)}
                disabled={viewIndex >= snapshots.length - 1 || isAnimatingReply || isPlayingAntiExample}
                className="lm-icon-btn"
                title={t('Next move')}
                aria-label={t('Next move')}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div className="lm-board-row">
          {showEvalNow && settings.showEvalBar && (
            <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
          )}

          <div className="lm-board-holder">
            <ChessBoardPanel
              fen={displayedFen}
              playerColor={activePlayerColor}
              boardOrientation={boardOrientation}
              disabled={boardDisabled}
              lastMove={lastMove}
              lastMoveClassification={lastMoveClassification}
              hint={activeBoardHint}
              boardShapes={boardShapes}
              onMove={selectedLevel.kind === 'practice' ? handlePracticeMove : handleGuidedMove}
              boardTheme={boardTheme}
              premovesEnabled={false}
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
            {selectedLevel.kind === 'theory' ? (
              phase === 'intro' ? (
                <button
                  type="button"
                  onClick={proceedFromIntro}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{selectedLevel.checkpoint ? t('Continue') : t('Start')}</span>
                </button>
              ) : phase === 'checkpoint' ? (
                <button
                  type="button"
                  onClick={startGuided}
                  disabled={!checkpointOption?.correct}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{t('Start')}</span>
                </button>
              ) : phase === 'passed' && nextLevel ? (
                <button
                  type="button"
                  onClick={() => openLevel(selectedLesson, nextLevel)}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>{t('Next')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startGuided}
                  className="lm-btn lm-btn-sm"
                  title={t('Restart steps')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('Restart')}</span>
                </button>
              )
            ) : coachMistake ? (
              <button
                type="button"
                onClick={handleCoachUndo}
                className="lm-btn lm-btn-primary lm-btn-sm"
                title={t('Undo last move')}
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{t('Undo')}</span>
              </button>
            ) : phase === 'passed' && nextLevel ? (
              <button
                type="button"
                onClick={() => openLevel(selectedLesson, nextLevel)}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>{t('Next')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={restartPractice}
                className="lm-btn lm-btn-sm"
                title={t('Retry position')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('Retry')}</span>
              </button>
            )}

            {selectedLevel.kind === 'theory' ? (
              phase === 'intro' && selectedLevel.antiExample ? (
                antiExampleActive ? (
                  <button
                    type="button"
                    onClick={resetIntro}
                    className="lm-btn lm-btn-sm"
                    title={t('Reset intro position')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t('Reset')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={playAntiExample}
                    className="lm-btn lm-btn-sm"
                    title={selectedLevel.antiExample.label}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t('Why not?')}</span>
                  </button>
                )
              ) : activeMistakeDemo ? (
                <button
                  type="button"
                  onClick={handleDismissMistakeDemo}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>{t('Retry')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowStepHint(true)}
                  disabled={phase !== 'guided' || !isAtLatest || showStepHint}
                  className="lm-btn lm-btn-sm"
                  title={t('Show move arrow')}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{t('Hint')}</span>
                </button>
              )
            ) : coachMistake ? (
              <button
                type="button"
                onClick={handleCoachShowBestMove}
                disabled={!coachMistake.bestMove}
                className="lm-btn lm-btn-sm"
                title={t('Show best move arrow')}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>{t('Best')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openTheoryLevel}
                className="lm-btn lm-btn-sm"
                title={t('Review theory steps')}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t('Theory')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              className="lm-btn lm-btn-sm"
              title={t('Flip board')}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{t('Flip')}</span>
            </button>

            <button
              type="button"
              onClick={backToLevels}
              className="lm-btn lm-btn-sm"
              title={t('All levels in topic')}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Levels')}</span>
            </button>
          </div>
        </div>
      </div>

      <aside className="lm-game-side">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>
              {selectedLevel.kind === 'theory'
                ? phase === 'intro'
                  ? t('Overview')
                  : phase === 'checkpoint'
                    ? t('Quick check')
                    : phase === 'guided'
                      ? t('Guided steps · {current}/{total}', { current: stepIndex + 1, total: selectedLevel.steps.length })
                      : t('Theory complete')
                : t('Level {num} · {title}', { num: currentLevelIndex + 1, title: selectedLevel.title })}
            </span>
            <span className="lm-rating normal-case tracking-normal">
              {t(FOCUS_LABELS[selectedLevel.focus])}
            </span>
          </div>

          <div className="lm-panel-body lm-learn-card-body">
            {selectedLevel.kind === 'theory' && phase === 'intro' && (
              <>
                <p className="lm-learn-text">
                  {antiExampleActive && selectedLevel.antiExample
                    ? selectedLevel.antiExample.explanation
                    : selectedLevel.introText}
                </p>

                {selectedLevel.antiExample && (
                  antiExampleActive ? (
                    <button
                      type="button"
                      onClick={resetIntro}
                      className="lm-btn lm-btn-sm lm-btn-block"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t('Reset board')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={playAntiExample}
                      className="lm-btn lm-btn-sm lm-btn-block"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{selectedLevel.antiExample.label}</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={proceedFromIntro}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{selectedLevel.checkpoint ? t('Continue') : t('Start guided steps')}</span>
                </button>
              </>
            )}

            {selectedLevel.kind === 'theory' && phase === 'checkpoint' && checkpoint && (
              <>
                <p className="lm-learn-text font-medium">{checkpoint.question}</p>

                <div className="lm-learn-checkpoint-opts">
                  {checkpoint.options.map((opt, idx) => {
                    const selected = checkpointSelected === idx;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setCheckpointSelected(idx);
                          playSound(opt.correct ? 'move' : 'wrong', settings.soundEnabled);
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

                {checkpointOption && (
                  <div
                    className={`lm-puzzle-banner ${
                      checkpointOption.correct
                        ? 'lm-puzzle-banner--success'
                        : 'lm-puzzle-banner--error'
                    }`}
                  >
                    {checkpointOption.correct ? (
                      <Check className="h-4 w-4 shrink-0" />
                    ) : (
                      <X className="h-4 w-4 shrink-0" />
                    )}
                    <span>{checkpointOption.feedback}</span>
                  </div>
                )}

                {checkpointOption?.correct && (
                  <button
                    type="button"
                    onClick={startGuided}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>{t('Start guided steps')}</span>
                  </button>
                )}
              </>
            )}

            {selectedLevel.kind === 'theory' && phase === 'guided' && currentStep && (
              <>
                <p className="lm-learn-text">{currentStep.prompt}</p>

                {activeMistakeDemo ? (
                  <>
                    <div className="lm-puzzle-banner lm-puzzle-banner--error">
                      <X className="h-4 w-4 shrink-0" />
                      <span>{activeMistakeDemo.message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDismissMistakeDemo}
                      className="lm-btn lm-btn-primary lm-btn-block"
                    >
                      <Undo2 className="h-4 w-4" />
                      <span>{t('Try again')}</span>
                    </button>
                  </>
                ) : (
                  <>
                    {wrongMessage && (
                      <div className="lm-puzzle-banner lm-puzzle-banner--error">
                        <X className="h-4 w-4 shrink-0" />
                        <span>{wrongMessage}</span>
                      </div>
                    )}

                    {!isAtLatest && (
                      <button
                        type="button"
                        onClick={() => setViewIndex(snapshots.length - 1)}
                        className="lm-btn lm-btn-sm lm-btn-block"
                      >
                        {t('Return to active step')}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowStepHint(true)}
                      disabled={!isAtLatest || showStepHint}
                      className="lm-btn lm-btn-sm lm-btn-block"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>{showStepHint ? t('Hint shown') : t('Show hint')}</span>
                    </button>
                  </>
                )}
              </>
            )}

              {selectedLevel.kind === 'theory' && phase === 'passed' && (
                <>
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{t('All guided steps completed!')}</span>
                  </div>
                  <p className="lm-learn-text">
                    {t('Now put this concept into practice across 5 positions against Stockfish.')}
                  </p>
                  <div className="lm-puzzle-post-actions">
                    {nextLevel && (
                      <button
                        type="button"
                        onClick={() => openLevel(selectedLesson, nextLevel)}
                        className="lm-btn lm-btn-primary lm-btn-block"
                      >
                        <ArrowRight className="h-4 w-4" />
                        <span>{t('Next: {title}', { title: nextLevel.title })}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={backToLevels}
                      className="lm-btn lm-btn-secondary lm-btn-block"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>{t('All levels')}</span>
                    </button>
                  </div>
                </>
              )}

              {selectedLevel.kind === 'practice' && phase === 'practice' && (
                <>
                  {coachMistake ? (
                    <>
                      <div className="lm-puzzle-banner lm-puzzle-banner--error">
                        <X className="h-4 w-4 shrink-0" />
                        <span>
                          <strong>{coachMistake.playedSan}</strong>
                          {coachMistake.evalText ? ` (${coachMistake.evalText})` : ''} -{' '}
                          {coachMistake.reason}
                        </span>
                      </div>

                      <div className="lm-learn-coach-actions">
                        <button
                          type="button"
                          onClick={handleCoachUndo}
                          className="lm-btn lm-btn-primary lm-btn-block"
                        >
                          <Undo2 className="h-4 w-4" />
                          <span>{t('Undo & try again')}</span>
                        </button>

                        {coachMistake.bestMove && (
                          <button
                            type="button"
                            onClick={handleCoachShowBestMove}
                            className="lm-btn lm-btn-sm lm-btn-block"
                          >
                            <Lightbulb className="h-3.5 w-3.5" />
                            <span>{t('Show best move')}</span>
                          </button>
                        )}

                        {hasNextRefutationMove && (
                          <button
                            type="button"
                            onClick={handleCoachStepRefutation}
                            className="lm-btn lm-btn-sm lm-btn-block"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{t('Show refutation')}</span>
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="lm-learn-text">{selectedLevel.subtitle}</p>
                      <div className="lm-puzzle-banner">
                        <Flag className="h-4 w-4 shrink-0 text-[var(--green)]" />
                        <span>{selectedLevel.objectiveText}</span>
                      </div>

                      {selectedLevel.goal === 'draw' && (
                        <div className="lm-learn-progress-wrap">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span className="lm-muted">{t('Defense progress')}</span>
                            <span className="lm-mono">
                              {practiceMoves >= drawTarget
                                ? t('Hold eval')
                                : t('{current} / {target} moves', { current: practiceMoves, target: drawTarget })}
                            </span>
                          </div>
                          <div className="lm-progress">
                            <div
                              className="lm-progress-bar"
                              style={{
                                width: `${Math.min(100, Math.round((practiceMoves / drawTarget) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}

                    {!isAtLatest && (
                      <button
                        type="button"
                        onClick={() => setViewIndex(snapshots.length - 1)}
                        className="lm-btn lm-btn-sm lm-btn-block"
                      >
                        {t('Return to active position')}
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowPracticeEval((prev) => !prev)}
                  className={`lm-btn lm-btn-sm lm-btn-block ${
                    showPracticeEval ? 'lm-btn-primary' : ''
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{showPracticeEval ? t('Eval bar: On') : t('Show eval bar')}</span>
                </button>
              </>
            )}

            {selectedLevel.kind === 'practice' && phase === 'passed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>{practiceFeedback ?? selectedLevel.successText}</span>
                </div>
                <div className="lm-puzzle-post-actions">
                  {nextLevel && (
                    <button
                      type="button"
                      onClick={() => openLevel(selectedLesson, nextLevel)}
                      className="lm-btn lm-btn-primary lm-btn-block"
                    >
                      <ArrowRight className="h-4 w-4" />
                      <span>{t('Next: {title}', { title: nextLevel.title })}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPracticeEval((prev) => !prev)}
                    className={`lm-btn lm-btn-sm lm-btn-block ${
                      showPracticeEval ? 'lm-btn-primary' : ''
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>{showPracticeEval ? t('Engine analysis: On') : t('Analyze with Stockfish')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={restartPractice}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{t('Practice again')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={backToLevels}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{t('All levels')}</span>
                  </button>
                </div>
              </>
            )}

            {selectedLevel.kind === 'practice' && phase === 'failed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{practiceFeedback ?? selectedLevel.failureHint}</span>
                </div>
                {challengeBestMove && (
                  <div className="lm-puzzle-banner">
                    <Lightbulb className="h-4 w-4 shrink-0 text-[var(--amber)]" />
                    <span>
                      {tr('Best move was')}{' '}
                      <strong className="lm-mono">
                        {challengeBestMove.from}→{challengeBestMove.to}
                      </strong>
                    </span>
                  </div>
                )}
                <div className="lm-puzzle-post-actions">
                  <button
                    type="button"
                    onClick={restartPractice}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{t('Retry level')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPracticeEval((prev) => !prev)}
                    className={`lm-btn lm-btn-sm lm-btn-block ${
                      showPracticeEval ? 'lm-btn-primary' : ''
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>{showPracticeEval ? t('Engine analysis: On') : t('Analyze with Stockfish')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openTheoryLevel}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>{t('Review theory')}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Moves')}</span>
            <div className="lm-move-nav">
              <button
                type="button"
                onClick={() => goToViewIndex(viewIndex - 1)}
                disabled={viewIndex <= 0 || isAnimatingReply || isPlayingAntiExample}
                className="lm-icon-btn"
                title={t('Previous move')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => goToViewIndex(viewIndex + 1)}
                disabled={viewIndex >= snapshots.length - 1 || isAnimatingReply || isPlayingAntiExample}
                className="lm-icon-btn"
                title={t('Next move')}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-puzzle-line">
            {snapshots.length <= 1 ? (
              <span className="lm-muted">
                {phase === 'intro' || phase === 'checkpoint'
                  ? t('Continue to begin the guided steps.')
                  : t('Make your move on the board.')}
              </span>
            ) : (
              snapshots.slice(1).map((snap, idx) => {
                const ply = idx + 1;
                const active = viewIndex === ply;
                return (
                  <button
                    key={`${ply}-${snap.fen}`}
                    type="button"
                    disabled={isAnimatingReply || isPlayingAntiExample}
                    onClick={() => goToViewIndex(ply)}
                    className={`lm-var-move ${active ? 'active' : ''}`}
                  >
                    {snap.san}
                  </button>
                );
              })
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
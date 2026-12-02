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
  Flag,
  GraduationCap,
  Lightbulb,
  Play,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { useLearnProgress } from '../hooks/useLearnProgress';
import type { useStockfish } from '../hooks/useStockfish';
import {
  BOARD_THEMES,
  BOT_PRESETS,
  type BoardShape,
  type EvalInfo,
  type LearnCategoryId,
  type LearnLesson,
  type LearnLevel,
  type LearnLevelFocus,
  type MoveClassification,
} from '../types/chess';
import { LEARN_CATEGORIES, LEARN_LESSONS } from '../lessons';
import { playChessMoveSound, playSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';

type Engine = ReturnType<typeof useStockfish>;

type LevelPhase = 'intro' | 'guided' | 'practice' | 'passed' | 'failed';

interface LearnSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
}

interface LearnWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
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

function isDrawHeld(ev: EvalInfo, playerColor: 'w' | 'b'): boolean {
  const signed = playerColor === 'w' ? ev.value : -ev.value;
  if (ev.type === 'mate') return signed > 0;
  return signed >= -100;
}

function isDrawLost(ev: EvalInfo, playerColor: 'w' | 'b'): boolean {
  const signed = playerColor === 'w' ? ev.value : -ev.value;
  if (ev.type === 'mate') return signed < 0;
  return signed <= -160;
}

function isWinLost(ev: EvalInfo, playerColor: 'w' | 'b'): boolean {
  const signed = playerColor === 'w' ? ev.value : -ev.value;
  if (ev.type === 'mate') return signed < 0;
  return signed < 140;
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

export function LearnWorkspace({
  settings,
  engine,
  isEngineReady,
  onLessonActiveChange,
}: LearnWorkspaceProps) {
  const { evalInfo, evaluatePosition, evaluateFenOnce, requestBotMove, cancelBotMove, cancelReview } =
    engine;
  const { isLevelCompleted, markLevelCompleted } = useLearnProgress();

  const [selectedCategoryId, setSelectedCategoryId] = useState<LearnCategoryId | null>(null);
  const [selectedLesson, setSelectedLesson] = useState<LearnLesson | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<LearnLevel | null>(null);

  const [phase, setPhase] = useState<LevelPhase>('intro');
  const [stepIndex, setStepIndex] = useState(0);
  const [showStepHint, setShowStepHint] = useState(false);
  const [snapshots, setSnapshots] = useState<LearnSnapshot[]>([]);
  const [viewIndex, setViewIndex] = useState(0);
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [lastFeedback, setLastFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [wrongMessage, setWrongMessage] = useState<string | null>(null);
  const [isAnimatingReply, setIsAnimatingReply] = useState(false);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [practiceMoves, setPracticeMoves] = useState(0);
  const [practiceFeedback, setPracticeFeedback] = useState<string | null>(null);
  const [showPracticeEval, setShowPracticeEval] = useState(false);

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
  }, [cancelBotMove, cancelReview, clearTimers]);

  useEffect(() => {
    return () => {
      stopAsyncWork();
    };
  }, [stopAsyncWork]);

  const openLevel = useCallback(
    (lesson: LearnLesson, level: LearnLevel, startGuidedImmediately = false) => {
      stopAsyncWork();
      setSelectedLesson(lesson);
      setSelectedLevel(level);
      setStepIndex(0);
      setShowStepHint(false);
      setLastFeedback('none');
      setWrongMessage(null);
      setPracticeMoves(0);
      setPracticeFeedback(null);
      setShowPracticeEval(false);
      setBoardOrientation(level.boardOrientation);

      if (level.kind === 'theory') {
        const startFen = startGuidedImmediately ? level.guidedStartFen : level.introFen;
        setPhase(startGuidedImmediately ? 'guided' : 'intro');
        setSnapshots([{ fen: startFen, san: null, from: null, to: null }]);
        setViewIndex(0);
      } else {
        setPhase('practice');
        setSnapshots([{ fen: level.startFen, san: null, from: null, to: null }]);
        setViewIndex(0);
      }
    },
    [stopAsyncWork]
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
    setShowPracticeEval(false);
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
    setSelectedLevel(null);
  }, [stopAsyncWork]);

  const backToLessons = useCallback(() => {
    stopAsyncWork();
    setSelectedLevel(null);
    setSelectedLesson(null);
  }, [stopAsyncWork]);

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const fallbackFen =
    selectedLevel?.kind === 'theory'
      ? selectedLevel.introFen
      : selectedLevel?.kind === 'practice'
        ? selectedLevel.startFen
        : new Chess().fen();
  const displayedFen = activeSnap?.fen ?? fallbackFen;
  const displayedChess = useMemo(() => new Chess(displayedFen), [displayedFen]);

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

  const handleGuidedMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!selectedLesson || !selectedLevel || selectedLevel.kind !== 'theory') return false;
      if (phase !== 'guided' || isAnimatingReply) return false;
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

      if (playedUci !== step.expectedMove) {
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
        }, 550);

        return true;
      }

      setWrongMessage(null);
      setShowStepHint(false);
      setLastFeedback('correct');
      const nextSnapshots = [...snapshots, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      playChessMoveSound(chess, mv, settings.soundEnabled);

      const isLastStep = stepIndex >= selectedLevel.steps.length - 1;

      if (step.replyMove) {
        setIsAnimatingReply(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          const replyChess = new Chess(nextFen);
          try {
            const replyMv = replyChess.move(parseUci(step.replyMove!));
            const afterReplyFen = replyChess.fen();
            playChessMoveSound(replyChess, replyMv, settings.soundEnabled);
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
      if (phase !== 'practice' || isBotThinking || !isEngineReady) return false;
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

      const nextFen = chess.fen();
      const sessionId = sessionRef.current;
      const nextSnapshots = [...snapshots, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      setLastFeedback('none');
      setPracticeFeedback(null);

      if (chess.isCheckmate()) {
        const playerWon = chess.turn() !== selectedLevel.playerColor;
        if (selectedLevel.goal === 'win' && playerWon) {
          setPhase('passed');
          setPracticeFeedback(selectedLevel.successText);
          markLevelCompleted(selectedLesson.id, selectedLevel.id);
          playSound('win', settings.soundEnabled);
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
        } else {
          setPhase('failed');
          setPracticeFeedback(selectedLevel.failureHint);
          playSound('draw', settings.soundEnabled);
        }
        return true;
      }

      playChessMoveSound(chess, mv, settings.soundEnabled);
      setIsBotThinking(true);

      const nextMoveCount = practiceMoves + 1;
      setPracticeMoves(nextMoveCount);

      void evaluateFenOnce(nextFen).then((ev) => {
        if (sessionRef.current !== sessionId) return;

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

        if (selectedLevel.winOnSafePromotion && mv.promotion === 'q') {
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

        let blundered = false;
        if (ev) {
          if (selectedLevel.goal === 'draw') {
            if (isDrawLost(ev, selectedLevel.playerColor)) {
              blundered = true;
            } else {
              const target = selectedLevel.drawTargetMoves ?? 8;
              if (nextMoveCount >= target && isDrawHeld(ev, selectedLevel.playerColor)) {
                setIsBotThinking(false);
                setPhase('passed');
                setPracticeFeedback(selectedLevel.successText);
                markLevelCompleted(selectedLesson.id, selectedLevel.id);
                playSound('solved', settings.soundEnabled);
                return;
              }
            }
          } else if (isWinLost(ev, selectedLevel.playerColor)) {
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

              if (replyChess.isCheckmate()) {
                setPhase('failed');
                setPracticeFeedback(selectedLevel.failureHint);
                playSound('loss', settings.soundEnabled);
              } else if (replyChess.isStalemate() || replyChess.isDraw()) {
                if (selectedLevel.goal === 'draw') {
                  setPhase('passed');
                  setPracticeFeedback(selectedLevel.successText);
                  markLevelCompleted(selectedLesson.id, selectedLevel.id);
                  playSound('solved', settings.soundEnabled);
                } else {
                  setPhase('failed');
                  setPracticeFeedback(selectedLevel.failureHint);
                  playSound('draw', settings.soundEnabled);
                }
              } else if (blundered) {
                playChessMoveSound(replyChess, replyMv, settings.soundEnabled);
                setPhase('failed');
                setPracticeFeedback(selectedLevel.failureHint);
                scheduleTimer(() => {
                  if (sessionRef.current === sessionId) {
                    playSound('wrong', settings.soundEnabled);
                  }
                }, 200);
              } else {
                playChessMoveSound(replyChess, replyMv, settings.soundEnabled);
              }
            } catch {
              setIsBotThinking(false);
              if (blundered) {
                setPhase('failed');
                setPracticeFeedback(selectedLevel.failureHint);
                playSound('wrong', settings.soundEnabled);
              }
            }
          },
          { minDelayMs: 250 }
        );
      });

      return true;
    },
    [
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

  useEffect(() => {
    if (!selectedLevel || isAnimatingReply) return;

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
        setViewIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAnimatingReply, selectedLevel, snapshots.length]);

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardShapes = useMemo<BoardShape[]>(() => {
    if (!selectedLevel || selectedLevel.kind !== 'theory') return [];
    if (phase === 'intro' && viewIndex === 0) {
      return selectedLevel.introShapes ?? [];
    }
    if (phase === 'guided' && viewIndex === snapshots.length - 1 && lastFeedback !== 'wrong') {
      const step = selectedLevel.steps[stepIndex];
      if (!step) return [];
      const context = step.contextShapes ?? [];
      return showStepHint ? [...context, ...step.shapes] : context;
    }
    return [];
  }, [lastFeedback, phase, selectedLevel, showStepHint, snapshots.length, stepIndex, viewIndex]);

  const totalLevelsAll = useMemo(
    () => LEARN_LESSONS.reduce((acc, lesson) => acc + lesson.levels.length, 0),
    []
  );
  const completedLevelsAll = useMemo(
    () =>
      LEARN_LESSONS.reduce(
        (acc, lesson) =>
          acc + lesson.levels.filter((lv) => isLevelCompleted(lesson.id, lv.id)).length,
        0
      ),
    [isLevelCompleted]
  );

  if (!selectedLesson) {
    const activeCategory = selectedCategoryId
      ? LEARN_CATEGORIES.find((c) => c.id === selectedCategoryId) ?? null
      : null;

    if (!activeCategory) {
      return (
        <div className="lm-learn">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>Learn</span>
              <span className="lm-rating normal-case tracking-normal">
                {completedLevelsAll} / {totalLevelsAll} completed
              </span>
            </div>

            <div className="lm-lobby-top">
              <div>
                <h1 className="lm-lobby-title">Interactive Chess Lessons</h1>
                <p className="lm-lobby-sub">
                  Choose a section to master essential concepts step by step, then test yourself
                  across progressive positions against Stockfish.
                </p>
              </div>
            </div>
          </section>

          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>Sections</span>
              <span className="lm-muted normal-case tracking-normal">
                {LEARN_CATEGORIES.length} sections
              </span>
            </div>

            <ul className="lm-bot-list">
              {LEARN_CATEGORIES.map((category) => {
                const categoryLessons = LEARN_LESSONS.filter((l) => l.categoryId === category.id);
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
                      onClick={() => setSelectedCategoryId(category.id)}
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
                          <span>{category.title}</span>
                          <span className="lm-rating">
                            {doneCount} / {totalCount}
                          </span>
                          {allDone && <span className="lm-learn-done-pill">Completed</span>}
                        </div>
                        <div className="lm-bot-desc">{category.description}</div>
                      </div>

                      <div className="lm-bot-meta">
                        <span className="lm-bot-style">{categoryLessons.length} topics</span>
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

    const categoryLessons = LEARN_LESSONS.filter((l) => l.categoryId === activeCategory.id);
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
              onClick={() => setSelectedCategoryId(null)}
              className="lm-btn lm-btn-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All sections</span>
            </button>
            <span className="lm-rating normal-case tracking-normal">
              {catDone} / {catTotal} completed
            </span>
          </div>

          <div className="lm-lobby-top">
            <div>
              <h1 className="lm-lobby-title">{activeCategory.title}</h1>
              <p className="lm-lobby-sub">{activeCategory.description}</p>
            </div>
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>Topics</span>
            <span className="lm-muted normal-case tracking-normal">
              {categoryLessons.length} topics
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
                    onClick={() => setSelectedLesson(lesson)}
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
                        <span>{lesson.title}</span>
                        <span className="lm-rating">
                          {doneLevels} / {totalLevels}
                        </span>
                        {completed && <span className="lm-learn-done-pill">Completed</span>}
                      </div>
                      <div className="lm-bot-desc">{lesson.subtitle}</div>
                    </div>

                    <div className="lm-bot-meta">
                      <span className="lm-bot-style">{lesson.goalLabel}</span>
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
      LEARN_CATEGORIES.find((c) => c.id === selectedLesson.categoryId)?.title ?? 'Topics';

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
              <span>{categoryTitle}</span>
            </button>
            <span className="lm-rating normal-case tracking-normal">
              {doneLevels} / {totalLevels} completed
            </span>
          </div>

          <div className="lm-lobby-top">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="lm-lobby-title">{selectedLesson.title}</h1>
                <span className="lm-rating">{selectedLesson.badge}</span>
              </div>
              <p className="lm-lobby-sub">{selectedLesson.summary}</p>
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
            <span>Levels</span>
            <span className="lm-muted normal-case tracking-normal">
              Explanation &amp; {Math.max(0, totalLevels - 1)} positions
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
                      <span>
                        {isTheory ? `Level ${idx + 1} · ${level.title}` : `Level ${idx + 1} · ${level.title}`}
                      </span>
                      <span className={`lm-learn-focus-pill ${isTheory ? 'lm-learn-focus-pill--theory' : ''}`}>
                        {FOCUS_LABELS[level.focus]}
                      </span>
                      {completed && <span className="lm-learn-done-pill">Completed</span>}
                    </div>
                    <div className="lm-bot-desc">{level.subtitle}</div>
                  </div>

                  <div className="lm-bot-meta">
                    <button
                      type="button"
                      onClick={() => openLevel(selectedLesson, level)}
                      className={`lm-btn lm-btn-sm ${!completed ? 'lm-btn-primary' : ''}`}
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{completed ? 'Replay' : isTheory ? 'Learn' : 'Play'}</span>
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
    isBotThinking ||
    phase === 'intro' ||
    phase === 'passed' ||
    phase === 'failed' ||
    (phase === 'guided' && lastFeedback === 'wrong') ||
    (phase === 'practice' && !isEngineReady);

  const lastMove =
    activeSnap && activeSnap.from && activeSnap.to
      ? { from: activeSnap.from, to: activeSnap.to }
      : null;

  const lastMoveClassification: MoveClassification | null =
    lastFeedback === 'wrong' ? 'blunder' : lastFeedback === 'correct' ? 'best' : null;

  const currentStep = selectedLevel.kind === 'theory' ? selectedLevel.steps[stepIndex] : null;
  const drawTarget =
    selectedLevel.kind === 'practice' ? (selectedLevel.drawTargetMoves ?? 8) : 8;

  const phaseLabel =
    selectedLevel.kind === 'theory'
      ? phase === 'intro'
        ? `Level ${currentLevelIndex + 1} · Introduction`
        : phase === 'guided'
          ? `Step ${stepIndex + 1} of ${selectedLevel.steps.length}`
          : 'Theory completed!'
      : phase === 'practice'
        ? isBotThinking
          ? 'Stockfish is thinking…'
          : selectedLevel.objectiveText
        : phase === 'passed'
          ? 'Level completed!'
          : 'Position lost';

  return (
    <div className={`lm-game ${showEvalNow && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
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
                <span className="lm-rating">{FOCUS_LABELS[selectedLevel.focus]}</span>
              </div>
              <div className="lm-player-sub">{phaseLabel}</div>
            </div>
          </div>

          <div className="lm-player-right">
            {selectedLevel.kind === 'practice' &&
              phase === 'practice' &&
              selectedLevel.goal === 'draw' && (
                <span className="lm-rating">
                  {Math.min(practiceMoves, drawTarget)} / {drawTarget} moves
                </span>
              )}
            <button
              type="button"
              onClick={backToLevels}
              className="lm-btn lm-btn-sm"
              title="Back to levels"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Levels</span>
            </button>
          </div>
        </div>

        <div
          className={`lm-panel lm-learn-mobile-prompt ${
            wrongMessage || phase === 'failed'
              ? 'lm-learn-mobile-prompt--error'
              : phase === 'passed'
                ? 'lm-learn-mobile-prompt--success'
                : ''
          }`.trim()}
        >
          <div className="lm-learn-mobile-prompt-text">
            {selectedLevel.kind === 'theory' && phase === 'intro' && selectedLevel.introText}
            {selectedLevel.kind === 'theory' &&
              phase === 'guided' &&
              (wrongMessage ?? currentStep?.prompt)}
            {selectedLevel.kind === 'theory' &&
              phase === 'passed' &&
              'Theory complete! Continue to the practice levels.'}
            {selectedLevel.kind === 'practice' &&
              phase === 'practice' &&
              selectedLevel.objectiveText}
            {selectedLevel.kind === 'practice' &&
              phase === 'passed' &&
              (practiceFeedback ?? selectedLevel.successText)}
            {selectedLevel.kind === 'practice' &&
              phase === 'failed' &&
              (practiceFeedback ?? selectedLevel.failureHint)}
          </div>

          <div className="lm-learn-mobile-prompt-actions">
            {phase === 'guided' && !isAtLatest && (
              <button
                type="button"
                onClick={() => setViewIndex(snapshots.length - 1)}
                className="lm-mobile-live-btn"
              >
                Active
              </button>
            )}
            {phase === 'guided' && isAtLatest && !showStepHint && (
              <button
                type="button"
                onClick={() => setShowStepHint(true)}
                className="lm-icon-btn"
                title="Show move arrow"
                aria-label="Show move arrow"
              >
                <Lightbulb className="h-3.5 w-3.5" />
              </button>
            )}
            {isPracticeLevel && (
              <button
                type="button"
                onClick={() => setShowPracticeEval((prev) => !prev)}
                className={`lm-icon-btn ${showPracticeEval ? 'lm-icon-btn--active' : ''}`}
                title={showPracticeEval ? 'Eval bar: On' : 'Show eval bar'}
                aria-label="Toggle eval bar"
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {snapshots.length > 1 && (
          <div className="lm-panel lm-learn-mobile-moves" aria-label="Lesson moves">
            <div className="lm-mobile-moves-scroll">
              {snapshots.slice(1).map((snap, idx) => {
                const ply = idx + 1;
                const active = viewIndex === ply;
                return (
                  <button
                    key={`${ply}-${snap.fen}`}
                    type="button"
                    disabled={isAnimatingReply}
                    onClick={() => setViewIndex(ply)}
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
                onClick={() => setViewIndex((prev) => Math.max(0, prev - 1))}
                disabled={viewIndex <= 0 || isAnimatingReply}
                className="lm-icon-btn"
                title="Previous move"
                aria-label="Previous move"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1))}
                disabled={viewIndex >= snapshots.length - 1 || isAnimatingReply}
                className="lm-icon-btn"
                title="Next move"
                aria-label="Next move"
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
              boardShapes={boardShapes}
              onMove={selectedLevel.kind === 'practice' ? handlePracticeMove : handleGuidedMove}
              boardTheme={boardTheme}
              premovesEnabled={false}
              showCoordinates={settings.showCoordinates}
              pieceAnimation={settings.pieceAnimation}
              highlightLastMove={settings.highlightLastMove}
              autoQueen={settings.autoQueen}
            />
          </div>
        </div>

        <div className="lm-panel lm-toolbar">
          <div className="lm-toolbar-actions">
            {selectedLevel.kind === 'theory' ? (
              phase === 'intro' ? (
                <button
                  type="button"
                  onClick={startGuided}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Start</span>
                </button>
              ) : phase === 'passed' && nextLevel ? (
                <button
                  type="button"
                  onClick={() => openLevel(selectedLesson, nextLevel)}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>Next</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startGuided}
                  className="lm-btn lm-btn-sm"
                  title="Restart steps"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restart</span>
                </button>
              )
            ) : phase === 'passed' && nextLevel ? (
              <button
                type="button"
                onClick={() => openLevel(selectedLesson, nextLevel)}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>Next</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={restartPractice}
                className="lm-btn lm-btn-sm"
                title="Retry position"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            )}

            {selectedLevel.kind === 'theory' ? (
              <button
                type="button"
                onClick={() => setShowStepHint(true)}
                disabled={phase !== 'guided' || !isAtLatest || showStepHint}
                className="lm-btn lm-btn-sm"
                title="Show move arrow"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Hint</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openTheoryLevel}
                className="lm-btn lm-btn-sm"
                title="Review theory steps"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Theory</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              className="lm-btn lm-btn-sm"
              title="Flip board"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Flip</span>
            </button>

            <button
              type="button"
              onClick={backToLevels}
              className="lm-btn lm-btn-sm"
              title="All levels in topic"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Levels</span>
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
                  ? 'Overview'
                  : phase === 'guided'
                    ? `Guided steps · ${stepIndex + 1}/${selectedLevel.steps.length}`
                    : 'Theory complete'
                : `Level ${currentLevelIndex + 1} · ${selectedLevel.title}`}
            </span>
            <span className="lm-rating normal-case tracking-normal">
              {FOCUS_LABELS[selectedLevel.focus]}
            </span>
          </div>

          <div className="lm-panel-body lm-learn-card-body">
            {selectedLevel.kind === 'theory' && phase === 'intro' && (
              <>
                <p className="lm-learn-text">{selectedLevel.introText}</p>
                <button
                  type="button"
                  onClick={startGuided}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start guided steps</span>
                </button>
              </>
            )}

            {selectedLevel.kind === 'theory' && phase === 'guided' && currentStep && (
              <>
                <p className="lm-learn-text">{currentStep.prompt}</p>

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
                    Return to active step
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowStepHint(true)}
                  disabled={!isAtLatest || showStepHint}
                  className="lm-btn lm-btn-sm lm-btn-block"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{showStepHint ? 'Hint shown' : 'Show hint'}</span>
                </button>
              </>
            )}

            {selectedLevel.kind === 'theory' && phase === 'passed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>All guided steps completed!</span>
                </div>
                <p className="lm-learn-text">
                  Now put this concept into practice across 5 positions against Stockfish.
                </p>
                <div className="lm-puzzle-post-actions">
                  {nextLevel && (
                    <button
                      type="button"
                      onClick={() => openLevel(selectedLesson, nextLevel)}
                      className="lm-btn lm-btn-primary lm-btn-block"
                    >
                      <ArrowRight className="h-4 w-4" />
                      <span>Next: {nextLevel.title}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={backToLevels}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>All levels</span>
                  </button>
                </div>
              </>
            )}

            {selectedLevel.kind === 'practice' && phase === 'practice' && (
              <>
                <p className="lm-learn-text">{selectedLevel.subtitle}</p>
                <div className="lm-puzzle-banner">
                  <Flag className="h-4 w-4 shrink-0 text-[var(--green)]" />
                  <span>{selectedLevel.objectiveText}</span>
                </div>

                {selectedLevel.goal === 'draw' && (
                  <div className="lm-learn-progress-wrap">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="lm-muted">Defense progress</span>
                      <span className="lm-mono">
                        {Math.min(practiceMoves, drawTarget)} / {drawTarget}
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

                <button
                  type="button"
                  onClick={() => setShowPracticeEval((prev) => !prev)}
                  className={`lm-btn lm-btn-sm lm-btn-block ${
                    showPracticeEval ? 'lm-btn-primary' : ''
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{showPracticeEval ? 'Eval bar: On' : 'Show eval bar'}</span>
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
                      <span>Next: {nextLevel.title}</span>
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
                    <span>{showPracticeEval ? 'Engine analysis: On' : 'Analyze with Stockfish'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={restartPractice}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Practice again</span>
                  </button>
                  <button
                    type="button"
                    onClick={backToLevels}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>All levels</span>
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
                <div className="lm-puzzle-post-actions">
                  <button
                    type="button"
                    onClick={restartPractice}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Retry level</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPracticeEval((prev) => !prev)}
                    className={`lm-btn lm-btn-sm lm-btn-block ${
                      showPracticeEval ? 'lm-btn-primary' : ''
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>{showPracticeEval ? 'Engine analysis: On' : 'Analyze with Stockfish'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openTheoryLevel}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>Review theory</span>
                  </button>
                </div>
              </>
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
                disabled={viewIndex <= 0 || isAnimatingReply}
                className="lm-icon-btn"
                title="Previous move"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1))}
                disabled={viewIndex >= snapshots.length - 1 || isAnimatingReply}
                className="lm-icon-btn"
                title="Next move"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-puzzle-line">
            {snapshots.length <= 1 ? (
              <span className="lm-muted">
                {phase === 'intro' ? 'Press Start to begin the lesson.' : 'Make your move on the board.'}
              </span>
            ) : (
              snapshots.slice(1).map((snap, idx) => {
                const ply = idx + 1;
                const active = viewIndex === ply;
                return (
                  <button
                    key={`${ply}-${snap.fen}`}
                    type="button"
                    disabled={isAnimatingReply}
                    onClick={() => setViewIndex(ply)}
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
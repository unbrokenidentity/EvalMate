import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Flag,
  GraduationCap,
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
  type MoveClassification,
} from '../types/chess';
import { LEARN_CATEGORIES, LEARN_LESSONS } from '../utils/learnLessons';
import { playChessMoveSound, playSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';

type Engine = ReturnType<typeof useStockfish>;

type LessonPhase = 'intro' | 'guided' | 'ready' | 'practice' | 'passed' | 'failed';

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
  return signed <= -180;
}

function isWinLost(ev: EvalInfo, playerColor: 'w' | 'b'): boolean {
  const signed = playerColor === 'w' ? ev.value : -ev.value;
  if (ev.type === 'mate') return signed < 0;
  return signed < 180;
}

export function LearnWorkspace({
  settings,
  engine,
  isEngineReady,
  onLessonActiveChange,
}: LearnWorkspaceProps) {
  const { evalInfo, evaluatePosition, evaluateFenOnce, requestBotMove, cancelBotMove, cancelReview } =
    engine;
  const { progress, markCompleted } = useLearnProgress();

  const [selectedCategoryId, setSelectedCategoryId] = useState<LearnCategoryId | null>(null);
  const [selectedLesson, setSelectedLesson] = useState<LearnLesson | null>(null);
  const [phase, setPhase] = useState<LessonPhase>('intro');
  const [stepIndex, setStepIndex] = useState(0);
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
    onLessonActiveChange?.(selectedLesson !== null);
    return () => onLessonActiveChange?.(false);
  }, [onLessonActiveChange, selectedLesson]);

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

  const openLesson = useCallback(
    (lesson: LearnLesson) => {
      stopAsyncWork();
      setSelectedLesson(lesson);
      setPhase('intro');
      setStepIndex(0);
      setSnapshots([{ fen: lesson.introFen, san: null, from: null, to: null }]);
      setViewIndex(0);
      setBoardOrientation(lesson.boardOrientation);
      setLastFeedback('none');
      setWrongMessage(null);
      setPracticeMoves(0);
      setPracticeFeedback(null);
      setShowPracticeEval(false);
    },
    [stopAsyncWork]
  );

  const startGuided = useCallback(() => {
    if (!selectedLesson) return;
    stopAsyncWork();
    setPhase('guided');
    setStepIndex(0);
    setSnapshots([{ fen: selectedLesson.guidedStartFen, san: null, from: null, to: null }]);
    setViewIndex(0);
    setBoardOrientation(selectedLesson.boardOrientation);
    setLastFeedback('none');
    setWrongMessage(null);
    setShowPracticeEval(false);
  }, [selectedLesson, stopAsyncWork]);

  const startPractice = useCallback(() => {
    if (!selectedLesson) return;
    stopAsyncWork();
    setPhase('practice');
    setSnapshots([{ fen: selectedLesson.practice.startFen, san: null, from: null, to: null }]);
    setViewIndex(0);
    setBoardOrientation(selectedLesson.practice.boardOrientation);
    setLastFeedback('none');
    setWrongMessage(null);
    setPracticeMoves(0);
    setPracticeFeedback(null);
    setShowPracticeEval(false);
  }, [selectedLesson, stopAsyncWork]);

  const backToCatalog = useCallback(() => {
    stopAsyncWork();
    setSelectedLesson(null);
  }, [stopAsyncWork]);

  const activeSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const displayedFen = activeSnap?.fen ?? selectedLesson?.introFen ?? new Chess().fen();
  const displayedChess = useMemo(() => new Chess(displayedFen), [displayedFen]);

  const isPostPractice = phase === 'passed' || phase === 'failed';
  const showEvalNow =
    isEngineReady &&
    selectedLesson !== null &&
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
      if (!selectedLesson || phase !== 'guided' || isAnimatingReply) return false;
      if (viewIndex !== snapshots.length - 1) return false;

      const step = selectedLesson.steps[stepIndex];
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
      setLastFeedback('correct');
      const nextSnapshots = [...snapshots, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);
      playChessMoveSound(chess, mv, settings.soundEnabled);

      const isLastStep = stepIndex >= selectedLesson.steps.length - 1;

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
              setPhase('ready');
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
          setPhase('ready');
          playSound('solved', settings.soundEnabled);
        } else {
          setStepIndex((prev) => prev + 1);
        }
      }, 360);

      return true;
    },
    [
      isAnimatingReply,
      phase,
      scheduleTimer,
      selectedLesson,
      settings.soundEnabled,
      snapshots,
      stepIndex,
      viewIndex,
    ]
  );

  const handlePracticeMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!selectedLesson || phase !== 'practice' || isBotThinking || !isEngineReady) return false;
      if (viewIndex !== snapshots.length - 1) return false;

      const currentSnap = snapshots[snapshots.length - 1];
      if (!currentSnap) return false;

      const practice = selectedLesson.practice;
      const chess = new Chess(currentSnap.fen);
      if (chess.turn() !== practice.playerColor) return false;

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
        const playerWon = chess.turn() !== practice.playerColor;
        if (practice.goal === 'win' && playerWon) {
          setPhase('passed');
          setPracticeFeedback(practice.successText);
          markCompleted(selectedLesson.id);
          playSound('win', settings.soundEnabled);
        } else {
          setPhase('failed');
          setPracticeFeedback(practice.failureHint);
          playSound('loss', settings.soundEnabled);
        }
        return true;
      }

      if (chess.isStalemate() || chess.isDraw()) {
        if (practice.goal === 'draw') {
          setPhase('passed');
          setPracticeFeedback(practice.successText);
          markCompleted(selectedLesson.id);
          playSound('solved', settings.soundEnabled);
        } else {
          setPhase('failed');
          setPracticeFeedback(practice.failureHint);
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

        if (practice.winOnSafePromotion && mv.promotion === 'q') {
          const oppCanCapture = chess.moves({ verbose: true }).some((m) => m.to === mv.to);
          const evSafe =
            ev === null
              ? !oppCanCapture
              : ev.type === 'mate'
                ? (practice.playerColor === 'w' ? ev.value : -ev.value) > 0
                : (practice.playerColor === 'w' ? ev.value : -ev.value) >= 350;

          if (!oppCanCapture && evSafe) {
            setIsBotThinking(false);
            setPhase('passed');
            setPracticeFeedback(practice.successText);
            markCompleted(selectedLesson.id);
            playSound('win', settings.soundEnabled);
            return;
          }
        }

        if (ev) {
          if (practice.goal === 'draw') {
            if (isDrawLost(ev, practice.playerColor)) {
              setIsBotThinking(false);
              setPhase('failed');
              setPracticeFeedback(practice.failureHint);
              playSound('wrong', settings.soundEnabled);
              return;
            }
            const target = practice.drawTargetMoves ?? 8;
            if (nextMoveCount >= target && isDrawHeld(ev, practice.playerColor)) {
              setIsBotThinking(false);
              setPhase('passed');
              setPracticeFeedback(practice.successText);
              markCompleted(selectedLesson.id);
              playSound('solved', settings.soundEnabled);
              return;
            }
          } else if (isWinLost(ev, practice.playerColor)) {
            setIsBotThinking(false);
            setPhase('failed');
            setPracticeFeedback(practice.failureHint);
            playSound('wrong', settings.soundEnabled);
            return;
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
                setPracticeFeedback(practice.failureHint);
                playSound('loss', settings.soundEnabled);
              } else if (replyChess.isStalemate() || replyChess.isDraw()) {
                if (practice.goal === 'draw') {
                  setPhase('passed');
                  setPracticeFeedback(practice.successText);
                  markCompleted(selectedLesson.id);
                  playSound('solved', settings.soundEnabled);
                } else {
                  setPhase('failed');
                  setPracticeFeedback(practice.failureHint);
                  playSound('draw', settings.soundEnabled);
                }
              } else {
                playChessMoveSound(replyChess, replyMv, settings.soundEnabled);
              }
            } catch {
              setIsBotThinking(false);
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
      markCompleted,
      phase,
      practiceMoves,
      requestBotMove,
      selectedLesson,
      settings.soundEnabled,
      snapshots,
      viewIndex,
    ]
  );

  useEffect(() => {
    if (!selectedLesson || isAnimatingReply) return;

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
  }, [isAnimatingReply, selectedLesson, snapshots.length]);

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const boardShapes = useMemo<BoardShape[]>(() => {
    if (!selectedLesson) return [];
    if (phase === 'intro' && viewIndex === 0) {
      return selectedLesson.introShapes ?? [];
    }
    if (phase === 'guided' && viewIndex === snapshots.length - 1 && lastFeedback !== 'wrong') {
      return selectedLesson.steps[stepIndex]?.shapes ?? [];
    }
    return [];
  }, [lastFeedback, phase, selectedLesson, snapshots.length, stepIndex, viewIndex]);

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
                {progress.completedIds.length} / {LEARN_LESSONS.length} completed
              </span>
            </div>

            <div className="lm-lobby-top">
              <div>
                <h1 className="lm-lobby-title">Interactive Chess Lessons</h1>
                <p className="lm-lobby-sub">
                  Choose a section to master essential concepts step by step, then practice
                  against full-strength Stockfish.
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
                const doneCount = categoryLessons.filter((l) =>
                  progress.completedIds.includes(l.id)
                ).length;
                const allDone = categoryLessons.length > 0 && doneCount === categoryLessons.length;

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
                            {doneCount} / {categoryLessons.length}
                          </span>
                          {allDone && <span className="lm-learn-done-pill">Completed</span>}
                        </div>
                        <div className="lm-bot-desc">{category.description}</div>
                      </div>

                      <div className="lm-bot-meta">
                        <span className="lm-bot-style">{categoryLessons.length} lessons</span>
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
    const doneCount = categoryLessons.filter((l) => progress.completedIds.includes(l.id)).length;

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
              {doneCount} / {categoryLessons.length} completed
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
            <span>Lessons</span>
            <span className="lm-muted normal-case tracking-normal">
              {categoryLessons.length} lessons
            </span>
          </div>

          <ul className="lm-bot-list">
            {categoryLessons.map((lesson) => {
              const completed = progress.completedIds.includes(lesson.id);
              return (
                <li key={lesson.id} className="lm-bot-row">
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
                      <span className="lm-rating">{lesson.badge}</span>
                      {completed && <span className="lm-learn-done-pill">Completed</span>}
                    </div>
                    <div className="lm-bot-desc">{lesson.subtitle}</div>
                  </div>

                  <div className="lm-bot-meta">
                    <span className="lm-bot-style">{lesson.goalLabel}</span>
                    <button
                      type="button"
                      onClick={() => openLesson(lesson)}
                      className="lm-btn lm-btn-primary lm-btn-sm"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{completed ? 'Review' : 'Start'}</span>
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

  const isAtLatest = viewIndex === snapshots.length - 1;
  const activePlayerColor =
    phase === 'practice' || phase === 'passed' || phase === 'failed'
      ? selectedLesson.practice.playerColor
      : selectedLesson.playerColor;

  const boardDisabled =
    !isAtLatest ||
    isAnimatingReply ||
    isBotThinking ||
    phase === 'intro' ||
    phase === 'ready' ||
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

  const currentStep = selectedLesson.steps[stepIndex];
  const drawTarget = selectedLesson.practice.drawTargetMoves ?? 8;

  const phaseLabel =
    phase === 'intro'
      ? 'Introduction'
      : phase === 'guided'
        ? `Step ${stepIndex + 1} of ${selectedLesson.steps.length}`
        : phase === 'ready'
          ? 'Theory complete'
          : phase === 'practice'
            ? isBotThinking
              ? 'Stockfish is thinking…'
              : selectedLesson.practice.objectiveText
            : phase === 'passed'
              ? 'Lesson completed!'
              : 'Practice failed';

  return (
    <div className={`lm-game ${showEvalNow && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
      <div className="lm-game-main">
        <div className="lm-player">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">{selectedLesson.title}</span>
                <span className="lm-rating">{selectedLesson.badge}</span>
              </div>
              <div className="lm-player-sub">{phaseLabel}</div>
            </div>
          </div>

          <div className="lm-player-right">
            {phase === 'practice' && selectedLesson.practice.goal === 'draw' && (
              <span className="lm-rating">
                {Math.min(practiceMoves, drawTarget)} / {drawTarget} moves
              </span>
            )}
            <button
              type="button"
              onClick={backToCatalog}
              className="lm-btn lm-btn-sm"
              title="Back to lessons"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Lessons</span>
            </button>
          </div>
        </div>

        <div
          className={`lm-panel lm-learn-mobile-prompt ${
            wrongMessage || phase === 'failed'
              ? 'lm-learn-mobile-prompt--error'
              : phase === 'ready' || phase === 'passed'
                ? 'lm-learn-mobile-prompt--success'
                : ''
          }`.trim()}
        >
          <div className="lm-learn-mobile-prompt-text">
            {phase === 'intro' && selectedLesson.introText}
            {phase === 'guided' && (wrongMessage ?? currentStep?.prompt)}
            {phase === 'ready' && selectedLesson.practiceIntro}
            {phase === 'practice' && selectedLesson.practice.objectiveText}
            {phase === 'passed' && (practiceFeedback ?? selectedLesson.practice.successText)}
            {phase === 'failed' && (practiceFeedback ?? selectedLesson.practice.failureHint)}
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
            {(phase === 'practice' || phase === 'passed') && (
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
              onMove={phase === 'practice' ? handlePracticeMove : handleGuidedMove}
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
            {phase === 'intro' ? (
              <button
                type="button"
                onClick={startGuided}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Start</span>
              </button>
            ) : phase === 'ready' ? (
              <button
                type="button"
                onClick={startPractice}
                disabled={!isEngineReady}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Practice</span>
              </button>
            ) : phase === 'guided' ? (
              <button
                type="button"
                onClick={startGuided}
                className="lm-btn lm-btn-sm"
                title="Restart theory"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restart</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startPractice}
                className="lm-btn lm-btn-sm"
                title="Retry practice"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            )}

            <button
              type="button"
              onClick={startGuided}
              className="lm-btn lm-btn-sm"
              title="Go to theory steps"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Theory</span>
            </button>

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
              onClick={backToCatalog}
              className="lm-btn lm-btn-sm"
              title="All lessons"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All</span>
            </button>
          </div>
        </div>
      </div>

      <aside className="lm-game-side">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>
              {phase === 'intro'
                ? 'Overview'
                : phase === 'guided'
                  ? `Guided lesson · ${stepIndex + 1}/${selectedLesson.steps.length}`
                  : phase === 'ready'
                    ? 'Try it yourself'
                    : 'Practice vs Stockfish'}
            </span>
            <span className="lm-rating normal-case tracking-normal">
              {selectedLesson.goalLabel}
            </span>
          </div>

          <div className="lm-panel-body lm-learn-card-body">
            {phase === 'intro' && (
              <>
                <p className="lm-learn-text">{selectedLesson.introText}</p>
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

            {phase === 'guided' && currentStep && (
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
              </>
            )}

            {phase === 'ready' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>All guided steps completed!</span>
                </div>
                <p className="lm-learn-text">{selectedLesson.practiceIntro}</p>
                <button
                  type="button"
                  onClick={startPractice}
                  disabled={!isEngineReady}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{isEngineReady ? 'Try it yourself' : 'Loading engine…'}</span>
                </button>
              </>
            )}

            {phase === 'practice' && (
              <>
                <div className="lm-puzzle-banner">
                  <Flag className="h-4 w-4 shrink-0 text-[var(--green)]" />
                  <span>{selectedLesson.practice.objectiveText}</span>
                </div>

                {selectedLesson.practice.goal === 'draw' && (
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

            {phase === 'passed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>{practiceFeedback ?? selectedLesson.practice.successText}</span>
                </div>
                <div className="lm-puzzle-post-actions">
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
                    onClick={startPractice}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Practice again</span>
                  </button>
                  <button
                    type="button"
                    onClick={backToCatalog}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>All lessons</span>
                  </button>
                </div>
              </>
            )}

            {phase === 'failed' && (
              <>
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{practiceFeedback ?? selectedLesson.practice.failureHint}</span>
                </div>
                <div className="lm-puzzle-post-actions">
                  <button
                    type="button"
                    onClick={startPractice}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Retry practice</span>
                  </button>
                  <button
                    type="button"
                    onClick={startGuided}
                    className="lm-btn lm-btn-secondary lm-btn-block"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>Review theory steps</span>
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
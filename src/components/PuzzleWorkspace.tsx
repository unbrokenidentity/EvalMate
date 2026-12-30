import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  Flame,
  Info,
  Lightbulb,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Settings,
  SkipForward,
  Trophy,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { usePuzzleProgress } from '../hooks/usePuzzleProgress';
import { useI18n } from '../i18n/locales';
import {
  BOARD_THEMES,
  type ChessPuzzle,
  type EvalInfo,
  type HintState,
  type MoveClassification,
  type PuzzleDifficultyId,
} from '../types/chess';
import {
  formatThemeLabel,
  pickNextPuzzle,
  PUZZLE_DIFFICULTIES,
  PUZZLE_THEMES,
} from '../utils/puzzleBank';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { Modal } from './Modal';
import { SelectPicker } from './SelectPicker';
import { playChessMoveSound, playSanMoveSound, playSound } from '../utils/sound';
import { safeChess } from '../utils/safeChess';
import { fetchDailyPuzzle, getTodayUtcKey } from '../utils/dailyPuzzle';

interface PuzzleSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
}

type PuzzleStatus = 'loading' | 'setup' | 'playing' | 'solved' | 'solution' | 'error';

interface PuzzleWorkspaceProps {
  settings: GameSettings;
  isEngineReady: boolean;
  evalInfo: EvalInfo | null;
  evaluatePosition: (fen: string, immediate?: boolean) => void;
  mode?: 'classic' | 'daily';
  onBackToLobby?: () => void;
}

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
  return { from, to, promotion: promo };
}

export function PuzzleWorkspace({
  settings,
  isEngineReady,
  evalInfo,
  evaluatePosition,
  mode = 'classic',
  onBackToLobby,
}: PuzzleWorkspaceProps) {
  const { t } = useI18n();
  const { progress, setDifficulty, setTheme, recordOutcome, markDailySolved } = usePuzzleProgress();
  const isDaily = mode === 'daily';

  const [puzzle, setPuzzle] = useState<ChessPuzzle | null>(null);
  const [status, setStatus] = useState<PuzzleStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<PuzzleSnapshot[]>([]);
  const [viewIndex, setViewIndex] = useState(0);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [hadMistake, setHadMistake] = useState(false);
  const [usedHint, setUsedHint] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [ratingDelta, setRatingDelta] = useState<number | null>(null);
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [showEngineAnalysis, setShowEngineAnalysis] = useState(false);
  const [isPlayingSolution, setIsPlayingSolution] = useState(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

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

  useEffect(() => clearTimers, [clearTimers]);

  const startPuzzleInstance = useCallback(
    (nextPuzzle: ChessPuzzle) => {
      clearTimers();
      const sessionId = ++sessionRef.current;

      const initialChess = new Chess(nextPuzzle.fen);
      const afterSetupSide: 'w' | 'b' = initialChess.turn() === 'w' ? 'b' : 'w';

      setPuzzle(nextPuzzle);
      setStatus('setup');
      setErrorMessage(null);
      setSnapshots([{ fen: nextPuzzle.fen, san: null, from: null, to: null }]);
      setViewIndex(0);
      setMoveIndex(0);
      setPlayerColor(afterSetupSide);
      setBoardOrientation(afterSetupSide === 'w' ? 'white' : 'black');
      setHadMistake(false);
      setUsedHint(false);
      setLastFeedback('none');
      setRatingDelta(null);
      setHintState(null);
      setShowEngineAnalysis(false);
      setIsPlayingSolution(false);

      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const chess = new Chess(nextPuzzle.fen);
        const setupUci = parseUci(nextPuzzle.moves[0]);
          try {
            const mv = chess.move(setupUci);
            const nextFen = chess.fen();
            playChessMoveSound(chess, mv, settings.soundEnabled, true);
          setSnapshots([
            { fen: nextPuzzle.fen, san: null, from: null, to: null },
            { fen: nextFen, san: mv.san, from: mv.from, to: mv.to },
          ]);
          setViewIndex(1);
          setMoveIndex(1);
          setStatus('playing');
        } catch {
          setStatus('error');
          setErrorMessage(t('Invalid puzzle data'));
        }
      }, 360);
    },
    [clearTimers, scheduleTimer, settings.soundEnabled, t]
  );

  const loadPuzzle = useCallback(
    async (difficultyOverride?: PuzzleDifficultyId, themeOverride?: string) => {
      clearTimers();
      const sessionId = ++sessionRef.current;
      setStatus('loading');
      setErrorMessage(null);
      setHintState(null);
      setShowEngineAnalysis(false);
      setIsPlayingSolution(false);

      const diff = difficultyOverride ?? progress.difficulty;
      const theme = themeOverride ?? progress.theme;

      try {
        const picked = isDaily
          ? await fetchDailyPuzzle()
          : await pickNextPuzzle({
              difficulty: diff,
              userRating: progress.rating,
              theme,
              excludeIds: progress.solvedIds,
            });

        if (sessionRef.current !== sessionId) return;

        if (!picked) {
          setStatus('error');
          setErrorMessage(t('No puzzles found for the selected filter.'));
          return;
        }

        startPuzzleInstance(picked);
      } catch {
        if (sessionRef.current !== sessionId) return;
        setStatus('error');
        setErrorMessage(t('Could not load puzzles. Make sure puzzle files exist in public/puzzles.'));
      }
    },
    [clearTimers, isDaily, progress.difficulty, progress.rating, progress.solvedIds, progress.theme, startPuzzleInstance, t]
  );

  useEffect(() => {
    void loadPuzzle();
    return () => {
      sessionRef.current += 1;
      clearTimers();
    };
  }, []);

  const handleDifficultyChange = (nextDiff: PuzzleDifficultyId) => {
    setDifficulty(nextDiff);
    void loadPuzzle(nextDiff, progress.theme);
  };

  const handleThemeChange = (nextTheme: string) => {
    setTheme(nextTheme);
    void loadPuzzle(progress.difficulty, nextTheme);
  };

  const isAdaptive = progress.difficulty === 'adaptive';
  const isFinished = status === 'solved' || status === 'solution';
  const analysisActive = isFinished && !isPlayingSolution && showEngineAnalysis;
  const displayedSnap = snapshots[viewIndex] ?? snapshots[snapshots.length - 1];
  const displayedFen = displayedSnap?.fen ?? puzzle?.fen ?? new Chess().fen();
  const displayedChess = useMemo(() => safeChess(displayedFen), [displayedFen]);

  useEffect(() => {
    if (isEngineReady && analysisActive) {
      evaluatePosition(displayedFen, true);
    }
  }, [analysisActive, displayedFen, evaluatePosition, isEngineReady]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!analysisActive) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return evalInfo;
  }, [analysisActive, displayedChess, evalInfo]);

  const handlePuzzleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!puzzle || status !== 'playing') return false;
      if (viewIndex !== snapshots.length - 1) return false;

      const currentSnap = snapshots[snapshots.length - 1];
      if (!currentSnap) return false;

      const chess = new Chess(currentSnap.fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const expectedUci = puzzle.moves[moveIndex];
      if (!expectedUci) return false;

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const isMateMove = chess.isCheckmate();
      const isCorrect = playedUci === expectedUci || isMateMove;
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;
      const isRated = mode === 'classic' && isAdaptive && !usedHint;

      if (!isCorrect) {
        const beforeRating = progress.rating;
        if (!hadMistake) {
          setHadMistake(true);
          recordOutcome(puzzle.id, puzzle.rating, false, isRated);
          if (isRated) {
            const expectedDelta = Math.min(
              -4,
              Math.round(28 * (0 - 1 / (1 + Math.pow(10, (puzzle.rating - beforeRating) / 400))))
            );
            setRatingDelta(expectedDelta);
          } else {
            setRatingDelta(null);
          }
        }

        setHintState(null);
        setLastFeedback('wrong');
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

      setHintState(null);
      setLastFeedback('correct');
      const nextSnapshots = [...snapshots, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setSnapshots(nextSnapshots);
      setViewIndex(nextSnapshots.length - 1);

      const nextIndex = moveIndex + 1;
      if (isMateMove || nextIndex >= puzzle.moves.length) {
        if (!hadMistake) {
          if (isRated) {
            const expectedDelta = Math.max(
              4,
              Math.round(28 * (1 - 1 / (1 + Math.pow(10, (puzzle.rating - progress.rating) / 400))))
            );
            setRatingDelta(expectedDelta);
          } else {
            setRatingDelta(null);
          }
          recordOutcome(puzzle.id, puzzle.rating, true, isRated);
        }
        setMoveIndex(nextIndex);
        setStatus('solved');
        if (isDaily) markDailySolved(getTodayUtcKey());
        setShowEngineAnalysis(true);
        scheduleTimer(() => {
          playSound(hadMistake ? 'game-end' : 'solved', settings.soundEnabled);
        }, 180);
        return true;
      }
      playChessMoveSound(chess, mv, settings.soundEnabled, false);

      setMoveIndex(nextIndex);
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const replyChess = new Chess(nextFen);
        const replyUci = parseUci(puzzle.moves[nextIndex]);
        try {
          const replyMove = replyChess.move(replyUci);
          const afterReplyFen = replyChess.fen();
          playChessMoveSound(replyChess, replyMove, settings.soundEnabled, true);
          const updated = [
            ...nextSnapshots,
            { fen: afterReplyFen, san: replyMove.san, from: replyMove.from, to: replyMove.to },
          ];
          setSnapshots(updated);
          setViewIndex(updated.length - 1);
          setMoveIndex(nextIndex + 1);
          setLastFeedback('none');
        } catch {
          setStatus('solved');
        }
      }, 280);

      return true;
    },
    [
      hadMistake,
      isAdaptive,
      isDaily,
      markDailySolved,
      mode,
      moveIndex,
      progress.rating,
      puzzle,
      recordOutcome,
      scheduleTimer,
      settings.soundEnabled,
      snapshots,
      status,
      usedHint,
      viewIndex,
    ]
  );

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!analysisActive) return false;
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
      playChessMoveSound(chess, mv, settings.soundEnabled);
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
    [analysisActive, settings.soundEnabled, snapshots, viewIndex]
  );

  const handleHint = () => {
    if (!puzzle || status !== 'playing' || viewIndex !== snapshots.length - 1) return;
    const expectedUci = puzzle.moves[moveIndex];
    if (!expectedUci) return;
    const { from, to } = parseUci(expectedUci);

    setUsedHint(true);

    if (hintState && hintState.fen === displayedFen) {
      if (hintState.stage === 1) {
        setHintState({ ...hintState, stage: 2 });
      }
      return;
    }

    setHintState({ fen: displayedFen, from, to, stage: 1 });
  };

  const handleShowSolution = () => {
    if (!puzzle || status !== 'playing') return;
    clearTimers();
    const sessionId = sessionRef.current;
    const isRated = mode === 'classic' && isAdaptive && !usedHint;

    if (!hadMistake) {
      if (isRated) {
        const expectedDelta = Math.min(
          -4,
          Math.round(28 * (0 - 1 / (1 + Math.pow(10, (puzzle.rating - progress.rating) / 400))))
        );
        setRatingDelta(expectedDelta);
      } else {
        setRatingDelta(null);
      }
      setHadMistake(true);
      recordOutcome(puzzle.id, puzzle.rating, false, isRated);
    }

    const baseChess = new Chess(puzzle.fen);
    const startSnapshots: PuzzleSnapshot[] = [{ fen: puzzle.fen, san: null, from: null, to: null }];
    const startCount = Math.max(1, Math.min(moveIndex, puzzle.moves.length));

    for (let i = 0; i < startCount; i++) {
      try {
        const mv = baseChess.move(parseUci(puzzle.moves[i]));
        startSnapshots.push({ fen: baseChess.fen(), san: mv.san, from: mv.from, to: mv.to });
      } catch {
        break;
      }
    }

    const basePlies = startSnapshots.length - 1;
    const remainingMoves = puzzle.moves.slice(basePlies);

    setHintState(null);
    setLastFeedback('none');
    setSnapshots(startSnapshots);
    setViewIndex(startSnapshots.length - 1);
    setMoveIndex(basePlies);
    setStatus('solution');
    setShowEngineAnalysis(false);

    if (remainingMoves.length === 0) {
      setIsPlayingSolution(false);
      setShowEngineAnalysis(true);
      playSound('game-end', settings.soundEnabled);
      return;
    }

    setIsPlayingSolution(true);
    const animChess = new Chess(baseChess.fen());
    let runningSnapshots = [...startSnapshots];

    remainingMoves.forEach((uci, idx) => {
      const delay = idx === 0 ? 250 : 250 + idx * 1000;
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        try {
          const mv = animChess.move(parseUci(uci));
          const nextFen = animChess.fen();
          const isLast = idx === remainingMoves.length - 1;
          playChessMoveSound(animChess, mv, settings.soundEnabled, true);
          runningSnapshots = [
            ...runningSnapshots,
            { fen: nextFen, san: mv.san, from: mv.from, to: mv.to },
          ];
          setSnapshots(runningSnapshots);
          setViewIndex(runningSnapshots.length - 1);
          setMoveIndex(basePlies + idx + 1);
          if (isLast) {
            setIsPlayingSolution(false);
            setShowEngineAnalysis(true);
            scheduleTimer(() => {
              if (sessionRef.current === sessionId) {
                playSound('game-end', settings.soundEnabled);
              }
            }, 220);
          }
        } catch {
          setIsPlayingSolution(false);
          setShowEngineAnalysis(true);
        }
      }, delay);
    });
  };

  const handleRetry = () => {
    if (!puzzle || isPlayingSolution) return;
    startPuzzleInstance(puzzle);
  };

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
    if (isFiltersOpen || isPlayingSolution) return;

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
  }, [goToViewIndex, isFiltersOpen, isPlayingSolution, snapshots.length, viewIndex]);

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const lastMove =
    displayedSnap && displayedSnap.from && displayedSnap.to
      ? { from: displayedSnap.from, to: displayedSnap.to }
      : null;

  const lastMoveClassification: MoveClassification | null =
    lastFeedback === 'wrong'
      ? 'blunder'
      : !analysisActive && lastFeedback === 'correct' || (status === 'solved' && viewIndex === snapshots.length - 1)
        ? 'best'
        : null;

  const isAtLatest = viewIndex === snapshots.length - 1;
  const boardDisabled =
    status === 'loading' ||
    status === 'setup' ||
    status === 'error' ||
    isPlayingSolution ||
    (!analysisActive && status === 'playing' && lastFeedback === 'wrong') ||
    (!analysisActive && (status !== 'playing' || !isAtLatest));

  const isWhiteToMove = playerColor === 'w';

  return (
    <>
      <div className={`lm-game ${analysisActive && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            title={
              isDaily
                ? t('Daily Puzzle')
                : puzzle
                  ? t('Puzzle #{id}', { id: puzzle.id })
                  : t('Tactical puzzle')
            }
            subtitle={
              status === 'loading'
                ? t('Loading puzzle…')
                : status === 'setup'
                  ? t("Watch the opponent's move…")
                  : status === 'solved'
                    ? t('Solved!')
                    : isPlayingSolution
                      ? t('Playing solution…')
                      : status === 'solution'
                        ? t('Solution shown')
                        : status === 'error'
                          ? t('Unavailable')
                          : isWhiteToMove
                            ? t('Find the best move for White')
                            : t('Find the best move for Black')
            }
            badge={puzzle ? <span className="lm-rating">{puzzle.rating}</span> : undefined}
            onBack={() => onBackToLobby?.()}
            right={
              <>
                <span className="lm-puzzle-mobile-streak">
                  <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                  {progress.streak}
                </span>
                {!isDaily && (
                  <button
                    type="button"
                    onClick={() => setIsFiltersOpen(true)}
                    className="lm-icon-btn"
                    aria-label={t('Puzzle filters')}
                    title={t('Puzzle filters')}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                )}
              </>
            }
          />
          <div className="lm-player lm-desktop-only">
            <div className="lm-player-left">
              <div className="lm-player-avatar">
                <Puzzle className="h-4 w-4 text-[var(--text-muted)]" />
              </div>
              <div className="lm-player-info">
                <div className="lm-player-name-row">
                  <span className="lm-player-name">
                    {isDaily
                      ? t('Daily Puzzle')
                      : puzzle
                        ? t('Puzzle #{id}', { id: puzzle.id })
                        : t('Tactical puzzle')}
                  </span>
                  {puzzle && <span className="lm-rating">{puzzle.rating}</span>}
                </div>
                <div className="lm-player-sub">
                  {status === 'loading'
                    ? t('Loading puzzle…')
                    : status === 'setup'
                      ? t("Watch the opponent's move…")
                      : status === 'solved'
                        ? t('Solved!')
                        : isPlayingSolution
                          ? t('Playing solution…')
                          : status === 'solution'
                            ? t('Solution shown')
                            : status === 'error'
                              ? t('Unavailable')
                              : isWhiteToMove
                                ? t('Find the best move for White')
                                : t('Find the best move for Black')}
                </div>
              </div>
            </div>

            <div className="lm-player-right">
              {status === 'playing' && (
                <span className="lm-player-status lm-player-status--turn lm-desktop-only">
                  <span className="lm-dot" />
                  {isWhiteToMove ? t('White to move') : t('Black to move')}
                </span>
              )}

              <div className="lm-puzzle-mobile-meta">
                <span className="lm-rating">{progress.rating}</span>
                <span className="lm-puzzle-mobile-streak">
                  <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                  {progress.streak}
                </span>
                {!isDaily && (
                  <button
                    type="button"
                    onClick={() => setIsFiltersOpen(true)}
                    className="lm-icon-btn"
                    aria-label={t('Puzzle filters')}
                    title={t('Puzzle filters')}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                )}
                {onBackToLobby && (
                  <button
                    type="button"
                    onClick={onBackToLobby}
                    className="lm-icon-btn"
                    aria-label={t('Modes')}
                    title={t('Modes')}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div
            className={`lm-panel lm-puzzle-mobile-bar ${
              status === 'solved'
                ? 'lm-puzzle-mobile-bar--success'
                : status === 'error' ||
                    status === 'solution' ||
                    (status === 'playing' && lastFeedback === 'wrong')
                  ? 'lm-puzzle-mobile-bar--error'
                  : ''
            }`.trim()}
          >
            <div className="lm-puzzle-mobile-status">
              {status === 'error' && (
                <>
                  <X className="h-3.5 w-3.5 shrink-0" />
                  <span>{errorMessage ? t(errorMessage) : null}</span>
                </>
              )}
              {status === 'playing' && lastFeedback === 'wrong' && (
                <>
                  <X className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('Not the best move. Try again.')}</span>
                </>
              )}
              {status === 'playing' && lastFeedback !== 'wrong' && (
                <>
                  <span
                    className="lm-puzzle-turn-swatch"
                    style={{ backgroundColor: playerColor === 'w' ? '#ffffff' : '#1f1f1f' }}
                  />
                  <span>
                    {hadMistake
                      ? isWhiteToMove
                        ? t('Keep trying (White)')
                        : t('Keep trying (Black)')
                      : usedHint
                        ? isWhiteToMove
                          ? t('Hint used · White to move')
                          : t('Hint used · Black to move')
                        : !isAdaptive
                          ? isWhiteToMove
                            ? t('Unrated · White to move')
                            : t('Unrated · Black to move')
                          : isWhiteToMove
                            ? t('White to move')
                            : t('Black to move')}
                  </span>
                </>
              )}
              {status === 'solved' && (
                <>
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {hadMistake ? t('Completed!') : t('Solved!')}
                    {ratingDelta !== null && (
                      <strong className="ml-1">
                        {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}
                      </strong>
                    )}
                  </span>
                </>
              )}
              {status === 'solution' && (
                <>
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isPlayingSolution ? t('Showing solution…') : t('Solution revealed')}
                    {ratingDelta !== null && <strong className="ml-1">{ratingDelta}</strong>}
                  </span>
                </>
              )}
              {(status === 'loading' || status === 'setup') && (
                <span>{status === 'loading' ? t('Loading puzzle…') : t('Watch setup move…')}</span>
              )}
            </div>

            <div className="lm-puzzle-mobile-actions">
              {isFinished && !isPlayingSolution && (
                <button
                  type="button"
                  onClick={() => setShowEngineAnalysis((prev) => !prev)}
                  className={`lm-icon-btn ${analysisActive ? 'lm-icon-btn--active' : ''}`}
                  title={analysisActive ? t('Engine analysis: On') : t('Analyze with Stockfish')}
                  aria-label={t('Toggle Stockfish analysis')}
                >
                  <Cpu className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => goToViewIndex(viewIndex - 1)}
                disabled={viewIndex <= 0 || isPlayingSolution}
                className="lm-icon-btn"
                title={t('Previous move')}
                aria-label={t('Previous move')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => goToViewIndex(viewIndex + 1)}
                disabled={viewIndex >= snapshots.length - 1 || isPlayingSolution}
                className="lm-icon-btn"
                title={t('Next move')}
                aria-label={t('Next move')}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-board-stage">
            <div className="lm-board-row">
              {analysisActive && settings.showEvalBar && (
                <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
              )}

              <div className="lm-board-holder">
                <ChessBoardPanel
                  fen={displayedFen}
                  playerColor={playerColor}
                  boardOrientation={boardOrientation}
                  disabled={boardDisabled}
                  lastMove={lastMove}
                  lastMoveClassification={lastMoveClassification}
                  hint={hintState}
                  onMove={analysisActive ? handleAnalysisMove : handlePuzzleMove}
                  boardTheme={boardTheme}
                  premovesEnabled={false}
                  analysisMode={analysisActive}
                  showCoordinates={settings.showCoordinates}
                  pieceAnimation={settings.pieceAnimation}
                  highlightLastMove={settings.highlightLastMove}
                  autoQueen={settings.autoQueen}
                  soundEnabled={settings.soundEnabled}
                />
              </div>
            </div>
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions">
              <button
                type="button"
                onClick={handleHint}
                disabled={status !== 'playing' || !isAtLatest}
                className="lm-btn lm-btn-sm"
                title={t('Hint: highlight piece, then show arrow')}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>{hintState?.stage === 1 ? t('Arrow') : t('Hint')}</span>
              </button>

              {isFinished ? (
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={isPlayingSolution}
                  className="lm-btn lm-btn-sm"
                  title={t('Try this puzzle again')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('Retry')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleShowSolution}
                  disabled={status !== 'playing'}
                  className="lm-btn lm-btn-sm"
                  title={t('Reveal solution move by move')}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t('Solution')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                className="lm-btn lm-btn-sm"
                title={t('Flip the board')}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{t('Flip')}</span>
              </button>

              {onBackToLobby && !isDaily && (
                <button
                  type="button"
                  onClick={onBackToLobby}
                  className="lm-btn lm-btn-sm"
                  title={t('Modes')}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{t('Modes')}</span>
                </button>
              )}

              {isDaily && onBackToLobby ? (
                <button
                  type="button"
                  onClick={onBackToLobby}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title={t('Modes')}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{t('Modes')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadPuzzle()}
                  disabled={status === 'loading'}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title={t('Load next puzzle')}
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>{t('Next')}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <aside className="lm-game-side">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Puzzle status')}</span>
              <div className="lm-panel-header-actions">
                <span className="lm-rating normal-case tracking-normal">
                  {isAdaptive ? t('Rating: {rating}', { rating: progress.rating }) : t('{rating} · Unrated', { rating: progress.rating })}
                </span>
                {!isDaily && (
                  <button
                    type="button"
                    onClick={() => setIsFiltersOpen(true)}
                    className="lm-icon-btn"
                    aria-label={t('Puzzle filters')}
                    title={t('Puzzle filters')}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="lm-panel-body lm-puzzle-status-body">
              {status === 'error' && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{errorMessage ? t(errorMessage) : null}</span>
                </div>
              )}

              {status === 'playing' && lastFeedback === 'wrong' && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{t('Not the best move. Try again or view the solution.')}</span>
                </div>
              )}

              {status === 'playing' && lastFeedback !== 'wrong' && (
                <div className="lm-puzzle-banner">
                  <span
                    className="lm-puzzle-turn-swatch"
                    style={{ backgroundColor: playerColor === 'w' ? '#ffffff' : '#1f1f1f' }}
                  />
                  <span>
                    {hadMistake
                      ? isWhiteToMove
                        ? t('Keep trying - find the best move for White.')
                        : t('Keep trying - find the best move for Black.')
                      : usedHint
                        ? isWhiteToMove
                          ? t('Hint used (unrated) - find the best move for White.')
                          : t('Hint used (unrated) - find the best move for Black.')
                        : !isAdaptive
                          ? isWhiteToMove
                            ? t('Unrated mode - find the best move for White.')
                            : t('Unrated mode - find the best move for Black.')
                          : isWhiteToMove
                            ? t('Your turn - find the best move for White.')
                            : t('Your turn - find the best move for Black.')
                    }
                  </span>
                </div>
              )}

              {status === 'solved' && (
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {hadMistake ? t('Puzzle completed!') : t('Puzzle solved!')}
                    {ratingDelta !== null ? (
                      <strong className="ml-1.5">
                        {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}
                      </strong>
                    ) : !hadMistake ? (
                      <span className="ml-1.5 opacity-80">
                        · {usedHint ? t('Hint used (no ELO)') : t('Unrated')}
                      </span>
                    ) : null}
                  </span>
                </div>
              )}

              {status === 'solution' && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>
                    {isPlayingSolution ? t('Showing solution…') : t('Solution revealed')}
                    {ratingDelta !== null && <strong className="ml-1.5">{ratingDelta}</strong>}
                  </span>
                </div>
              )}

              <div className="lm-puzzle-stats">
                <div className="lm-puzzle-stat">
                  <span className="lm-puzzle-stat-label">{t('Solved')}</span>
                  <span className="lm-puzzle-stat-val text-[var(--green)]">{progress.solved}</span>
                </div>
                <div className="lm-puzzle-stat">
                  <span className="lm-puzzle-stat-label">{t('Wrong')}</span>
                  <span className="lm-puzzle-stat-val text-[var(--red)]">{progress.failed}</span>
                </div>
                <div className="lm-puzzle-stat">
                  <span className="lm-puzzle-stat-label">{t('Streak')}</span>
                  <span className="lm-puzzle-stat-val">
                    <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                    {progress.streak}
                  </span>
                </div>
                <div className="lm-puzzle-stat">
                  <span className="lm-puzzle-stat-label">{t('Record')}</span>
                  <span className="lm-puzzle-stat-val">
                    <Trophy className="h-3.5 w-3.5 text-[var(--green)]" />
                    {progress.bestStreak}
                  </span>
                </div>
              </div>

              {isFinished && !isPlayingSolution && (
                <div className="lm-puzzle-post-actions">
                  <button
                    type="button"
                    onClick={() => setShowEngineAnalysis((prev) => !prev)}
                    className={`lm-btn lm-btn-sm lm-btn-block ${
                      analysisActive ? 'lm-btn-primary' : ''
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>{analysisActive ? t('Engine analysis: On') : t('Analyze with Stockfish')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadPuzzle()}
                    className="lm-btn lm-btn-primary lm-btn-block"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>{t('Next puzzle')}</span>
                  </button>
                </div>
              )}

              {isFinished && !isPlayingSolution && puzzle && puzzle.themes.length > 0 && (
                <div className="lm-puzzle-tags">
                  {puzzle.themes.slice(0, 5).map((themeTag) => (
                    <span key={themeTag} className="lm-puzzle-tag">
                      {formatThemeLabel(themeTag)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Moves')}</span>
              <div className="lm-move-nav">
                <button
                  type="button"
                  onClick={() => setViewIndex((prev) => Math.max(0, prev - 1))}
                  disabled={viewIndex <= 0 || isPlayingSolution}
                  className="lm-icon-btn"
                  title={t('Previous move')}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1))}
                  disabled={viewIndex >= snapshots.length - 1 || isPlayingSolution}
                  className="lm-icon-btn"
                  title={t('Next move')}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="lm-puzzle-line">
              {snapshots.length <= 1 ? (
                <span className="lm-muted">{t('Waiting for setup move…')}</span>
              ) : (
                snapshots.slice(1).map((snap, idx) => {
                  const ply = idx + 1;
                  const active = viewIndex === ply;
                  return (
                    <button
                      key={`${ply}-${snap.fen}`}
                      type="button"
                      disabled={isPlayingSolution}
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

      <Modal open={isFiltersOpen} onClose={() => setIsFiltersOpen(false)} label={t('Puzzle filters')}>
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Puzzle filters')}</h2>
          <button
            type="button"
            onClick={() => setIsFiltersOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-puzzle-filters">
          <div>
            <span className="lm-field-label">{t('Difficulty')}</span>
            <div className="lm-puzzle-diff-grid">
              {PUZZLE_DIFFICULTIES.map((diff) => {
                const active = progress.difficulty === diff.id;
                return (
                  <button
                    key={diff.id}
                    type="button"
                    onClick={() => handleDifficultyChange(diff.id)}
                    className={`lm-puzzle-diff-btn ${active ? 'active' : ''}`}
                    aria-pressed={active}
                  >
                    <span>{t(diff.label)}</span>
                    <small>{t(diff.range)}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lm-puzzle-note">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              {t(
                'Rated ELO mode is only active in {mode} difficulty. Choosing any fixed difficulty plays unrated puzzles without changing your rating.',
                { mode: '__MODE__' }
              )
                .split('__MODE__')
                .map((part, idx, arr) =>
                  idx < arr.length - 1 ? (
                    <span key={idx}>
                      {part}
                      <strong>{t('Adaptive')}</strong>
                    </span>
                  ) : (
                    part
                  )
                )}
            </span>
          </div>

          <div>
            <span className="lm-field-label">{t('Theme')}</span>
            <SelectPicker
              value={progress.theme}
              options={PUZZLE_THEMES.map((themeItem) => ({
                value: themeItem.id,
                label: t(themeItem.label),
              }))}
              onChange={handleThemeChange}
              ariaLabel={t('Theme')}
              className="w-full !mt-2 !h-[38px]"
            />
          </div>
        </div>

        <div className="lm-dialog-footer">
          <button
            type="button"
            onClick={() => setIsFiltersOpen(false)}
            className="lm-btn lm-btn-primary"
          >
            {t('Done')}
          </button>
        </div>
      </Modal>
    </>
  );
}
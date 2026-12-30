import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Check,
  Flame,
  Loader2,
  RotateCcw,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { usePuzzleProgress } from '../hooks/usePuzzleProgress';
import { useI18n } from '../i18n/locales';
import {
  BOARD_THEMES,
  type ChessPuzzle,
  type MoveClassification,
  type PuzzleBucketId,
} from '../types/chess';
import type { StormRunItem } from '../types/puzzles';
import { loadPuzzleBucket, pickNextPuzzle } from '../utils/puzzleBank';
import { playChessMoveSound, playSound } from '../utils/sound';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';

interface PuzzleStormWorkspaceProps {
  settings: GameSettings;
  onBackToLobby: () => void;
  onOpenInAnalysis?: (fen: string) => void;
}

const STORM_DURATION_MS = 180_000;
const WRONG_PENALTY_MS = 10_000;

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: (uci.length > 4 ? uci[4] : undefined) as 'q' | 'r' | 'b' | 'n' | undefined,
  };
}

function stormBucketForScore(score: number): PuzzleBucketId {
  if (score < 5) return '0600';
  if (score < 12) return '1000';
  if (score < 22) return '1400';
  if (score < 35) return '1800';
  return '2200';
}

function comboBonusSeconds(combo: number): number {
  if (combo === 5) return 3;
  if (combo === 12) return 5;
  if (combo >= 20 && combo % 10 === 0) return 7;
  return 0;
}

function formatTimer(ms: number): string {
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(clamped / 60);
  const sec = clamped % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export function PuzzleStormWorkspace({
  settings,
  onBackToLobby,
  onOpenInAnalysis,
}: PuzzleStormWorkspaceProps) {
  const { t } = useI18n();
  const { progress, recordStormResult } = usePuzzleProgress();

  const [phase, setPhase] = useState<'loading' | 'running' | 'finished'>('loading');
  const [puzzle, setPuzzle] = useState<ChessPuzzle | null>(null);
  const [fen, setFen] = useState(() => new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'wrong'>('none');

  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [timeDeltaBanner, setTimeDeltaBanner] = useState<string | null>(null);
  const [timeLeftMs, setTimeLeftMs] = useState(STORM_DURATION_MS);
  const [history, setHistory] = useState<StormRunItem[]>([]);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const deadlineRef = useRef<number | null>(null);
  const transitionStartRef = useRef<number | null>(null);
  const seenIdsRef = useRef<string[]>([]);
  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const scoreRef = useRef(0);
  const maxComboRef = useRef(0);
  const soundRef = useRef(settings.soundEnabled);

  scoreRef.current = score;
  maxComboRef.current = maxCombo;
  soundRef.current = settings.soundEnabled;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const finishRun = useCallback(() => {
    clearTimers();
    sessionRef.current += 1;
    deadlineRef.current = null;
    setTimeLeftMs(0);
    setPhase('finished');
    recordStormResult(scoreRef.current, maxComboRef.current);
    playSound('game-end', soundRef.current);
  }, [clearTimers, recordStormResult]);

  const loadNextStormPuzzle = useCallback(
    async (currentScore: number) => {
      const sessionId = sessionRef.current;
      setIsTransitioning(true);
      setFeedback('none');

      const bucket = stormBucketForScore(currentScore);
      let picked: ChessPuzzle | null = null;
      try {
        picked = await pickNextPuzzle({
          difficulty: bucket,
          userRating: 1200,
          theme: 'all',
          excludeIds: seenIdsRef.current,
        });
      } catch {
        if (sessionRef.current !== sessionId) return;
        finishRun();
        return;
      }

      if (sessionRef.current !== sessionId) return;
      if (!picked) {
        finishRun();
        return;
      }

      seenIdsRef.current = [...seenIdsRef.current, picked.id];
      const initialChess = new Chess(picked.fen);
      const side: 'w' | 'b' = initialChess.turn() === 'w' ? 'b' : 'w';

      setPuzzle(picked);
      setFen(picked.fen);
      setLastMove(null);
      setMoveIndex(0);
      setPlayerColor(side);
      setBoardOrientation(side === 'w' ? 'white' : 'black');

      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const chess = new Chess(picked.fen);
        try {
          const mv = chess.move(parseUci(picked.moves[0]));
          playChessMoveSound(chess, mv, soundRef.current, true);
          setFen(chess.fen());
          setLastMove({ from: mv.from, to: mv.to });
          setMoveIndex(1);
          setIsTransitioning(false);
          setPhase('running');
        } catch {
          void loadNextStormPuzzle(currentScore);
        }
      }, 180);
    },
    [finishRun, scheduleTimer]
  );

  const startNewRun = useCallback(() => {
    clearTimers();
    const sessionId = ++sessionRef.current;
    deadlineRef.current = null;
    seenIdsRef.current = [];
    setPhase('loading');
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setHistory([]);
    setTimeDeltaBanner(null);
    setTimeLeftMs(STORM_DURATION_MS);

    void Promise.allSettled([
      loadPuzzleBucket('0600'),
      loadPuzzleBucket('1000'),
      loadPuzzleBucket('1400'),
      loadPuzzleBucket('1800'),
      loadPuzzleBucket('2200'),
    ]).then(() => {
      if (sessionRef.current !== sessionId) return;
      void loadNextStormPuzzle(0);
    });
  }, [clearTimers, loadNextStormPuzzle]);

  useEffect(() => {
    startNewRun();
    return () => {
      sessionRef.current += 1;
      clearTimers();
    };
  }, [clearTimers, startNewRun]);

  useEffect(() => {
    if (isTransitioning) {
      if (transitionStartRef.current === null) transitionStartRef.current = performance.now();
    } else if (transitionStartRef.current !== null) {
      const elapsed = performance.now() - transitionStartRef.current;
      transitionStartRef.current = null;
      if (deadlineRef.current !== null) {
        deadlineRef.current += elapsed;
        setTimeLeftMs(Math.max(0, deadlineRef.current - Date.now()));
      }
    }
  }, [isTransitioning]);

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => {
      if (deadlineRef.current === null) return;
      const rem = deadlineRef.current - Date.now();
      if (rem <= 0) {
        finishRun();
      } else {
        setTimeLeftMs(rem);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [finishRun, phase]);

  const showDeltaBanner = useCallback(
    (label: string) => {
      setTimeDeltaBanner(label);
      scheduleTimer(() => {
        setTimeDeltaBanner((curr) => (curr === label ? null : curr));
      }, 1100);
    },
    [scheduleTimer]
  );

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (phase !== 'running' || isTransitioning || !puzzle) return false;

      const chess = new Chess(fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      if (deadlineRef.current === null) {
        deadlineRef.current = Date.now() + STORM_DURATION_MS;
        setTimeLeftMs(STORM_DURATION_MS);
      }

      const expectedUci = puzzle.moves[moveIndex];
      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const isCorrect = playedUci === expectedUci || chess.isCheckmate();
      const sessionId = sessionRef.current;

      setFen(chess.fen());
      setLastMove({ from: mv.from, to: mv.to });

      if (!isCorrect) {
        setFeedback('wrong');
        setCombo(0);
        setHistory((prev) => [...prev, { puzzle, solved: false }]);
        playSound('wrong', soundRef.current);

        if (deadlineRef.current !== null) {
          deadlineRef.current -= WRONG_PENALTY_MS;
          const rem = deadlineRef.current - Date.now();
          if (rem <= 0) {
            finishRun();
            return true;
          }
          setTimeLeftMs(rem);
        }
        showDeltaBanner('-10s');

        setIsTransitioning(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          void loadNextStormPuzzle(score);
        }, 320);
        return true;
      }

      const nextIndex = moveIndex + 1;
      if (chess.isCheckmate() || nextIndex >= puzzle.moves.length) {
        const nextScore = score + 1;
        const nextCombo = combo + 1;
        const nextMax = Math.max(maxCombo, nextCombo);
        setScore(nextScore);
        setCombo(nextCombo);
        setMaxCombo(nextMax);
        setFeedback('correct');
        setHistory((prev) => [...prev, { puzzle, solved: true }]);
        playSound('solved', soundRef.current);

        const bonusSec = comboBonusSeconds(nextCombo);
        if (bonusSec > 0 && deadlineRef.current !== null) {
          deadlineRef.current += bonusSec * 1000;
          setTimeLeftMs(deadlineRef.current - Date.now());
          showDeltaBanner(`+${bonusSec}s`);
        }

        setIsTransitioning(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          void loadNextStormPuzzle(nextScore);
        }, 200);
        return true;
      }

      playChessMoveSound(chess, mv, soundRef.current, false);
      setMoveIndex(nextIndex);
      setIsTransitioning(true);
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const replyChess = new Chess(chess.fen());
        try {
          const replyMv = replyChess.move(parseUci(puzzle.moves[nextIndex]));
          playChessMoveSound(replyChess, replyMv, soundRef.current, true);
          setFen(replyChess.fen());
          setLastMove({ from: replyMv.from, to: replyMv.to });
          setMoveIndex(nextIndex + 1);
          setIsTransitioning(false);
        } catch {
          void loadNextStormPuzzle(score);
        }
      }, 170);

      return true;
    },
    [
      combo,
      fen,
      finishRun,
      isTransitioning,
      loadNextStormPuzzle,
      maxCombo,
      moveIndex,
      phase,
      puzzle,
      scheduleTimer,
      score,
      showDeltaBanner,
    ]
  );

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const lastMoveClassification: MoveClassification | null =
    feedback === 'wrong' ? 'blunder' : feedback === 'correct' ? 'best' : null;
  const solvedCount = useMemo(() => history.filter((h) => h.solved).length, [history]);
  const accuracyPct =
    history.length > 0 ? Math.round((solvedCount / history.length) * 100) : 100;

  if (phase === 'finished') {
    return (
      <div className="lm-learn lm-tab-enter lm-scroll-region">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <button type="button" onClick={onBackToLobby} className="lm-btn lm-btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Puzzle modes')}</span>
            </button>
            <span className="lm-rating">{t('Puzzle Storm')}</span>
          </div>

          <div className="lm-lobby-top">
            <div className="min-w-0 flex-1">
              <h1 className="lm-lobby-title">
                {t('Storm score: {score}', { score })}
              </h1>
              <p className="lm-lobby-sub">
                {t('Solved {solved} of {total} puzzles ({acc}%) · Best combo: {combo}', {
                  solved: solvedCount,
                  total: history.length,
                  acc: accuracyPct,
                  combo: maxCombo,
                })}
              </p>
            </div>
            <button type="button" onClick={startNewRun} className="lm-btn lm-btn-primary">
              <RotateCcw className="h-4 w-4" />
              <span>{t('Play again')}</span>
            </button>
          </div>

          <div className="lm-puzzle-lobby-stats">
            <div className="lm-puzzle-stat">
              <span className="lm-puzzle-stat-label">{t('Score')}</span>
              <span className="lm-puzzle-stat-val text-[var(--success)]">{score}</span>
            </div>
            <div className="lm-puzzle-stat">
              <span className="lm-puzzle-stat-label">{t('Record')}</span>
              <span className="lm-puzzle-stat-val">
                <Trophy className="h-3.5 w-3.5 text-[var(--amber)]" />
                {Math.max(score, progress.stormBestScore ?? 0)}
              </span>
            </div>
            <div className="lm-puzzle-stat">
              <span className="lm-puzzle-stat-label">{t('Max combo')}</span>
              <span className="lm-puzzle-stat-val">
                <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                {maxCombo}
              </span>
            </div>
            <div className="lm-puzzle-stat">
              <span className="lm-puzzle-stat-label">{t('Accuracy')}</span>
              <span className="lm-puzzle-stat-val">{accuracyPct}%</span>
            </div>
          </div>
        </section>

        {history.length > 0 && (
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Run puzzles')}</span>
              <span className="lm-muted normal-case">{history.length}</span>
            </div>
            <ul className="lm-bot-list">
              {history.map((item, idx) => (
                <li key={`${item.puzzle.id}-${idx}`} className="lm-bot-row">
                  <div
                    className={`lm-learn-icon ${item.solved ? 'lm-learn-icon--done' : ''}`}
                    style={
                      !item.solved
                        ? {
                            background: 'color-mix(in srgb, var(--red) 12%, transparent)',
                            color: 'var(--red)',
                          }
                        : undefined
                    }
                  >
                    {item.solved ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                  </div>
                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>#{item.puzzle.id}</span>
                      <span className="lm-rating">{item.puzzle.rating}</span>
                    </div>
                    <div className="lm-bot-desc">{item.puzzle.themes.slice(0, 3).join(' · ')}</div>
                  </div>
                  {onOpenInAnalysis && (
                    <button
                      type="button"
                      onClick={() => onOpenInAnalysis(item.puzzle.fen)}
                      className="lm-btn lm-btn-sm"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      <span>{t('Analyze')}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  const lowTime = timeLeftMs <= 20_000;

  return (
    <div className="lm-game lm-game--no-eval">
      <div className="lm-game-main">
        <BoardTopBar
          className="lm-mobile-only"
          title={t('Puzzle Storm')}
          subtitle={
            phase === 'loading'
              ? t('Preparing sprint…')
              : playerColor === 'w'
                ? t('White to move')
                : t('Black to move')
          }
          badge={<span className="lm-rating">{t('Score: {score}', { score })}</span>}
          onBack={onBackToLobby}
          right={
            <>
              <span className="lm-puzzle-mobile-streak">
                <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                {combo}
              </span>
              <span
                className={`lm-clock lm-clock--active ${lowTime ? 'lm-clock--critical' : ''}`}
              >
                {formatTimer(timeLeftMs)}
              </span>
            </>
          }
        />
        <div className="lm-player lm-desktop-only">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              <Timer className="h-4 w-4 text-[var(--amber)]" />
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">{t('Puzzle Storm')}</span>
                <span className="lm-rating">{t('Score: {score}', { score })}</span>
              </div>
              <div className="lm-player-sub">
                {phase === 'loading'
                  ? t('Preparing sprint…')
                  : playerColor === 'w'
                    ? t('White to move')
                    : t('Black to move')}
              </div>
            </div>
          </div>

          <div className="lm-player-right">
            {timeDeltaBanner && (
              <span
                className={`lm-storm-delta lm-mono ${
                  timeDeltaBanner.startsWith('+') ? 'is-plus' : 'is-minus'
                }`}
              >
                {timeDeltaBanner}
              </span>
            )}
            <span className="lm-puzzle-mobile-streak">
              <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
              {combo}
            </span>
            <span
              className={`lm-clock lm-clock--active ${lowTime ? 'lm-clock--critical' : ''}`}
            >
              {formatTimer(timeLeftMs)}
            </span>
          </div>
        </div>

        <div className="lm-board-stage">
          <div className="lm-board-row">
            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={fen}
                playerColor={playerColor}
                boardOrientation={boardOrientation}
                disabled={phase !== 'running' || isTransitioning}
                lastMove={lastMove}
                lastMoveClassification={lastMoveClassification}
                onMove={handleMove}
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
        </div>

        <div className="lm-panel lm-toolbar">
          <div className="lm-toolbar-actions">
            <button type="button" onClick={onBackToLobby} className="lm-btn lm-btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Modes')}</span>
            </button>
            <button
              type="button"
              onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="lm-btn lm-btn-sm"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{t('Flip')}</span>
            </button>
            <button type="button" onClick={startNewRun} className="lm-btn lm-btn-sm">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('Restart')}</span>
            </button>
            <button type="button" onClick={finishRun} className="lm-btn lm-btn-sm lm-btn-primary">
              <Check className="h-3.5 w-3.5" />
              <span>{t('Finish')}</span>
            </button>
          </div>
        </div>
      </div>

      <aside className="lm-game-side">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Storm stats')}</span>
            <span className="lm-rating">
              {t('Best: {score}', { score: progress.stormBestScore ?? 0 })}
            </span>
          </div>
          <div className="lm-panel-body lm-puzzle-status-body">
            {phase === 'loading' && (
              <div className="lm-puzzle-banner">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t('Loading puzzles…')}</span>
              </div>
            )}
            <div className="lm-puzzle-stats">
              <div className="lm-puzzle-stat">
                <span className="lm-puzzle-stat-label">{t('Score')}</span>
                <span className="lm-puzzle-stat-val text-[var(--success)]">{score}</span>
              </div>
              <div className="lm-puzzle-stat">
                <span className="lm-puzzle-stat-label">{t('Combo')}</span>
                <span className="lm-puzzle-stat-val">
                  <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                  {combo}
                </span>
              </div>
              <div className="lm-puzzle-stat">
                <span className="lm-puzzle-stat-label">{t('Max')}</span>
                <span className="lm-puzzle-stat-val">{maxCombo}</span>
              </div>
              <div className="lm-puzzle-stat">
                <span className="lm-puzzle-stat-label">{t('Rating')}</span>
                <span className="lm-puzzle-stat-val">{puzzle?.rating ?? '—'}</span>
              </div>
            </div>
            <p className="lm-muted m-0 text-xs leading-relaxed">
              {t('Solve puzzles as fast as you can. Reach combo streaks (5, 12, 20…) for bonus seconds; mistakes cost 10 seconds.')}
            </p>
          </div>
        </section>
      </aside>
    </div>
  );
}
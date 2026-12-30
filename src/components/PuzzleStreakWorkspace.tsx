import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowUpDown,
  Cpu,
  Eye,
  Flame,
  RotateCcw,
  ShieldCheck,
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
  type MoveClassification,
  type PuzzleBucketId,
} from '../types/chess';
import { pickNextPuzzle } from '../utils/puzzleBank';
import { safeChess } from '../utils/safeChess';
import { playChessMoveSound, playSound } from '../utils/sound';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';

interface PuzzleStreakWorkspaceProps {
  settings: GameSettings;
  isEngineReady: boolean;
  evalInfo: EvalInfo | null;
  evaluatePosition: (fen: string, immediate?: boolean) => void;
  onBackToLobby: () => void;
}

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: (uci.length > 4 ? uci[4] : undefined) as 'q' | 'r' | 'b' | 'n' | undefined,
  };
}

function streakBucket(streak: number): PuzzleBucketId {
  if (streak < 3) return '0600';
  if (streak < 7) return '1000';
  if (streak < 13) return '1400';
  if (streak < 21) return '1800';
  return '2200';
}

export function PuzzleStreakWorkspace({
  settings,
  isEngineReady,
  evalInfo,
  evaluatePosition,
  onBackToLobby,
}: PuzzleStreakWorkspaceProps) {
  const { t } = useI18n();
  const { progress, recordSurvivalStreak } = usePuzzleProgress();

  const [puzzle, setPuzzle] = useState<ChessPuzzle | null>(null);
  const [status, setStatus] = useState<'loading' | 'setup' | 'playing' | 'failed'>('loading');
  const [fen, setFen] = useState(() => new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [showEval, setShowEval] = useState(false);
  const [isPlayingSolution, setIsPlayingSolution] = useState(false);

  const seenIdsRef = useRef<string[]>([]);
  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const soundRef = useRef(settings.soundEnabled);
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

  const loadStreakPuzzle = useCallback(
    async (currentStreak: number) => {
      clearTimers();
      const sessionId = ++sessionRef.current;
      setStatus('loading');
      setFeedback('none');
      setShowEval(false);
      setIsPlayingSolution(false);

      let picked: ChessPuzzle | null = null;
      try {
        picked = await pickNextPuzzle({
          difficulty: streakBucket(currentStreak),
          userRating: 1200,
          theme: 'all',
          excludeIds: seenIdsRef.current,
        });
      } catch {
        if (sessionRef.current !== sessionId) return;
        setStatus('failed');
        return;
      }

      if (sessionRef.current !== sessionId) return;
      if (!picked) {
        setStatus('failed');
        return;
      }

      seenIdsRef.current = [...seenIdsRef.current, picked.id];
      const init = new Chess(picked.fen);
      const side: 'w' | 'b' = init.turn() === 'w' ? 'b' : 'w';

      setPuzzle(picked);
      setFen(picked.fen);
      setLastMove(null);
      setMoveIndex(0);
      setPlayerColor(side);
      setBoardOrientation(side === 'w' ? 'white' : 'black');
      setStatus('setup');

      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const chess = new Chess(picked.fen);
        try {
          const mv = chess.move(parseUci(picked.moves[0]));
          playChessMoveSound(chess, mv, soundRef.current, true);
          setFen(chess.fen());
          setLastMove({ from: mv.from, to: mv.to });
          setMoveIndex(1);
          setStatus('playing');
        } catch {
          void loadStreakPuzzle(currentStreak);
        }
      }, 280);
    },
    [clearTimers, scheduleTimer]
  );

  const startNewStreak = useCallback(() => {
    seenIdsRef.current = [];
    setStreak(0);
    void loadStreakPuzzle(0);
  }, [loadStreakPuzzle]);

  useEffect(() => {
    startNewStreak();
    return () => {
      sessionRef.current += 1;
      clearTimers();
    };
  }, [clearTimers, startNewStreak]);

  useEffect(() => {
    if (isEngineReady && status === 'failed' && showEval) {
      evaluatePosition(fen, true);
    }
  }, [evaluatePosition, fen, isEngineReady, showEval, status]);

  const displayedChess = useMemo(() => safeChess(fen), [fen]);
  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (status !== 'failed' || !showEval) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return evalInfo;
  }, [displayedChess, evalInfo, showEval, status]);

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (status !== 'playing' || !puzzle) return false;

      const chess = new Chess(fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const expectedUci = puzzle.moves[moveIndex];
      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const isCorrect = playedUci === expectedUci || chess.isCheckmate();
      const sessionId = sessionRef.current;

      setFen(chess.fen());
      setLastMove({ from: mv.from, to: mv.to });

      if (!isCorrect) {
        setFeedback('wrong');
        setStatus('failed');
        recordSurvivalStreak(streak);
        playSound('wrong', soundRef.current);
        return true;
      }

      const nextIndex = moveIndex + 1;
      if (chess.isCheckmate() || nextIndex >= puzzle.moves.length) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        setFeedback('correct');
        playSound('solved', soundRef.current);
        setStatus('setup');
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          void loadStreakPuzzle(nextStreak);
        }, 280);
        return true;
      }

      playChessMoveSound(chess, mv, soundRef.current, false);
      setMoveIndex(nextIndex);
      setStatus('setup');
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        const replyChess = new Chess(chess.fen());
        try {
          const replyMv = replyChess.move(parseUci(puzzle.moves[nextIndex]));
          playChessMoveSound(replyChess, replyMv, soundRef.current, true);
          setFen(replyChess.fen());
          setLastMove({ from: replyMv.from, to: replyMv.to });
          setMoveIndex(nextIndex + 1);
          setStatus('playing');
        } catch {
          const nextStreak = streak + 1;
          setStreak(nextStreak);
          void loadStreakPuzzle(nextStreak);
        }
      }, 240);

      return true;
    },
    [fen, loadStreakPuzzle, moveIndex, puzzle, recordSurvivalStreak, scheduleTimer, status, streak]
  );

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (status !== 'failed' || !showEval || isPlayingSolution) return false;
      const chess = new Chess(fen);
      try {
        const mv = chess.move({ from, to, promotion });
        playChessMoveSound(chess, mv, soundRef.current);
        setFen(chess.fen());
        setLastMove({ from: mv.from, to: mv.to });
        return true;
      } catch {
        return false;
      }
    },
    [fen, isPlayingSolution, showEval, status]
  );

  const handleShowSolution = useCallback(() => {
    if (!puzzle || status !== 'failed' || isPlayingSolution) return;
    clearTimers();
    const sessionId = sessionRef.current;
    const base = new Chess(puzzle.fen);
    let last: { from: string; to: string } | null = null;
    for (let i = 0; i < moveIndex; i++) {
      try {
        const mv = base.move(parseUci(puzzle.moves[i]));
        last = { from: mv.from, to: mv.to };
      } catch {
        break;
      }
    }
    setFen(base.fen());
    setLastMove(last);
    setFeedback('none');
    setIsPlayingSolution(true);

    const remaining = puzzle.moves.slice(moveIndex);
    if (remaining.length === 0) {
      setIsPlayingSolution(false);
      return;
    }

    const animChess = new Chess(base.fen());
    remaining.forEach((uci, idx) => {
      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        try {
          const mv = animChess.move(parseUci(uci));
          playChessMoveSound(animChess, mv, soundRef.current, true);
          setFen(animChess.fen());
          setLastMove({ from: mv.from, to: mv.to });
        } catch {
          // ignore
        }
        if (idx === remaining.length - 1) {
          setIsPlayingSolution(false);
        }
      }, 250 + idx * 800);
    });
  }, [clearTimers, isPlayingSolution, moveIndex, puzzle, scheduleTimer, status]);

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const lastMoveClassification: MoveClassification | null =
    feedback === 'wrong' ? 'blunder' : feedback === 'correct' ? 'best' : null;
  const analysisActive = status === 'failed' && showEval && !isPlayingSolution;

  return (
    <div className={`lm-game ${analysisActive && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
      <div className="lm-game-main">
        <BoardTopBar
          className="lm-mobile-only"
          title={t('Puzzle Streak')}
          subtitle={
            status === 'failed'
              ? t('Streak ended at {streak}', { streak })
              : playerColor === 'w'
                ? t('White to move')
                : t('Black to move')
          }
          badge={puzzle ? <span className="lm-rating">{puzzle.rating}</span> : undefined}
          onBack={onBackToLobby}
          right={
            <>
              <span className="lm-puzzle-mobile-streak">
                <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                {streak}
              </span>
              <span className="lm-puzzle-mobile-streak">
                <Trophy className="h-3.5 w-3.5 text-[var(--success)]" />
                {Math.max(streak, progress.survivalBestStreak ?? 0)}
              </span>
            </>
          }
        />
        <div className="lm-player lm-desktop-only">
          <div className="lm-player-left">
            <div className="lm-player-avatar">
              <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
            </div>
            <div className="lm-player-info">
              <div className="lm-player-name-row">
                <span className="lm-player-name">{t('Puzzle Streak')}</span>
                {puzzle && <span className="lm-rating">{puzzle.rating}</span>}
              </div>
              <div className="lm-player-sub">
                {status === 'failed'
                  ? t('Streak ended at {streak}', { streak })
                  : playerColor === 'w'
                    ? t('White to move')
                    : t('Black to move')}
              </div>
            </div>
          </div>

          <div className="lm-player-right">
            <span className="lm-puzzle-mobile-streak">
              <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
              {streak}
            </span>
          </div>
        </div>

        <div className="lm-board-stage">
          <div className="lm-board-row">
            {analysisActive && settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={fen}
                playerColor={playerColor}
                boardOrientation={boardOrientation}
                disabled={status !== 'playing' && !analysisActive}
                lastMove={lastMove}
                lastMoveClassification={lastMoveClassification}
                onMove={analysisActive ? handleAnalysisMove : handleMove}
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
            <button type="button" onClick={onBackToLobby} className="lm-btn lm-btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Modes')}</span>
            </button>
            <button
              type="button"
              onClick={handleShowSolution}
              disabled={status !== 'failed' || isPlayingSolution}
              className="lm-btn lm-btn-sm"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{t('Solution')}</span>
            </button>
            <button
              type="button"
              onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="lm-btn lm-btn-sm"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{t('Flip')}</span>
            </button>
            <button type="button" onClick={startNewStreak} className="lm-btn lm-btn-sm lm-btn-primary">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('New streak')}</span>
            </button>
          </div>
        </div>
      </div>

      <aside className="lm-game-side">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Puzzle Streak')}</span>
            <span className="lm-rating">
              {t('Best: {score}', { score: Math.max(streak, progress.survivalBestStreak ?? 0) })}
            </span>
          </div>

          <div className="lm-panel-body lm-puzzle-status-body">
            {status === 'failed' ? (
              <div className="lm-puzzle-banner lm-puzzle-banner--error">
                <X className="h-4 w-4 shrink-0" />
                <span>{t('Streak ended at {streak}!', { streak })}</span>
              </div>
            ) : (
              <div className="lm-puzzle-banner">
                <span
                  className="lm-puzzle-turn-swatch"
                  style={{ backgroundColor: playerColor === 'w' ? '#ffffff' : '#1f1f1f' }}
                />
                <span>
                  {playerColor === 'w'
                    ? t('Your turn - find the best move for White.')
                    : t('Your turn - find the best move for Black.')}
                </span>
              </div>
            )}

            <div className="lm-puzzle-stats">
              <div className="lm-puzzle-stat">
                <span className="lm-puzzle-stat-label">{t('Streak')}</span>
                <span className="lm-puzzle-stat-val">
                  <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                  {streak}
                </span>
              </div>
              <div className="lm-puzzle-stat">
                <span className="lm-puzzle-stat-label">{t('Record')}</span>
                <span className="lm-puzzle-stat-val">
                  <Trophy className="h-3.5 w-3.5 text-[var(--success)]" />
                  {Math.max(streak, progress.survivalBestStreak ?? 0)}
                </span>
              </div>
            </div>

            {status === 'failed' && (
              <div className="lm-puzzle-post-actions">
                <button
                  type="button"
                  onClick={() => setShowEval((p) => !p)}
                  className={`lm-btn lm-btn-sm lm-btn-block ${showEval ? 'lm-btn-primary' : ''}`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{showEval ? t('Engine analysis: On') : t('Analyze with Stockfish')}</span>
                </button>
                <button
                  type="button"
                  onClick={startNewStreak}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>{t('New streak')}</span>
                </button>
              </div>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
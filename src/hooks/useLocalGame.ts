import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameSettings } from './useGameSettings';
import type { useStockfish } from './useStockfish';
import { useChessClock } from './useChessClock';
import { playSanMoveSound, playSound } from '../utils/sound';
import { applyReviewReportToSnapshots } from '../utils/reviewShapes';
import {
  buildChessFromPersistedLocal,
  clearPersistedLocalGame,
  loadPersistedLocalGame,
  savePersistedLocalGame,
} from '../utils/localGameStorage';
import {
  STANDARD_START_FEN,
  VariantChess,
  chess960Fen,
  generateChess960BackRank,
  type PromotionPiece,
  type VariantMoveResult,
} from '../utils/chess960';
import type { GameVariant } from '../types/gameVariants';
import type { TimeControlId } from '../types/timeControl';
import {
  BOT_PRESETS,
  type BotLevelId,
  type GameReviewReport,
  type PositionSnapshot,
} from '../types/chess';

export type LocalGameMode = 'pass' | 'bot';
export type PassViewMode = 'auto' | 'tabletop' | 'fixed';

export interface LocalGameConfig {
  mode: LocalGameMode;
  variant: GameVariant;
  timeControlId: TimeControlId;
  playerColor?: 'w' | 'b';
  botId?: BotLevelId;
  backRank?: string;
  passViewMode?: PassViewMode;
}

export interface LocalGameSetup {
  mode: LocalGameMode;
  variant: GameVariant;
  timeControlId: TimeControlId;
  playerColor?: 'w' | 'b' | 'random';
  botId?: BotLevelId;
  backRank?: string;
  passViewMode?: PassViewMode;
}

interface LocalGameHistoryState {
  snapshots: PositionSnapshot[];
  viewIndex: number;
}

interface UseLocalGameParams {
  settings: GameSettings;
  engine: ReturnType<typeof useStockfish>;
  onGameStarted?: () => void;
}

function createSnapshot(
  fen: string,
  move: VariantMoveResult | null,
  timeMs: number | null = null
): PositionSnapshot {
  return {
    fen,
    san: move?.san ?? null,
    from: move?.from ?? null,
    to: move?.to ?? null,
    classification: null,
    classificationReason: null,
    bestMoveSan: null,
    openingName: null,
    timeMs,
  };
}

function opposite(side: 'w' | 'b'): 'w' | 'b' {
  return side === 'w' ? 'b' : 'w';
}

export function useLocalGame({ settings, engine, onGameStarted }: UseLocalGameParams) {
  const { requestBotMove, cancelBotMove } = engine;
  const [restoredGame] = useState(loadPersistedLocalGame);
  const startFenRef = useRef(restoredGame?.startFen ?? STANDARD_START_FEN);
  const gameRef = useRef<VariantChess>(buildChessFromPersistedLocal(restoredGame));
  const sessionRef = useRef(0);
  const lastMoveAtRef = useRef(restoredGame ? Date.now() : 0);
  const configRef = useRef<LocalGameConfig | null>(restoredGame?.config ?? null);
  const [config, setConfig] = useState<LocalGameConfig | null>(restoredGame?.config ?? null);
  const [hasActiveGame, setHasActiveGame] = useState(() => Boolean(restoredGame));
  const [historyState, setHistoryState] = useState<LocalGameHistoryState>(() =>
    restoredGame
      ? {
          snapshots: restoredGame.snapshots,
          viewIndex: restoredGame.snapshots.length - 1,
        }
      : {
          snapshots: [createSnapshot(gameRef.current.fen(), null)],
          viewIndex: 0,
        }
  );
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>(
    () => restoredGame?.boardOrientation ?? 'white'
  );
  const [passViewMode, setPassViewModeState] = useState<PassViewMode>(
    () => restoredGame?.passViewMode ?? (restoredGame?.autoFlip === false ? 'fixed' : 'auto')
  );
  const passViewModeRef = useRef<PassViewMode>(passViewMode);
  passViewModeRef.current = passViewMode;

  const [isBotThinking, setIsBotThinking] = useState(false);
  const [resignedSide, setResignedSide] = useState<'w' | 'b' | null>(
    () => restoredGame?.resignedSide ?? null
  );
  const [flaggedSide, setFlaggedSide] = useState<'w' | 'b' | null>(
    () => restoredGame?.flaggedSide ?? null
  );
  const [winDismissedForFen, setWinDismissedForFen] = useState<string | null>(null);

  const latestRef = useRef({
    resignedSide,
    flaggedSide,
    soundEnabled: settings.soundEnabled,
    isViewingHistory: false,
  });
  latestRef.current.resignedSide = resignedSide;
  latestRef.current.flaggedSide = flaggedSide;
  latestRef.current.soundEnabled = settings.soundEnabled;
  latestRef.current.isViewingHistory =
    historyState.viewIndex < historyState.snapshots.length - 1;
  configRef.current = config;

  const handleClockFlag = useCallback(
    (side: 'w' | 'b') => {
      const game = gameRef.current;
      if (game.isGameOver() || latestRef.current.resignedSide !== null) return;
      if (latestRef.current.flaggedSide !== null) return;
      sessionRef.current += 1;
      cancelBotMove();
      setIsBotThinking(false);
      latestRef.current.flaggedSide = side;
      setFlaggedSide(side);
      const cfg = configRef.current;
      const isBot = cfg?.mode === 'bot' && cfg.playerColor;
      const sound = isBot
        ? side === cfg.playerColor
          ? 'loss'
          : 'win'
        : 'game-end';
      playSound(sound, latestRef.current.soundEnabled);
    },
    [cancelBotMove]
  );

  const clock = useChessClock(handleClockFlag);
  const {
    start: startClock,
    stop: stopClock,
    press: pressClock,
    undo: undoClock,
    flagIfExpired,
  } = clock;

  const liveGame = gameRef.current;
  const liveFen = historyState.snapshots[historyState.snapshots.length - 1]?.fen ?? liveGame.fen();
  const liveTurn = liveGame.turn();
  const displayedSnapshot = historyState.snapshots[historyState.viewIndex] ?? historyState.snapshots[0];
  const displayedFen = displayedSnapshot.fen;
  const isViewingHistory = historyState.viewIndex < historyState.snapshots.length - 1;
  const isCheckmate = liveGame.isCheckmate();
  const liveGameOver = liveGame.isGameOver() || resignedSide !== null || flaggedSide !== null;

  let winner: 'w' | 'b' | null = null;
  if (liveGameOver) {
    if (flaggedSide !== null) winner = opposite(flaggedSide);
    else if (resignedSide !== null) winner = opposite(resignedSide);
    else if (isCheckmate) winner = opposite(liveGame.turn());
  }
  const isDrawResult = liveGameOver && winner === null;

  const gameOverReason =
    flaggedSide !== null
      ? 'By flag'
      : resignedSide !== null
        ? 'By resignation'
        : isCheckmate
          ? 'By checkmate'
          : liveGame.isStalemate()
            ? 'By stalemate'
            : liveGame.isThreefoldRepetition()
              ? 'By threefold repetition'
              : liveGame.isInsufficientMaterial()
                ? 'By insufficient material'
                : liveGame.isDraw()
                  ? 'By 50-move rule'
                  : 'Game over';

  const botPlayerColor = config?.mode === 'bot' ? config.playerColor : undefined;
  const playerWon = botPlayerColor !== undefined && winner === botPlayerColor;
  const playerLost = botPlayerColor !== undefined && winner !== null && winner !== botPlayerColor;
  const botPreset = BOT_PRESETS.find((bot) => bot.id === (config?.botId ?? 'tal')) ?? BOT_PRESETS[0];

  const takeMoveTime = useCallback((): number => {
    const now = Date.now();
    const prev = lastMoveAtRef.current;
    lastMoveAtRef.current = now;
    if (prev === 0) return 0;
    return now - prev;
  }, []);

  const triggerBotTurn = useCallback(
    (targetFen: string) => {
      const cfg = configRef.current;
      if (!cfg || cfg.mode !== 'bot' || !cfg.playerColor) return;
      if (latestRef.current.resignedSide !== null || latestRef.current.flaggedSide !== null) return;
      const game = gameRef.current;
      const botColor = opposite(cfg.playerColor);
      if (game.isGameOver() || game.turn() !== botColor) return;

      const session = sessionRef.current;
      const preset = BOT_PRESETS.find((bot) => bot.id === (cfg.botId ?? 'tal')) ?? BOT_PRESETS[0];
      setIsBotThinking(true);
      requestBotMove(
        targetFen,
        preset,
        (from, to, promotion) => {
          if (sessionRef.current !== session || gameRef.current.fen() !== targetFen) {
            if (sessionRef.current === session) setIsBotThinking(false);
            return;
          }
          const live = gameRef.current;
          if (
            live.isGameOver() ||
            latestRef.current.resignedSide !== null ||
            latestRef.current.flaggedSide !== null
          ) {
            setIsBotThinking(false);
            return;
          }
          try {
            const mover = live.turn();
            const result = live.move({
              from,
              to,
              promotion: promotion as PromotionPiece | undefined,
            });
            pressClock(mover);
            const snapshot = createSnapshot(live.fen(), result, takeMoveTime());
            setHistoryState((prev) => {
              const snapshots = [...prev.snapshots, snapshot];
              const wasLive = prev.viewIndex === prev.snapshots.length - 1;
              return {
                snapshots,
                viewIndex: wasLive ? snapshots.length - 1 : prev.viewIndex,
              };
            });
            setIsBotThinking(false);
            if (live.isGameOver()) {
              const kind = live.isCheckmate()
                ? live.turn() === cfg.playerColor
                  ? 'loss'
                  : 'win'
                : 'draw';
              const soundEnabled = latestRef.current.soundEnabled;
              window.setTimeout(() => playSound(kind, soundEnabled), 180);
            } else {
              playSanMoveSound(result.san, latestRef.current.soundEnabled, true);
            }
          } catch {
            setIsBotThinking(false);
          }
        },
        { chess960: cfg.variant === 'chess960' }
      );
    },
    [pressClock, requestBotMove, takeMoveTime]
  );

  const restoreClock = clock.restore;
  const getPersistedClock = clock.getPersisted;

  useEffect(() => {
    if (restoredGame?.clock) {
      restoreClock(restoredGame.clock);
    }
  }, [restoreClock, restoredGame]);

  useEffect(() => {
    if (liveGameOver) stopClock();
  }, [liveGameOver, stopClock]);

  useEffect(() => {
    if (
      !config ||
      config.mode !== 'pass' ||
      passViewMode !== 'auto' ||
      isViewingHistory ||
      liveGameOver
    ) {
      return;
    }
    setBoardOrientation(liveTurn === 'w' ? 'white' : 'black');
  }, [config, isViewingHistory, liveGameOver, liveTurn, passViewMode]);

  useEffect(() => {
    if (!hasActiveGame || !config || config.mode !== 'pass') return;
    savePersistedLocalGame({
      moves: gameRef.current.historyMoves(),
      snapshots: historyState.snapshots,
      config: { ...config, passViewMode },
      boardOrientation,
      autoFlip: passViewMode === 'auto',
      passViewMode,
      resignedSide,
      flaggedSide,
      startFen: startFenRef.current,
      clock: getPersistedClock(),
    });
  }, [
    boardOrientation,
    config,
    flaggedSide,
    getPersistedClock,
    hasActiveGame,
    historyState.snapshots,
    passViewMode,
    resignedSide,
  ]);

  useEffect(() => {
    const persist = () => {
      if (!hasActiveGame || !config || config.mode !== 'pass') return;
      savePersistedLocalGame({
        moves: gameRef.current.historyMoves(),
        snapshots: historyState.snapshots,
        config: { ...config, passViewMode: passViewModeRef.current },
        boardOrientation,
        autoFlip: passViewModeRef.current === 'auto',
        passViewMode: passViewModeRef.current,
        resignedSide,
        flaggedSide,
        startFen: startFenRef.current,
        clock: getPersistedClock(),
      });
    };
    window.addEventListener('beforeunload', persist);
    window.addEventListener('visibilitychange', persist);
    return () => {
      window.removeEventListener('beforeunload', persist);
      window.removeEventListener('visibilitychange', persist);
    };
  }, [
    boardOrientation,
    config,
    flaggedSide,
    getPersistedClock,
    hasActiveGame,
    historyState.snapshots,
    resignedSide,
  ]);

  const startGame = useCallback(
    (setup: LocalGameSetup) => {
      sessionRef.current += 1;
      cancelBotMove();
      clearPersistedLocalGame();
      const backRank =
        setup.variant === 'chess960'
          ? setup.backRank ?? generateChess960BackRank()
          : null;
      const fen = backRank ? chess960Fen(backRank) : STANDARD_START_FEN;
      const fresh = new VariantChess(fen);
      gameRef.current = fresh;
      startFenRef.current = fen;

      const resolvedColor: 'w' | 'b' =
        setup.mode === 'bot'
          ? setup.playerColor === 'w' || setup.playerColor === 'b'
            ? setup.playerColor
            : Math.random() < 0.5
              ? 'w'
              : 'b'
          : 'w';
      const resolvedPassMode: PassViewMode =
        setup.mode === 'pass' ? (setup.passViewMode ?? passViewModeRef.current) : 'fixed';
      const nextConfig: LocalGameConfig = {
        mode: setup.mode,
        variant: setup.variant,
        timeControlId: setup.timeControlId,
        playerColor: setup.mode === 'bot' ? resolvedColor : undefined,
        botId: setup.mode === 'bot' ? setup.botId ?? 'tal' : undefined,
        backRank: backRank ?? undefined,
        passViewMode: resolvedPassMode,
      };
      configRef.current = nextConfig;
      latestRef.current.resignedSide = null;
      latestRef.current.flaggedSide = null;

      setConfig(nextConfig);
      setHistoryState({
        snapshots: [createSnapshot(fresh.fen(), null)],
        viewIndex: 0,
      });
      setResignedSide(null);
      setFlaggedSide(null);
      setWinDismissedForFen(null);
      setIsBotThinking(false);
      setBoardOrientation(
        nextConfig.mode === 'bot' && resolvedColor === 'b' ? 'black' : 'white'
      );
      setPassViewModeState(resolvedPassMode);
      setHasActiveGame(true);
      lastMoveAtRef.current = Date.now();
      startClock(setup.timeControlId, 'w');
      playSound('game-start', latestRef.current.soundEnabled);
      onGameStarted?.();

      if (nextConfig.mode === 'bot' && resolvedColor === 'b') {
        triggerBotTurn(fresh.fen());
      }
    },
    [cancelBotMove, onGameStarted, startClock, triggerBotTurn]
  );

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      const cfg = configRef.current;
      if (!cfg) return false;
      const game = gameRef.current;
      if (
        game.isGameOver() ||
        latestRef.current.resignedSide !== null ||
        latestRef.current.flaggedSide !== null ||
        latestRef.current.isViewingHistory
      ) {
        return false;
      }
      const mover = game.turn();
      if (cfg.mode === 'bot' && mover !== cfg.playerColor) return false;
      if (flagIfExpired() !== null) return false;

      try {
        const result = game.move({ from, to, promotion });
        pressClock(mover);
        const snapshot = createSnapshot(game.fen(), result, takeMoveTime());
        setHistoryState((prev) => {
          const snapshots = [...prev.snapshots, snapshot];
          return { snapshots, viewIndex: snapshots.length - 1 };
        });
        const isOpponent = cfg.mode === 'bot' && mover !== cfg.playerColor;
        if (game.isGameOver()) {
          const kind =
            cfg.mode === 'bot' && cfg.playerColor
              ? game.isCheckmate()
                ? game.turn() === cfg.playerColor
                  ? 'loss'
                  : 'win'
                : 'draw'
              : 'game-end';
          const soundEnabled = latestRef.current.soundEnabled;
          window.setTimeout(() => playSound(kind, soundEnabled), 180);
        } else {
          playSanMoveSound(result.san, latestRef.current.soundEnabled, isOpponent);
          if (cfg.mode === 'bot' && game.turn() !== cfg.playerColor) {
            triggerBotTurn(game.fen());
          }
        }
        return true;
      } catch {
        return false;
      }
    },
    [flagIfExpired, pressClock, takeMoveTime, triggerBotTurn]
  );

  const handleUndo = useCallback(() => {
    const cfg = configRef.current;
    if (!cfg) return;
    const game = gameRef.current;
    if (game.isGameOver() || resignedSide !== null || flaggedSide !== null) return;
    const moveCount = historyState.snapshots.length - 1;
    if (moveCount === 0) return;

    sessionRef.current += 1;
    cancelBotMove();
    setIsBotThinking(false);
    setWinDismissedForFen(null);

    const undoSteps =
      cfg.mode === 'bot' && cfg.playerColor
        ? game.turn() === cfg.playerColor && moveCount >= 2
          ? 2
          : 1
        : 1;
    const actualSteps = Math.min(undoSteps, moveCount);
    for (let i = 0; i < actualSteps; i++) {
      game.undo();
    }
    setHistoryState((prev) => {
      const snapshots = prev.snapshots.slice(0, Math.max(1, prev.snapshots.length - actualSteps));
      return { snapshots, viewIndex: snapshots.length - 1 };
    });
    lastMoveAtRef.current = Date.now();
    undoClock(game.turn());

    if (cfg.mode === 'bot' && cfg.playerColor && game.turn() !== cfg.playerColor) {
      triggerBotTurn(game.fen());
    }
  }, [
    cancelBotMove,
    flaggedSide,
    historyState.snapshots.length,
    resignedSide,
    triggerBotTurn,
    undoClock,
  ]);

  const handleResign = useCallback(
    (side?: 'w' | 'b') => {
      const cfg = configRef.current;
      if (!cfg) return;
      const game = gameRef.current;
      if (game.isGameOver() || resignedSide !== null || flaggedSide !== null) return;
      const resigning =
        cfg.mode === 'bot' && cfg.playerColor ? cfg.playerColor : side ?? game.turn();
      sessionRef.current += 1;
      cancelBotMove();
      setIsBotThinking(false);
      latestRef.current.resignedSide = resigning;
      setResignedSide(resigning);
      stopClock();
      const sound =
        cfg.mode === 'bot' && cfg.playerColor
          ? 'loss'
          : 'game-end';
      playSound(sound, latestRef.current.soundEnabled);
    },
    [cancelBotMove, flaggedSide, resignedSide, stopClock]
  );

  const applyReviewReport = useCallback((report: GameReviewReport) => {
    setHistoryState((prev) => ({
      ...prev,
      snapshots: applyReviewReportToSnapshots(prev.snapshots, report),
    }));
  }, []);

  const flipBoard = useCallback(() => {
    setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
  }, []);

  const setPassViewMode = useCallback((mode: PassViewMode) => {
    setPassViewModeState(mode);
    if (mode === 'auto') {
      const game = gameRef.current;
      setBoardOrientation(game.turn() === 'w' ? 'white' : 'black');
    }
  }, []);

  const setAutoFlipEnabled = useCallback(
    (enabled: boolean) => {
      setPassViewMode(enabled ? 'auto' : 'fixed');
    },
    [setPassViewMode]
  );

  const stepBackward = useCallback(() => {
    setHistoryState((prev) => ({
      ...prev,
      viewIndex: Math.max(0, prev.viewIndex - 1),
    }));
  }, []);

  const stepForward = useCallback(() => {
    setHistoryState((prev) => ({
      ...prev,
      viewIndex: Math.min(prev.snapshots.length - 1, prev.viewIndex + 1),
    }));
  }, []);

  const selectPly = useCallback((index: number) => {
    setHistoryState((prev) => ({
      ...prev,
      viewIndex: Math.max(0, Math.min(prev.snapshots.length - 1, index)),
    }));
  }, []);

  const handleResumeMainline = useCallback(() => {
    setHistoryState((prev) => ({
      ...prev,
      viewIndex: prev.snapshots.length - 1,
    }));
  }, []);

  const dismissGameOver = useCallback(() => {
    setWinDismissedForFen(liveFen);
  }, [liveFen]);

  return {
    hasActiveGame,
    config,
    historyState,
    currentSnapshot: displayedSnapshot,
    displayedFen,
    liveFen,
    liveTurn,
    isViewingHistory,
    boardOrientation,
    flipBoard,
    passViewMode,
    setPassViewMode,
    autoFlip: passViewMode === 'auto',
    setAutoFlip: setAutoFlipEnabled,
    isBotThinking,
    liveGameOver,
    gameOverReason,
    winner,
    isDrawResult,
    playerWon,
    playerLost,
    resignedSide,
    flaggedSide,
    winDismissedForFen,
    dismissGameOver,
    clock,
    botPreset,
    startGame,
    handleMove,
    handleUndo,
    handleResign,
    applyReviewReport,
    stepBackward,
    stepForward,
    selectPly,
    handleResumeMainline,
  };
}
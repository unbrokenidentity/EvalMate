import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { GameSettings } from './useGameSettings';
import type { useStockfish } from './useStockfish';
import { useChessClock } from './useChessClock';
import { playSanMoveSound, playSound } from '../utils/sound';
import { ensureMaiaLoaded, getMaiaStatus, isMaiaBot, predictMaiaBotMove } from '../engine/maiaEngine';
import { cancelRodentBotMove, predictRodentBotMove } from '../engine/rodentEngine';
import { createMaiaFallbackPreset, findBotPreset } from '../types/bots';
import { pickBookMove } from '../utils/openingBook';
import { applyReviewReportToSnapshots, withMoveEvaluation } from '../utils/reviewShapes';
import type { PartialMoveUpdate } from '../engine/gameReviewer';
import { loadPersistedBotGame, savePersistedBotGame, buildChessFromPersisted } from '../utils/botGameStorage';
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
  applyPremovesToFen,
  isPremovePseudoLegal,
  MAX_PREMOVES,
  normalizePremoveTarget,
  type PendingPremove,
} from '../utils/premove';
import {
  type BotLevelId,
  type BotPreset,
  type ColorChoice,
  type EvalInfo,
  type GameReviewReport,
  type HintState,
  type PositionSnapshot,
  type VariationState,
} from '../types/chess';

interface GameHistoryState {
  snapshots: PositionSnapshot[];
  viewIndex: number;
}

interface UseBotGameParams {
  settings: GameSettings;
  engine: ReturnType<typeof useStockfish>;
  isGameViewActive: boolean;
  onGameStarted: () => void;
}

function safeVariantChess(fen: string): VariantChess {
  try {
    return new VariantChess(fen);
  } catch {
    return new VariantChess();
  }
}

function createInitialHistory(startFen: string = STANDARD_START_FEN): GameHistoryState {
  return {
    snapshots: [
      {
        fen: startFen,
        san: null,
        from: null,
        to: null,
        classification: null,
        classificationReason: null,
        bestMoveSan: null,
        openingName: null,
      },
    ],
    viewIndex: 0,
  };
}

export function useBotGame({
  settings,
  engine,
  isGameViewActive,
  onGameStarted,
}: UseBotGameParams) {
  const {
    isEngineReady,
    evalInfo,
    evaluatePosition,
    requestHint,
    analyzePlayerMove,
    clearAnalysisQueue,
    reviewGame,
    cancelReview,
    requestBotMove,
    cancelBotMove,
  } = engine;

  const [restoredGame] = useState(loadPersistedBotGame);
  const gameRef = useRef<VariantChess>(buildChessFromPersisted(restoredGame));
  const gameSessionRef = useRef(1);
  const sessionRef = useRef(1);
  const lastMoveAtRef = useRef(0);
  const variantRef = useRef<GameVariant>('standard');
  const startFenRef = useRef<string>(
    restoredGame?.startFen ??
      (restoredGame?.variant === 'chess960' && restoredGame.backRank
        ? chess960Fen(restoredGame.backRank)
        : STANDARD_START_FEN)
  );
  const pendingPremovesRef = useRef<PendingPremove[]>([]);
  const botDelayTimerRef = useRef<number | null>(null);

  const clearBotDelayTimer = useCallback(() => {
    if (botDelayTimerRef.current !== null) {
      window.clearTimeout(botDelayTimerRef.current);
      botDelayTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearBotDelayTimer, [clearBotDelayTimer]);

  const [hasActiveGame, setHasActiveGame] = useState(() => Boolean(restoredGame));
  const [historyState, setHistoryState] = useState<GameHistoryState>(() =>
    restoredGame
      ? {
          snapshots: restoredGame.snapshots,
          viewIndex: restoredGame.snapshots.length - 1,
        }
      : createInitialHistory()
  );
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [colorChoice, setColorChoice] = useState<ColorChoice>(() => restoredGame?.colorChoice ?? 'w');
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>(() => restoredGame?.playerColor ?? 'w');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>(
    () => restoredGame?.boardOrientation ?? 'white'
  );
  const [botId, setBotId] = useState<BotLevelId>(() => restoredGame?.botId ?? 'tal');
  const [maiaElo, setMaiaElo] = useState<number>(() => restoredGame?.maiaElo ?? 1500);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [winDismissedForFen, setWinDismissedForFen] = useState<string | null>(null);
  const [resignedSide, setResignedSide] = useState<'w' | 'b' | null>(
    () => restoredGame?.resignedSide ?? null
  );
  const [variant, setVariant] = useState<GameVariant>(() => restoredGame?.variant ?? 'standard');
  const [backRank, setBackRank] = useState<string | undefined>(() => restoredGame?.backRank);
  const [flaggedSide, setFlaggedSide] = useState<'w' | 'b' | null>(() => restoredGame?.flaggedSide ?? null);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>(
    () => restoredGame?.clock?.timeControlId ?? 'none'
  );
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [pendingPremoves, setPendingPremoves] = useState<PendingPremove[]>([]);

  const [isReviewAnalyzing, setIsReviewAnalyzing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState(0);
  const [reviewCurrentPly, setReviewCurrentPly] = useState(0);
  const [reviewTotalPlies, setReviewTotalPlies] = useState(0);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);
  const [partialEvalTimeline, setPartialEvalTimeline] = useState<Array<EvalInfo | null>>([]);
  const reviewSessionRef = useRef(0);

  variantRef.current = variant;

  const currentBot = useMemo(() => findBotPreset(botId, maiaElo), [botId, maiaElo]);
  const mainSnapshot = historyState.snapshots[historyState.viewIndex] ?? historyState.snapshots[0];
  const currentSnapshot = variation
    ? (variation.snapshots[variation.viewIndex] ?? mainSnapshot)
    : mainSnapshot;
  const displayedFen = currentSnapshot.fen;
  const isViewingHistory =
    variation !== null || historyState.viewIndex < historyState.snapshots.length - 1;
  const liveFen = historyState.snapshots[historyState.snapshots.length - 1].fen;

  const displayedChess = useMemo(() => safeVariantChess(displayedFen), [displayedFen]);
  const liveChess = useMemo(() => safeVariantChess(liveFen), [liveFen]);

  const liveEvalTimeline = reviewReport?.evalTimeline ?? partialEvalTimeline;

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return liveEvalTimeline[historyState.viewIndex] ?? evalInfo;
  }, [displayedChess, evalInfo, historyState.viewIndex, liveEvalTimeline]);

  const clearPendingPremoves = useCallback(() => {
    pendingPremovesRef.current = [];
    setPendingPremoves([]);
  }, []);

  const handleClockFlag = useCallback(
    (side: 'w' | 'b') => {
      const game = gameRef.current;
      if (game.isGameOver() || resignedSide !== null) return;
      if (flaggedSide !== null) return;
      sessionRef.current += 1;
      cancelBotMove();
      cancelRodentBotMove();
      clearBotDelayTimer();
      clearAnalysisQueue();
      clearPendingPremoves();
      setIsBotThinking(false);
      setFlaggedSide(side);
      const sound = side === playerColor ? 'loss' : 'win';
      playSound(sound, settings.soundEnabled);
    },
    [cancelBotMove, clearAnalysisQueue, clearBotDelayTimer, clearPendingPremoves, playerColor, resignedSide, flaggedSide, settings.soundEnabled]
  );

  const clock = useChessClock(handleClockFlag);
  const restoreClock = clock.restore;


  const liveGame = gameRef.current;
  const liveGameOver = liveGame.isGameOver() || resignedSide !== null || flaggedSide !== null;
  const playerWon =
    (liveGame.isCheckmate() && liveGame.turn() !== playerColor) ||
    (resignedSide !== null && resignedSide !== playerColor) ||
    (flaggedSide !== null && flaggedSide !== playerColor);
  const playerLost =
    (liveGame.isCheckmate() && liveGame.turn() === playerColor) ||
    resignedSide === playerColor ||
    (flaggedSide !== null && flaggedSide === playerColor);
  const gameOverReason =
    flaggedSide !== null
      ? 'By flag'
      : resignedSide !== null
        ? 'By resignation'
        : liveGame.isCheckmate()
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

  const latestRef = useRef({
    playerColor,
    isViewingHistory,
    resignedSide,
    flaggedSide,
    variant,
    premovesEnabled: settings.premovesEnabled,
    moveAnalysisEnabled: settings.moveAnalysisEnabled,
    soundEnabled: settings.soundEnabled,
    currentBot,
    triggerBotTurn: (_fen: string, _preset?: BotPreset) => {},
  });

  const historyStateRef = useRef(historyState);
  historyStateRef.current = historyState;

  useEffect(() => {
    latestRef.current.playerColor = playerColor;
    latestRef.current.isViewingHistory = isViewingHistory;
    latestRef.current.resignedSide = resignedSide;
    latestRef.current.flaggedSide = flaggedSide;
    latestRef.current.variant = variant;
    latestRef.current.premovesEnabled = settings.premovesEnabled;
    latestRef.current.moveAnalysisEnabled = settings.moveAnalysisEnabled;
    latestRef.current.soundEnabled = settings.soundEnabled;
    latestRef.current.currentBot = currentBot;
  }, [
    currentBot,
    isViewingHistory,
    playerColor,
    resignedSide,
    flaggedSide,
    variant,
    settings.moveAnalysisEnabled,
    settings.premovesEnabled,
    settings.soundEnabled,
  ]);

  useEffect(() => {
    if (restoredGame?.clock) {
      restoreClock(restoredGame.clock);
    }
  }, [restoreClock, restoredGame]);

  useEffect(() => {
    if (isEngineReady && isGameViewActive) {
      evaluatePosition(displayedFen, !isViewingHistory, variant === 'chess960');
    }
  }, [isEngineReady, isGameViewActive, displayedFen, isViewingHistory, evaluatePosition, variant]);

  useEffect(() => {
    if (!hasActiveGame) return;
    savePersistedBotGame({
      moves: gameRef.current.historyMoves(),
      snapshots: historyState.snapshots,
      botId,
      maiaElo,
      playerColor,
      boardOrientation,
      colorChoice,
      resignedSide,
      variant,
      backRank,
      startFen: startFenRef.current,
      flaggedSide,
      clock: clock.getPersisted(),
    });
  }, [
    boardOrientation,
    botId,
    maiaElo,
    colorChoice,
    hasActiveGame,
    historyState.snapshots,
    playerColor,
    resignedSide,
    variant,
    backRank,
    flaggedSide,
  ]);

  useEffect(() => {
    const persist = () => {
      if (!hasActiveGame) return;
      savePersistedBotGame({
        moves: gameRef.current.historyMoves(),
        snapshots: historyState.snapshots,
        botId,
        maiaElo,
        playerColor,
        boardOrientation,
        colorChoice,
        resignedSide,
        variant,
        backRank,
        startFen: startFenRef.current,
        flaggedSide,
        clock: clock.getPersisted(),
      });
    };
    window.addEventListener('beforeunload', persist);
    window.addEventListener('visibilitychange', persist);
    return () => {
      window.removeEventListener('beforeunload', persist);
      window.removeEventListener('visibilitychange', persist);
    };
  }, [
    hasActiveGame,
    historyState.snapshots,
    botId,
    maiaElo,
    playerColor,
    boardOrientation,
    colorChoice,
    resignedSide,
    variant,
    backRank,
    flaggedSide,
  ]);

  const didResumeBotRef = useRef(false);

  const takeMoveTime = useCallback((): number => {
    const now = Date.now();
    const prev = lastMoveAtRef.current;
    lastMoveAtRef.current = now;
    if (prev === 0) return 0;
    return now - prev;
  }, []);

  const scheduleMoveAnalysis = useCallback(
    (
      sessionId: number,
      plyIndex: number,
      fenBefore: string,
      fenAfter: string,
      from: string,
      to: string,
      promotion: string | undefined,
      san: string,
      color: 'w' | 'b'
    ) => {
      if (!latestRef.current.moveAnalysisEnabled) return;

      analyzePlayerMove(
        fenBefore,
        fenAfter,
        from,
        to,
        promotion,
        san,
        color,
        (result) => {
          if (gameSessionRef.current !== sessionId) return;
          setHistoryState((prev) => ({
            ...prev,
            snapshots: prev.snapshots.map((snap, idx) =>
              idx === plyIndex && snap.fen === fenAfter ? withMoveEvaluation(snap, result) : snap
            ),
          }));
        },
        variantRef.current === 'chess960'
      );
    },
    [analyzePlayerMove]
  );

  const applyBotMoveResult = useCallback(
    (
      targetFen: string,
      activePreset: BotPreset,
      sessionId: number,
      from: string,
      to: string,
      promotion?: string
    ) => {
      if (gameRef.current.fen() !== targetFen || gameSessionRef.current !== sessionId) {
        setIsBotThinking(false);
        return;
      }

      const activePlayerColor = latestRef.current.playerColor;

      try {
        const botColor: 'w' | 'b' = activePlayerColor === 'w' ? 'b' : 'w';
        const move = gameRef.current.move({
          from,
          to,
          promotion: (promotion || 'q') as PromotionPiece,
        });
        let nextFen = gameRef.current.fen();
        const botPlyIndex = gameRef.current.historySan().length;

        clock.press(botColor);

        const botSnap: PositionSnapshot = {
          fen: nextFen,
          san: move.san,
          from: move.from,
          to: move.to,
          classification: null,
          classificationReason: null,
          bestMoveSan: null,
          openingName: null,
          timeMs: takeMoveTime(),
        };

        if (gameRef.current.isGameOver()) {
          clock.stop();
          const resultKind = gameRef.current.isCheckmate()
            ? gameRef.current.turn() === latestRef.current.playerColor
              ? 'loss'
              : 'win'
            : 'draw';
          window.setTimeout(() => {
            playSound(resultKind, latestRef.current.soundEnabled);
          }, 180);
        } else {
          playSanMoveSound(move.san, latestRef.current.soundEnabled, true);
        }

        const queue = pendingPremovesRef.current;
        const [premove, ...restPremoves] = queue;

        if (
          premove &&
          latestRef.current.variant === 'standard' &&
          !gameRef.current.isGameOver() &&
          gameRef.current.turn() === activePlayerColor
        ) {
          try {
            const fenBeforePremove = nextFen;
            const pm = gameRef.current.move({
              from: premove.from,
              to: premove.to,
              promotion: premove.promotion ?? 'q',
            });
            nextFen = gameRef.current.fen();
            const premovePlyIndex = gameRef.current.historySan().length;

            clock.press(activePlayerColor);

            const premoveSnap: PositionSnapshot = {
              fen: nextFen,
              san: pm.san,
              from: pm.from,
              to: pm.to,
              classification: null,
              classificationReason: null,
              bestMoveSan: null,
              openingName: null,
              timeMs: takeMoveTime(),
            };

            pendingPremovesRef.current = gameRef.current.isGameOver() ? [] : restPremoves;
            setPendingPremoves(pendingPremovesRef.current);

            setHistoryState((prev) => {
              const nextSnapshots: PositionSnapshot[] = [...prev.snapshots, botSnap, premoveSnap];
              return { snapshots: nextSnapshots, viewIndex: nextSnapshots.length - 1 };
            });

            scheduleMoveAnalysis(
              sessionId,
              botPlyIndex,
              targetFen,
              fenBeforePremove,
              move.from,
              move.to,
              move.promotion,
              move.san,
              botColor
            );

            scheduleMoveAnalysis(
              sessionId,
              premovePlyIndex,
              fenBeforePremove,
              nextFen,
              pm.from,
              pm.to,
              pm.promotion,
              pm.san,
              activePlayerColor
            );

            const premoveEndedGame = gameRef.current.isGameOver();
            if (premoveEndedGame) {
              clock.stop();
            }
            const premoveResultKind = gameRef.current.isCheckmate()
              ? gameRef.current.turn() === activePlayerColor
                ? 'loss'
                : 'win'
              : 'draw';
            window.setTimeout(() => {
              if (!premoveEndedGame) {
                playSanMoveSound(pm.san, latestRef.current.soundEnabled);
              } else {
                playSound(premoveResultKind, latestRef.current.soundEnabled);
              }
            }, 90);

            if (!gameRef.current.isGameOver()) {
              latestRef.current.triggerBotTurn(nextFen, activePreset);
              return;
            }

            setIsBotThinking(false);
            return;
          } catch {
            pendingPremovesRef.current = [];
            setPendingPremoves([]);
          }
        }

        pendingPremovesRef.current = gameRef.current.isGameOver() ? [] : restPremoves;
        setPendingPremoves(pendingPremovesRef.current);

        setHistoryState((prev) => {
          const nextSnapshots: PositionSnapshot[] = [...prev.snapshots, botSnap];
          const wasAtLive = prev.viewIndex === prev.snapshots.length - 1;
          return {
            snapshots: nextSnapshots,
            viewIndex: wasAtLive ? nextSnapshots.length - 1 : prev.viewIndex,
          };
        });

        scheduleMoveAnalysis(
          sessionId,
          botPlyIndex,
          targetFen,
          nextFen,
          move.from,
          move.to,
          move.promotion,
          move.san,
          botColor
        );
        setIsBotThinking(false);
      } catch {
        pendingPremovesRef.current = [];
        setPendingPremoves([]);
        setIsBotThinking(false);
      }
    },
    [clock, scheduleMoveAnalysis, takeMoveTime]
  );

  const triggerBotTurn = useCallback(
    (targetFen: string, botPreset?: BotPreset) => {
      if (gameRef.current.isGameOver() || latestRef.current.flaggedSide !== null) {
        setIsBotThinking(false);
        return;
      }

      const activePreset = botPreset ?? latestRef.current.currentBot;
      const sessionId = gameSessionRef.current;

      setIsBotThinking(true);

      const handleResult = (from: string, to: string, promotion?: string) =>
        applyBotMoveResult(targetFen, activePreset, sessionId, from, to, promotion);

      if (isMaiaBot(activePreset) && variantRef.current === 'standard') {
        const targetElo = parseInt(activePreset.eloLabel, 10) || maiaElo;
        const maiaStatus = getMaiaStatus().status;
        const minMs = timeControlId === '1+0' ? 280 : 650;
        const maxMs = timeControlId === '1+0' ? 650 : 1400;

        if (maiaStatus === 'ready') {
          const snapshots = historyStateRef.current.snapshots;
          const priorFens = snapshots.slice(Math.max(0, snapshots.length - 8), -1).map((s) => s.fen);
          const startedAt = performance.now();
          void predictMaiaBotMove({
            fen: targetFen,
            preset: activePreset,
            elo: targetElo,
            priorFens,
          }).catch(() => null).then((maiaMove) => {
            if (gameRef.current.fen() !== targetFen || gameSessionRef.current !== sessionId) {
              return;
            }
            if (maiaMove) {
              const elapsed = performance.now() - startedAt;
              const targetDelay = minMs + Math.random() * (maxMs - minMs);
              const wait = Math.max(0, targetDelay - elapsed);
              if (wait > 16) {
                clearBotDelayTimer();
                botDelayTimerRef.current = window.setTimeout(() => {
                  botDelayTimerRef.current = null;
                  handleResult(maiaMove.from, maiaMove.to, maiaMove.promotion);
                }, wait);
              } else {
                handleResult(maiaMove.from, maiaMove.to, maiaMove.promotion);
              }
              return;
            }
            requestBotMove(targetFen, createMaiaFallbackPreset(targetElo), handleResult, {
              minDelayMs: minMs,
              chess960: false,
            });
          });
          return;
        }

        if (maiaStatus === 'idle') {
          void ensureMaiaLoaded();
        }

        const bookMaxMoves = targetElo < 1000 ? 2 : targetElo < 1500 ? 4 : 7;
        const bookMove = pickBookMove(targetFen, bookMaxMoves);
        if (bookMove) {
          const targetDelay = minMs + Math.random() * (maxMs - minMs);
          clearBotDelayTimer();
          botDelayTimerRef.current = window.setTimeout(() => {
            botDelayTimerRef.current = null;
            handleResult(bookMove.from, bookMove.to, bookMove.promotion);
          }, targetDelay);
          return;
        }

        requestBotMove(targetFen, createMaiaFallbackPreset(targetElo), handleResult, {
          minDelayMs: minMs,
          chess960: false,
        });
        return;
      }

      if (activePreset.engineType === 'rodent') {
        const startedAt = performance.now();
        const historyMoves = gameRef.current.historyMoves();
        void predictRodentBotMove({
          fen: targetFen,
          personalityId: activePreset.personalityId ?? activePreset.id,
          depth: activePreset.depth,
          movetimeMs: activePreset.movetimeMs,
          chess960: variantRef.current === 'chess960',
          startFen: startFenRef.current,
          moves: historyMoves,
        })
          .catch(() => null)
          .then((rodentMove) => {
            if (gameRef.current.fen() !== targetFen || gameSessionRef.current !== sessionId) {
              return;
            }
            if (rodentMove) {
              const elapsed = performance.now() - startedAt;
              const minMs = timeControlId === '1+0' ? 220 : 450;
              const maxMs = timeControlId === '1+0' ? 500 : 950;
              const targetDelay = minMs + Math.random() * (maxMs - minMs);
              const wait = Math.max(0, targetDelay - elapsed);
              if (wait > 16) {
                clearBotDelayTimer();
                botDelayTimerRef.current = window.setTimeout(() => {
                  botDelayTimerRef.current = null;
                  handleResult(rodentMove.from, rodentMove.to, rodentMove.promotion);
                }, wait);
              } else {
                handleResult(rodentMove.from, rodentMove.to, rodentMove.promotion);
              }
              return;
            }
            requestBotMove(targetFen, activePreset, handleResult, {
              chess960: variantRef.current === 'chess960',
            });
          });
        return;
      }

      requestBotMove(targetFen, activePreset, handleResult, {
        chess960: variantRef.current === 'chess960',
      });
    },
    [applyBotMoveResult, clearBotDelayTimer, maiaElo, requestBotMove, timeControlId, variantRef]
  );

  useEffect(() => {
    latestRef.current.triggerBotTurn = triggerBotTurn;
  }, [triggerBotTurn]);

  useEffect(() => {
    if (didResumeBotRef.current || !restoredGame || !isEngineReady) return;
    didResumeBotRef.current = true;
    if (!hasActiveGame || isBotThinking) return;
    const game = gameRef.current;
    if (
      game.isGameOver() ||
      resignedSide !== null ||
      flaggedSide !== null ||
      game.turn() === playerColor
    ) {
      return;
    }
    triggerBotTurn(game.fen());
  }, [
    hasActiveGame,
    isBotThinking,
    isEngineReady,
    playerColor,
    resignedSide,
    flaggedSide,
    restoredGame,
    triggerBotTurn,
  ]);

  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (
        latestRef.current.isViewingHistory ||
        gameRef.current.isGameOver() ||
        latestRef.current.resignedSide !== null ||
        latestRef.current.flaggedSide !== null
      ) {
        return false;
      }

      const game = gameRef.current;
      const activePlayerColor = latestRef.current.playerColor;
      const isPlayerTurn = game.turn() === activePlayerColor;

      if (isPlayerTurn && clock.flagIfExpired() !== null) return false;

      if (!isPlayerTurn) {
        if (!latestRef.current.premovesEnabled) return false;
        if (latestRef.current.variant !== 'standard') return false;
        if (pendingPremovesRef.current.length >= MAX_PREMOVES) return false;

        const virtualFen = applyPremovesToFen(game.fen(), pendingPremovesRef.current, activePlayerColor);
        const virtualChess = new Chess(virtualFen);
        const normalizedTo = normalizePremoveTarget(virtualChess, from, to, activePlayerColor);

        if (!isPremovePseudoLegal(virtualChess, from, normalizedTo, activePlayerColor)) return false;

        const nextQueue = [...pendingPremovesRef.current, { from, to: normalizedTo, promotion }];
        pendingPremovesRef.current = nextQueue;
        setPendingPremoves(nextQueue);
        playSound('premove', latestRef.current.soundEnabled);
        return true;
      }

      const fenBefore = game.fen();
      const sessionId = gameSessionRef.current;

      try {
        const move = game.move({ from, to, promotion: promotion as PromotionPiece });
        const nextFen = game.fen();
        const plyIndex = game.historySan().length;
        const timeMs = takeMoveTime();

        clock.press(activePlayerColor);

        if (game.isGameOver()) {
          clock.stop();
          const resultKind = game.isCheckmate()
            ? latestRef.current.playerColor === game.turn()
              ? 'loss'
              : 'win'
            : 'draw';
          window.setTimeout(() => {
            playSound(resultKind, latestRef.current.soundEnabled);
          }, 180);
        } else {
          playSanMoveSound(move.san, latestRef.current.soundEnabled, false);
        }

        clearPendingPremoves();
        setHintState(null);
        setIsHintLoading(false);
        setHistoryState((prev) => {
          const nextSnapshots: PositionSnapshot[] = [
            ...prev.snapshots,
            {
              fen: nextFen,
              san: move.san,
              from: move.from,
              to: move.to,
              classification: null,
              classificationReason: null,
              bestMoveSan: null,
              openingName: null,
              timeMs,
            },
          ];
          return {
            snapshots: nextSnapshots,
            viewIndex: nextSnapshots.length - 1,
          };
        });

        scheduleMoveAnalysis(
          sessionId,
          plyIndex,
          fenBefore,
          nextFen,
          move.from,
          move.to,
          move.promotion,
          move.san,
          activePlayerColor
        );

        if (!game.isGameOver()) {
          latestRef.current.triggerBotTurn(nextFen);
        }
        return true;
      } catch {
        return false;
      }
    },
    [clock, clearPendingPremoves, scheduleMoveAnalysis, takeMoveTime]
  );

  const stepBackward = useCallback(() => {
    setHintState(null);
    setIsHintLoading(false);
    clearPendingPremoves();

    if (variation) {
      if (variation.viewIndex > 0) {
        const nextIdx = variation.viewIndex - 1;
        playSanMoveSound(variation.snapshots[nextIdx]?.san, latestRef.current.soundEnabled);
        setVariation({ ...variation, viewIndex: nextIdx });
      } else {
        const target = Math.max(0, variation.baseIndex - 1);
        playSanMoveSound(historyStateRef.current.snapshots[target]?.san, latestRef.current.soundEnabled);
        setVariation(null);
        setHistoryState((prev) => ({ ...prev, viewIndex: target }));
      }
      return;
    }

    const prevState = historyStateRef.current;
    if (prevState.viewIndex <= 0) return;
    const target = prevState.viewIndex - 1;
    playSanMoveSound(prevState.snapshots[target]?.san, latestRef.current.soundEnabled);
    setHistoryState((prev) => ({ ...prev, viewIndex: Math.max(0, prev.viewIndex - 1) }));
  }, [clearPendingPremoves, variation]);

  const stepForward = useCallback(() => {
    setHintState(null);
    setIsHintLoading(false);
    clearPendingPremoves();

    if (variation) {
      if (variation.viewIndex < variation.snapshots.length - 1) {
        const nextIdx = variation.viewIndex + 1;
        playSanMoveSound(variation.snapshots[nextIdx]?.san, latestRef.current.soundEnabled);
        setVariation({ ...variation, viewIndex: nextIdx });
      }
      return;
    }

    const prevState = historyStateRef.current;
    if (prevState.viewIndex >= prevState.snapshots.length - 1) return;
    const target = prevState.viewIndex + 1;
    playSanMoveSound(prevState.snapshots[target]?.san, latestRef.current.soundEnabled);
    setHistoryState((prev) => ({
      ...prev,
      viewIndex: Math.min(prev.snapshots.length - 1, prev.viewIndex + 1),
    }));
  }, [clearPendingPremoves, variation]);

  const selectPly = useCallback(
    (index: number) => {
      setHintState(null);
      setIsHintLoading(false);
      clearPendingPremoves();
      const prevState = historyStateRef.current;
      const target = Math.max(0, Math.min(prevState.snapshots.length - 1, index));
      if (variation !== null || target !== prevState.viewIndex) {
        playSanMoveSound(prevState.snapshots[target]?.san, latestRef.current.soundEnabled);
      }
      setVariation(null);
      setHistoryState((prev) => ({
        ...prev,
        viewIndex: Math.max(0, Math.min(prev.snapshots.length - 1, index)),
      }));
    },
    [clearPendingPremoves, variation]
  );

  const selectVariationPly = useCallback(
    (index: number) => {
      setHintState(null);
      setIsHintLoading(false);
      clearPendingPremoves();
      setVariation((prev) => {
        if (!prev) return prev;
        const target = Math.max(0, Math.min(prev.snapshots.length - 1, index));
        if (target !== prev.viewIndex) {
          playSanMoveSound(prev.snapshots[target]?.san, latestRef.current.soundEnabled);
        }
        return { ...prev, viewIndex: target };
      });
    },
    [clearPendingPremoves]
  );

  const handleResumeMainline = useCallback(() => {
    if (!variation) return;
    const target = variation.baseIndex;
    playSanMoveSound(historyStateRef.current.snapshots[target]?.san, latestRef.current.soundEnabled);
    setHintState(null);
    setIsHintLoading(false);
    setVariation(null);
    setHistoryState((prev) => ({ ...prev, viewIndex: target }));
  }, [variation]);

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!liveGameOver) return false;

      const baseFen = currentSnapshot.fen;
      const chess = new VariantChess(baseFen);
      const mover = chess.turn();

      let move: VariantMoveResult;
      try {
        move = chess.move({ from, to, promotion: promotion as PromotionPiece });
      } catch {
        return false;
      }

      const nextFen = chess.fen();
      const sessionId = gameSessionRef.current;
      const baseIndex = variation ? variation.baseIndex : historyState.viewIndex;
      const snapIndex = variation ? variation.viewIndex + 1 : 1;

      const nextSnap: PositionSnapshot = {
        fen: nextFen,
        san: move.san,
        from: move.from,
        to: move.to,
        classification: null,
        classificationReason: null,
        bestMoveSan: null,
        openingName: null,
        timeMs: null,
      };

      playSanMoveSound(move.san, latestRef.current.soundEnabled, false);

      if (!variation) {
        const mainNext = historyState.snapshots[historyState.viewIndex + 1];
        if (mainNext && mainNext.fen === nextFen) {
          setVariation(null);
          setHistoryState((prev) => ({ ...prev, viewIndex: prev.viewIndex + 1 }));
          return true;
        }
        setVariation({
          baseIndex,
          snapshots: [historyState.snapshots[baseIndex], nextSnap],
          viewIndex: 1,
        });
      } else {
        const variationNext = variation.snapshots[variation.viewIndex + 1];
        if (variationNext && variationNext.fen === nextFen) {
          setVariation({ ...variation, viewIndex: variation.viewIndex + 1 });
          return true;
        }
        const kept = variation.snapshots.slice(0, variation.viewIndex + 1);
        setVariation({ baseIndex, snapshots: [...kept, nextSnap], viewIndex: snapIndex });
      }

      setHintState(null);
      setIsHintLoading(false);

      analyzePlayerMove(
        baseFen,
        nextFen,
        move.from,
        move.to,
        move.promotion,
        move.san,
        mover,
        (result) => {
          if (gameSessionRef.current !== sessionId) return;
          setVariation((prev) => {
            if (!prev || prev.baseIndex !== baseIndex) return prev;
            const target = prev.snapshots[snapIndex];
            if (!target || target.fen !== nextFen) return prev;
            return {
              ...prev,
              snapshots: prev.snapshots.map((snap, idx) =>
                idx === snapIndex ? withMoveEvaluation(snap, result) : snap
              ),
            };
          });
        },
        variantRef.current === 'chess960'
      );

      return true;
    },
    [analyzePlayerMove, currentSnapshot.fen, historyState, liveGameOver, selectPly, variation]
  );

  const handleHint = useCallback(() => {
    if (
      !isEngineReady ||
      isBotThinking ||
      isViewingHistory ||
      liveChess.isGameOver() ||
      liveChess.turn() !== playerColor
    ) {
      return;
    }

    if (hintState && hintState.fen === displayedFen) {
      if (hintState.stage === 1) {
        setHintState({ ...hintState, stage: 2 });
      }
      return;
    }

    const targetFen = displayedFen;
    setIsHintLoading(true);
    requestHint(
      targetFen,
      (bestMove) => {
        setIsHintLoading(false);
        if (!bestMove) return;
        if (gameRef.current.fen() !== targetFen) return;
        setHintState({
          fen: targetFen,
          from: bestMove.from,
          to: bestMove.to,
          stage: 1,
        });
      },
      variantRef.current === 'chess960'
    );
  }, [
    displayedFen,
    hintState,
    isBotThinking,
    isEngineReady,
    isViewingHistory,
    liveChess,
    playerColor,
    requestHint,
  ]);

  const startNewGame = useCallback(
    (
      selectedBotId: BotLevelId = botId,
      chosenSide: ColorChoice = colorChoice,
      options?: { timeControlId?: TimeControlId; variant?: GameVariant; maiaElo?: number }
    ) => {
      didResumeBotRef.current = true;
      gameSessionRef.current += 1;
      cancelBotMove();
      cancelRodentBotMove();
      clearBotDelayTimer();
      clearAnalysisQueue();
      cancelReview();
      setIsBotThinking(false);
      setWinDismissedForFen(null);
      setResignedSide(null);
      setHintState(null);
      setIsHintLoading(false);
      setIsReviewAnalyzing(false);
      setReviewReport(null);
      setPartialEvalTimeline([]);
      setReviewProgress(0);
      clearPendingPremoves();
      setVariation(null);
      lastMoveAtRef.current = Date.now();

      const resolvedMaiaElo = options?.maiaElo ?? maiaElo;
      if (options?.maiaElo !== undefined) {
        setMaiaElo(resolvedMaiaElo);
      }
      const botPreset = findBotPreset(selectedBotId, resolvedMaiaElo);
      const resolvedSide: 'w' | 'b' =
        chosenSide === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : chosenSide;

      const nextVariant: GameVariant =
        botPreset.engineType === 'maia' ? 'standard' : (options?.variant ?? 'standard');
      const nextTimeControlId: TimeControlId = options?.timeControlId ?? 'none';
      const nextBackRank = nextVariant === 'chess960' ? generateChess960BackRank() : undefined;
      const startFen = nextBackRank ? chess960Fen(nextBackRank) : STANDARD_START_FEN;
      startFenRef.current = startFen;

      const freshGame = new VariantChess(startFen);
      gameRef.current = freshGame;

      latestRef.current.playerColor = resolvedSide;
      latestRef.current.currentBot = botPreset;
      latestRef.current.isViewingHistory = false;
      latestRef.current.resignedSide = null;
      latestRef.current.flaggedSide = null;

      setBotId(botPreset.id);
      setPlayerColor(resolvedSide);
      setBoardOrientation(resolvedSide === 'w' ? 'white' : 'black');
      setVariant(nextVariant);
      setBackRank(nextBackRank);
      setTimeControlId(nextTimeControlId);
      setFlaggedSide(null);
      setHistoryState(createInitialHistory(startFen));
      setHasActiveGame(true);
      onGameStarted();
      playSound('game-start', latestRef.current.soundEnabled);

      clock.start(nextTimeControlId, 'w', false);

      if (resolvedSide === 'b') {
        triggerBotTurn(startFen, botPreset);
      }
    },
    [
      botId,
      cancelBotMove,
      cancelReview,
      clearAnalysisQueue,
      clearPendingPremoves,
      clearBotDelayTimer,
      colorChoice,
      clock,
      maiaElo,
      onGameStarted,
      triggerBotTurn,
    ]
  );

  const startGameFromMoves = useCallback(
    (
      moves: Array<{ from: string; to: string; promotion?: string }>,
      chosenSide: 'w' | 'b',
      selectedBotId: BotLevelId = botId,
      startFen?: string
    ) => {
      didResumeBotRef.current = true;
      gameSessionRef.current += 1;
      cancelBotMove();
      cancelRodentBotMove();
      clearBotDelayTimer();
      clearAnalysisQueue();
      cancelReview();
      setIsBotThinking(false);
      setWinDismissedForFen(null);
      setResignedSide(null);
      setHintState(null);
      setIsHintLoading(false);
      setIsReviewAnalyzing(false);
      setReviewReport(null);
      setPartialEvalTimeline([]);
      setReviewProgress(0);
      clearPendingPremoves();
      setVariation(null);
      lastMoveAtRef.current = Date.now();

      const botPreset = findBotPreset(selectedBotId, maiaElo);
      setVariant('standard');
      setBackRank(undefined);
      setTimeControlId('none');
      setFlaggedSide(null);
      clock.reset();
      const resolvedStartFen =
        startFen && startFen.trim() ? startFen.trim() : STANDARD_START_FEN;
      startFenRef.current = resolvedStartFen;

      const freshGame = new VariantChess(resolvedStartFen);
      const snapshots: PositionSnapshot[] = [
        {
          fen: resolvedStartFen,
          san: null,
          from: null,
          to: null,
          classification: null,
          classificationReason: null,
          bestMoveSan: null,
          openingName: null,
        },
      ];

      for (const m of moves) {
        try {
          const mv = freshGame.move({
            from: m.from,
            to: m.to,
            promotion: (m.promotion as PromotionPiece | undefined) ?? undefined,
          });
          snapshots.push({
            fen: freshGame.fen(),
            san: mv.san,
            from: mv.from,
            to: mv.to,
            classification: null,
            classificationReason: null,
            bestMoveSan: null,
            openingName: null,
          });
        } catch {
          break;
        }
      }

      gameRef.current = freshGame;
      const currentFen = freshGame.fen();

      latestRef.current.playerColor = chosenSide;
      latestRef.current.currentBot = botPreset;
      latestRef.current.isViewingHistory = false;
      latestRef.current.resignedSide = null;
      latestRef.current.variant = 'standard';

      setBotId(botPreset.id);
      setPlayerColor(chosenSide);
      setBoardOrientation(chosenSide === 'w' ? 'white' : 'black');
      setHistoryState({
        snapshots,
        viewIndex: snapshots.length - 1,
      });
      setHasActiveGame(true);
      onGameStarted();
      playSound('game-start', latestRef.current.soundEnabled);

      if (!freshGame.isGameOver() && freshGame.turn() !== chosenSide) {
        triggerBotTurn(currentFen, botPreset);
      }
    },
    [
      botId,
      cancelBotMove,
      cancelReview,
      clearAnalysisQueue,
      clearPendingPremoves,
      clearBotDelayTimer,
      clock,
      maiaElo,
      onGameStarted,
      triggerBotTurn,
    ]
  );

  const startGameFromFen = useCallback(
    (fen: string, chosenSide: 'w' | 'b', selectedBotId: BotLevelId = botId) => {
      didResumeBotRef.current = true;
      gameSessionRef.current += 1;
      cancelBotMove();
      cancelRodentBotMove();
      clearBotDelayTimer();
      clearAnalysisQueue();
      cancelReview();
      setIsBotThinking(false);
      setWinDismissedForFen(null);
      setResignedSide(null);
      setHintState(null);
      setIsHintLoading(false);
      setIsReviewAnalyzing(false);
      setReviewReport(null);
      setPartialEvalTimeline([]);
      setReviewProgress(0);
      clearPendingPremoves();
      setVariation(null);
      lastMoveAtRef.current = Date.now();

      const botPreset = findBotPreset(selectedBotId, maiaElo);
      setVariant('standard');
      setBackRank(undefined);
      setTimeControlId('none');
      setFlaggedSide(null);
      clock.reset();
      startFenRef.current = fen;

      const freshGame = new VariantChess(fen);
      gameRef.current = freshGame;
      const currentFen = freshGame.fen();

      latestRef.current.playerColor = chosenSide;
      latestRef.current.currentBot = botPreset;
      latestRef.current.isViewingHistory = false;
      latestRef.current.resignedSide = null;
      latestRef.current.variant = 'standard';

      setBotId(botPreset.id);
      setPlayerColor(chosenSide);
      setBoardOrientation(chosenSide === 'w' ? 'white' : 'black');
      setHistoryState({
        snapshots: [
          {
            fen: currentFen,
            san: null,
            from: null,
            to: null,
            classification: null,
            classificationReason: null,
            bestMoveSan: null,
            openingName: null,
          },
        ],
        viewIndex: 0,
      });
      setHasActiveGame(true);
      onGameStarted();
      playSound('game-start', latestRef.current.soundEnabled);

      if (!freshGame.isGameOver() && freshGame.turn() !== chosenSide) {
        triggerBotTurn(currentFen, botPreset);
      }
    },
    [
      botId,
      cancelBotMove,
      cancelReview,
      clearAnalysisQueue,
      clearPendingPremoves,
      clearBotDelayTimer,
      clock,
      maiaElo,
      onGameStarted,
      triggerBotTurn,
    ]
  );

  const handleUndo = useCallback(() => {
    gameSessionRef.current += 1;
    cancelBotMove();
    cancelRodentBotMove();
    clearBotDelayTimer();
    clearAnalysisQueue();
    cancelReview();
    setIsBotThinking(false);
    setWinDismissedForFen(null);
    setResignedSide(null);
    setHintState(null);
    setIsHintLoading(false);
    setIsReviewAnalyzing(false);
    setReviewReport(null);
    setPartialEvalTimeline([]);
    clearPendingPremoves();
    setVariation(null);
    lastMoveAtRef.current = Date.now();

    const game = gameRef.current;
    if (latestRef.current.flaggedSide !== null || game.isGameOver()) return;
    const moveCount = game.historySan().length;
    if (moveCount === 0) return;

    const undoSteps = game.turn() === playerColor && moveCount >= 2 ? 2 : 1;
    if (undoSteps > moveCount) return;
    for (let i = 0; i < undoSteps; i++) {
      game.undo();
    }

    clock.undo(game.turn());

    setHistoryState((prev) => {
      const nextSnapshots = prev.snapshots.slice(0, Math.max(1, prev.snapshots.length - undoSteps));
      return {
        snapshots: nextSnapshots,
        viewIndex: nextSnapshots.length - 1,
      };
    });

    const nextFen = game.fen();
    if (!game.isGameOver() && game.turn() !== playerColor) {
      triggerBotTurn(nextFen);
    }
  }, [
    cancelBotMove,
    cancelReview,
    clearAnalysisQueue,
    clearPendingPremoves,
    clearBotDelayTimer,
    clock,
    playerColor,
    triggerBotTurn,
  ]);

  const handleResign = useCallback(() => {
    if (gameRef.current.isGameOver() || resignedSide !== null || latestRef.current.flaggedSide !== null)
      return;
    gameSessionRef.current += 1;
    cancelBotMove();
    cancelRodentBotMove();
    clearBotDelayTimer();
    clearAnalysisQueue();
    setIsBotThinking(false);
    clearPendingPremoves();
    setHintState(null);
    setIsHintLoading(false);
    setResignedSide(latestRef.current.playerColor);
    clock.stop();
    playSound('loss', latestRef.current.soundEnabled);
  }, [cancelBotMove, clearAnalysisQueue, clearBotDelayTimer, clearPendingPremoves, clock.stop, resignedSide]);

  const runReview = useCallback(
    async (force = false) => {
      if ((reviewReport && !force) || isReviewAnalyzing) return false;

      const sessionId = ++reviewSessionRef.current;
      const snapshotsCopy = historyState.snapshots;

      setIsReviewAnalyzing(true);
      setReviewProgress(0);
      setReviewCurrentPly(0);
      setReviewTotalPlies(Math.max(0, snapshotsCopy.length - 1));
      if (force) {
        setReviewReport(null);
        setPartialEvalTimeline([]);
      }

      const result = await reviewGame(
        snapshotsCopy,
        (percent, currentPly, totalPlies) => {
          if (reviewSessionRef.current !== sessionId) return;
          setReviewProgress(percent);
          setReviewCurrentPly(currentPly);
          setReviewTotalPlies(totalPlies);
        },
        resignedSide,
        {
          depth: settings.reviewDepth,
          chess960: variant === 'chess960',
          flaggedSide,
          onPartial: (updates: PartialMoveUpdate[]) => {
            if (reviewSessionRef.current !== sessionId) return;
            setHistoryState((prev) => {
              const next = [...prev.snapshots];
              for (const update of updates) {
                const snap = next[update.ply];
                if (snap) next[update.ply] = withMoveEvaluation(snap, update.result);
              }
              return { ...prev, snapshots: next };
            });
            setPartialEvalTimeline((prev) => {
              const next = [...prev];
              for (const update of updates) next[update.ply] = update.evalAfter.evalInfo;
              return next;
            });
          },
        }
      );

      if (reviewSessionRef.current !== sessionId) return false;
      setIsReviewAnalyzing(false);

      if (!result) return false;

      setReviewReport(result);
      setHistoryState((prev) => ({
        ...prev,
        snapshots: applyReviewReportToSnapshots(prev.snapshots, result),
      }));
      return true;
    },
    [historyState.snapshots, isReviewAnalyzing, resignedSide, reviewGame, reviewReport, settings.reviewDepth, variant, flaggedSide]
  );

  const openVariationLine = useCallback((baseIndex: number, line: PositionSnapshot[]) => {
    if (line.length < 2) return;
    setHintState(null);
    setIsHintLoading(false);
    setVariation({ baseIndex, snapshots: line, viewIndex: line.length - 1 });
  }, []);

  const cancelActiveReview = useCallback(() => {
    reviewSessionRef.current += 1;
    if (isReviewAnalyzing) {
      cancelReview();
      setIsReviewAnalyzing(false);
    }
  }, [cancelReview, isReviewAnalyzing]);

  const flipBoard = useCallback(() => {
    setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
  }, []);

  const dismissGameOver = useCallback(() => {
    setWinDismissedForFen(liveFen);
  }, [liveFen]);

  return {
    hasActiveGame,
    colorChoice,
    setColorChoice,
    maiaElo,
    setMaiaElo,
    playerColor,
    boardOrientation,
    flipBoard,
    currentBot,
    historyState,
    variation,
    currentSnapshot,
    displayedFen,
    liveFen,
    liveChess,
    isViewingHistory,
    isBotThinking,
    liveGameOver,
    playerWon,
    playerLost,
    gameOverReason,
    resignedSide,
    flaggedSide,
    winDismissedForFen,
    dismissGameOver,
    hintState,
    isHintLoading,
    pendingPremoves,
    clearPendingPremoves,
    effectiveEvalInfo,
    isReviewAnalyzing,
    reviewProgress,
    reviewCurrentPly,
    reviewTotalPlies,
    reviewReport,
    variant,
    backRank,
    timeControlId,
    clock,
    startNewGame,
    startGameFromMoves,
    startGameFromFen,
    handlePlayerMove,
    handleAnalysisMove,
    handleHint,
    handleUndo,
    handleResign,
    stepBackward,
    stepForward,
    selectPly,
    selectVariationPly,
    handleResumeMainline,
    runReview,
    cancelActiveReview,
    openVariationLine,
  };
}

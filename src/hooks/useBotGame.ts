import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import type { GameSettings } from './useGameSettings';
import type { useStockfish } from './useStockfish';
import { getMoveSoundKind, playChessMoveSound, playSound } from '../utils/sound';
import {
  applyPremovesToFen,
  isPremovePseudoLegal,
  MAX_PREMOVES,
  normalizePremoveTarget,
  type PendingPremove,
} from '../utils/premove';
import {
  BOT_PRESETS,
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

function createInitialHistory(): GameHistoryState {
  return {
    snapshots: [
      {
        fen: new Chess().fen(),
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

  const gameRef = useRef(new Chess());
  const gameSessionRef = useRef(1);
  const lastMoveAtRef = useRef(0);
  const pendingPremovesRef = useRef<PendingPremove[]>([]);

  const [hasActiveGame, setHasActiveGame] = useState(false);
  const [historyState, setHistoryState] = useState<GameHistoryState>(createInitialHistory);
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [colorChoice, setColorChoice] = useState<ColorChoice>('w');
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [botId, setBotId] = useState<BotLevelId>('oliver');
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [winDismissedForFen, setWinDismissedForFen] = useState<string | null>(null);
  const [resignedSide, setResignedSide] = useState<'w' | 'b' | null>(null);
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [pendingPremoves, setPendingPremoves] = useState<PendingPremove[]>([]);

  const [isReviewAnalyzing, setIsReviewAnalyzing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState(0);
  const [reviewCurrentPly, setReviewCurrentPly] = useState(0);
  const [reviewTotalPlies, setReviewTotalPlies] = useState(0);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);

  const currentBot = BOT_PRESETS.find((b) => b.id === botId) ?? BOT_PRESETS[2];
  const mainSnapshot = historyState.snapshots[historyState.viewIndex] ?? historyState.snapshots[0];
  const currentSnapshot = variation
    ? (variation.snapshots[variation.viewIndex] ?? mainSnapshot)
    : mainSnapshot;
  const displayedFen = currentSnapshot.fen;
  const isViewingHistory =
    variation !== null || historyState.viewIndex < historyState.snapshots.length - 1;
  const liveFen = historyState.snapshots[historyState.snapshots.length - 1].fen;

  const displayedChess = useMemo(() => new Chess(displayedFen), [displayedFen]);
  const liveChess = useMemo(() => new Chess(liveFen), [liveFen]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return evalInfo;
  }, [displayedChess, evalInfo]);

  const liveGame = gameRef.current;
  const liveGameOver = liveGame.isGameOver() || resignedSide !== null;
  const playerWon =
    (liveGame.isCheckmate() && liveGame.turn() !== playerColor) ||
    (resignedSide !== null && resignedSide !== playerColor);
  const playerLost =
    (liveGame.isCheckmate() && liveGame.turn() === playerColor) ||
    resignedSide === playerColor;
  const gameOverReason =
    resignedSide !== null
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
    premovesEnabled: settings.premovesEnabled,
    moveAnalysisEnabled: settings.moveAnalysisEnabled,
    soundEnabled: settings.soundEnabled,
    currentBot,
    triggerBotTurn: (_fen: string, _preset?: BotPreset) => {},
  });

  useEffect(() => {
    latestRef.current.playerColor = playerColor;
    latestRef.current.isViewingHistory = isViewingHistory;
    latestRef.current.resignedSide = resignedSide;
    latestRef.current.premovesEnabled = settings.premovesEnabled;
    latestRef.current.moveAnalysisEnabled = settings.moveAnalysisEnabled;
    latestRef.current.soundEnabled = settings.soundEnabled;
    latestRef.current.currentBot = currentBot;
  }, [
    currentBot,
    isViewingHistory,
    playerColor,
    resignedSide,
    settings.moveAnalysisEnabled,
    settings.premovesEnabled,
    settings.soundEnabled,
  ]);

  useEffect(() => {
    if (isEngineReady && isGameViewActive) {
      evaluatePosition(displayedFen, !isViewingHistory);
    }
  }, [isEngineReady, isGameViewActive, displayedFen, isViewingHistory, evaluatePosition]);

  const clearPendingPremoves = useCallback(() => {
    pendingPremovesRef.current = [];
    setPendingPremoves([]);
  }, []);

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
              idx === plyIndex && snap.fen === fenAfter
                ? {
                    ...snap,
                    classification: result.classification,
                    classificationReason: result.reason,
                    bestMoveSan: result.bestMoveSan,
                    openingName: result.openingName,
                  }
                : snap
            ),
          }));
        }
      );
    },
    [analyzePlayerMove]
  );

  const triggerBotTurn = useCallback(
    (targetFen: string, botPreset?: BotPreset) => {
      if (gameRef.current.isGameOver()) {
        setIsBotThinking(false);
        return;
      }

      const activePreset = botPreset ?? latestRef.current.currentBot;
      const activePlayerColor = latestRef.current.playerColor;
      const sessionId = gameSessionRef.current;

      setIsBotThinking(true);
      requestBotMove(targetFen, activePreset, (from, to, promotion) => {
        if (gameRef.current.fen() !== targetFen || gameSessionRef.current !== sessionId) {
          setIsBotThinking(false);
          return;
        }

        try {
          const botColor: 'w' | 'b' = activePlayerColor === 'w' ? 'b' : 'w';
          const move = gameRef.current.move({ from, to, promotion: promotion || 'q' });
          let nextFen = gameRef.current.fen();
          const botPlyIndex = gameRef.current.history().length;

          if (gameRef.current.isGameOver()) {
            const resultKind = gameRef.current.isCheckmate()
              ? gameRef.current.turn() === latestRef.current.playerColor
                ? 'loss'
                : 'win'
              : 'draw';
            window.setTimeout(() => {
              playSound(resultKind, latestRef.current.soundEnabled);
            }, 180);
          } else {
            playChessMoveSound(gameRef.current, move, latestRef.current.soundEnabled, true);
          }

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

          const queue = pendingPremovesRef.current;
          const [premove, ...restPremoves] = queue;

          if (
            premove &&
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
              const premovePlyIndex = gameRef.current.history().length;
              const premoveSoundKind = getMoveSoundKind(gameRef.current, pm);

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

              window.setTimeout(() => {
                if (!gameRef.current.isGameOver()) {
                  playSound(premoveSoundKind, latestRef.current.soundEnabled);
                } else {
                  const resultKind = gameRef.current.isCheckmate()
                    ? gameRef.current.turn() === activePlayerColor
                      ? 'loss'
                      : 'win'
                    : 'draw';
                  playSound(resultKind, latestRef.current.soundEnabled);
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
      });
    },
    [requestBotMove, scheduleMoveAnalysis, takeMoveTime]
  );

  useEffect(() => {
    latestRef.current.triggerBotTurn = triggerBotTurn;
  }, [triggerBotTurn]);

  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (
        latestRef.current.isViewingHistory ||
        gameRef.current.isGameOver() ||
        latestRef.current.resignedSide !== null
      ) {
        return false;
      }

      const game = gameRef.current;
      const activePlayerColor = latestRef.current.playerColor;
      const isPlayerTurn = game.turn() === activePlayerColor;

      if (!isPlayerTurn) {
        if (!latestRef.current.premovesEnabled) return false;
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
        const move = game.move({ from, to, promotion });
        const nextFen = game.fen();
        const plyIndex = game.history().length;
        const timeMs = takeMoveTime();

        if (game.isGameOver()) {
          const resultKind = game.isCheckmate()
            ? latestRef.current.playerColor === game.turn()
              ? 'loss'
              : 'win'
            : 'draw';
          window.setTimeout(() => {
            playSound(resultKind, latestRef.current.soundEnabled);
          }, 180);
        } else {
          playChessMoveSound(game, move, latestRef.current.soundEnabled, false);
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
    [clearPendingPremoves, scheduleMoveAnalysis, takeMoveTime]
  );

  const stepBackward = useCallback(() => {
    setHintState(null);
    setIsHintLoading(false);
    clearPendingPremoves();

    if (variation) {
      if (variation.viewIndex > 0) {
        setVariation({ ...variation, viewIndex: variation.viewIndex - 1 });
      } else {
        const target = Math.max(0, variation.baseIndex - 1);
        setVariation(null);
        setHistoryState((prev) => ({ ...prev, viewIndex: target }));
      }
      return;
    }

    setHistoryState((prev) => ({
      ...prev,
      viewIndex: Math.max(0, prev.viewIndex - 1),
    }));
  }, [clearPendingPremoves, variation]);

  const stepForward = useCallback(() => {
    setHintState(null);
    setIsHintLoading(false);
    clearPendingPremoves();

    if (variation) {
      if (variation.viewIndex < variation.snapshots.length - 1) {
        setVariation({ ...variation, viewIndex: variation.viewIndex + 1 });
      }
      return;
    }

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
      setVariation(null);
      setHistoryState((prev) => ({
        ...prev,
        viewIndex: Math.max(0, Math.min(prev.snapshots.length - 1, index)),
      }));
    },
    [clearPendingPremoves]
  );

  const selectVariationPly = useCallback(
    (index: number) => {
      setHintState(null);
      setIsHintLoading(false);
      clearPendingPremoves();
      setVariation((prev) =>
        prev
          ? { ...prev, viewIndex: Math.max(0, Math.min(prev.snapshots.length - 1, index)) }
          : prev
      );
    },
    [clearPendingPremoves]
  );

  const handleResumeMainline = useCallback(() => {
    if (!variation) return;
    const target = variation.baseIndex;
    setHintState(null);
    setIsHintLoading(false);
    setVariation(null);
    setHistoryState((prev) => ({ ...prev, viewIndex: target }));
  }, [variation]);

  const handleAnalysisMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!liveGameOver) return false;

      const baseFen = currentSnapshot.fen;
      const chess = new Chess(baseFen);
      const mover = chess.turn();

      let move: Move;
      try {
        move = chess.move({ from, to, promotion });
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

      playChessMoveSound(chess, move, latestRef.current.soundEnabled, false);

      if (!variation) {
        const mainNext = historyState.snapshots[historyState.viewIndex + 1];
        if (mainNext && mainNext.fen === nextFen) {
          selectPly(historyState.viewIndex + 1);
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
                idx === snapIndex
                  ? {
                      ...snap,
                      classification: result.classification,
                      classificationReason: result.reason,
                      bestMoveSan: result.bestMoveSan,
                      openingName: result.openingName,
                    }
                  : snap
              ),
            };
          });
        }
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
    requestHint(targetFen, (bestMove) => {
      setIsHintLoading(false);
      if (!bestMove) return;
      if (gameRef.current.fen() !== targetFen) return;
      setHintState({
        fen: targetFen,
        from: bestMove.from,
        to: bestMove.to,
        stage: 1,
      });
    });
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
    (selectedBotId: BotLevelId = botId, chosenSide: ColorChoice = colorChoice) => {
      gameSessionRef.current += 1;
      cancelBotMove();
      clearAnalysisQueue();
      cancelReview();
      setIsBotThinking(false);
      setWinDismissedForFen(null);
      setResignedSide(null);
      setHintState(null);
      setIsHintLoading(false);
      setIsReviewAnalyzing(false);
      setReviewReport(null);
      setReviewProgress(0);
      clearPendingPremoves();
      setVariation(null);
      lastMoveAtRef.current = Date.now();

      const botPreset = BOT_PRESETS.find((b) => b.id === selectedBotId) ?? BOT_PRESETS[2];
      const resolvedSide: 'w' | 'b' =
        chosenSide === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : chosenSide;

      const freshGame = new Chess();
      gameRef.current = freshGame;
      const startFen = freshGame.fen();

      latestRef.current.playerColor = resolvedSide;
      latestRef.current.currentBot = botPreset;
      latestRef.current.isViewingHistory = false;
      latestRef.current.resignedSide = null;

      setBotId(botPreset.id);
      setPlayerColor(resolvedSide);
      setBoardOrientation(resolvedSide === 'w' ? 'white' : 'black');
      setHistoryState(createInitialHistory());
      setHasActiveGame(true);
      onGameStarted();
      playSound('game-start', latestRef.current.soundEnabled);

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
      colorChoice,
      onGameStarted,
      triggerBotTurn,
    ]
  );

  const startGameFromMoves = useCallback(
    (
      moves: Array<{ from: string; to: string; promotion?: string }>,
      chosenSide: 'w' | 'b',
      selectedBotId: BotLevelId = botId
    ) => {
      gameSessionRef.current += 1;
      cancelBotMove();
      clearAnalysisQueue();
      cancelReview();
      setIsBotThinking(false);
      setWinDismissedForFen(null);
      setResignedSide(null);
      setHintState(null);
      setIsHintLoading(false);
      setIsReviewAnalyzing(false);
      setReviewReport(null);
      setReviewProgress(0);
      clearPendingPremoves();
      setVariation(null);
      lastMoveAtRef.current = Date.now();

      const botPreset = BOT_PRESETS.find((b) => b.id === selectedBotId) ?? BOT_PRESETS[2];
      const freshGame = new Chess();
      const snapshots: PositionSnapshot[] = [
        {
          fen: freshGame.fen(),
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
            promotion: (m.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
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
      onGameStarted,
      triggerBotTurn,
    ]
  );

  const handleUndo = useCallback(() => {
    gameSessionRef.current += 1;
    cancelBotMove();
    clearAnalysisQueue();
    cancelReview();
    setIsBotThinking(false);
    setWinDismissedForFen(null);
    setResignedSide(null);
    setHintState(null);
    setIsHintLoading(false);
    setIsReviewAnalyzing(false);
    setReviewReport(null);
    clearPendingPremoves();
    setVariation(null);
    lastMoveAtRef.current = Date.now();

    const game = gameRef.current;
    const moveCount = game.history().length;
    if (moveCount === 0) return;

    const undoSteps = game.turn() === playerColor && moveCount >= 2 ? 2 : 1;
    if (undoSteps > moveCount) return;
    for (let i = 0; i < undoSteps; i++) {
      game.undo();
    }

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
    playerColor,
    triggerBotTurn,
  ]);

  const handleResign = useCallback(() => {
    if (gameRef.current.isGameOver() || resignedSide !== null) return;
    gameSessionRef.current += 1;
    cancelBotMove();
    clearAnalysisQueue();
    setIsBotThinking(false);
    clearPendingPremoves();
    setHintState(null);
    setIsHintLoading(false);
    setResignedSide(latestRef.current.playerColor);
    playSound('loss', latestRef.current.soundEnabled);
  }, [cancelBotMove, clearAnalysisQueue, clearPendingPremoves, resignedSide]);

  const runReview = useCallback(async () => {
    if (reviewReport || isReviewAnalyzing) return;

    const sessionId = gameSessionRef.current;
    const snapshotsCopy = historyState.snapshots;

    setIsReviewAnalyzing(true);
    setReviewProgress(0);
    setReviewCurrentPly(0);
    setReviewTotalPlies(Math.max(0, snapshotsCopy.length - 1));

    const result = await reviewGame(
      snapshotsCopy,
      (percent, currentPly, totalPlies) => {
        if (gameSessionRef.current !== sessionId) return;
        setReviewProgress(percent);
        setReviewCurrentPly(currentPly);
        setReviewTotalPlies(totalPlies);
      },
      resignedSide
    );

    if (gameSessionRef.current !== sessionId) return;
    setIsReviewAnalyzing(false);

    if (!result) return;

    setReviewReport(result);
    setHistoryState((prev) => ({
      ...prev,
      snapshots: prev.snapshots.map((snap, idx) => ({
        ...snap,
        classification: result.classifications[idx] ?? snap.classification,
        classificationReason: result.reasons[idx] ?? snap.classificationReason,
        bestMoveSan: result.bestMovesSan[idx] ?? snap.bestMoveSan,
      })),
    }));
  }, [historyState.snapshots, isReviewAnalyzing, resignedSide, reviewGame, reviewReport]);

  const cancelActiveReview = useCallback(() => {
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
    startNewGame,
    startGameFromMoves,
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
  };
}
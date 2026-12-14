import { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n/locales';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useBotGame } from '../hooks/useBotGame';
import { BOARD_THEMES } from '../types/chess';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvaluationNote } from './EvaluationNote';
import { ExportPgnModal } from './ExportPgnModal';
import { GameControls, type EvaluatedMoveSummary } from './GameControls';
import { GameOverModal } from './GameOverModal';
import { GameReviewModal } from './GameReviewModal';
import { MobileMoveStrip } from './MobileMoveStrip';
import { MoveHistory } from './MoveHistory';
import { PlayerBanner } from './PlayerBanner';
import { ResignConfirmModal } from './ResignConfirmModal';

interface GameWorkspaceProps {
  game: ReturnType<typeof useBotGame>;
  settings: GameSettings;
  isEngineReady: boolean;
  onPickAnotherBot: () => void;
}

export function GameWorkspace({
  game,
  settings,
  isEngineReady,
  onPickAnotherBot,
}: GameWorkspaceProps) {
  const { t } = useI18n();
  const [isResignConfirmOpen, setIsResignConfirmOpen] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const {
    playerColor,
    boardOrientation,
    flipBoard,
    currentBot,
    historyState,
    variation,
    currentSnapshot,
    displayedFen,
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
  } = game;

  useEffect(() => {
    if (isReviewOpen || isExportOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (event.key === 'ArrowLeft' || key === 'a' || event.code === 'KeyA') {
        event.preventDefault();
        stepBackward();
      } else if (event.key === 'ArrowRight' || key === 'd' || event.code === 'KeyD') {
        event.preventDefault();
        stepForward();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isReviewOpen, isExportOpen, stepBackward, stepForward]);

  const handleStartReview = useCallback(() => {
    dismissGameOver();
    setIsReviewOpen(true);
    void runReview();
  }, [dismissGameOver, runReview]);

  const handleCloseReview = useCallback(() => {
    cancelActiveReview();
    setIsReviewOpen(false);
  }, [cancelActiveReview]);

  const handleConfirmResign = useCallback(() => {
    setIsResignConfirmOpen(false);
    handleResign();
  }, [handleResign]);

  const handlePlayAgain = useCallback(() => {
    if (
      !liveGameOver &&
      historyState.snapshots.length > 1 &&
      !window.confirm(t('Start a new game? Current game progress will be lost.'))
    ) {
      return;
    }
    setIsReviewOpen(false);
    setIsExportOpen(false);
    setIsResignConfirmOpen(false);
    startNewGame();
  }, [historyState.snapshots.length, liveGameOver, startNewGame, t]);

  const handlePickAnother = useCallback(() => {
    dismissGameOver();
    onPickAnotherBot();
  }, [dismissGameOver, onPickAnotherBot]);

  const showGameOverModal =
    liveGameOver && winDismissedForFen !== game.liveFen && !isReviewOpen;

  const showBoardMoveBadges =
    settings.moveAnalysisEnabled || reviewReport !== null || variation !== null;

  const lastMove = useMemo(
    () =>
      currentSnapshot.from && currentSnapshot.to
        ? { from: currentSnapshot.from, to: currentSnapshot.to }
        : null,
    [currentSnapshot.from, currentSnapshot.to]
  );

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const liveTurn = liveChess.turn();
  const canHint =
    isEngineReady &&
    !isBotThinking &&
    !isViewingHistory &&
    !liveGameOver &&
    liveTurn === playerColor;
  const hintStage: 0 | 1 | 2 =
    hintState && hintState.fen === displayedFen ? hintState.stage : 0;

  let displayedEvaluation: EvaluatedMoveSummary | null = null;
  const displayedPly = variation
    ? variation.baseIndex + variation.viewIndex
    : historyState.viewIndex;

  if (isViewingHistory || reviewReport !== null) {
    if (currentSnapshot.san && currentSnapshot.classification) {
      const moverSide: 'w' | 'b' = displayedPly % 2 === 1 ? 'w' : 'b';
      displayedEvaluation = {
        san: currentSnapshot.san,
        actorLabel: variation
          ? moverSide === 'w'
            ? 'White'
            : 'Black'
          : moverSide === playerColor
            ? 'You'
            : currentBot.name,
        classification: currentSnapshot.classification,
        reason: currentSnapshot.classificationReason ?? null,
      };
    }
  }

  if (!displayedEvaluation && !variation) {
    for (let i = historyState.snapshots.length - 1; i >= 1; i--) {
      const snap = historyState.snapshots[i];
      const moverSide: 'w' | 'b' = i % 2 === 1 ? 'w' : 'b';
      if (snap.san && snap.classification && moverSide === playerColor) {
        displayedEvaluation = {
          san: snap.san,
          actorLabel: 'You',
          classification: snap.classification,
          reason: snap.classificationReason ?? null,
        };
        break;
      }
    }
  }

  const noteEvaluation =
    settings.moveAnalysisEnabled || reviewReport !== null || variation !== null
      ? displayedEvaluation
      : null;

  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';

  const whiteName = playerColor === 'w' ? 'You' : currentBot.name;
  const whiteElo = playerColor === 'w' ? undefined : currentBot.eloLabel;
  const blackName = playerColor === 'b' ? 'You' : currentBot.name;
  const blackElo = playerColor === 'b' ? undefined : currentBot.eloLabel;

  return (
    <>
      <div className={`lm-game ${settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <MobileMoveStrip
            snapshots={historyState.snapshots}
            mainViewIndex={historyState.viewIndex}
            variation={variation}
            showBadges={showBoardMoveBadges}
            figurineNotation={settings.figurineNotation}
            statusLabel={
              isBotThinking
                ? t('{name} is thinking…', { name: currentBot.name })
                : t('Make your move')
            }
            onSelectPly={selectPly}
            onSelectVariationPly={selectVariationPly}
            onResumeMainline={handleResumeMainline}
            onExportPgn={() => setIsExportOpen(true)}
          />

          <PlayerBanner
            side={topSide}
            isBot={topSide !== playerColor}
            bot={currentBot}
            fen={displayedFen}
            isTurn={liveTurn === topSide && !isViewingHistory}
            isThinking={isBotThinking && topSide !== playerColor}
            isGameOver={liveGameOver}
          />

          <div className="lm-board-row">
            {settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={displayedFen}
                playerColor={playerColor}
                boardOrientation={boardOrientation}
                disabled={!isEngineReady || (isViewingHistory && !liveGameOver)}
                lastMove={lastMove}
                lastMoveClassification={
                  showBoardMoveBadges ? currentSnapshot.classification : null
                }
                hint={hintState}
                onMove={liveGameOver ? handleAnalysisMove : handlePlayerMove}
                boardTheme={boardTheme}
                premovesEnabled={settings.premovesEnabled}
                pendingPremoves={pendingPremoves}
                onCancelPremoves={clearPendingPremoves}
                analysisMode={liveGameOver}
                showCoordinates={settings.showCoordinates}
                pieceAnimation={settings.pieceAnimation}
                highlightLastMove={settings.highlightLastMove}
                autoQueen={settings.autoQueen}
                soundEnabled={settings.soundEnabled}
              />
            </div>
          </div>

          <PlayerBanner
            side={bottomSide}
            isBot={bottomSide !== playerColor}
            bot={currentBot}
            fen={displayedFen}
            isTurn={liveTurn === bottomSide && !isViewingHistory}
            isThinking={isBotThinking && bottomSide !== playerColor}
            isGameOver={liveGameOver}
            compact
          />

          <GameControls
            isGameOver={liveGameOver}
            onReviewGame={handleStartReview}
            onResign={() => setIsResignConfirmOpen(true)}
            onUndo={handleUndo}
            onFlipBoard={flipBoard}
            onHint={handleHint}
            onStepBack={stepBackward}
            onStepForward={stepForward}
            canResign={!liveGameOver && historyState.snapshots.length > 1}
            canUndo={
              !liveGameOver &&
              (playerColor !== liveTurn || historyState.snapshots.length > 2) &&
              historyState.snapshots.length > 1 &&
              isEngineReady
            }
            canHint={canHint}
            canStepBack={variation ? true : historyState.viewIndex > 0}
            canStepForward={
              variation
                ? variation.viewIndex < variation.snapshots.length - 1
                : historyState.viewIndex < historyState.snapshots.length - 1
            }
            hintStage={hintStage}
            isHintLoading={isHintLoading}
            evaluation={noteEvaluation}
            figurineNotation={settings.figurineNotation}
          />
        </div>

        <aside className="lm-game-side">
          {noteEvaluation && (
            <section
              key={`${displayedPly}-${noteEvaluation.classification}`}
              className="lm-panel lm-eval-card lm-fade-up"
            >
              <EvaluationNote
                evaluation={noteEvaluation}
                figurineNotation={settings.figurineNotation}
              />
            </section>
          )}

          <MoveHistory
            snapshots={historyState.snapshots}
            mainViewIndex={historyState.viewIndex}
            variation={variation}
            showBadges={showBoardMoveBadges}
            figurineNotation={settings.figurineNotation}
            canStepBack={variation ? true : historyState.viewIndex > 0}
            canStepForward={
              variation
                ? variation.viewIndex < variation.snapshots.length - 1
                : historyState.viewIndex < historyState.snapshots.length - 1
            }
            onSelectPly={selectPly}
            onSelectVariationPly={selectVariationPly}
            onStepBack={stepBackward}
            onStepForward={stepForward}
            onResumeMainline={handleResumeMainline}
            onExportPgn={() => setIsExportOpen(true)}
          />
        </aside>
      </div>

      <GameOverModal
        open={showGameOverModal}
        outcome={playerWon ? 'win' : playerLost ? 'loss' : 'draw'}
        reason={gameOverReason}
        bot={currentBot}
        onReviewGame={handleStartReview}
        onPlayAgain={handlePlayAgain}
        onPickAnotherBot={handlePickAnother}
        onClose={dismissGameOver}
      />

      <ResignConfirmModal
        open={isResignConfirmOpen}
        bot={currentBot}
        onConfirm={handleConfirmResign}
        onCancel={() => setIsResignConfirmOpen(false)}
      />

      <GameReviewModal
        open={isReviewOpen}
        isAnalyzing={isReviewAnalyzing}
        progress={reviewProgress}
        currentPly={reviewCurrentPly}
        totalPlies={reviewTotalPlies}
        report={reviewReport}
        whiteName={whiteName}
        whiteElo={whiteElo}
        blackName={blackName}
        blackElo={blackElo}
        onClose={handleCloseReview}
        onPlayAgain={handlePlayAgain}
      />

      <ExportPgnModal
        open={isExportOpen}
        snapshots={historyState.snapshots}
        evalTimeline={reviewReport ? reviewReport.evalTimeline : null}
        canIncludeEval={liveGameOver}
        isAnalyzing={isReviewAnalyzing}
        progress={reviewProgress}
        onAnalyze={() => {
          void runReview();
        }}
        whiteName={whiteName === 'You' ? 'Player' : whiteName}
        blackName={blackName === 'You' ? 'Player' : blackName}
        whiteElo={whiteElo}
        blackElo={blackElo}
        resignedSide={resignedSide}
        onClose={() => setIsExportOpen(false)}
      />
    </>
  );
}
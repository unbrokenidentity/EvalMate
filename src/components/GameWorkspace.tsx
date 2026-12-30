import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Download,
  Flag,
  Menu,
  RotateCcw,
  Swords,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useBotGame } from '../hooks/useBotGame';
import { BOARD_THEMES } from '../types/chess';
import type { AccountRatings, LinkedAccount } from '../types/profile';
import { TIME_CONTROL_PRESETS, type TimeControlId } from '../types/timeControl';
import {
  buildReviewShapes,
  snapshotsFromBestMove,
  snapshotsFromUci,
} from '../utils/reviewShapes';
import { BoardTopBar } from './BoardTopBar';
import { BotIcon } from './BotIcon';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvaluationNote } from './EvaluationNote';
import { ExportPgnModal } from './ExportPgnModal';
import { GameControls, type EvaluatedMoveSummary } from './GameControls';
import { GameOverModal } from './GameOverModal';
import { GameReviewModal } from './GameReviewModal';
import { Modal } from './Modal';
import { MobileEvalLine } from './MobileEvalLine';
import { MobileMoveStrip } from './MobileMoveStrip';
import { MoveHistory } from './MoveHistory';
import { PlayerBanner } from './PlayerBanner';
import { ResignConfirmModal } from './ResignConfirmModal';
import { ReviewProgressBanner } from './ReviewProgressBanner';

interface GameWorkspaceProps {
  game: ReturnType<typeof useBotGame>;
  settings: GameSettings;
  isEngineReady: boolean;
  profileAccount?: LinkedAccount | null;
  onUpdateSetting: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void;
  onOpenInAnalysis: (fen: string) => void;
  onPickAnotherBot: () => void;
  onBack?: () => void;
}

function getRatingForTimeControl(
  ratings: AccountRatings | undefined,
  timeControlId: TimeControlId
): string | undefined {
  if (!ratings) return undefined;
  const primary =
    timeControlId === '1+0'
      ? ratings.bullet
      : timeControlId === '3+2' || timeControlId === '5+0'
        ? ratings.blitz
        : timeControlId === '10+0'
          ? ratings.rapid
          : undefined;
  const value =
    primary ??
    ratings.rapid ??
    ratings.blitz ??
    ratings.bullet ??
    ratings.classical ??
    ratings.daily;
  return typeof value === 'number' && value > 0 ? String(value) : undefined;
}

export function GameWorkspace({
  game,
  settings,
  isEngineReady,
  profileAccount = null,
  onUpdateSetting,
  onOpenInAnalysis,
  onPickAnotherBot,
  onBack,
}: GameWorkspaceProps) {
  const { t } = useI18n();
  const [isResignConfirmOpen, setIsResignConfirmOpen] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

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
    openVariationLine,
    variant,
    flaggedSide,
    timeControlId,
    clock,
  } = game;

  useEffect(() => {
    if (isReviewOpen || isExportOpen || isResignConfirmOpen || isMenuOpen) return;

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
  }, [isReviewOpen, isExportOpen, isResignConfirmOpen, isMenuOpen, stepBackward, stepForward]);

  const handleStartReview = useCallback(() => {
    dismissGameOver();
    if (reviewReport) {
      setIsReviewOpen(true);
      return;
    }
    void runReview().then((done) => {
      if (done) setIsReviewOpen(true);
    });
  }, [dismissGameOver, reviewReport, runReview]);

  const handleCloseReview = useCallback(() => {
    cancelActiveReview();
    setIsReviewOpen(false);
  }, [cancelActiveReview]);

  const handleCancelReview = useCallback(() => {
    cancelActiveReview();
  }, [cancelActiveReview]);

  const handleConfirmResign = useCallback(() => {
    setIsResignConfirmOpen(false);
    handleResign();
  }, [handleResign]);

  const showBestMoveAtPly = useCallback(
    (ply: number) => {
      if (ply < 1) return;
      const prevSnap = historyState.snapshots[ply - 1];
      const bestMove = reviewReport?.bestMoves[ply] ?? historyState.snapshots[ply]?.bestMove ?? null;
      if (!prevSnap || !bestMove) return;
      const nextSnap = snapshotsFromBestMove(prevSnap.fen, bestMove);
      if (!nextSnap) return;
      openVariationLine(ply - 1, [prevSnap, nextSnap]);
    },
    [historyState.snapshots, openVariationLine, reviewReport]
  );

  const playRefutationAtPly = useCallback(
    (ply: number) => {
      const baseSnap = historyState.snapshots[ply];
      const pv = reviewReport?.refutationPvs[ply] ?? historyState.snapshots[ply]?.refutationPv ?? [];
      if (!baseSnap || pv.length === 0) return;
      const added = snapshotsFromUci(baseSnap.fen, pv);
      if (added.length === 0) return;
      openVariationLine(ply, [baseSnap, ...added]);
    },
    [historyState.snapshots, openVariationLine, reviewReport]
  );

  const handleReanalyze = useCallback(() => {
    void runReview(true);
  }, [runReview]);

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

  const boardShapes = useMemo(
    () =>
      showBoardMoveBadges
        ? buildReviewShapes(currentSnapshot, settings.showBestMoveArrow)
        : [],
    [currentSnapshot, settings.showBestMoveArrow, showBoardMoveBadges]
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
            ? (profileAccount?.username ?? 'You')
            : currentBot.name,
        classification: currentSnapshot.classification,
        reason: currentSnapshot.classificationReason ?? null,
        bestMoveSan: currentSnapshot.bestMoveSan ?? null,
        refutationPv: currentSnapshot.refutationPv ?? [],
        ply: displayedPly,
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
          actorLabel: profileAccount?.username ?? 'You',
          classification: snap.classification,
          reason: snap.classificationReason ?? null,
          bestMoveSan: snap.bestMoveSan ?? null,
          refutationPv: snap.refutationPv ?? [],
          ply: i,
        };
        break;
      }
    }
  }

  const noteEvaluation =
    settings.moveAnalysisEnabled || reviewReport !== null || variation !== null
      ? displayedEvaluation
      : null;

  const noteInteractions: { onShowBestMove?: () => void; onFixMistake?: () => void } = variation
    ? {}
    : {
        onShowBestMove:
          currentSnapshot.bestMove && displayedPly > 0
            ? () => showBestMoveAtPly(displayedPly)
            : undefined,
        onFixMistake: displayedPly > 0 ? () => stepBackward() : undefined,
      };
  const onPlayVariation =
    !variation && currentSnapshot.refutationPv && currentSnapshot.refutationPv.length > 0
      ? () => {
          const added = snapshotsFromUci(
            currentSnapshot.fen,
            currentSnapshot.refutationPv ?? []
          );
          if (added.length > 0) {
            openVariationLine(displayedPly, [currentSnapshot, ...added]);
          }
        }
      : undefined;

  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';

  const playerLabel = profileAccount?.username ?? 'You';
  const playerElo = getRatingForTimeControl(profileAccount?.ratings, timeControlId);
  const whiteName = playerColor === 'w' ? playerLabel : currentBot.name;
  const whiteElo = playerColor === 'w' ? playerElo : currentBot.eloLabel;
  const blackName = playerColor === 'b' ? playerLabel : currentBot.name;
  const blackElo = playerColor === 'b' ? playerElo : currentBot.eloLabel;

  const timePreset = TIME_CONTROL_PRESETS.find((p) => p.id === timeControlId);
  const timeBadge = timePreset && timePreset.id !== 'none' ? timePreset.label : null;

  return (
    <>
      <div className={`lm-game ${settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            icon={<BotIcon botId={currentBot.id} avatarUrl={currentBot.avatarUrl} className="h-8 w-8 rounded-lg" />}
            title={currentBot.name}
            subtitle={isBotThinking ? t('thinking…') : t(currentBot.styleLabel)}
            badge={<span className="lm-rating">{currentBot.eloLabel}</span>}
            onBack={() => onBack?.()}
            right={
              <button
                type="button"
                onClick={() => setIsMenuOpen(true)}
                className="lm-icon-btn"
                aria-label={t('Game actions')}
              >
                <Menu className="h-5 w-5" />
              </button>
            }
          />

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

          <MobileEvalLine
            evaluation={noteEvaluation}
            reserveSpace={reviewReport !== null || variation !== null}
          />

          {isReviewAnalyzing && (
            <ReviewProgressBanner
              currentPly={reviewCurrentPly}
              totalPlies={reviewTotalPlies}
              progress={reviewProgress}
              onCancel={handleCancelReview}
            />
          )}

          <div className="lm-board-stage">
            <PlayerBanner
              side={topSide}
              isBot={topSide !== playerColor}
              bot={currentBot}
              profileAccount={topSide === playerColor ? profileAccount : null}
              playerElo={topSide === playerColor ? playerElo : undefined}
              fen={displayedFen}
              isTurn={liveTurn === topSide && !isViewingHistory}
              isThinking={isBotThinking && topSide !== playerColor}
              isGameOver={liveGameOver}
              showClock={clock.enabled}
              clockMs={topSide === 'w' ? clock.whiteMs : clock.blackMs}
              clockActive={clock.active === topSide}
              clockFlagged={clock.flaggedSide === topSide}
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
                  boardShapes={boardShapes}
                  onMove={liveGameOver ? handleAnalysisMove : handlePlayerMove}
                  boardTheme={boardTheme}
                  premovesEnabled={settings.premovesEnabled}
                  pendingPremoves={pendingPremoves}
                  onCancelPremoves={clearPendingPremoves}
                  analysisMode={liveGameOver}
                  variant={variant}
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
              profileAccount={bottomSide === playerColor ? profileAccount : null}
              playerElo={bottomSide === playerColor ? playerElo : undefined}
              fen={displayedFen}
              isTurn={liveTurn === bottomSide && !isViewingHistory}
              isThinking={isBotThinking && bottomSide !== playerColor}
              isGameOver={liveGameOver}
              compact
              showClock={clock.enabled}
              clockMs={bottomSide === 'w' ? clock.whiteMs : clock.blackMs}
              clockActive={clock.active === bottomSide}
              clockFlagged={clock.flaggedSide === bottomSide}
            />
          </div>

          <GameControls
            isGameOver={liveGameOver}
            onReviewGame={handleStartReview}
            onUndo={handleUndo}
            onHint={handleHint}
            onStepBack={stepBackward}
            onStepForward={stepForward}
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
          />
        </div>

        <aside className="lm-game-side">
          <section className="lm-panel lm-game-match-card lm-desktop-only">
            <div className="lm-game-match-top">
              <BotIcon
                botId={currentBot.id}
                avatarUrl={currentBot.avatarUrl}
                className="h-10 w-10 rounded-xl shrink-0"
              />
              <div className="lm-game-match-info">
                <div className="lm-game-match-title">
                  <span className="lm-game-match-name">{currentBot.name}</span>
                  <span className="lm-rating">{currentBot.eloLabel}</span>
                </div>
                <div className="lm-game-match-meta">
                  <span>{t(currentBot.styleLabel)}</span>
                  {timeBadge && <span>· {timeBadge}</span>}
                  {variant === 'chess960' && <span>· {t('Chess960')}</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={handlePickAnother}
                className="lm-btn lm-btn-sm shrink-0"
                title={t('All bots')}
              >
                <Swords className="h-3.5 w-3.5" />
                <span>{t('All bots')}</span>
              </button>
            </div>

            {currentBot.description && (
              <p className="lm-game-match-desc">{t(currentBot.description)}</p>
            )}

            <div className="lm-game-match-actions">
              <button
                type="button"
                onClick={handlePlayAgain}
                className="lm-btn lm-btn-sm"
                title={t('New game')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('New game')}</span>
              </button>

              <button
                type="button"
                onClick={flipBoard}
                className="lm-btn lm-btn-sm"
                title={t('Flip board')}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{t('Flip')}</span>
              </button>

              {liveGameOver ? (
                <button
                  type="button"
                  disabled={!isEngineReady || historyState.snapshots.length < 2}
                  onClick={handleStartReview}
                  className="lm-btn lm-btn-sm lm-btn-primary"
                  title={t('Review game')}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>{t('Review')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenInAnalysis(displayedFen)}
                  className="lm-btn lm-btn-sm"
                  title={t('Analysis')}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>{t('Analysis')}</span>
                </button>
              )}

              <button
                type="button"
                disabled={liveGameOver || historyState.snapshots.length <= 1}
                onClick={() => setIsResignConfirmOpen(true)}
                className="lm-btn lm-btn-sm lm-btn-resign"
                title={t('Resign')}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{t('Resign')}</span>
              </button>
            </div>
          </section>

          {noteEvaluation && (
            <section
              key={`${displayedPly}-${noteEvaluation.classification}`}
              className="lm-panel lm-eval-card lm-fade-up"
            >
              <EvaluationNote
                evaluation={noteEvaluation}
                figurineNotation={settings.figurineNotation}
                onShowBestMove={noteInteractions.onShowBestMove}
                onPlayVariation={onPlayVariation}
                onFixMistake={noteInteractions.onFixMistake}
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
        snapshots={historyState.snapshots}
        currentViewPly={displayedPly}
        onSelectPly={selectPly}
        onShowBestMove={showBestMoveAtPly}
        onPlayRefutation={playRefutationAtPly}
        onReanalyze={handleReanalyze}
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
        whiteName={whiteName === 'You' ? t('Player') : whiteName}
        blackName={blackName === 'You' ? t('Player') : blackName}
        whiteElo={whiteElo}
        blackElo={blackElo}
        resignedSide={resignedSide}
        flaggedSide={flaggedSide}
        variant={variant}
        onClose={() => setIsExportOpen(false)}
      />

      <Modal
        open={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        label={t('Game actions')}
        variant="sheet"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Game actions')}</h2>
          <button
            type="button"
            onClick={() => setIsMenuOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-opening-menu-list">
          <div className="lm-action-grid">
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                handlePlayAgain();
              }}
              className="lm-action-tile"
            >
              <RotateCcw className="h-5 w-5" />
              <span>{t('New game')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                handlePickAnother();
              }}
              className="lm-action-tile"
            >
              <Swords className="h-5 w-5" />
              <span>{t('All bots')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setIsExportOpen(true);
              }}
              className="lm-action-tile"
            >
              <Download className="h-5 w-5" />
              <span>{t('Export PGN')}</span>
            </button>

            {liveGameOver ? (
              <button
                type="button"
                disabled={!isEngineReady || historyState.snapshots.length < 2}
                onClick={() => {
                  setIsMenuOpen(false);
                  handleStartReview();
                }}
                className="lm-action-tile lm-action-tile--primary"
              >
                <BarChart3 className="h-5 w-5" />
                <span>{t('Review game')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenInAnalysis(displayedFen);
                }}
                className="lm-action-tile"
              >
                <BarChart3 className="h-5 w-5" />
                <span>{t('Analysis')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                flipBoard();
              }}
              className="lm-action-tile"
            >
              <ArrowUpDown className="h-5 w-5" />
              <span>{t('Flip board')}</span>
            </button>

            <button
              type="button"
              disabled={liveGameOver || historyState.snapshots.length <= 1}
              onClick={() => {
                setIsMenuOpen(false);
                setIsResignConfirmOpen(true);
              }}
              className="lm-action-tile"
            >
              <Flag className="h-5 w-5" />
              <span>{t('Resign')}</span>
            </button>
          </div>

          <label className="lm-check-row lm-check-row--switch">
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => onUpdateSetting('soundEnabled', e.target.checked)}
              className="lm-sr-only"
            />
            <span className="lm-check-copy">
              <strong>{t('Move sounds')}</strong>
            </span>
            <span className={`lm-switch ${settings.soundEnabled ? 'is-on' : ''}`} aria-hidden="true">
              <span className="lm-switch-thumb" />
            </span>
          </label>

          <label className="lm-check-row lm-check-row--switch">
            <input
              type="checkbox"
              checked={settings.showEvalBar}
              onChange={(e) => onUpdateSetting('showEvalBar', e.target.checked)}
              className="lm-sr-only"
            />
            <span className="lm-check-copy">
              <strong>{t('Evaluation bar')}</strong>
            </span>
            <span className={`lm-switch ${settings.showEvalBar ? 'is-on' : ''}`} aria-hidden="true">
              <span className="lm-switch-thumb" />
            </span>
          </label>
        </div>
      </Modal>
    </>
  );
}

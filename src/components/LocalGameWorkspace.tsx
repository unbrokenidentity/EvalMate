import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  LayoutGrid,
  Lock,
  Menu,
  RefreshCw,
  RotateCcw,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { PassViewMode, useLocalGame } from '../hooks/useLocalGame';
import type { useStockfish } from '../hooks/useStockfish';
import { useI18n } from '../i18n/locales';
import {
  BOARD_THEMES,
  type EvalInfo,
  type GameReviewReport,
} from '../types/chess';
import { getVariantPositionInfo } from '../utils/chess960';
import { buildReviewShapes } from '../utils/reviewShapes';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvaluationNote, type EvaluatedMoveSummary } from './EvaluationNote';
import { ExportPgnModal } from './ExportPgnModal';
import { GameReviewModal } from './GameReviewModal';
import { LocalGameOverModal } from './LocalGameOverModal';
import { Modal } from './Modal';
import { MobileEvalLine } from './MobileEvalLine';
import { MobileMoveStrip } from './MobileMoveStrip';
import { MoveHistory } from './MoveHistory';
import { PlayerBanner } from './PlayerBanner';
import { ResignConfirmModal } from './ResignConfirmModal';
import { ReviewProgressBanner } from './ReviewProgressBanner';

type Engine = ReturnType<typeof useStockfish>;

interface LocalGameWorkspaceProps {
  localGame: ReturnType<typeof useLocalGame>;
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onUpdateSetting: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void;
  onOpenInAnalysis: (fen: string) => void;
  onBackToLobby: () => void;
}

export function LocalGameWorkspace({
  localGame,
  settings,
  engine,
  isEngineReady,
  onUpdateSetting,
  onOpenInAnalysis,
  onBackToLobby,
}: LocalGameWorkspaceProps) {
  const { t } = useI18n();
  const {
    config,
    historyState,
    currentSnapshot,
    displayedFen,
    liveFen,
    liveTurn,
    isViewingHistory,
    boardOrientation,
    flipBoard,
    passViewMode,
    setPassViewMode,
    liveGameOver,
    gameOverReason,
    winner,
    resignedSide,
    flaggedSide,
    winDismissedForFen,
    dismissGameOver,
    clock,
    startGame,
    handleMove,
    handleUndo,
    handleResign,
    stepBackward,
    stepForward,
    selectPly,
    handleResumeMainline,
    applyReviewReport,
  } = localGame;

  const { evalInfo, evaluatePosition, reviewGame, cancelReview } = engine;
  const variant = config?.variant ?? 'standard';
  const isChess960 = variant === 'chess960';

  const [isResignConfirmOpen, setIsResignConfirmOpen] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isReviewAnalyzing, setIsReviewAnalyzing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState(0);
  const [reviewCurrentPly, setReviewCurrentPly] = useState(0);
  const [reviewTotalPlies, setReviewTotalPlies] = useState(0);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);
  const [liveEvalTimeline, setLiveEvalTimeline] = useState<Array<EvalInfo | null>>([]);
  const reviewSessionRef = useRef(0);

  useEffect(() => {
    reviewSessionRef.current += 1;
    cancelReview();
    setIsReviewAnalyzing(false);
    setReviewProgress(0);
    setReviewCurrentPly(0);
    setReviewTotalPlies(0);
    setReviewReport(null);
    setLiveEvalTimeline([]);
    setIsReviewOpen(false);
    setIsExportOpen(false);
    setIsResignConfirmOpen(false);
  }, [cancelReview, config?.backRank, config?.timeControlId, config?.variant]);

  useEffect(() => {
    if (isEngineReady && liveGameOver && settings.showEvalBar) {
      evaluatePosition(displayedFen, false, isChess960);
    }
  }, [displayedFen, evaluatePosition, isChess960, isEngineReady, liveGameOver, settings.showEvalBar]);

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
  }, [isExportOpen, isResignConfirmOpen, isMenuOpen, isReviewOpen, stepBackward, stepForward]);

  const runLocalReview = useCallback(
    async (force = false) => {
      if ((reviewReport && !force) || isReviewAnalyzing || historyState.snapshots.length < 2) {
        return false;
      }
      const sessionId = ++reviewSessionRef.current;
      const snapshotsCopy = historyState.snapshots;
      if (force) {
        setReviewReport(null);
        setLiveEvalTimeline([]);
      }
      setIsReviewAnalyzing(true);
      setReviewProgress(0);
      setReviewCurrentPly(0);
      setReviewTotalPlies(Math.max(0, snapshotsCopy.length - 1));

      const report = await reviewGame(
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
          chess960: isChess960,
          flaggedSide,
          onPartial: (updates) => {
            if (reviewSessionRef.current !== sessionId) return;
            setLiveEvalTimeline((prev) => {
              const next = [...prev];
              for (const update of updates) next[update.ply] = update.evalAfter.evalInfo;
              return next;
            });
          },
        }
      );

      if (reviewSessionRef.current !== sessionId) return false;
      setIsReviewAnalyzing(false);
      if (!report) return false;

      setReviewReport(report);
      applyReviewReport(report);
      return true;
    },
    [
      applyReviewReport,
      flaggedSide,
      historyState.snapshots,
      isChess960,
      isReviewAnalyzing,
      resignedSide,
      reviewGame,
      reviewReport,
      settings.reviewDepth,
    ]
  );

  const handleStartReview = useCallback(() => {
    dismissGameOver();
    if (reviewReport) {
      setIsReviewOpen(true);
      return;
    }
    void runLocalReview().then((done) => {
      if (done) setIsReviewOpen(true);
    });
  }, [dismissGameOver, reviewReport, runLocalReview]);

  const handleCloseReview = useCallback(() => {
    reviewSessionRef.current += 1;
    cancelReview();
    setIsReviewAnalyzing(false);
    setIsReviewOpen(false);
  }, [cancelReview]);

  const handleCancelReview = useCallback(() => {
    reviewSessionRef.current += 1;
    cancelReview();
    setIsReviewAnalyzing(false);
  }, [cancelReview]);

  const handlePlayAgain = useCallback(() => {
    if (
      !liveGameOver &&
      historyState.snapshots.length > 1 &&
      !window.confirm(t('Start a new game? Current game progress will be lost.'))
    ) {
      return;
    }
    startGame({
      mode: 'pass',
      variant,
      timeControlId: config?.timeControlId ?? '5+0',
      passViewMode,
    });
  }, [
    config?.timeControlId,
    historyState.snapshots.length,
    liveGameOver,
    passViewMode,
    startGame,
    t,
    variant,
  ]);

  const handleConfirmResign = useCallback(() => {
    setIsResignConfirmOpen(false);
    handleResign();
  }, [handleResign]);

  const cyclePassViewMode = useCallback(() => {
    const next: PassViewMode =
      passViewMode === 'auto' ? 'tabletop' : passViewMode === 'tabletop' ? 'fixed' : 'auto';
    setPassViewMode(next);
  }, [passViewMode, setPassViewMode]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!liveGameOver || !settings.showEvalBar) return null;
    return reviewReport?.evalTimeline[historyState.viewIndex] ?? liveEvalTimeline[historyState.viewIndex] ?? evalInfo;
  }, [evalInfo, historyState.viewIndex, liveEvalTimeline, liveGameOver, reviewReport, settings.showEvalBar]);

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';
  const isTabletop = passViewMode === 'tabletop';
  const posInfo = useMemo(() => getVariantPositionInfo(displayedFen), [displayedFen]);
  const isCheckmate = posInfo ? posInfo.isGameOver && posInfo.inCheck : false;
  const displayedTurn = posInfo?.turn ?? liveTurn;

  const lastMove = useMemo(
    () =>
      currentSnapshot.from && currentSnapshot.to
        ? { from: currentSnapshot.from, to: currentSnapshot.to }
        : null,
    [currentSnapshot.from, currentSnapshot.to]
  );

  const boardShapes = useMemo(
    () =>
      reviewReport !== null
        ? buildReviewShapes(currentSnapshot, settings.showBestMoveArrow)
        : [],
    [currentSnapshot, reviewReport, settings.showBestMoveArrow]
  );

  const displayedEvaluation: EvaluatedMoveSummary | null =
    reviewReport !== null && currentSnapshot.san && currentSnapshot.classification
      ? {
          san: currentSnapshot.san,
          actorLabel: historyState.viewIndex % 2 === 1 ? 'White' : 'Black',
          classification: currentSnapshot.classification,
          reason: currentSnapshot.classificationReason ?? null,
          bestMoveSan: currentSnapshot.bestMoveSan ?? null,
          refutationPv: currentSnapshot.refutationPv ?? [],
          ply: historyState.viewIndex,
        }
      : null;

  const showGameOverModal = liveGameOver && winDismissedForFen !== liveFen && !isReviewOpen;
  const showEvalCol = liveGameOver && settings.showEvalBar;
  const resigningName = liveTurn === 'w' ? t('White') : t('Black');
  const resignWinnerName = liveTurn === 'w' ? t('Black') : t('White');

  const modeButtonLabel =
    passViewMode === 'tabletop'
      ? t('Face-to-face')
      : passViewMode === 'fixed'
        ? t('Fixed')
        : t('Auto-flip');

  return (
    <>
      <div className={`lm-game ${showEvalCol ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            title={t('Pass & Play')}
            subtitle={variant === 'chess960' ? t('Chess960') : t('Standard')}
            onBack={onBackToLobby}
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
            variation={null}
            showBadges={reviewReport !== null}
            figurineNotation={settings.figurineNotation}
            statusLabel={
              liveTurn === 'w' ? t('White to move') : t('Black to move')
            }
            onSelectPly={selectPly}
            onSelectVariationPly={() => {}}
            onResumeMainline={handleResumeMainline}
            onExportPgn={() => setIsExportOpen(true)}
          />

          <MobileEvalLine
            evaluation={displayedEvaluation}
            reserveSpace={reviewReport !== null}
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
              isBot={false}
              fen={displayedFen}
              isTurn={displayedTurn === topSide && !isViewingHistory}
              isThinking={false}
              isGameOver={liveGameOver}
              flipped={isTabletop}
              showSideDot
              playerName={topSide === 'w' ? t('White') : t('Black')}
              showClock={clock.enabled}
              clockMs={topSide === 'w' ? clock.whiteMs : clock.blackMs}
              clockActive={clock.active === topSide && !liveGameOver}
              clockFlagged={clock.flaggedSide === topSide}
            />

            <div className="lm-board-row">
              {showEvalCol && (
                <EvalBar
                  evalInfo={
                    isCheckmate
                      ? { type: 'mate', value: displayedTurn === 'w' ? -1 : 1 }
                      : effectiveEvalInfo
                  }
                  orientation={boardOrientation}
                />
              )}

              <div className="lm-board-holder">
                <ChessBoardPanel
                  fen={displayedFen}
                  variant={variant}
                  playerColor={liveTurn}
                  boardOrientation={boardOrientation}
                  flippedPiecesSide={isTabletop ? topSide : null}
                  disabled={liveGameOver || isViewingHistory}
                  lastMove={lastMove}
                  lastMoveClassification={
                    reviewReport !== null ? (currentSnapshot.classification ?? null) : null
                  }
                  boardShapes={boardShapes}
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

            <PlayerBanner
              side={bottomSide}
              isBot={false}
              fen={displayedFen}
              isTurn={displayedTurn === bottomSide && !isViewingHistory}
              isThinking={false}
              isGameOver={liveGameOver}
              compact
              showSideDot
              playerName={bottomSide === 'w' ? t('White') : t('Black')}
              showClock={clock.enabled}
              clockMs={bottomSide === 'w' ? clock.whiteMs : clock.blackMs}
              clockActive={clock.active === bottomSide && !liveGameOver}
              clockFlagged={clock.flaggedSide === bottomSide}
            />
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--game lm-toolbar-actions--labeled">
              {liveGameOver && (
                <button
                  type="button"
                  onClick={handleStartReview}
                  disabled={!isEngineReady || historyState.snapshots.length < 2}
                  title={t('Review game')}
                  aria-label={t('Review game')}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                >
                  <BarChart3 className="h-4 w-4" />
                  <span>{t('Review')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={cyclePassViewMode}
                title={modeButtonLabel}
                aria-label={modeButtonLabel}
                className={`lm-btn lm-btn-sm ${
                  passViewMode !== 'fixed' ? 'lm-btn-hint-active' : ''
                }`}
              >
                {passViewMode === 'tabletop' ? (
                  <Users className="h-4 w-4" />
                ) : passViewMode === 'fixed' ? (
                  <Lock className="h-4 w-4" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>{modeButtonLabel}</span>
              </button>

              <button
                type="button"
                onClick={handleUndo}
                disabled={liveGameOver || historyState.snapshots.length <= 1}
                title={t('Take back move')}
                aria-label={t('Take back move')}
                className="lm-btn lm-btn-sm"
              >
                <Undo2 className="h-4 w-4" />
                <span>{t('Undo')}</span>
              </button>

              <button
                type="button"
                onClick={stepBackward}
                disabled={historyState.viewIndex <= 0}
                title={t('Previous move')}
                aria-label={t('Previous move')}
                className="lm-btn lm-btn-sm"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>{t('Prev')}</span>
              </button>

              <button
                type="button"
                onClick={stepForward}
                disabled={historyState.viewIndex >= historyState.snapshots.length - 1}
                title={t('Next move')}
                aria-label={t('Next move')}
                className="lm-btn lm-btn-sm"
              >
                <ChevronRight className="h-4 w-4" />
                <span>{t('Next')}</span>
              </button>
            </div>
          </div>
        </div>

        <aside className="lm-game-side">
          {displayedEvaluation && (
            <section
              key={`${historyState.viewIndex}-${displayedEvaluation.classification}`}
              className="lm-panel lm-eval-card lm-fade-up"
            >
              <EvaluationNote
                evaluation={displayedEvaluation}
                figurineNotation={settings.figurineNotation}
              />
            </section>
          )}

          <MoveHistory
            snapshots={historyState.snapshots}
            mainViewIndex={historyState.viewIndex}
            variation={null}
            showBadges={reviewReport !== null}
            figurineNotation={settings.figurineNotation}
            canStepBack={historyState.viewIndex > 0}
            canStepForward={historyState.viewIndex < historyState.snapshots.length - 1}
            onSelectPly={selectPly}
            onSelectVariationPly={() => {}}
            onStepBack={stepBackward}
            onStepForward={stepForward}
            onResumeMainline={handleResumeMainline}
            onExportPgn={() => setIsExportOpen(true)}
          />
        </aside>
      </div>

      <LocalGameOverModal
        open={showGameOverModal}
        winner={winner}
        reason={gameOverReason}
        variant={variant}
        onReviewGame={handleStartReview}
        onPlayAgain={handlePlayAgain}
        onBackToLobby={() => {
          dismissGameOver();
          onBackToLobby();
        }}
        onClose={dismissGameOver}
      />

      <ResignConfirmModal
        open={isResignConfirmOpen}
        title={t('Resign as {side}?', { side: resigningName })}
        subtitle={t('This will count as a win for {winner}.', { winner: resignWinnerName })}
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
        whiteName={t('White')}
        blackName={t('Black')}
        snapshots={historyState.snapshots}
        currentViewPly={historyState.viewIndex}
        onSelectPly={selectPly}
        onReanalyze={() => void runLocalReview(true)}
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
          void runLocalReview();
        }}
        whiteName={t('White')}
        blackName={t('Black')}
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
          <div className="lm-lobby-side">
            <span className="lm-field-label">{t('Board mode')}</span>
            <div className="lm-seg lm-seg--wrap">
              {(
                [
                  { id: 'auto', label: 'Auto-flip' },
                  { id: 'tabletop', label: 'Face-to-face' },
                  { id: 'fixed', label: 'Fixed' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPassViewMode(opt.id)}
                  className={passViewMode === opt.id ? 'active' : ''}
                  aria-pressed={passViewMode === opt.id}
                >
                  {t(opt.label)}
                </button>
              ))}
            </div>
          </div>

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
                onBackToLobby();
              }}
              className="lm-action-tile"
            >
              <LayoutGrid className="h-5 w-5" />
              <span>{t('Back to lobby')}</span>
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

            <button
              type="button"
              disabled={!liveGameOver}
              onClick={() => {
                setIsMenuOpen(false);
                onOpenInAnalysis(displayedFen);
              }}
              className="lm-action-tile"
            >
              <BarChart3 className="h-5 w-5" />
              <span>{t('Analysis')}</span>
            </button>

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
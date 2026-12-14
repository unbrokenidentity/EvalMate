import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowUpDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Play,
  Upload,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useStockfish } from '../hooks/useStockfish';
import {
  BOARD_THEMES,
  type EvalInfo,
  type GameReviewReport,
  type PositionSnapshot,
  type VariationState,
} from '../types/chess';
import { parsePgn, type ParsedPgn } from '../utils/pgn';
import { playChessMoveSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvaluationNote, type EvaluatedMoveSummary } from './EvaluationNote';
import { ExportPgnModal } from './ExportPgnModal';
import { GameReviewModal } from './GameReviewModal';
import { MobileMoveStrip } from './MobileMoveStrip';
import { MoveHistory } from './MoveHistory';
import { PlayerBanner } from './PlayerBanner';
import { useI18n } from '../i18n/locales';

type Engine = ReturnType<typeof useStockfish>;

interface ImportPgnWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onGameLoadedChange?: (loaded: boolean) => void;
}

export function ImportPgnWorkspace({
  settings,
  engine,
  isEngineReady,
  onGameLoadedChange,
}: ImportPgnWorkspaceProps) {
  const { t } = useI18n();
  const {
    evalInfo,
    evaluatePosition,
    analyzePlayerMove,
    clearAnalysisQueue,
    reviewGame,
    cancelReview,
  } = engine;

  const [pgnText, setPgnText] = useState('');
  const [parsed, setParsed] = useState<ParsedPgn | null>(null);
  const [snapshots, setSnapshots] = useState<PositionSnapshot[]>([]);
  const [viewIndex, setViewIndex] = useState(0);
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [isReviewAnalyzing, setIsReviewAnalyzing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState(0);
  const [reviewCurrentPly, setReviewCurrentPly] = useState(0);
  const [reviewTotalPlies, setReviewTotalPlies] = useState(0);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);

  const sessionRef = useRef(0);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      cancelReview();
      clearAnalysisQueue();
    };
  }, [cancelReview, clearAnalysisQueue]);

  const hasLoadedGame = Boolean(parsed?.ok && snapshots.length > 1);

  useEffect(() => {
    onGameLoadedChange?.(hasLoadedGame);
    return () => onGameLoadedChange?.(false);
  }, [hasLoadedGame, onGameLoadedChange]);

  const currentSnapshot = useMemo(() => {
    if (!hasLoadedGame) return null;
    if (variation) {
      return variation.snapshots[variation.viewIndex] ?? snapshots[viewIndex] ?? snapshots[0];
    }
    return snapshots[viewIndex] ?? snapshots[0];
  }, [hasLoadedGame, snapshots, variation, viewIndex]);

  const displayedFen = currentSnapshot?.fen ?? new Chess().fen();
  const displayedChess = useMemo(() => new Chess(displayedFen), [displayedFen]);

  useEffect(() => {
    if (isEngineReady && hasLoadedGame) {
      evaluatePosition(displayedFen, true);
    }
  }, [displayedFen, evaluatePosition, hasLoadedGame, isEngineReady]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!hasLoadedGame) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    if (!variation && reviewReport?.evalTimeline[viewIndex]) {
      return reviewReport.evalTimeline[viewIndex];
    }
    return evalInfo;
  }, [displayedChess, evalInfo, hasLoadedGame, reviewReport, variation, viewIndex]);

  const resignedSide = useMemo<'w' | 'b' | null>(() => {
    if (!parsed?.ok) return null;
    const lastFen = snapshots[snapshots.length - 1]?.fen;
    if (lastFen) {
      const endChess = new Chess(lastFen);
      if (endChess.isGameOver()) return null;
    }
    const termination = parsed.headers.Termination?.toLowerCase() ?? '';
    if (!termination.includes('resign')) return null;
    if (parsed.result === '1-0') return 'b';
    if (parsed.result === '0-1') return 'w';
    return null;
  }, [parsed, snapshots]);

  const runImportReview = useCallback(
    async (targetSnapshots: PositionSnapshot[], resigned: 'w' | 'b' | null) => {
      const sessionId = ++sessionRef.current;
      setIsReviewAnalyzing(true);
      setReviewProgress(0);
      setReviewCurrentPly(0);
      setReviewTotalPlies(Math.max(0, targetSnapshots.length - 1));

      const report = await reviewGame(
        targetSnapshots,
        (percent, currentPly, totalPlies) => {
          if (sessionRef.current !== sessionId) return;
          setReviewProgress(percent);
          setReviewCurrentPly(currentPly);
          setReviewTotalPlies(totalPlies);
        },
        resigned
      );

      if (sessionRef.current !== sessionId) return;
      setIsReviewAnalyzing(false);
      if (!report) return;

      setReviewReport(report);
      setSnapshots((prev) =>
        prev.map((snap, idx) => ({
          ...snap,
          classification: report.classifications[idx] ?? snap.classification,
          classificationReason: report.reasons[idx] ?? snap.classificationReason,
          bestMoveSan: report.bestMovesSan[idx] ?? snap.bestMoveSan,
        }))
      );
    },
    [reviewGame]
  );

  const handlePasteFromClipboard = async () => {
    setImportError(null);
    if (!navigator.clipboard?.readText) {
      setImportError(t('Clipboard reading is not supported in this browser. Paste PGN manually.'));
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setImportError(t('Clipboard is empty.'));
        return;
      }
      setPgnText(text);
    } catch {
      setImportError(t('Could not access clipboard. Allow clipboard permissions or paste manually.'));
    }
  };

  const handleAnalyze = () => {
    if (!isEngineReady) return;
    const result = parsePgn(pgnText);
    if (!result.ok) {
      setImportError(result.error ?? t('Unable to import PGN.'));
      return;
    }

    cancelReview();
    clearAnalysisQueue();
    setImportError(null);
    setParsed(result);
    setSnapshots(result.snapshots);
    setVariation(null);
    setViewIndex(0);
    setBoardOrientation('white');
    setReviewReport(null);
    setIsReviewOpen(true);

    const lastFen = result.snapshots[result.snapshots.length - 1]?.fen;
    const endChess = lastFen ? new Chess(lastFen) : null;
    const termination = result.headers.Termination?.toLowerCase() ?? '';
    let resigned: 'w' | 'b' | null = null;
    if (endChess && !endChess.isGameOver() && termination.includes('resign')) {
      if (result.result === '1-0') resigned = 'b';
      else if (result.result === '0-1') resigned = 'w';
    }

    void runImportReview(result.snapshots, resigned);
  };

  const handleResetToInput = useCallback(() => {
    sessionRef.current += 1;
    cancelReview();
    clearAnalysisQueue();
    setIsReviewAnalyzing(false);
    setIsReviewOpen(false);
    setIsExportOpen(false);
    setParsed(null);
    setSnapshots([]);
    setVariation(null);
    setReviewReport(null);
    setViewIndex(0);
  }, [cancelReview, clearAnalysisQueue]);

  const handleOpenReview = useCallback(() => {
    setIsReviewOpen(true);
    if (!reviewReport && !isReviewAnalyzing && snapshots.length > 1) {
      void runImportReview(snapshots, resignedSide);
    }
  }, [isReviewAnalyzing, resignedSide, reviewReport, runImportReview, snapshots]);

  const stepBackward = useCallback(() => {
    if (variation) {
      if (variation.viewIndex > 0) {
        setVariation({ ...variation, viewIndex: variation.viewIndex - 1 });
      } else {
        const target = Math.max(0, variation.baseIndex - 1);
        setVariation(null);
        setViewIndex(target);
      }
      return;
    }
    setViewIndex((prev) => Math.max(0, prev - 1));
  }, [variation]);

  const stepForward = useCallback(() => {
    if (variation) {
      if (variation.viewIndex < variation.snapshots.length - 1) {
        setVariation({ ...variation, viewIndex: variation.viewIndex + 1 });
      }
      return;
    }
    setViewIndex((prev) => Math.min(snapshots.length - 1, prev + 1));
  }, [snapshots.length, variation]);

  const selectPly = useCallback(
    (index: number) => {
      setVariation(null);
      setViewIndex(Math.max(0, Math.min(snapshots.length - 1, index)));
    },
    [snapshots.length]
  );

  const selectVariationPly = useCallback((index: number) => {
    setVariation((prev) =>
      prev ? { ...prev, viewIndex: Math.max(0, Math.min(prev.snapshots.length - 1, index)) } : prev
    );
  }, []);

  const handleResumeMainline = useCallback(() => {
    if (!variation) return;
    const target = variation.baseIndex;
    setVariation(null);
    setViewIndex(target);
  }, [variation]);

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!currentSnapshot) return false;
      const baseFen = currentSnapshot.fen;
      const chess = new Chess(baseFen);
      const mover = chess.turn();

      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const nextFen = chess.fen();
      const sessionId = sessionRef.current;
      const baseIndex = variation ? variation.baseIndex : viewIndex;
      const snapIndex = variation ? variation.viewIndex + 1 : 1;

      const nextSnap: PositionSnapshot = {
        fen: nextFen,
        san: mv.san,
        from: mv.from,
        to: mv.to,
        classification: null,
        classificationReason: null,
        bestMoveSan: null,
        openingName: null,
        timeMs: null,
      };

      playChessMoveSound(chess, mv, settings.soundEnabled);

      if (!variation) {
        const mainNext = snapshots[viewIndex + 1];
        if (mainNext && mainNext.fen === nextFen) {
          selectPly(viewIndex + 1);
          return true;
        }
        setVariation({
          baseIndex,
          snapshots: [snapshots[baseIndex], nextSnap],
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

      analyzePlayerMove(
        baseFen,
        nextFen,
        mv.from,
        mv.to,
        mv.promotion,
        mv.san,
        mover,
        (result) => {
          if (sessionRef.current !== sessionId) return;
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
    [analyzePlayerMove, currentSnapshot, selectPly, settings.soundEnabled, snapshots, variation, viewIndex]
  );

  useEffect(() => {
    if (!hasLoadedGame || isReviewOpen || isExportOpen) return;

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
  }, [hasLoadedGame, isExportOpen, isReviewOpen, stepBackward, stepForward]);

  if (!hasLoadedGame || !parsed || !currentSnapshot) {
    return (
      <div className="lm-import">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Import PGN')}</span>
            <span className="lm-muted normal-case tracking-normal">{t('Stockfish 19 review')}</span>
          </div>

          <div className="lm-panel-body lm-import-body">
            <div>
              <h1 className="lm-lobby-title">{t('Analyze a game')}</h1>
              <p className="lm-lobby-sub">
                {t('Paste a PGN below to run a full move-by-move engine review and step through every position.')}
              </p>
            </div>

            <textarea
              className="lm-import-textarea"
              value={pgnText}
              onChange={(e) => {
                setPgnText(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder={t('Paste PGN text here (e.g. 1. e4 e5 2. Nf3 Nc6 ...)')}
              spellCheck={false}
              aria-label={t('PGN text')}
            />

            {importError && (
              <div className="lm-puzzle-banner lm-puzzle-banner--error" role="alert">
                <span>{importError}</span>
              </div>
            )}

            <div className="lm-import-actions">
              <button
                type="button"
                className="lm-btn"
                onClick={() => void handlePasteFromClipboard()}
              >
                <ClipboardPaste className="h-4 w-4" />
                <span>{t('Paste from clipboard')}</span>
              </button>

              <button
                type="button"
                className="lm-btn lm-btn-primary"
                onClick={handleAnalyze}
                disabled={!pgnText.trim() || !isEngineReady}
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{isEngineReady ? t('Analyze') : t('Loading engine…')}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

      const displayedPly = variation ? variation.baseIndex + variation.viewIndex : viewIndex;
      const isBlackToMove = currentSnapshot.fen.split(' ')[1] === 'b';
      const displayedEvaluation: EvaluatedMoveSummary | null =
        currentSnapshot.san && currentSnapshot.classification
          ? {
              san: currentSnapshot.san,
              actorLabel: isBlackToMove ? parsed.blackName : parsed.whiteName,
              classification: currentSnapshot.classification,
              reason: currentSnapshot.classificationReason ?? null,
            }
          : null;

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';
  const liveTurn = displayedChess.turn();
  const isGameOver = displayedChess.isGameOver();

  return (
    <>
      <div className={`lm-game ${settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <MobileMoveStrip
            snapshots={snapshots}
            mainViewIndex={viewIndex}
            variation={variation}
            showBadges
            figurineNotation={settings.figurineNotation}
            statusLabel={isReviewAnalyzing ? t('Analyzing ({progress}%)…', { progress: reviewProgress }) : t('Review ready')}
            onSelectPly={selectPly}
            onSelectVariationPly={selectVariationPly}
            onResumeMainline={handleResumeMainline}
            onExportPgn={() => setIsExportOpen(true)}
          />

          <PlayerBanner
            side={topSide}
            isBot={false}
            fen={displayedFen}
            isTurn={liveTurn === topSide}
            isThinking={false}
            isGameOver={isGameOver}
            playerName={topSide === 'w' ? parsed.whiteName : parsed.blackName}
            playerElo={topSide === 'w' ? parsed.whiteElo : parsed.blackElo}
          />

          <div className="lm-board-row">
            {settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={displayedFen}
                playerColor="w"
                boardOrientation={boardOrientation}
                disabled={!isEngineReady}
                lastMove={
                  currentSnapshot.from && currentSnapshot.to
                    ? { from: currentSnapshot.from, to: currentSnapshot.to }
                    : null
                }
                lastMoveClassification={currentSnapshot.classification ?? null}
                hint={null}
                onMove={handleMove}
                boardTheme={boardTheme}
                premovesEnabled={false}
                analysisMode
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
            isTurn={liveTurn === bottomSide}
            isThinking={false}
            isGameOver={isGameOver}
            compact
            playerName={bottomSide === 'w' ? parsed.whiteName : parsed.blackName}
            playerElo={bottomSide === 'w' ? parsed.whiteElo : parsed.blackElo}
          />

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--import">
              <button
                type="button"
                className="lm-btn lm-btn-primary lm-btn-sm"
                onClick={handleOpenReview}
                title={t('Open game review')}
                aria-label={t('Open game review')}
              >
                <BarChart3 className="h-4 w-4" />
                <span>{t('Review')}</span>
              </button>

              <button
                type="button"
                className="lm-btn lm-btn-sm"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                title={t('Flip board')}
                aria-label={t('Flip board')}
              >
                <ArrowUpDown className="h-4 w-4" />
              </button>

              <button
                type="button"
                className="lm-btn lm-btn-sm"
                onClick={stepBackward}
                disabled={variation ? false : viewIndex <= 0}
                title={t('Previous move')}
                aria-label={t('Previous move')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                className="lm-btn lm-btn-sm"
                onClick={stepForward}
                disabled={
                  variation
                    ? variation.viewIndex >= variation.snapshots.length - 1
                    : viewIndex >= snapshots.length - 1
                }
                title={t('Next move')}
                aria-label={t('Next move')}
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                className="lm-btn lm-btn-sm"
                onClick={handleResetToInput}
                title={t('Import another PGN')}
                aria-label={t('Import another PGN')}
              >
                <Upload className="h-4 w-4" />
              </button>
            </div>

            {displayedEvaluation && (
              <EvaluationNote evaluation={displayedEvaluation} className="lm-eval-note--toolbar" figurineNotation={settings.figurineNotation} />
            )}
          </div>
        </div>

        <aside className="lm-game-side">
          {isReviewAnalyzing && !isReviewOpen && (
            <section className="lm-panel lm-import-progress-card">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>{t('Analyzing game…')}</span>
                <span className="lm-mono">{reviewProgress}%</span>
              </div>
              <div className="lm-progress">
                <div className="lm-progress-bar" style={{ width: `${reviewProgress}%` }} />
              </div>
            </section>
          )}

          {displayedEvaluation && (
            <section
              key={`${displayedPly}-${displayedEvaluation.classification}`}
              className="lm-panel lm-eval-card lm-fade-up"
            >
              <EvaluationNote evaluation={displayedEvaluation} figurineNotation={settings.figurineNotation} />
            </section>
          )}

          <MoveHistory
            snapshots={snapshots}
            mainViewIndex={viewIndex}
            variation={variation}
            showBadges
            figurineNotation={settings.figurineNotation}
            canStepBack={variation ? true : viewIndex > 0}
            canStepForward={
              variation
                ? variation.viewIndex < variation.snapshots.length - 1
                : viewIndex < snapshots.length - 1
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

      <GameReviewModal
        open={isReviewOpen}
        isAnalyzing={isReviewAnalyzing}
        progress={reviewProgress}
        currentPly={reviewCurrentPly}
        totalPlies={reviewTotalPlies}
        report={reviewReport}
        whiteName={parsed.whiteName}
        whiteElo={parsed.whiteElo}
        blackName={parsed.blackName}
        blackElo={parsed.blackElo}
        secondaryActionLabel={t('Import another PGN')}
        onClose={() => setIsReviewOpen(false)}
        onPlayAgain={handleResetToInput}
      />

      <ExportPgnModal
        open={isExportOpen}
        snapshots={snapshots}
        evalTimeline={reviewReport ? reviewReport.evalTimeline : null}
        canIncludeEval
        isAnalyzing={isReviewAnalyzing}
        progress={reviewProgress}
        onAnalyze={() => {
          void runImportReview(snapshots, resignedSide);
        }}
        whiteName={parsed.whiteName}
        blackName={parsed.blackName}
        whiteElo={parsed.whiteElo}
        blackElo={parsed.blackElo}
        resignedSide={resignedSide}
        onClose={() => setIsExportOpen(false)}
      />
    </>
  );
}
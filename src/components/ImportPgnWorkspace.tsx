import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  applyReviewReportToSnapshots,
  buildReviewShapes,
  snapshotsFromBestMove,
  snapshotsFromUci,
  withMoveEvaluation,
} from '../utils/reviewShapes';
import { playSanMoveSound } from '../utils/sound';
import {
  STANDARD_START_FEN,
  VariantChess,
  safeVariantChess,
  type VariantMoveResult,
} from '../utils/chess960';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvaluationNote, type EvaluatedMoveSummary } from './EvaluationNote';
import { ExportPgnModal } from './ExportPgnModal';
import { GameReviewModal } from './GameReviewModal';
import { MobileEvalLine } from './MobileEvalLine';
import { MobileMoveStrip } from './MobileMoveStrip';
import { MoveHistory } from './MoveHistory';
import { PlayerBanner } from './PlayerBanner';
import { ReviewProgressBanner } from './ReviewProgressBanner';
import { useI18n } from '../i18n/locales';

type Engine = ReturnType<typeof useStockfish>;

interface ImportPgnWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onGameLoadedChange?: (loaded: boolean) => void;
  onBack?: () => void;
}

export function ImportPgnWorkspace({
  settings,
  engine,
  isEngineReady,
  onGameLoadedChange,
  onBack,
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
  const [liveEvalTimeline, setLiveEvalTimeline] = useState<Array<EvalInfo | null>>([]);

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

  const displayedFen = currentSnapshot?.fen ?? STANDARD_START_FEN;
  const displayedChess = useMemo(() => safeVariantChess(displayedFen), [displayedFen]);

  useEffect(() => {
    if (isEngineReady && hasLoadedGame && !isReviewAnalyzing) {
      evaluatePosition(displayedFen, true);
    }
  }, [displayedFen, evaluatePosition, hasLoadedGame, isEngineReady, isReviewAnalyzing]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!hasLoadedGame) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    if (!variation) {
      return liveEvalTimeline[viewIndex] ?? reviewReport?.evalTimeline[viewIndex] ?? evalInfo;
    }
    return evalInfo;
  }, [displayedChess, evalInfo, hasLoadedGame, liveEvalTimeline, reviewReport, variation, viewIndex]);

  const resignedSide = useMemo<'w' | 'b' | null>(() => {
    if (!parsed?.ok) return null;
    const lastFen = snapshots[snapshots.length - 1]?.fen;
    if (lastFen) {
      const endChess = safeVariantChess(lastFen);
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
        resigned,
        {
          depth: settings.reviewDepth,
          onPartial: (updates) => {
            if (sessionRef.current !== sessionId) return;
            setSnapshots((prev) => {
              const next = [...prev];
              for (const update of updates) {
                const snapshot = next[update.ply];
                if (snapshot) next[update.ply] = withMoveEvaluation(snapshot, update.result);
              }
              return next;
            });
            setLiveEvalTimeline((prev) => {
              const next = [...prev];
              for (const update of updates) next[update.ply] = update.evalAfter.evalInfo;
              return next;
            });
          },
        }
      );

      if (sessionRef.current !== sessionId) return;
      setIsReviewAnalyzing(false);
      if (!report) return;

      setReviewReport(report);
      setSnapshots((prev) => applyReviewReportToSnapshots(prev, report));
      setIsReviewOpen(true);
    },
    [reviewGame, settings.reviewDepth]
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
    setLiveEvalTimeline([]);
    setIsReviewOpen(false);

    const lastFen = result.snapshots[result.snapshots.length - 1]?.fen;
    const endChess = lastFen ? safeVariantChess(lastFen) : null;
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
    setLiveEvalTimeline([]);
    setViewIndex(0);
  }, [cancelReview, clearAnalysisQueue]);

  const handleOpenReview = useCallback(() => {
    if (reviewReport) {
      setIsReviewOpen(true);
      return;
    }
    if (!isReviewAnalyzing && snapshots.length > 1) {
      void runImportReview(snapshots, resignedSide);
    }
  }, [isReviewAnalyzing, resignedSide, reviewReport, runImportReview, snapshots]);

  const stepBackward = useCallback(() => {
    if (variation) {
      if (variation.viewIndex > 0) {
        const nextIdx = variation.viewIndex - 1;
        playSanMoveSound(variation.snapshots[nextIdx]?.san, settings.soundEnabled);
        setVariation({ ...variation, viewIndex: nextIdx });
      } else {
        const target = Math.max(0, variation.baseIndex - 1);
        playSanMoveSound(snapshots[target]?.san, settings.soundEnabled);
        setVariation(null);
        setViewIndex(target);
      }
      return;
    }
    if (viewIndex <= 0) return;
    const nextIdx = viewIndex - 1;
    playSanMoveSound(snapshots[nextIdx]?.san, settings.soundEnabled);
    setViewIndex(nextIdx);
  }, [settings.soundEnabled, snapshots, variation, viewIndex]);

  const stepForward = useCallback(() => {
    if (variation) {
      if (variation.viewIndex < variation.snapshots.length - 1) {
        const nextIdx = variation.viewIndex + 1;
        playSanMoveSound(variation.snapshots[nextIdx]?.san, settings.soundEnabled);
        setVariation({ ...variation, viewIndex: nextIdx });
      }
      return;
    }
    if (viewIndex >= snapshots.length - 1) return;
    const nextIdx = viewIndex + 1;
    playSanMoveSound(snapshots[nextIdx]?.san, settings.soundEnabled);
    setViewIndex(nextIdx);
  }, [settings.soundEnabled, snapshots, variation, viewIndex]);

  const selectPly = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(snapshots.length - 1, index));
      if (variation !== null || target !== viewIndex) {
        playSanMoveSound(snapshots[target]?.san, settings.soundEnabled);
      }
      setVariation(null);
      setViewIndex(target);
    },
    [settings.soundEnabled, snapshots, variation, viewIndex]
  );

  const selectVariationPly = useCallback(
    (index: number) => {
      setVariation((prev) => {
        if (!prev) return prev;
        const target = Math.max(0, Math.min(prev.snapshots.length - 1, index));
        if (target !== prev.viewIndex) {
          playSanMoveSound(prev.snapshots[target]?.san, settings.soundEnabled);
        }
        return { ...prev, viewIndex: target };
      });
    },
    [settings.soundEnabled]
  );

  const handleResumeMainline = useCallback(() => {
    if (!variation) return;
    const target = variation.baseIndex;
    playSanMoveSound(snapshots[target]?.san, settings.soundEnabled);
    setVariation(null);
    setViewIndex(target);
  }, [settings.soundEnabled, snapshots, variation]);

  const playLineAsVariation = useCallback(
    (moves: string[]) => {
      if (moves.length === 0 || !currentSnapshot) return;
      const added = snapshotsFromUci(currentSnapshot.fen, moves);
      if (added.length === 0) return;
      const baseIndex = variation ? variation.baseIndex : viewIndex;
      const kept = variation
        ? variation.snapshots.slice(0, variation.viewIndex + 1)
        : [snapshots[viewIndex]];
      setVariation({
        baseIndex,
        snapshots: [...kept, ...added],
        viewIndex: kept.length - 1 + added.length,
      });
    },
    [currentSnapshot, snapshots, variation, viewIndex]
  );

  const showBestMoveAtPly = useCallback(
    (ply: number) => {
      if (ply < 1) return;
      const prevSnap = snapshots[ply - 1];
      const bestMove = reviewReport?.bestMoves[ply] ?? snapshots[ply]?.bestMove ?? null;
      if (!prevSnap || !bestMove) return;
      const nextSnap = snapshotsFromBestMove(prevSnap.fen, bestMove);
      if (!nextSnap) return;
      setVariation({
        baseIndex: ply - 1,
        snapshots: [prevSnap, nextSnap],
        viewIndex: 1,
      });
    },
    [reviewReport, snapshots]
  );

  const playRefutationAtPly = useCallback(
    (ply: number) => {
      const baseSnap = snapshots[ply];
      const pv = reviewReport?.refutationPvs[ply] ?? snapshots[ply]?.refutationPv ?? [];
      if (!baseSnap || pv.length === 0) return;
      const added = snapshotsFromUci(baseSnap.fen, pv);
      if (added.length === 0) return;
      setVariation({
        baseIndex: ply,
        snapshots: [baseSnap, ...added],
        viewIndex: added.length,
      });
    },
    [reviewReport, snapshots]
  );

  const handleReanalyze = useCallback(() => {
    if (snapshots.length < 2) return;
    void runImportReview(snapshots, resignedSide);
  }, [resignedSide, runImportReview, snapshots]);

  const handleMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!currentSnapshot) return false;
      const baseFen = currentSnapshot.fen;
      const chess = new VariantChess(baseFen);
      const mover = chess.turn();

      let mv: VariantMoveResult;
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

      playSanMoveSound(mv.san, settings.soundEnabled);

      if (!variation) {
        const mainNext = snapshots[viewIndex + 1];
        if (mainNext && mainNext.fen === nextFen) {
          setVariation(null);
          setViewIndex(viewIndex + 1);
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
                idx === snapIndex ? withMoveEvaluation(snap, result) : snap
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
      const moverFen =
        displayedPly > 0
          ? (snapshots[displayedPly - 1]?.fen ?? currentSnapshot.fen)
          : currentSnapshot.fen;
      const moverTurn = moverFen.split(' ')[1] ?? 'w';
      const isBlackToMove = moverTurn === 'b';
      const displayedEvaluation: EvaluatedMoveSummary | null =
        currentSnapshot.san && currentSnapshot.classification
          ? {
              san: currentSnapshot.san,
              actorLabel: isBlackToMove ? parsed.blackName : parsed.whiteName,
              classification: currentSnapshot.classification,
              reason: currentSnapshot.classificationReason ?? null,
              bestMoveSan: currentSnapshot.bestMoveSan ?? null,
              refutationPv: currentSnapshot.refutationPv ?? [],
              ply: displayedPly,
            }
          : null;
      const boardShapes = buildReviewShapes(currentSnapshot, settings.showBestMoveArrow);
      const noteInteractions: { onShowBestMove?: () => void; onFixMistake?: () => void } =
        variation
          ? {}
          : {
              onShowBestMove:
                currentSnapshot.bestMove && displayedPly > 0
                  ? () => showBestMoveAtPly(displayedPly)
                  : undefined,
              onFixMistake: displayedPly > 0 ? () => stepBackward() : undefined,
            };
      const onPlayVariation =
        currentSnapshot.refutationPv && currentSnapshot.refutationPv.length > 0
          ? () => playLineAsVariation(currentSnapshot.refutationPv ?? [])
          : undefined;

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';
  const liveTurn = displayedChess.turn();
  const isGameOver = displayedChess.isGameOver();

  return (
    <>
      <div className={`lm-game ${settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            title={`${parsed.whiteName} – ${parsed.blackName}`}
            subtitle={isReviewAnalyzing ? t('Analyzing ({progress}%)…', { progress: reviewProgress }) : t('Import PGN')}
            onBack={() => (onBack ? onBack() : handleResetToInput())}
          />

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

          <MobileEvalLine evaluation={displayedEvaluation} reserveSpace />

          {isReviewAnalyzing && (
            <ReviewProgressBanner
              currentPly={reviewCurrentPly}
              totalPlies={reviewTotalPlies}
              progress={reviewProgress}
              onCancel={() => {
                sessionRef.current += 1;
                cancelReview();
                setIsReviewAnalyzing(false);
              }}
            />
          )}

          <div className="lm-board-stage">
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
                  boardShapes={boardShapes}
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
          </div>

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
          </div>
        </div>

        <aside className="lm-game-side">

          {displayedEvaluation && (
            <section
              key={`${displayedPly}-${displayedEvaluation.classification}`}
              className="lm-panel lm-eval-card lm-fade-up"
            >
              <EvaluationNote
                evaluation={displayedEvaluation}
                figurineNotation={settings.figurineNotation}
                onShowBestMove={noteInteractions.onShowBestMove}
                onPlayVariation={onPlayVariation}
                onFixMistake={noteInteractions.onFixMistake}
              />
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
        snapshots={snapshots}
        currentViewPly={displayedPly}
        onSelectPly={selectPly}
        onShowBestMove={showBestMoveAtPly}
        onPlayRefutation={playRefutationAtPly}
        onReanalyze={handleReanalyze}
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
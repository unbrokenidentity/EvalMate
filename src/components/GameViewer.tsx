import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Menu,
  Swords,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useStockfish } from '../hooks/useStockfish';
import { useI18n } from '../i18n/locales';
import {
  BOARD_THEMES,
  type EvalInfo,
  type GameReviewReport,
  type PositionSnapshot,
  type VariationState,
} from '../types/chess';
import type { GameResult } from '../types/profile';
import { parsePgn } from '../utils/pgn';
import {
  STANDARD_START_FEN,
  VariantChess,
  safeVariantChess,
  type VariantMoveResult,
} from '../utils/chess960';
import {
  applyReviewReportToSnapshots,
  buildReviewShapes,
  snapshotsFromBestMove,
  snapshotsFromUci,
  withMoveEvaluation,
} from '../utils/reviewShapes';
import { playSanMoveSound } from '../utils/sound';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvaluationNote, type EvaluatedMoveSummary } from './EvaluationNote';
import { ExportPgnModal } from './ExportPgnModal';
import { GameReviewModal } from './GameReviewModal';
import { Modal } from './Modal';
import { MobileEvalLine } from './MobileEvalLine';
import { MobileMoveStrip } from './MobileMoveStrip';
import { MoveHistory } from './MoveHistory';
import { PlayerBanner } from './PlayerBanner';
import { ReviewProgressBanner } from './ReviewProgressBanner';

type Engine = ReturnType<typeof useStockfish>;

export interface ViewerGame {
  uid: string;
  pgn: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: GameResult;
  playerSide: 'w' | 'b' | null;
  url?: string;
}

interface GameViewerProps {
  game: ViewerGame;
  backIcon?: ReactNode;
  backLabel: ReactNode;
  backTitle?: string;
  headerMeta?: ReactNode;
  statusLabel: string;
  onBack: () => void;
  onParseErrorBack?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  hasPrevGame: boolean;
  hasNextGame: boolean;
  onPrevGame: () => void;
  onNextGame: () => void;
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  initialReviewReport?: GameReviewReport | null;
  onReviewComputed?: (report: GameReviewReport, snapshots: PositionSnapshot[]) => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: 'w' | 'b',
    startFen?: string
  ) => void;
  onOpenInAnalysis?: (pgn: string) => void;
}

function fallbackSnapshots(): PositionSnapshot[] {
  return [{ fen: STANDARD_START_FEN, san: null, from: null, to: null }];
}

export function GameViewer({
  game,
  backIcon,
  backLabel,
  backTitle,
  headerMeta,
  statusLabel,
  onBack,
  onParseErrorBack,
  secondaryActionLabel,
  onSecondaryAction,
  hasPrevGame,
  hasNextGame,
  onPrevGame,
  onNextGame,
  settings,
  engine,
  isEngineReady,
  initialReviewReport,
  onReviewComputed,
  onPlayVsBot,
  onOpenInAnalysis,
}: GameViewerProps) {
  const { t } = useI18n();
  const {
    evalInfo,
    evaluatePosition,
    analyzePlayerMove,
    clearAnalysisQueue,
    reviewGame,
    cancelReview,
  } = engine;

  const parsed = useMemo(() => parsePgn(game.pgn), [game.pgn]);

  const [snapshots, setSnapshots] = useState<PositionSnapshot[]>(() =>
    parsed.ok ? parsed.snapshots : fallbackSnapshots()
  );
  const [viewIndex, setViewIndex] = useState(0);
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>(() =>
    game.playerSide === 'b' ? 'black' : 'white'
  );
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [isReviewAnalyzing, setIsReviewAnalyzing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState(0);
  const [reviewCurrentPly, setReviewCurrentPly] = useState(0);
  const [reviewTotalPlies, setReviewTotalPlies] = useState(0);
  const [reviewReport, setReviewReport] = useState<GameReviewReport | null>(null);
  const [liveEvalTimeline, setLiveEvalTimeline] = useState<Array<EvalInfo | null>>([]);

  const sessionRef = useRef(0);

  useEffect(() => {
    sessionRef.current += 1;
    cancelReview();
    clearAnalysisQueue();
    setSnapshots(parsed.ok ? parsed.snapshots : fallbackSnapshots());
    setViewIndex(0);
    setVariation(null);
    setBoardOrientation(game.playerSide === 'b' ? 'black' : 'white');
    setIsReviewOpen(false);
    setIsExportOpen(false);
    setIsMenuOpen(false);
    setIsLinkCopied(false);
    setIsReviewAnalyzing(false);
    setReviewProgress(0);
    setReviewCurrentPly(0);
    setReviewTotalPlies(0);
    setReviewReport(null);
    setLiveEvalTimeline([]);
  }, [cancelReview, clearAnalysisQueue, game.playerSide, game.uid, parsed]);

  useEffect(() => {
    if (!initialReviewReport) return;
    setSnapshots((prev) => applyReviewReportToSnapshots(prev, initialReviewReport));
    setReviewReport(initialReviewReport);
  }, [game.uid, initialReviewReport]);

  useEffect(() => {
    if (!isLinkCopied) return;
    const timer = window.setTimeout(() => setIsLinkCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [isLinkCopied]);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      cancelReview();
      clearAnalysisQueue();
    };
  }, [cancelReview, clearAnalysisQueue]);

  const currentSnapshot = useMemo(() => {
    if (variation) {
      return variation.snapshots[variation.viewIndex] ?? snapshots[viewIndex] ?? snapshots[0];
    }
    return snapshots[viewIndex] ?? snapshots[0];
  }, [snapshots, variation, viewIndex]);

  const lastMove = useMemo(
    () =>
      currentSnapshot?.from && currentSnapshot?.to
        ? { from: currentSnapshot.from, to: currentSnapshot.to }
        : null,
    [currentSnapshot?.from, currentSnapshot?.to]
  );

  const displayedFen = currentSnapshot?.fen ?? STANDARD_START_FEN;
  const displayedChess = useMemo(() => safeVariantChess(displayedFen), [displayedFen]);

  useEffect(() => {
    if (isEngineReady && parsed.ok && settings.showEvalBar && !isReviewAnalyzing) {
      evaluatePosition(displayedFen, false);
    }
  }, [displayedFen, evaluatePosition, isEngineReady, isReviewAnalyzing, parsed.ok, settings.showEvalBar]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!parsed.ok) return null;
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
  }, [displayedChess, evalInfo, liveEvalTimeline, parsed.ok, reviewReport, variation, viewIndex]);

  const resignedSide = useMemo<'w' | 'b' | null>(() => {
    if (!parsed.ok) return null;
    const lastFen = snapshots[snapshots.length - 1]?.fen;
    if (lastFen) {
      const endChess = safeVariantChess(lastFen);
      if (endChess.isGameOver()) return null;
    }
    if (game.result === '1-0') return 'b';
    if (game.result === '0-1') return 'w';
    return null;
  }, [game.result, parsed.ok, snapshots]);

  const runGameReview = useCallback(
    async (force = false) => {
      if ((!force && reviewReport) || isReviewAnalyzing || snapshots.length < 2) return;
      const sessionId = ++sessionRef.current;
      setIsReviewAnalyzing(true);
      setReviewProgress(0);
      setReviewCurrentPly(0);
      setReviewTotalPlies(Math.max(0, snapshots.length - 1));
      if (force) {
        setReviewReport(null);
        setLiveEvalTimeline([]);
      }

      const report = await reviewGame(
        snapshots,
        (percent, currentPly, totalPlies) => {
          if (sessionRef.current !== sessionId) return;
          setReviewProgress(percent);
          setReviewCurrentPly(currentPly);
          setReviewTotalPlies(totalPlies);
        },
        resignedSide,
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

      const updatedSnapshots = applyReviewReportToSnapshots(snapshots, report);
      setReviewReport(report);
      setSnapshots(updatedSnapshots);
      onReviewComputed?.(report, updatedSnapshots);
      setIsReviewOpen(true);
    },
    [
      isReviewAnalyzing,
      onReviewComputed,
      resignedSide,
      reviewGame,
      reviewReport,
      settings.reviewDepth,
      snapshots,
    ]
  );

  const handleReanalyze = useCallback(() => {
    void runGameReview(true);
  }, [runGameReview]);

  const handleOpenReview = useCallback(() => {
    if (reviewReport) {
      setIsReviewOpen(true);
      return;
    }
    if (!isReviewAnalyzing && snapshots.length > 1) {
      void runGameReview();
    }
  }, [isReviewAnalyzing, reviewReport, runGameReview, snapshots.length]);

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

  const handlePlayVsBot = useCallback(() => {
    if (!onPlayVsBot) return;
    const activeLine = variation
      ? [
          ...snapshots.slice(1, variation.baseIndex + 1),
          ...variation.snapshots.slice(1, variation.viewIndex + 1),
        ]
      : snapshots.slice(1, viewIndex + 1);

    const moves = activeLine
      .filter((s): s is PositionSnapshot & { from: string; to: string } =>
        Boolean(s.from && s.to)
      )
      .map((s) => {
        const promoMatch = s.san?.match(/=([QRBN])/i);
        return {
          from: s.from,
          to: s.to,
          promotion: promoMatch ? promoMatch[1].toLowerCase() : undefined,
        };
      });

    const chosenSide: 'w' | 'b' =
      game.playerSide ?? (boardOrientation === 'white' ? 'w' : 'b');
    onPlayVsBot(moves, chosenSide, parsed.ok ? parsed.startFen : undefined);
  }, [
    boardOrientation,
    game.playerSide,
    onPlayVsBot,
    parsed,
    snapshots,
    variation,
    viewIndex,
  ]);

  const handleCopyGameLink = async () => {
    if (!game.url) return;
    try {
      await navigator.clipboard.writeText(game.url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = game.url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore clipboard failures
      }
      document.body.removeChild(textarea);
    }
    setIsLinkCopied(true);
  };

  useEffect(() => {
    if (isReviewOpen || isExportOpen || isMenuOpen) return;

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
  }, [isExportOpen, isMenuOpen, isReviewOpen, stepBackward, stepForward]);

  const boardShapes = useMemo(
    () => buildReviewShapes(currentSnapshot, settings.showBestMoveArrow),
    [currentSnapshot, settings.showBestMoveArrow]
  );

  if (!parsed.ok) {
    return (
      <div className="lm-learn">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <button
              type="button"
              onClick={onParseErrorBack ?? onBack}
              className="lm-btn lm-btn-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{secondaryActionLabel ?? t('All games')}</span>
            </button>
          </div>
          <div className="lm-empty py-8">
            {parsed.error ?? t('Could not parse this game.')}
          </div>
        </section>
      </div>
    );
  }

  const displayedPly = variation ? variation.baseIndex + variation.viewIndex : viewIndex;
  const isBlackMove = displayedPly % 2 === 0 && displayedPly > 0;
  const displayedEvaluation: EvaluatedMoveSummary | null =
    currentSnapshot?.san && currentSnapshot.classification
      ? {
          san: currentSnapshot.san,
          actorLabel: isBlackMove ? game.black : game.white,
          classification: currentSnapshot.classification,
          reason: currentSnapshot.classificationReason ?? null,
          bestMoveSan: currentSnapshot.bestMoveSan ?? null,
          refutationPv: currentSnapshot.refutationPv ?? [],
          ply: displayedPly,
        }
      : null;

  const noteInteractions: { onShowBestMove?: () => void; onFixMistake?: () => void } = variation
    ? {}
    : {
        onShowBestMove:
          currentSnapshot?.bestMove && displayedPly > 0
            ? () => showBestMoveAtPly(displayedPly)
            : undefined,
        onFixMistake: displayedPly > 0 ? () => stepBackward() : undefined,
      };
  const onPlayVariation =
    currentSnapshot?.refutationPv && currentSnapshot.refutationPv.length > 0
      ? () => playLineAsVariation(currentSnapshot.refutationPv ?? [])
      : undefined;

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';
  const liveTurn = displayedChess.turn();
  const isGameOver = displayedChess.isGameOver();

  return (
    <>
      <div
        className={`lm-game lm-game--archive ${
          settings.showEvalBar ? '' : 'lm-game--no-eval'
        }`.trim()}
      >
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            title={backLabel}
            subtitle={statusLabel}
            onBack={onBack}
            backLabel={backTitle ?? t('Back to games')}
            right={
              <>
                <button
                  type="button"
                  onClick={onPrevGame}
                  disabled={!hasPrevGame}
                  className="lm-icon-btn"
                  aria-label={t('Previous game')}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onNextGame}
                  disabled={!hasNextGame}
                  className="lm-icon-btn"
                  aria-label={t('Next game')}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            }
          />
          <div className="lm-panel lm-archive-viewer-bar lm-desktop-only">
            <button
              type="button"
              onClick={onBack}
              className="lm-btn lm-btn-sm"
              title={backTitle ?? t('Back to games')}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backIcon}
              <span>{backLabel}</span>
            </button>

            <div className="lm-archive-viewer-meta">{headerMeta}</div>

            <div className="lm-move-nav">
              <button
                type="button"
                onClick={onPrevGame}
                disabled={!hasPrevGame}
                className="lm-icon-btn"
                title={t('Previous game')}
                aria-label={t('Previous game')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNextGame}
                disabled={!hasNextGame}
                className="lm-icon-btn"
                title={t('Next game')}
                aria-label={t('Next game')}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <MobileMoveStrip
            snapshots={snapshots}
            mainViewIndex={viewIndex}
            variation={variation}
            showBadges
            showLiveButton={false}
            figurineNotation={settings.figurineNotation}
            statusLabel={
              isReviewAnalyzing
                ? t('Analyzing ({progress}%)…', { progress: reviewProgress })
                : statusLabel
            }
            onSelectPly={selectPly}
            onSelectVariationPly={selectVariationPly}
            onResumeMainline={handleResumeMainline}
            onExportPgn={() => setIsExportOpen(true)}
          />

          <MobileEvalLine
            evaluation={displayedEvaluation}
            reserveSpace={reviewReport !== null || isReviewAnalyzing || variation !== null}
          />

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
              playerName={topSide === 'w' ? game.white : game.black}
              playerElo={topSide === 'w' ? game.whiteElo || undefined : game.blackElo || undefined}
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
                  disabled={false}
                  lastMove={lastMove}
                  lastMoveClassification={currentSnapshot?.classification ?? null}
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
              playerName={bottomSide === 'w' ? game.white : game.black}
              playerElo={
                bottomSide === 'w' ? game.whiteElo || undefined : game.blackElo || undefined
              }
            />
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--archive">
              <button
                type="button"
                className="lm-btn lm-btn-sm"
                onClick={() => setIsMenuOpen(true)}
                title={t('Game actions')}
                aria-label={t('Game actions')}
              >
                <Menu className="h-4 w-4" />
              </button>

              <button
                type="button"
                className="lm-btn lm-btn-sm"
                onClick={handleOpenReview}
                disabled={!isEngineReady}
                title={t('Review game')}
                aria-label={t('Review game')}
              >
                <BarChart3 className="h-4 w-4" />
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
            showLiveButton={false}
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
        whiteName={game.white}
        whiteElo={game.whiteElo || undefined}
        blackName={game.black}
        blackElo={game.blackElo || undefined}
        secondaryActionLabel={secondaryActionLabel ?? t('All games')}
        snapshots={snapshots}
        currentViewPly={displayedPly}
        onSelectPly={selectPly}
        onShowBestMove={showBestMoveAtPly}
        onPlayRefutation={playRefutationAtPly}
        onReanalyze={handleReanalyze}
        onClose={() => setIsReviewOpen(false)}
        onPlayAgain={onSecondaryAction ?? onBack}
      />

      <ExportPgnModal
        open={isExportOpen}
        snapshots={snapshots}
        evalTimeline={reviewReport ? reviewReport.evalTimeline : null}
        canIncludeEval
        isAnalyzing={isReviewAnalyzing}
        progress={reviewProgress}
        onAnalyze={() => {
          void runGameReview();
        }}
        whiteName={game.white}
        blackName={game.black}
        whiteElo={game.whiteElo || undefined}
        blackElo={game.blackElo || undefined}
        resignedSide={resignedSide}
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
            {onPlayVsBot && (
              <button
                type="button"
                disabled={!isEngineReady}
                onClick={() => {
                  setIsMenuOpen(false);
                  handlePlayVsBot();
                }}
                className="lm-action-tile"
              >
                <Swords className="h-5 w-5" />
                <span>{t('Play vs Bot from here')}</span>
              </button>
            )}

            {onOpenInAnalysis && (
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenInAnalysis(game.pgn);
                }}
                className="lm-action-tile"
              >
                <BarChart3 className="h-5 w-5" />
                <span>{t('Open in Analysis Board')}</span>
              </button>
            )}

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
              onClick={() => {
                setIsMenuOpen(false);
                setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'));
              }}
              className="lm-action-tile"
            >
              <ArrowUpDown className="h-5 w-5" />
              <span>{t('Flip board')}</span>
            </button>
          </div>

          {game.url && (
            <button
              type="button"
              onClick={() => {
                void handleCopyGameLink();
              }}
              className={`lm-opening-menu-item ${isLinkCopied ? 'is-success' : ''}`}
            >
              {isLinkCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{isLinkCopied ? t('Link copied') : t('Copy game link')}</span>
            </button>
          )}
        </div>
      </Modal>
    </>
  );
}

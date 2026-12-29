import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  GraduationCap,
  Languages,
  Layers,
  Lightbulb,
  ListTree,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import type { GameSettings } from '../../hooks/useGameSettings';
import type { useStudioSession } from '../../hooks/useStudioSession';
import { useI18n } from '../../i18n/locales';
import { BOARD_THEMES } from '../../types/chess';
import { getLichessStudyUrl } from '../../utils/lichessApi';
import { playSanMoveSound } from '../../utils/sound';
import { ChessBoardPanel } from '../ChessBoardPanel';
import { EvalBar } from '../EvalBar';
import { MarkdownComment } from '../MarkdownComment';
import { PlayerBanner } from '../PlayerBanner';
import { StudyMoveTree } from '../StudyMoveTree';
import { StudioViewerModals } from './StudioViewerModals';

type SessionState = ReturnType<typeof useStudioSession>;

interface StudioViewerProps {
  session: SessionState;
  settings: GameSettings;
}

export function StudioViewer({ session, settings }: StudioViewerProps) {
  const { lang, t } = useI18n();
  const mobileMovesScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMobileMoveRef = useRef<HTMLButtonElement | null>(null);

  const {
    studio,
    currentChapter,
    activeNode,
    isRefreshing,
    chapterIndex,
    mode,
    boardOrientation,
    setBoardOrientation,
    showEval,
    setShowEval,
    isChaptersModalOpen,
    setIsChaptersModalOpen,
    isNoteModalOpen,
    setIsNoteModalOpen,
    isMovesModalOpen,
    setIsMovesModalOpen,
    adhocBaseId,
    adhocSnaps,
    adhocIndex,
    setAdhocIndex,
    interactiveColor,
    interactiveCompleted,
    interactiveFeedback,
    awaitingNextReply,
    wrongPreviewSnap,
    altBranchPrompt,
    hintState,
    revealedIds,
    isAutoReplying,
    showTranslatedComment,
    isTranslatingComment,
    translateError,
    mobileMoveTokens,
    displayedFen,
    effectiveEvalInfo,
    lastMove,
    lastMoveClassification,
    activeShapes,
    wrongBannerText,
    courseCommentText,
    trimmedComment,
    displayedCommentText,
    canStepBack,
    canStepForward,
    boardDisabled,
    hasNextChapter,
    hasPrevChapter,
    completedCount,
    matchPlayersSubtitle,
    isChapterCompleted,
    downloadingStudyId,
    offlineMap,
    openStudyById,
    handleToggleCurrentStudyOffline,
    selectChapter,
    switchMode,
    selectNode,
    stepBackward,
    stepForward,
    resetChapterState,
    handleAdvanceInteractiveReply,
    handleStudyBoardMove,
    handleInteractiveBoardMove,
    handleDismissAltBranch,
    handleInteractiveHint,
    handleViewSolutionStep,
    handleToggleTranslateComment,
    exitCurrentStudy,
    formatNagSymbol,
  } = session;

  const selectAdhocIndex = useCallback(
    (idx: number) => {
      if (idx === adhocIndex) return;
      const snap = adhocSnaps[idx];
      playSanMoveSound(snap?.san ?? null, settings.soundEnabled);
      setAdhocIndex(idx);
    },
    [adhocIndex, adhocSnaps, settings.soundEnabled, setAdhocIndex]
  );

  useEffect(() => {
    const container = mobileMovesScrollRef.current;
    const active = activeMobileMoveRef.current;
    if (!container || !active) return;

    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [activeNode?.id, adhocBaseId, adhocIndex, chapterIndex, mode]);

  const hasPlayers = Boolean(
    currentChapter?.white && currentChapter?.black && !currentChapter?.isTextOnly
  );

  const displayedChess = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  if (!studio || !currentChapter || !activeNode) return null;

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const topSide: 'w' | 'b' = boardOrientation === 'white' ? 'b' : 'w';
  const bottomSide: 'w' | 'b' = boardOrientation === 'white' ? 'w' : 'b';
  const liveTurn = displayedChess.turn();
  const isGameOver = displayedChess.isGameOver();

  return (
    <>
      <div
        className={`lm-game lm-game--studio ${
          hasPlayers ? 'lm-game--studio-players' : ''
        } ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}
      >
        <div className="lm-game-main">
          <div className="lm-player">
            <div className="lm-player-left">
              <div className="lm-player-avatar">
                {mode === 'interactive' ? (
                  <GraduationCap className="h-4 w-4 text-[var(--green)]" />
                ) : (
                  <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
                )}
              </div>
              <div className="lm-player-info">
                <div className="lm-player-name-row">
                  <span className="lm-player-name">{currentChapter.name}</span>
                  <span className="lm-rating">
                    {chapterIndex + 1}/{studio.chapters.length}
                  </span>
                </div>
                <div className="lm-player-sub">{matchPlayersSubtitle}</div>
              </div>
            </div>

            <div className="lm-player-right">
              {!currentChapter.isTextOnly && (
                <div className="lm-seg lm-studio-mode-seg">
                  <button
                    type="button"
                    onClick={() => switchMode('study')}
                    className={mode === 'study' ? 'active' : ''}
                  >
                    {t('Study')}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('interactive')}
                    className={mode === 'interactive' ? 'active' : ''}
                  >
                    {t('Interactive')}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={exitCurrentStudy}
                className="lm-btn lm-btn-sm"
                title={t('All studies')}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="lm-desktop-only">{t('Studies')}</span>
              </button>
            </div>
          </div>

          <div
            className={`lm-panel lm-learn-mobile-prompt lm-studio-mobile-comment ${
              interactiveFeedback === 'wrong' || wrongBannerText
                ? 'lm-learn-mobile-prompt--error'
                : interactiveCompleted || awaitingNextReply || interactiveFeedback === 'correct'
                  ? 'lm-learn-mobile-prompt--success'
                  : ''
            }`.trim()}
          >
            <div className="lm-learn-mobile-prompt-text">
              {wrongBannerText && !altBranchPrompt && (
                <div className="lm-studio-mobile-error">
                  <X className="h-3.5 w-3.5 shrink-0" />
                  <span>{wrongBannerText}</span>
                </div>
              )}

              {awaitingNextReply ? (
                courseCommentText ? (
                  <MarkdownComment text={displayedCommentText} />
                ) : (
                  t('Good move! Tap Next to continue.')
                )
              ) : courseCommentText ? (
                <MarkdownComment text={displayedCommentText} />
              ) : mode === 'interactive' ? (
                interactiveCompleted ? (
                  t('Chapter line completed!')
                ) : !wrongBannerText ? (
                  t('Find the study move for {side}', {
                    side: interactiveColor === 'w' ? t('White') : t('Black'),
                  })
                ) : null
              ) : (
                <span className="lm-muted">
                  {currentChapter.opening || t('Step through the moves or explore on the board.')}
                </span>
              )}
            </div>

            <div className="lm-learn-mobile-prompt-actions">
              {awaitingNextReply && (
                <button
                  type="button"
                  onClick={handleAdvanceInteractiveReply}
                  className="lm-mobile-live-btn"
                >
                  {t('Next')}
                </button>
              )}
              {courseCommentText.length > 160 && (
                <button
                  type="button"
                  onClick={() => setIsNoteModalOpen(true)}
                  className="lm-mobile-live-btn"
                >
                  {t('Read')}
                </button>
              )}
              {lang !== 'en' && Boolean(trimmedComment) && (
                <button
                  type="button"
                  onClick={handleToggleTranslateComment}
                  className={`lm-icon-btn ${showTranslatedComment ? 'lm-icon-btn--active' : ''}`}
                  title={showTranslatedComment ? t('Show original') : t('Translate note')}
                  aria-label={showTranslatedComment ? t('Show original') : t('Translate note')}
                >
                  {isTranslatingComment ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Languages className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              {altBranchPrompt && (
                <button
                  type="button"
                  onClick={handleDismissAltBranch}
                  className="lm-mobile-live-btn"
                >
                  {t('Try again')}
                </button>
              )}
              {adhocBaseId !== null && (
                <button
                  type="button"
                  onClick={() => selectNode(adhocBaseId)}
                  className="lm-mobile-live-btn"
                >
                  {t('Mainline')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowEval((p) => !p)}
                className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
                title={t('Toggle Stockfish eval')}
                aria-label={t('Toggle Stockfish eval')}
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!currentChapter.isTextOnly &&
            (mode === 'study' || interactiveCompleted) &&
            (mobileMoveTokens.length > 0 || adhocSnaps.length > 0) && (
              <div className="lm-panel lm-learn-mobile-moves" aria-label={t('Study moves')}>
                <div ref={mobileMovesScrollRef} className="lm-mobile-moves-scroll">
                  {adhocBaseId === '0' && adhocSnaps.length > 0 && (
                    <>
                      <span className="lm-mobile-var-paren">(</span>
                      {adhocSnaps.map((snap, idx) => (
                        <button
                          key={`adhoc-${idx}`}
                          ref={adhocIndex === idx ? activeMobileMoveRef : null}
                          type="button"
                          onClick={() => selectAdhocIndex(idx)}
                          className={`lm-var-move lm-var-move--branch ${adhocIndex === idx ? 'active' : ''}`}
                        >
                          {snap.san}
                        </button>
                      ))}
                      <span className="lm-mobile-var-paren">)</span>
                    </>
                  )}
                  {mobileMoveTokens.map((token) => {
                    if (token.kind === 'open') {
                      return (
                        <span key={token.key} className="lm-mobile-var-paren">
                          (
                        </span>
                      );
                    }
                    if (token.kind === 'close') {
                      return (
                        <span key={token.key} className="lm-mobile-var-paren">
                          )
                        </span>
                      );
                    }
                    const isActive = adhocBaseId === null && activeNode.id === token.node.id;
                    const moveNum = Math.ceil(token.node.ply / 2);
                    const isWhite = token.node.ply % 2 === 1;
                    const nag = token.node.nags.map(formatNagSymbol).find(Boolean) ?? null;

                    return (
                      <span key={token.key} className="lm-mobile-move-wrap">
                        <button
                          ref={isActive ? activeMobileMoveRef : null}
                          type="button"
                          onClick={() => selectNode(token.node.id)}
                          className={`lm-var-move ${token.isVar ? 'lm-var-move--branch' : ''} ${isActive ? 'active' : ''}`}
                        >
                          {token.showNum && (
                            <span className="lm-var-num">
                              {moveNum}
                              {isWhite ? '.' : '…'}
                            </span>
                          )}
                          <span>
                            {token.node.san}
                            {nag ? <span className="lm-studio-nag">{nag}</span> : null}
                          </span>
                          {token.node.comment && (
                            <span className="lm-studio-has-note" aria-hidden="true" />
                          )}
                        </button>
                        {adhocBaseId === token.node.id && adhocSnaps.length > 0 && (
                          <>
                            <span className="lm-mobile-var-paren">(</span>
                            {adhocSnaps.map((snap, idx) => (
                              <button
                                key={`adhoc-${idx}`}
                                ref={adhocIndex === idx ? activeMobileMoveRef : null}
                                type="button"
                                onClick={() => selectAdhocIndex(idx)}
                                className={`lm-var-move lm-var-move--branch ${adhocIndex === idx ? 'active' : ''}`}
                              >
                                {snap.san}
                              </button>
                            ))}
                            <span className="lm-mobile-var-paren">)</span>
                          </>
                        )}
                      </span>
                    );
                  })}
                </div>
                <div className="lm-learn-mobile-nav">
                  <button
                    type="button"
                    onClick={stepBackward}
                    disabled={!canStepBack}
                    className="lm-icon-btn"
                    aria-label={t('Previous move')}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stepForward}
                    disabled={!canStepForward}
                    className="lm-icon-btn"
                    aria-label={t('Next move')}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsMovesModalOpen(true)}
                    className="lm-icon-btn"
                    title={t('Moves and variations')}
                    aria-label={t('Moves and variations')}
                  >
                    <ListTree className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

          {hasPlayers && (
            <PlayerBanner
              side={topSide}
              isBot={false}
              fen={displayedFen}
              isTurn={liveTurn === topSide}
              isThinking={false}
              isGameOver={isGameOver}
              showSideDot
              playerName={topSide === 'w' ? currentChapter.white! : currentChapter.black!}
              playerElo={
                topSide === 'w'
                  ? currentChapter.whiteElo || undefined
                  : currentChapter.blackElo || undefined
              }
            />
          )}

          <div className="lm-board-row">
            {showEval && settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={displayedFen}
                playerColor={mode === 'interactive' ? interactiveColor : 'w'}
                boardOrientation={boardOrientation}
                disabled={boardDisabled}
                lastMove={lastMove}
                lastMoveClassification={lastMoveClassification}
                hint={hintState}
                boardShapes={activeShapes}
                onMove={mode === 'interactive' ? handleInteractiveBoardMove : handleStudyBoardMove}
                boardTheme={boardTheme}
                premovesEnabled={false}
                analysisMode={mode === 'study'}
                showCoordinates={settings.showCoordinates}
                pieceAnimation={settings.pieceAnimation}
                highlightLastMove={settings.highlightLastMove}
                autoQueen={settings.autoQueen}
                soundEnabled={settings.soundEnabled}
              />
            </div>
          </div>

          {hasPlayers && (
            <PlayerBanner
              side={bottomSide}
              isBot={false}
              fen={displayedFen}
              isTurn={liveTurn === bottomSide}
              isThinking={false}
              isGameOver={isGameOver}
              compact
              showSideDot
              playerName={bottomSide === 'w' ? currentChapter.white! : currentChapter.black!}
              playerElo={
                bottomSide === 'w'
                  ? currentChapter.whiteElo || undefined
                  : currentChapter.blackElo || undefined
              }
            />
          )}

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--studio">
              <button
                type="button"
                onClick={() => setIsChaptersModalOpen(true)}
                className="lm-btn lm-btn-sm"
                title={t('All chapters')}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{t('Chapters')}</span>
              </button>

              {mode === 'interactive' && !interactiveCompleted ? (
                <button
                  type="button"
                  onClick={handleInteractiveHint}
                  disabled={
                    awaitingNextReply ||
                    altBranchPrompt !== null ||
                    activeNode.children.length === 0
                  }
                  className="lm-btn lm-btn-sm"
                  title={t('Hint')}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{hintState?.stage === 1 ? t('Show arrow') : t('Get a hint')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stepBackward}
                  disabled={!canStepBack}
                  className="lm-btn lm-btn-sm"
                  title={t('Previous move')}
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>{t('Prev')}</span>
                </button>
              )}

              {mode === 'interactive' ? (
                awaitingNextReply ? (
                  <button
                    type="button"
                    onClick={handleAdvanceInteractiveReply}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>{t('Next')}</span>
                  </button>
                ) : interactiveCompleted ? (
                  hasNextChapter ? (
                    <button
                      type="button"
                      onClick={() => selectChapter(chapterIndex + 1)}
                      className="lm-btn lm-btn-primary lm-btn-sm"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      <span>{t('Next ch.')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio)}
                      className="lm-btn lm-btn-sm"
                      title={t('Restart chapter')}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t('Reset')}</span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handleViewSolutionStep}
                    disabled={
                      isAutoReplying ||
                      altBranchPrompt !== null ||
                      wrongPreviewSnap !== null ||
                      activeNode.children.length === 0
                    }
                    className="lm-btn lm-btn-sm"
                    title={t('View solution move')}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t('Solution')}</span>
                  </button>
                )
              ) : currentChapter.isTextOnly && hasNextChapter ? (
                <button
                  type="button"
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title={t('Next chapter')}
                >
                  <span>{t('Next')}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stepForward}
                  disabled={!canStepForward}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title={t('Next move')}
                >
                  <span>{t('Next')}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="lm-btn lm-btn-sm"
                title={t('Flip board')}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{t('Flip')}</span>
              </button>
            </div>
          </div>
        </div>

        <aside className="lm-game-side">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span className="truncate">{studio.title}</span>
              <div className="lm-panel-header-actions">
                <span className="lm-rating normal-case tracking-normal">
                  {completedCount}/{studio.chapters.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void openStudyById(studio.id, {
                      targetChapterId: currentChapter.id,
                      defaultMode: mode,
                      forceRefresh: true,
                    })
                  }
                  disabled={isRefreshing}
                  className="lm-icon-btn"
                  title={t('Refresh from Lichess')}
                  aria-label={t('Refresh from Lichess')}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleCurrentStudyOffline()}
                  disabled={downloadingStudyId === studio.id}
                  className={`lm-icon-btn ${offlineMap.has(studio.id) ? 'lm-icon-btn--active' : ''}`}
                  title={
                    offlineMap.has(studio.id)
                      ? t('Saved offline (click to remove)')
                      : t('Save for offline')
                  }
                  aria-label={
                    offlineMap.has(studio.id) ? t('Remove offline copy') : t('Save for offline')
                  }
                >
                  {downloadingStudyId === studio.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : offlineMap.has(studio.id) ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={getLichessStudyUrl(studio.id, currentChapter.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="lm-icon-btn"
                  title={t('Open on Lichess')}
                  aria-label={t('Open on Lichess')}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="lm-panel-body lm-learn-card-body">
              <div className="lm-studio-chapter-bar">
                <button
                  type="button"
                  disabled={!hasPrevChapter}
                  onClick={() => selectChapter(chapterIndex - 1)}
                  className="lm-icon-btn"
                  title={t('Previous chapter')}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <select
                  value={chapterIndex}
                  onChange={(e) => selectChapter(Number(e.target.value))}
                  className="lm-select !mt-0 !h-8 flex-1"
                  aria-label={t('Select chapter')}
                >
                  {studio.chapters.map((ch, idx) => (
                    <option key={ch.id} value={idx}>
                      {idx + 1}. {ch.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={!hasNextChapter}
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-icon-btn"
                  title={t('Next chapter')}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {mode === 'interactive' && !currentChapter.isTextOnly && (
                <div className="lm-studio-side-switch">
                  <span className="lm-field-label">{t('Practice side')}</span>
                  <div className="lm-seg">
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio, 'w')}
                      className={interactiveColor === 'w' ? 'active' : ''}
                    >
                      {t('White')}
                    </button>
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio, 'b')}
                      className={interactiveColor === 'b' ? 'active' : ''}
                    >
                      {t('Black')}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'interactive' && interactiveCompleted && (
                <div className="lm-learn-coach-actions">
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Trophy className="h-4 w-4 shrink-0" />
                    <span>{t('Chapter completed!')}</span>
                  </div>
                  <div className="lm-win-row">
                    {hasNextChapter && (
                      <button
                        type="button"
                        onClick={() => selectChapter(chapterIndex + 1)}
                        className="lm-btn lm-btn-primary lm-btn-sm"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        <span>{t('Next chapter')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => switchMode('study')}
                      className="lm-btn lm-btn-sm"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>{t('Analyze')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio)}
                      className="lm-btn lm-btn-sm"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t('Play again')}</span>
                    </button>
                  </div>
                </div>
              )}

              {mode === 'interactive' && awaitingNextReply && (
                <div className="lm-learn-coach-actions">
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{t('Good move!')}</span>
                  </div>
                  {courseCommentText && (
                    <div className="lm-studio-comment-box">
                      {lang !== 'en' && (
                        <div className="lm-studio-comment-actions">
                          <button
                            type="button"
                            onClick={handleToggleTranslateComment}
                            className={`lm-icon-btn lm-studio-translate-btn ${
                              showTranslatedComment ? 'lm-icon-btn--active' : ''
                            }`}
                            title={showTranslatedComment ? t('Show original') : t('Translate note')}
                            aria-label={
                              showTranslatedComment ? t('Show original') : t('Translate note')
                            }
                          >
                            {isTranslatingComment ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Languages className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                      <MarkdownComment text={displayedCommentText} />
                      {translateError && showTranslatedComment && (
                        <div className="lm-studio-translate-err">{translateError}</div>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleAdvanceInteractiveReply}
                    className="lm-btn lm-btn-primary lm-btn-sm lm-btn-block"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>{t('Next (Space)')}</span>
                  </button>
                </div>
              )}

              {mode === 'interactive' &&
                !awaitingNextReply &&
                !interactiveCompleted &&
                interactiveFeedback === 'correct' && (
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{t('Good move!')}</span>
                  </div>
                )}

              {mode === 'interactive' && altBranchPrompt && (
                <div className="lm-learn-coach-actions">
                  <div
                    className={`lm-puzzle-banner ${
                      altBranchPrompt.isMistake ? 'lm-puzzle-banner--error' : ''
                    }`}
                  >
                    <span>{courseCommentText}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissAltBranch}
                    className="lm-btn lm-btn-primary lm-btn-sm lm-btn-block"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>{t('Try again')}</span>
                  </button>
                </div>
              )}

              {mode === 'interactive' && !altBranchPrompt && wrongBannerText && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{wrongBannerText}</span>
                </div>
              )}

              {!altBranchPrompt &&
                !awaitingNextReply &&
                courseCommentText && (
                  <div className="lm-studio-comment-box">
                    {lang !== 'en' && (
                      <div className="lm-studio-comment-actions">
                        <button
                          type="button"
                          onClick={handleToggleTranslateComment}
                          className={`lm-icon-btn lm-studio-translate-btn ${
                            showTranslatedComment ? 'lm-icon-btn--active' : ''
                          }`}
                          title={showTranslatedComment ? t('Show original') : t('Translate note')}
                          aria-label={
                            showTranslatedComment ? t('Show original') : t('Translate note')
                          }
                        >
                          {isTranslatingComment ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Languages className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                    <MarkdownComment text={displayedCommentText} />
                    {translateError && showTranslatedComment && (
                      <div className="lm-studio-translate-err">{translateError}</div>
                    )}
                  </div>
                )}

              {!altBranchPrompt &&
                !awaitingNextReply &&
                !wrongBannerText &&
                !courseCommentText && (
                  <div className="lm-muted text-xs">
                    {mode === 'interactive'
                      ? t('Your turn ({side}). Find the move played in the study.', {
                          side: interactiveColor === 'w' ? t('White') : t('Black'),
                        })
                      : t('No annotation on this move. Use arrows or play freely on the board to analyze.')}
                  </div>
                )}

              {mode === 'interactive' &&
                !currentChapter.isTextOnly &&
                !interactiveCompleted &&
                !awaitingNextReply &&
                !altBranchPrompt && (
                  <div className="lm-win-row">
                    <button
                      type="button"
                      onClick={handleInteractiveHint}
                      disabled={activeNode.children.length === 0}
                      className="lm-btn lm-btn-sm"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>{hintState?.stage === 1 ? t('Show arrow') : t('Get a hint')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleViewSolutionStep}
                      disabled={
                        isAutoReplying ||
                        wrongPreviewSnap !== null ||
                        activeNode.children.length === 0
                      }
                      className="lm-btn lm-btn-sm"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{t('View solution')}</span>
                    </button>
                  </div>
                )}

              {adhocBaseId !== null && (
                <button
                  type="button"
                  onClick={() => selectNode(adhocBaseId)}
                  className="lm-btn lm-btn-sm lm-btn-block"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>{t('Return to study line')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowEval((p) => !p)}
                className={`lm-btn lm-btn-sm lm-btn-block ${showEval ? 'lm-btn-primary' : ''}`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>{showEval ? t('Stockfish eval: On') : t('Analyze with Stockfish')}</span>
              </button>

              {currentChapter.isTextOnly && hasNextChapter && (
                <button
                  type="button"
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-btn lm-btn-primary lm-btn-sm lm-btn-block"
                >
                  <span>{t('Next chapter')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </section>

          {!currentChapter.isTextOnly && (mode === 'study' || interactiveCompleted) && (
            <section className="lm-panel lm-move-panel" aria-label={t('Study move tree')}>
              <div className="lm-panel-header">
                <span>{t('Moves')}</span>
                <div className="lm-move-nav">
                  <button
                    type="button"
                    onClick={() => selectNode('0')}
                    disabled={activeNode.id === '0' && adhocBaseId === null}
                    className="lm-icon-btn"
                    title={t('Start position')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={stepBackward}
                    disabled={!canStepBack}
                    className="lm-icon-btn"
                    title={t('Previous move (←)')}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stepForward}
                    disabled={!canStepForward}
                    className="lm-icon-btn"
                    title={t('Next move (→)')}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <StudyMoveTree
                root={currentChapter.root}
                activeNodeId={activeNode.id}
                onSelectNode={selectNode}
                visibleNodeIds={mode === 'interactive' && !interactiveCompleted ? revealedIds : null}
              />
            </section>
          )}
        </aside>
      </div>

      <StudioViewerModals
        studio={studio}
        currentChapter={currentChapter}
        activeNode={activeNode}
        chapterIndex={chapterIndex}
        mode={mode}
        interactiveCompleted={interactiveCompleted}
        revealedIds={revealedIds}
        isChaptersModalOpen={isChaptersModalOpen}
        onCloseChaptersModal={() => setIsChaptersModalOpen(false)}
        isNoteModalOpen={isNoteModalOpen}
        onCloseNoteModal={() => setIsNoteModalOpen(false)}
        isMovesModalOpen={isMovesModalOpen}
        onCloseMovesModal={() => setIsMovesModalOpen(false)}
        isChapterCompleted={isChapterCompleted}
        onSelectChapter={selectChapter}
        onSelectNode={selectNode}
        trimmedComment={trimmedComment}
        displayedCommentText={displayedCommentText}
        showTranslatedComment={showTranslatedComment}
        isTranslatingComment={isTranslatingComment}
        translateError={translateError}
        onToggleTranslateComment={handleToggleTranslateComment}
      />
    </>
  );
}
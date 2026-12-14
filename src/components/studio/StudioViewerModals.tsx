import { Check, Languages, Loader2, X } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { ParsedStudio, StudioChapter, StudioDefaultMode, StudyNode } from '../../types/studio';
import { MarkdownComment } from '../MarkdownComment';
import { Modal } from '../Modal';
import { StudyMoveTree } from '../StudyMoveTree';

interface StudioViewerModalsProps {
  studio: ParsedStudio;
  currentChapter: StudioChapter;
  activeNode: StudyNode;
  chapterIndex: number;
  mode: StudioDefaultMode;
  interactiveCompleted: boolean;
  revealedIds: Set<string>;
  isChaptersModalOpen: boolean;
  onCloseChaptersModal: () => void;
  isNoteModalOpen: boolean;
  onCloseNoteModal: () => void;
  isMovesModalOpen: boolean;
  onCloseMovesModal: () => void;
  isChapterCompleted: (studyId: string, chapterId: string) => boolean;
  onSelectChapter: (idx: number) => void;
  onSelectNode: (nodeId: string) => void;
  trimmedComment: string;
  displayedCommentText: string;
  showTranslatedComment: boolean;
  isTranslatingComment: boolean;
  translateError: string | null;
  onToggleTranslateComment: () => void;
}

export function StudioViewerModals({
  studio,
  currentChapter,
  activeNode,
  chapterIndex,
  mode,
  interactiveCompleted,
  revealedIds,
  isChaptersModalOpen,
  onCloseChaptersModal,
  isNoteModalOpen,
  onCloseNoteModal,
  isMovesModalOpen,
  onCloseMovesModal,
  isChapterCompleted,
  onSelectChapter,
  onSelectNode,
  trimmedComment,
  displayedCommentText,
  showTranslatedComment,
  isTranslatingComment,
  translateError,
  onToggleTranslateComment,
}: StudioViewerModalsProps) {
  const { lang, t } = useI18n();

  return (
    <>
      <Modal
        open={isChaptersModalOpen}
        onClose={onCloseChaptersModal}
        label={t('Studio chapters')}
        variant="wide"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">
            {t('{title} · {count} chapters', {
              title: studio.title,
              count: studio.chapters.length,
            })}
          </h2>
          <button
            type="button"
            onClick={onCloseChaptersModal}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body !p-0">
          <ul className="lm-bot-list">
            {studio.chapters.map((ch, idx) => {
              const active = idx === chapterIndex;
              const done = isChapterCompleted(studio.id, ch.id);
              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => onSelectChapter(idx)}
                    className={`lm-bot-row lm-learn-cat-row ${active ? 'lm-studio-ch-active' : ''}`}
                  >
                    <div className={`lm-learn-icon ${done ? 'lm-learn-icon--done' : ''}`}>
                      {done ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <span className="lm-learn-level-num">{idx + 1}</span>
                      )}
                    </div>
                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{ch.name}</span>
                        {ch.isTextOnly && <span className="lm-rating">{t('Intro')}</span>}
                        {ch.result && ch.result !== '*' && (
                          <span className="lm-rating">{ch.result}</span>
                        )}
                      </div>
                      <div className="lm-bot-desc">
                        {ch.white && ch.black
                          ? `${ch.white} vs ${ch.black}`
                          : ch.opening ||
                            t('{side} side', {
                              side: t(ch.orientation === 'white' ? 'White' : 'Black'),
                            })}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>

      <Modal
        open={isNoteModalOpen}
        onClose={onCloseNoteModal}
        label={t('Chapter annotation')}
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{currentChapter.name}</h2>
          <div className="lm-panel-header-actions">
            {lang !== 'en' && Boolean(trimmedComment) && (
              <button
                type="button"
                onClick={onToggleTranslateComment}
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
            <button
              type="button"
              onClick={onCloseNoteModal}
              className="lm-icon-btn"
              aria-label={t('Close')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="lm-dialog-body">
          <MarkdownComment text={displayedCommentText} />
          {translateError && showTranslatedComment && (
            <div className="lm-studio-translate-err">{translateError}</div>
          )}
        </div>
      </Modal>

      <Modal
        open={isMovesModalOpen}
        onClose={onCloseMovesModal}
        label={t('Moves and variations')}
        variant="wide"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{currentChapter.name}</h2>
          <button
            type="button"
            onClick={onCloseMovesModal}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="lm-dialog-body lm-studio-tree-modal !p-0">
          <StudyMoveTree
            root={currentChapter.root}
            activeNodeId={activeNode.id}
            onSelectNode={(nodeId) => {
              onSelectNode(nodeId);
              onCloseMovesModal();
            }}
            visibleNodeIds={mode === 'interactive' && !interactiveCompleted ? revealedIds : null}
          />
        </div>
      </Modal>
    </>
  );
}
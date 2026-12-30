import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Loader2,
  Undo2,
} from 'lucide-react';
import { useI18n } from '../i18n/locales';

export type { EvaluatedMoveSummary } from './EvaluationNote';

interface GameControlsProps {
  isGameOver: boolean;
  onReviewGame: () => void;
  onUndo: () => void;
  onHint: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  canUndo: boolean;
  canHint: boolean;
  canStepBack: boolean;
  canStepForward: boolean;
  hintStage: 0 | 1 | 2;
  isHintLoading: boolean;
}

export function GameControls({
  isGameOver,
  onReviewGame,
  onUndo,
  onHint,
  onStepBack,
  onStepForward,
  canUndo,
  canHint,
  canStepBack,
  canStepForward,
  hintStage,
  isHintLoading,
}: GameControlsProps) {
  const { t } = useI18n();
  const hintTitle = isHintLoading
    ? t('Calculating hint…')
    : hintStage === 1
      ? t('Show move arrow')
      : hintStage === 2
        ? t('Hint shown')
        : t('Hint (1st tap: piece, 2nd tap: arrow)');

  return (
    <div className="lm-panel lm-toolbar">
      <div className="lm-toolbar-actions lm-toolbar-actions--game lm-toolbar-actions--labeled">
        {isGameOver && (
          <button
            type="button"
            onClick={onReviewGame}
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
          onClick={onUndo}
          disabled={!canUndo}
          title={t('Take back move')}
          aria-label={t('Take back move')}
          className="lm-btn lm-btn-sm"
        >
          <Undo2 className="h-4 w-4" />
          <span>{t('Undo')}</span>
        </button>

        <button
          type="button"
          onClick={onHint}
          disabled={!canHint || isHintLoading}
          title={hintTitle}
          aria-label={hintTitle}
          className={`lm-btn lm-btn-sm ${hintStage > 0 ? 'lm-btn-hint-active' : ''}`}
        >
          {isHintLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Lightbulb className="h-4 w-4" />
          )}
          <span>{t('Hint')}</span>
        </button>

        <button
          type="button"
          onClick={onStepBack}
          disabled={!canStepBack}
          title={t('Previous move')}
          aria-label={t('Previous move')}
          className="lm-btn lm-btn-sm"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>{t('Prev')}</span>
        </button>

        <button
          type="button"
          onClick={onStepForward}
          disabled={!canStepForward}
          title={t('Next move')}
          aria-label={t('Next move')}
          className="lm-btn lm-btn-sm"
        >
          <ChevronRight className="h-4 w-4" />
          <span>{t('Next')}</span>
        </button>
      </div>
    </div>
  );
}
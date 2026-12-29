import { X } from 'lucide-react';
import { useI18n } from '../i18n/locales';

interface ReviewProgressBannerProps {
  currentPly: number;
  totalPlies: number;
  progress: number;
  onCancel: () => void;
}

export function ReviewProgressBanner({
  currentPly,
  totalPlies,
  progress,
  onCancel,
}: ReviewProgressBannerProps) {
  const { t } = useI18n();

  return (
    <div className="lm-panel lm-review-live" role="status" aria-live="polite">
      <div className="lm-review-live-top">
        <span className="lm-review-live-label">
          <span className="lm-dot lm-dot--muted" />
          <span>{t('Analyzing game…')}</span>
        </span>
        <span className="lm-mono lm-review-live-count">
          {totalPlies > 0 ? `${currentPly} / ${totalPlies}` : `${progress}%`}
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="lm-icon-btn lm-review-live-close"
          title={t('Cancel')}
          aria-label={t('Cancel')}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="lm-progress lm-review-live-bar">
        <div
          className="lm-progress-bar lm-progress-bar--shimmer"
          style={{ width: `${Math.max(4, progress)}%` }}
        />
      </div>
    </div>
  );
}

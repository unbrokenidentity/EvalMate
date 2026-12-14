import { useI18n } from '../i18n/locales';

interface SplashScreenProps {
  progress: number;
  closing: boolean;
}

export function SplashScreen({ progress, closing }: SplashScreenProps) {
  const { t } = useI18n();
  const rounded = Math.min(100, Math.max(0, Math.round(progress)));

  return (
    <div
      className={`lm-splash ${closing ? 'lm-splash--closing' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy={!closing}
    >
      <div className="lm-splash-card">
        <div className="lm-splash-icon" aria-hidden="true">
          <span className="lm-splash-logo" />
        </div>

        <div className="lm-splash-brand">evalmate</div>

        <div className="lm-splash-bar">
          <div className="lm-splash-bar-fill" style={{ width: `${rounded}%` }} />
        </div>

        <div className="lm-splash-meta">
          <span>{t('Loading...')}</span>
          <span className="lm-splash-pct">{rounded}%</span>
        </div>
      </div>
    </div>
  );
}
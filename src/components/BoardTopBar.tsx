import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useI18n } from '../i18n/locales';

interface BoardTopBarProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  icon?: ReactNode;
  onBack: () => void;
  backLabel?: string;
  right?: ReactNode;
  className?: string;
}

export function BoardTopBar({
  title,
  subtitle,
  badge,
  icon,
  onBack,
  backLabel,
  right,
  className = '',
}: BoardTopBarProps) {
  const { t } = useI18n();

  return (
    <div className={`lm-board-topbar ${className}`.trim()}>
      <button
        type="button"
        onClick={onBack}
        className="lm-board-topbar-back"
        aria-label={backLabel ?? t('Back')}
        title={backLabel ?? t('Back')}
      >
        <ArrowLeft className="h-5 w-5" />
      </button>

      {icon && <span className="lm-board-topbar-icon">{icon}</span>}

      <div className="lm-board-topbar-info">
        <div className="lm-board-topbar-title-row">
          <span className="lm-board-topbar-title">{title}</span>
          {badge}
        </div>
        {subtitle && <div className="lm-board-topbar-sub">{subtitle}</div>}
      </div>

      {right && <div className="lm-board-topbar-right">{right}</div>}
    </div>
  );
}
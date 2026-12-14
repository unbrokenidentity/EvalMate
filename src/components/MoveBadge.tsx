import { BookOpen } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { MoveClassification } from '../types/chess';
import { getClassificationMeta } from '../utils/moveEvaluation';

interface MoveBadgeProps {
  classification: MoveClassification;
  size?: 'sm' | 'md';
  boxed?: boolean;
  className?: string;
}

export function MoveBadge({
  classification,
  size = 'sm',
  boxed = false,
  className = '',
}: MoveBadgeProps) {
  const { t } = useI18n();
  const meta = getClassificationMeta(classification);
  const label = t(meta.label);

  return (
    <span
      className={`lm-cls lm-cls-${classification} ${size === 'md' ? 'lm-cls--md' : ''} ${
        boxed ? 'lm-cls--boxed' : ''
      } ${className}`}
      title={`${label}: ${t(meta.description)}`}
      aria-label={label}
    >
      {classification === 'book' ? (
        <BookOpen aria-hidden="true" className="lm-cls-icon" />
      ) : (
        meta.symbol
      )}
    </span>
  );
}
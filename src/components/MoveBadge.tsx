import { BookOpen } from 'lucide-react';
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
  const meta = getClassificationMeta(classification);

  return (
    <span
      className={`lm-cls lm-cls-${classification} ${size === 'md' ? 'lm-cls--md' : ''} ${
        boxed ? 'lm-cls--boxed' : ''
      } ${className}`}
      title={`${meta.label}: ${meta.description}`}
      aria-label={meta.label}
    >
      {classification === 'book' ? (
        <BookOpen aria-hidden="true" className="lm-cls-icon" />
      ) : (
        meta.symbol
      )}
    </span>
  );
}

import { useState } from 'react';
import type { EvaluatedMoveSummary } from './EvaluationNote';
import { getClassificationMeta } from '../utils/moveEvaluation';
import { useI18n } from '../i18n/locales';

interface MobileEvalLineProps {
  evaluation: EvaluatedMoveSummary | null;
  reserveSpace?: boolean;
}

export function MobileEvalLine({ evaluation, reserveSpace = false }: MobileEvalLineProps) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);

  const text = evaluation
    ? evaluation.reason ||
      (evaluation.bestMoveSan
        ? t('Best was {move}', { move: evaluation.bestMoveSan })
        : t(getClassificationMeta(evaluation.classification).label))
    : '';

  if (!text && !reserveSpace) return null;

  return (
    <button
      type="button"
      disabled={!text}
      onClick={() => setExpanded((prev) => !prev)}
      className={`lm-mobile-eval-line ${expanded ? 'is-expanded' : ''}`}
      aria-live="polite"
    >
      {text}
    </button>
  );
}

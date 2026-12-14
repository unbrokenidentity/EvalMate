import { useI18n } from '../i18n/locales';
import type { MoveClassification } from '../types/chess';
import { getClassificationMeta } from '../utils/moveEvaluation';
import { formatSan } from '../utils/notation';
import { MoveBadge } from './MoveBadge';

export interface EvaluatedMoveSummary {
  san: string;
  actorLabel: string;
  classification: MoveClassification;
  reason: string | null;
}

interface EvaluationNoteProps {
  evaluation: EvaluatedMoveSummary;
  figurineNotation?: boolean;
  className?: string;
}

export function EvaluationNote({
  evaluation,
  figurineNotation = false,
  className = '',
}: EvaluationNoteProps) {
  const { t } = useI18n();
  const meta = getClassificationMeta(evaluation.classification);

  return (
    <div className={`lm-eval-note ${className}`}>
      <div className="lm-eval-note-main">
        <MoveBadge classification={evaluation.classification} />
        <span className="lm-san">{formatSan(evaluation.san, figurineNotation)}</span>
        <span className="lm-muted">· {t(meta.label)}</span>
        <span className="lm-eval-actor">{t(evaluation.actorLabel)}</span>
      </div>
      {evaluation.reason && <div className="lm-eval-reason">{evaluation.reason}</div>}
    </div>
  );
}
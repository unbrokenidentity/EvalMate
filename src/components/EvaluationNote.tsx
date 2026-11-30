import type { MoveClassification } from '../types/chess';
import { getClassificationMeta } from '../utils/moveEvaluation';
import { MoveBadge } from './MoveBadge';

export interface EvaluatedMoveSummary {
  san: string;
  actorLabel: string;
  classification: MoveClassification;
  reason: string | null;
}

interface EvaluationNoteProps {
  evaluation: EvaluatedMoveSummary;
  className?: string;
}

export function EvaluationNote({ evaluation, className = '' }: EvaluationNoteProps) {
  const meta = getClassificationMeta(evaluation.classification);

  return (
    <div className={`lm-eval-note ${className}`}>
      <div className="lm-eval-note-main">
        <MoveBadge classification={evaluation.classification} />
        <span className="lm-san">{evaluation.san}</span>
        <span className="lm-muted">· {meta.label}</span>
        <span className="lm-eval-actor">{evaluation.actorLabel}</span>
      </div>
      {evaluation.reason && <div className="lm-eval-reason">{evaluation.reason}</div>}
    </div>
  );
}

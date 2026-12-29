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
  bestMoveSan?: string | null;
  refutationPv?: string[];
  ply?: number;
}

interface EvaluationNoteProps {
  evaluation: EvaluatedMoveSummary;
  figurineNotation?: boolean;
  className?: string;
  onShowBestMove?: () => void;
  onPlayVariation?: () => void;
  onFixMistake?: () => void;
}

const ERROR_MOVES: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

export function EvaluationNote({
  evaluation,
  figurineNotation = false,
  className = '',
  onShowBestMove,
  onPlayVariation,
  onFixMistake,
}: EvaluationNoteProps) {
  const { t } = useI18n();
  const actorLabel =
    evaluation.actorLabel === 'You' ||
    evaluation.actorLabel === 'White' ||
    evaluation.actorLabel === 'Black'
      ? t(evaluation.actorLabel)
      : evaluation.actorLabel;
  const meta = getClassificationMeta(evaluation.classification);
  const isError = ERROR_MOVES.has(evaluation.classification);
  const canShowBest = Boolean(onShowBestMove && evaluation.bestMoveSan);
  const canPlayVariation = Boolean(onPlayVariation && evaluation.refutationPv?.length);
  const canFix = Boolean(onFixMistake && (evaluation.ply ?? 0) > 0);

  return (
    <div className={`lm-eval-note ${className}`}>
      <div className="lm-eval-note-main">
        <MoveBadge classification={evaluation.classification} />
        <span className="lm-san">{formatSan(evaluation.san, figurineNotation)}</span>
        <span className="lm-muted">· {t(meta.label)}</span>
        <span className="lm-eval-actor">{actorLabel}</span>
      </div>
      {evaluation.reason && <div className="lm-eval-reason">{evaluation.reason}</div>}
      {isError && (canShowBest || canPlayVariation || canFix) && (
        <div className="lm-eval-actions">
          {canShowBest && (
            <button type="button" className="lm-btn lm-btn-sm" onClick={onShowBestMove}>
              {t('Show best move')}
            </button>
          )}
          {canPlayVariation && (
            <button type="button" className="lm-btn lm-btn-sm" onClick={onPlayVariation}>
              {t('Play variation')}
            </button>
          )}
          {canFix && (
            <button type="button" className="lm-btn lm-btn-sm" onClick={onFixMistake}>
              {t('Fix mistake')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

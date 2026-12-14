import { BarChart3, Eye, RotateCcw, X } from 'lucide-react';
import { useMemo } from 'react';
import { useI18n } from '../i18n/locales';
import type { EvalInfo, GameReviewReport, MoveClassification } from '../types/chess';
import { getClassificationMeta } from '../utils/moveEvaluation';
import { Modal } from './Modal';
import { MoveBadge } from './MoveBadge';

interface GameReviewModalProps {
  open: boolean;
  isAnalyzing: boolean;
  progress: number;
  currentPly: number;
  totalPlies: number;
  report: GameReviewReport | null;
  whiteName: string;
  whiteElo?: string;
  blackName: string;
  blackElo?: string;
  secondaryActionLabel?: string;
  onClose: () => void;
  onPlayAgain: () => void;
}

const REPORT_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function EvalSparkline({ evals }: { evals: EvalInfo[] }) {
  const { t } = useI18n();
  const { linePath, areaPath } = useMemo(() => {
    if (evals.length === 0) return { linePath: '', areaPath: '' };

    const width = 420;
    const height = 74;
    const midY = height / 2;

    const toY = (ev: EvalInfo) => {
      if (ev.type === 'mate') {
        return ev.value > 0 ? 4 : height - 4;
      }
      const pawns = ev.value / 100;
      const pct = 50 + 50 * (2 / (1 + Math.exp(-0.38 * pawns)) - 1);
      const clamped = Math.min(96, Math.max(4, pct));
      return height - (clamped / 100) * height;
    };

    const points = evals.map((ev, idx) => {
      const x = evals.length === 1 ? width / 2 : (idx / (evals.length - 1)) * width;
      const y = toY(ev);
      return { x, y };
    });

    const line = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${width},${midY} L0,${midY} Z`;
    return { linePath: line, areaPath: area };
  }, [evals]);

  if (evals.length < 2) return null;

  return (
    <div className="lm-graph">
      <div className="lm-graph-head">
        <span>{t('Evaluation graph')}</span>
        <span>{t('White ↑ · Black ↓')}</span>
      </div>
      <svg viewBox="0 0 420 74" aria-hidden="true">
        <line
          x1="0"
          y1="37"
          x2="420"
          y2="37"
          stroke="currentColor"
          className="text-[var(--border-strong)]"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <path d={areaPath} fill="var(--green)" opacity="0.14" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--green)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function GameReviewModal({
  open,
  isAnalyzing,
  progress,
  currentPly,
  totalPlies,
  report,
  whiteName,
  whiteElo,
  blackName,
  blackElo,
  secondaryActionLabel = 'Play again',
  onClose,
  onPlayAgain,
}: GameReviewModalProps) {
  const { t } = useI18n();
  const formatAcc = (acc: number | null) => (acc === null ? '-' : `${acc.toFixed(1)}%`);

  return (
    <Modal open={open} onClose={onClose} label={t('Game review')} variant="wide">
      {isAnalyzing || !report ? (
        <div className="lm-dialog-body">
          <div className="lm-analyzing">
            <div className="lm-analyzing-icon">
              <BarChart3 className="h-6 w-6" />
            </div>

            <div>
              <h2 className="lm-dialog-title">{t('Reviewing game')}</h2>
              <p className="lm-review-sub">
                {totalPlies > 0
                  ? t('Evaluating move {current} of {total} with Stockfish 19…', {
                      current: Math.max(1, currentPly),
                      total: totalPlies,
                    })
                  : t('Preparing evaluation…')}
              </p>
            </div>

            <div className="flex w-full max-w-sm flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="lm-muted">{t('Progress')}</span>
                <span className="lm-mono">{progress}%</span>
              </div>
              <div className="lm-progress">
                <div className="lm-progress-bar" style={{ width: `${progress}%` }} />
              </div>
            </div>

            <button type="button" onClick={onClose} className="lm-btn lm-btn-ghost">
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="lm-review">
          <div className="lm-dialog-header">
            <div className="lm-review-head">
              <div>
                <h2 className="lm-review-title">
                  {t('Game review · {result}', { result: t(report.resultTitle) })}
                </h2>
                <p className="lm-review-sub">
                  {t(report.resultSubtitle)}
                  {report.openingName ? ` · ${report.openingName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="lm-icon-btn"
                aria-label={t('Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3.5 px-4 pb-4">
            <EvalSparkline evals={report.evalTimeline} />

            <div className="lm-accuracy-grid">
              <div className="lm-accuracy">
                <div className="lm-accuracy-head">
                  <span
                    className="lm-accuracy-side"
                    style={{ backgroundColor: '#ffffff' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="lm-accuracy-name">{t(whiteName)}</div>
                    <div className="lm-accuracy-meta">
                      {t('White')}
                      {whiteElo ? ` · ${whiteElo}` : ''}
                    </div>
                  </div>
                </div>
                <div className="lm-accuracy-value">
                  <span className="lm-accuracy-label">{t('Accuracy')}</span>
                  <span className="lm-accuracy-number">{formatAcc(report.white.accuracy)}</span>
                </div>
              </div>

              <div className="lm-accuracy">
                <div className="lm-accuracy-head">
                  <span
                    className="lm-accuracy-side"
                    style={{ backgroundColor: '#1f1f1f' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="lm-accuracy-name">{t(blackName)}</div>
                    <div className="lm-accuracy-meta">
                      {t('Black')}
                      {blackElo ? ` · ${blackElo}` : ''}
                    </div>
                  </div>
                </div>
                <div className="lm-accuracy-value">
                  <span className="lm-accuracy-label">{t('Accuracy')}</span>
                  <span className="lm-accuracy-number">{formatAcc(report.black.accuracy)}</span>
                </div>
              </div>
            </div>

            <div className="lm-table-wrap">
              <table className="lm-table">
                <thead>
                  <tr>
                    <th className="num">{t('White')}</th>
                    <th className="center">{t('Move quality')}</th>
                    <th className="num !text-right">{t('Black')}</th>
                  </tr>
                </thead>
                <tbody>
                  {REPORT_ORDER.map((classification) => {
                    const meta = getClassificationMeta(classification);
                    const wCount = report.white.counts[classification];
                    const bCount = report.black.counts[classification];

                    return (
                      <tr key={classification}>
                        <td className={`num ${wCount === 0 ? 'lm-faint' : ''}`}>{wCount}</td>
                        <td>
                          <span className="flex items-center justify-center gap-2">
                            <MoveBadge classification={classification} />
                            <span className="w-24 text-center font-medium">{t(meta.label)}</span>
                          </span>
                        </td>
                        <td
                          className={`num !text-right ${bCount === 0 ? 'lm-faint' : ''}`}
                        >
                          {bCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="lm-review-actions">
              <button type="button" onClick={onClose} className="lm-btn lm-btn-primary">
                <Eye className="h-4 w-4" />
                <span>{t('Inspect moves')}</span>
              </button>
              <button type="button" onClick={onPlayAgain} className="lm-btn lm-btn-secondary">
                <RotateCcw className="h-4 w-4" />
                <span>{t(secondaryActionLabel)}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
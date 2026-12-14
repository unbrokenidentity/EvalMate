import type { CSSProperties } from 'react';
import { useI18n } from '../i18n/locales';
import type { EvalInfo } from '../types/chess';

interface EvalBarProps {
  evalInfo: EvalInfo | null;
  orientation: 'white' | 'black';
}

export function EvalBar({ evalInfo, orientation }: EvalBarProps) {
  const { t } = useI18n();
  let whitePercent = 50;
  let label = '0.0';

  if (evalInfo) {
    if (evalInfo.type === 'mate') {
      const whiteWinning = evalInfo.value > 0;
      whitePercent = whiteWinning ? 100 : 0;
      label = `M${Math.abs(evalInfo.value)}`;
    } else {
      const pawns = evalInfo.value / 100;
      const rawPercent = 50 + 50 * (2 / (1 + Math.exp(-0.38 * pawns)) - 1);
      whitePercent = Math.min(96, Math.max(4, rawPercent));
      const formatted = Math.abs(pawns) < 0.05 ? '0.0' : pawns.toFixed(1);
      label = pawns > 0.05 ? `+${formatted}` : formatted;
    }
  }

  const fillStyle = { '--eval-pct': `${whitePercent}%` } as CSSProperties;

  return (
    <div className="lm-eval" data-orientation={orientation} aria-hidden="true">
      <div className="lm-eval-label" title={t('Stockfish evaluation')}>
        {label}
      </div>

      <div className="lm-eval-track" title={t('Position evaluation: {eval}', { eval: label })}>
        <div className="lm-eval-white" style={fillStyle} />
        <div className="lm-eval-mid" />
      </div>
    </div>
  );
}
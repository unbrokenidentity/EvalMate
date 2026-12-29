import { useEffect, useRef } from 'react';
import { Download } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { PositionSnapshot, VariationState } from '../types/chess';
import { formatSan } from '../utils/notation';
import { MoveBadge } from './MoveBadge';

interface MobileMoveStripProps {
  snapshots: PositionSnapshot[];
  mainViewIndex: number;
  variation: VariationState | null;
  showBadges: boolean;
  showLiveButton?: boolean;
  figurineNotation?: boolean;
  statusLabel: string;
  onSelectPly: (index: number) => void;
  onSelectVariationPly: (index: number) => void;
  onResumeMainline: () => void;
  onExportPgn?: () => void;
}

export function MobileMoveStrip({
  snapshots,
  mainViewIndex,
  variation,
  showBadges,
  showLiveButton = true,
  figurineNotation = false,
  statusLabel,
  onSelectPly,
  onSelectVariationPly,
  onResumeMainline,
  onExportPgn,
}: MobileMoveStripProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const totalMoves = snapshots.length - 1;
  const isViewingHistory = !variation && mainViewIndex < totalMoves;
  const varIndex = variation ? variation.viewIndex : -1;

  useEffect(() => {
    const container = scrollRef.current;
    const active = activeRef.current;
    if (!container || !active) return;

    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [mainViewIndex, varIndex, snapshots.length]);

  return (
    <div className="lm-panel lm-mobile-moves" aria-label={t('Move strip')}>
      <div ref={scrollRef} className="lm-mobile-moves-scroll">
        {variation ? (
          variation.snapshots.slice(1).map((snap, idx) => {
            const k = idx + 1;
            const ply = variation.baseIndex + k;
            const isWhite = ply % 2 === 1;
            const moveNum = Math.ceil(ply / 2);
            const active = variation.viewIndex === k;
            return (
              <span key={`${ply}-${snap.fen}`} className="lm-mobile-move-wrap">
                {(isWhite || idx === 0) && (
                  <span className="lm-var-num">
                    {moveNum}
                    {isWhite ? '.' : '…'}
                  </span>
                )}
                <button
                  ref={active ? activeRef : null}
                  type="button"
                  onClick={() => onSelectVariationPly(k)}
                  className={`lm-var-move ${active ? 'active' : ''}`}
                >
                  <span>{snap.san ? formatSan(snap.san, figurineNotation) : ''}</span>
                  {showBadges && snap.classification && (
                    <MoveBadge classification={snap.classification} />
                  )}
                </button>
              </span>
            );
          })
        ) : totalMoves === 0 ? (
          <span className="lm-mobile-moves-empty">{statusLabel}</span>
        ) : (
          snapshots.slice(1).map((snap, idx) => {
            const ply = idx + 1;
            const isWhite = ply % 2 === 1;
            const moveNum = Math.ceil(ply / 2);
            const active = mainViewIndex === ply;
            return (
              <span key={`${ply}-${snap.fen}`} className="lm-mobile-move-wrap">
                {isWhite && <span className="lm-var-num">{moveNum}.</span>}
                <button
                  ref={active ? activeRef : null}
                  type="button"
                  onClick={() => onSelectPly(ply)}
                  className={`lm-var-move ${active ? 'active' : ''}`}
                >
                  <span>{snap.san ? formatSan(snap.san, figurineNotation) : ''}</span>
                  {showBadges && snap.classification && (
                    <MoveBadge classification={snap.classification} />
                  )}
                </button>
              </span>
            );
          })
        )}
      </div>

      {variation ? (
        <button type="button" onClick={onResumeMainline} className="lm-mobile-live-btn">
          {t('Mainline')}
        </button>
      ) : showLiveButton && isViewingHistory ? (
        <button
          type="button"
          onClick={() => onSelectPly(totalMoves)}
          className="lm-mobile-live-btn"
        >
          {t('Live')}
        </button>
      ) : null}

      {onExportPgn && totalMoves > 0 && (
        <button
          type="button"
          onClick={onExportPgn}
          className="lm-mobile-export-btn"
          title={t('Export PGN')}
          aria-label={t('Export PGN')}
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
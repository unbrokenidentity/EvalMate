import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  MoreVertical,
} from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { MoveClassification, PositionSnapshot, VariationState } from '../types/chess';
import { formatSan } from '../utils/notation';
import { MoveBadge } from './MoveBadge';

interface MoveHistoryProps {
  snapshots: PositionSnapshot[];
  mainViewIndex: number;
  variation: VariationState | null;
  showBadges: boolean;
  showLiveButton?: boolean;
  figurineNotation?: boolean;
  canStepBack: boolean;
  canStepForward: boolean;
  onSelectPly: (index: number) => void;
  onSelectVariationPly: (index: number) => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onResumeMainline: () => void;
  onExportPgn: () => void;
}

interface HistoryMove {
  san: string;
  plyIndex: number;
  classification?: MoveClassification | null;
  reason?: string | null;
}

export function MoveHistory({
  snapshots,
  mainViewIndex,
  variation,
  showBadges,
  showLiveButton = true,
  figurineNotation = false,
  canStepBack,
  canStepForward,
  onSelectPly,
  onSelectVariationPly,
  onStepBack,
  onStepForward,
  onResumeMainline,
  onExportPgn,
}: MoveHistoryProps) {
  const { t } = useI18n();
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const totalMoves = snapshots.length - 1;
  const isViewingHistory = !variation && mainViewIndex < totalMoves;
  const activeMainPly = variation ? -1 : mainViewIndex;
  const variationViewIndex = variation ? variation.viewIndex : -1;
  const variationBase = variation ? variation.baseIndex : -1;

  useEffect(() => {
    const list = listRef.current;
    const active = activeMoveRef.current;
    if (!list || !active) return;

    const itemTop = active.offsetTop;
    const itemBottom = itemTop + active.offsetHeight;

    if (itemTop < list.scrollTop) {
      list.scrollTo({ top: Math.max(0, itemTop - 4), behavior: 'smooth' });
    } else if (itemBottom > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: itemBottom - list.clientHeight + 4, behavior: 'smooth' });
    }
  }, [mainViewIndex, variationViewIndex, variationBase]);

  useEffect(() => {
    if (!menuOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const pairs: Array<{ moveNumber: number; white: HistoryMove; black?: HistoryMove }> = [];

  for (let i = 1; i < snapshots.length; i += 2) {
    const whiteMove = snapshots[i];
    const blackMove = snapshots[i + 1];
    if (!whiteMove?.san) continue;

    pairs.push({
      moveNumber: (i + 1) / 2,
      white: {
        san: whiteMove.san,
        plyIndex: i,
        classification: whiteMove.classification,
        reason: whiteMove.classificationReason,
      },
      black: blackMove?.san
        ? {
            san: blackMove.san,
            plyIndex: i + 1,
            classification: blackMove.classification,
            reason: blackMove.classificationReason,
          }
        : undefined,
    });
  }

  const branchPly = variation ? variation.baseIndex + 1 : null;

  const variationBlock = variation ? (
    <div className="lm-variation">
      {variation.snapshots.slice(1).map((snap, idx) => {
        const k = idx + 1;
        const ply = variation.baseIndex + k;
        const isWhite = ply % 2 === 1;
        const moveNumber = Math.ceil(ply / 2);
        const active = variation.viewIndex === k;
        const showNumber = isWhite || idx === 0;

        return (
          <span key={`${ply}-${snap.fen}`} className="lm-var-item">
            {showNumber && (
              <span className="lm-var-num">
                {moveNumber}
                {isWhite ? '.' : '…'}
              </span>
            )}
            <button
              ref={active ? activeMoveRef : null}
              type="button"
              onClick={() => onSelectVariationPly(k)}
              title={showBadges && snap.classificationReason ? snap.classificationReason : undefined}
              aria-current={active ? 'step' : undefined}
              className={`lm-var-move ${active ? 'active' : ''}`}
            >
              <span>{snap.san ? formatSan(snap.san, figurineNotation) : ''}</span>
              {showBadges && snap.classification && <MoveBadge classification={snap.classification} />}
            </button>
          </span>
        );
      })}
    </div>
  ) : null;

  return (
    <section className="lm-panel lm-move-panel" aria-label={t('Move history')}>
      <div className="lm-panel-header">
        <span>{t('Moves')}</span>

        <div className="lm-panel-header-actions">
          {variation ? (
            <button type="button" onClick={onResumeMainline} className="lm-link-btn">
              {t('Resume mainline')}
            </button>
          ) : showLiveButton && isViewingHistory ? (
            <button type="button" onClick={() => onSelectPly(totalMoves)} className="lm-link-btn">
              {t('Back to live')}
            </button>
          ) : null}

          <div className="lm-menu-wrap" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="lm-icon-btn"
              aria-label={t('Moves menu')}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div className="lm-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  disabled={snapshots.length < 2}
                  onClick={() => {
                    setMenuOpen(false);
                    onExportPgn();
                  }}
                  className="lm-menu-item"
                >
                  <Download className="h-4 w-4" />
                  <span>{t('Export PGN')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div ref={listRef} className="lm-move-list">
        {pairs.length === 0 ? (
          <div className="lm-empty">{t('No moves yet')}</div>
        ) : (
          <>
            {pairs.map((pair) => {
              const whiteActive = activeMainPly === pair.white.plyIndex;
              const blackActive = pair.black ? activeMainPly === pair.black.plyIndex : false;
              const showVariationHere =
                branchPly !== null &&
                (pair.white.plyIndex === branchPly || pair.black?.plyIndex === branchPly);

              return (
                <Fragment key={pair.moveNumber}>
                  <div className="lm-move-row">
                    <span className="lm-move-num">{pair.moveNumber}.</span>

                    <button
                      ref={whiteActive ? activeMoveRef : null}
                      type="button"
                      onClick={() => onSelectPly(pair.white.plyIndex)}
                      title={showBadges && pair.white.reason ? pair.white.reason : undefined}
                      aria-current={whiteActive ? 'step' : undefined}
                      className={`lm-move ${whiteActive ? 'active' : ''}`}
                    >
                      <span className="lm-move-san">
                        {formatSan(pair.white.san, figurineNotation)}
                      </span>
                      {showBadges && pair.white.classification && (
                        <MoveBadge classification={pair.white.classification} />
                      )}
                    </button>

                    {pair.black ? (
                      <button
                        ref={blackActive ? activeMoveRef : null}
                        type="button"
                        onClick={() => onSelectPly(pair.black!.plyIndex)}
                        title={showBadges && pair.black.reason ? pair.black.reason : undefined}
                        aria-current={blackActive ? 'step' : undefined}
                        className={`lm-move ${blackActive ? 'active' : ''}`}
                      >
                        <span className="lm-move-san">
                          {formatSan(pair.black.san, figurineNotation)}
                        </span>
                        {showBadges && pair.black.classification && (
                          <MoveBadge classification={pair.black.classification} />
                        )}
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>

                  {showVariationHere && variationBlock}
                </Fragment>
              );
            })}

            {branchPly !== null && branchPly > totalMoves && variationBlock}
          </>
        )}
      </div>

      <div className="lm-move-footer">
        <div className="lm-move-nav">
          <button
            type="button"
            onClick={() => onSelectPly(0)}
            disabled={!variation && mainViewIndex === 0}
            title={t('Start position')}
            className="lm-icon-btn"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onStepBack}
            disabled={!canStepBack}
            title={t('Previous move (← or A)')}
            className="lm-icon-btn"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onStepForward}
            disabled={!canStepForward}
            title={t('Next move (→ or D)')}
            className="lm-icon-btn"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onSelectPly(totalMoves)}
            disabled={!variation && mainViewIndex >= totalMoves}
            title={t('Latest move')}
            className="lm-icon-btn"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>

        <span className="lm-kbd">← / →</span>
      </div>
    </section>
  );
}
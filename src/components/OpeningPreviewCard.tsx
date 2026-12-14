import { memo, useMemo } from 'react';
import { Chess } from 'chess.js';
import type { BoardTheme, PieceSetId } from '../types/chess';
import type { OpeningCourseMeta } from '../types/openings';
import { useI18n } from '../i18n/locales';

interface OpeningPreviewCardProps {
  course: OpeningCourseMeta;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
  completedCount: number;
  dueCount: number;
  showSideBadge?: boolean;
  onClick: () => void;
}

const FILES = 'abcdefgh';

export const OpeningPreviewCard = memo(function OpeningPreviewCard({
  course,
  boardTheme,
  pieceSetId,
  completedCount,
  dueCount,
  showSideBadge = false,
  onClick,
}: OpeningPreviewCardProps) {
  const { t } = useI18n();
  const board = useMemo(() => {
    try {
      return new Chess(course.previewFen).board();
    } catch {
      return new Chess().board();
    }
  }, [course.previewFen]);

  const isFlipped = course.side === 'b';
  const lastMoveColor = boardTheme.lastMove ?? 'rgba(155, 199, 0, 0.45)';

  return (
    <button type="button" onClick={onClick} className="lm-panel lm-opening-card">

      <div className="lm-opening-card-head">
        <div className="lm-opening-card-title">{t(course.title)}</div>
      </div>

      <div className="lm-opening-mini-board" aria-hidden="true">
        {Array.from({ length: 64 }, (_, idx) => {
          const viewRow = Math.floor(idx / 8);
          const viewCol = idx % 8;
          const r = isFlipped ? 7 - viewRow : viewRow;
          const c = isFlipped ? 7 - viewCol : viewCol;
          const isLight = (r + c) % 2 === 0;
          const sqName = `${FILES[c]}${8 - r}`;
          const isHighlighted =
            course.previewLastMove?.from === sqName || course.previewLastMove?.to === sqName;
          const piece = board[r][c];
          const pieceCode = piece ? `${piece.color}${piece.type.toUpperCase()}` : null;

          return (
            <div
              key={sqName}
              className="lm-opening-mini-sq"
              style={{ backgroundColor: isLight ? boardTheme.light : boardTheme.dark }}
            >
              {isHighlighted && (
                <span className="lm-opening-mini-hl" style={{ backgroundColor: lastMoveColor }} />
              )}
              {pieceCode && (
                <img
                  src={`/pieces/${pieceSetId}/${pieceCode}.svg`}
                  alt=""
                  draggable={false}
                  loading="lazy"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="lm-opening-card-foot">
        <div className="flex items-center gap-1.5">
          <span className="lm-rating">{course.eco}</span>
          {showSideBadge && (
            <span className="lm-learn-focus-pill">
              {course.side === 'w' ? t('White') : t('Black')}
            </span>
          )}
        </div>
        <span className="lm-opening-card-prog">
          {dueCount > 0
            ? t('{count} due', { count: dueCount })
            : t('{done}/{total} lines', { done: completedCount, total: course.linesCount })}
        </span>
      </div>
    </button>
  );
});
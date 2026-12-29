import { useEffect, useState } from 'react';
import { Loader2, Scale } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import { formatSan } from '../utils/notation';
import {
  fetchTablebaseData,
  invertTablebaseCategory,
  type TablebaseCategory,
  type TablebaseResult,
} from '../utils/tablebaseApi';

interface TablebasePanelProps {
  fen: string;
  pieceCount: number;
  figurineNotation?: boolean;
  onPlayMove: (uci: string) => void;
}

function categoryLabel(cat: TablebaseCategory): string {
  switch (cat) {
    case 'win':
    case 'maybe-win':
      return 'Win';
    case 'cursed-win':
      return 'Cursed win';
    case 'draw':
      return 'Draw';
    case 'blessed-loss':
      return 'Blessed loss';
    case 'loss':
    case 'maybe-loss':
      return 'Loss';
    default:
      return 'Unknown';
  }
}

function categoryTone(cat: TablebaseCategory): 'win' | 'draw' | 'loss' {
  if (cat === 'win' || cat === 'maybe-win' || cat === 'cursed-win') return 'win';
  if (cat === 'loss' || cat === 'maybe-loss' || cat === 'blessed-loss') return 'loss';
  return 'draw';
}

export function TablebasePanel({
  fen,
  pieceCount,
  figurineNotation = false,
  onPlayMove,
}: TablebasePanelProps) {
  const { t } = useI18n();
  const [data, setData] = useState<TablebaseResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const eligible = pieceCount <= 7;

  useEffect(() => {
    if (!eligible) {
      setData(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    void fetchTablebaseData(fen, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setData(res);
      setIsLoading(false);
    });

    return () => controller.abort();
  }, [eligible, fen]);

  if (!eligible) {
    return (
      <div className="lm-empty flex-col gap-2 px-4 py-8 text-center">
        <Scale className="h-5 w-5 text-[var(--text-faint)]" />
        <span className="text-xs">
          {t('Syzygy tablebase is available for positions with 7 or fewer pieces ({count} on board).', {
            count: pieceCount,
          })}
        </span>
      </div>
    );
  }

  if (isLoading && !data) {
    return (
      <div className="lm-empty gap-2 py-8">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="text-xs">{t('Querying Syzygy tablebase…')}</span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="lm-empty px-4 py-8 text-center text-xs">
        {t('Tablebase lookup unavailable for this position.')}
      </div>
    );
  }

  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const sideName = turn === 'w' ? t('White') : t('Black');
  const oppName = turn === 'w' ? t('Black') : t('White');

  let summaryText = t('Tablebase draw');
  if (data.checkmate) {
    summaryText = t('Checkmate · {winner} wins', { winner: oppName });
  } else if (data.stalemate) {
    summaryText = t('Stalemate · Draw');
  } else if (data.insufficientMaterial) {
    summaryText = t('Insufficient material · Draw');
  } else if (data.category === 'win' || data.category === 'maybe-win') {
    summaryText = t('{side} is winning', { side: sideName });
  } else if (data.category === 'cursed-win') {
    summaryText = t('{side} has a cursed win (50-move draw)', { side: sideName });
  } else if (data.category === 'loss' || data.category === 'maybe-loss') {
    summaryText = t('{side} is winning', { side: oppName });
  } else if (data.category === 'blessed-loss') {
    summaryText = t('{side} holds a blessed loss (50-move draw)', { side: sideName });
  }

  const tone = data.checkmate ? 'loss' : categoryTone(data.category);

  return (
    <div className="lm-tb">
      <div className={`lm-tb-banner lm-tb-banner--${tone}`}>
        <span className="lm-tb-verdict">{summaryText}</span>
        {data.dtm !== null ? (
          <span className="lm-tb-metric lm-mono">DTM {Math.abs(data.dtm)}</span>
        ) : data.dtz !== null && data.dtz !== 0 ? (
          <span className="lm-tb-metric lm-mono">DTZ {Math.abs(data.dtz)}</span>
        ) : null}
      </div>

      {data.moves.length > 0 && (
        <div className="lm-tb-list">
          {data.moves.map((mv) => {
            const playerCat = mv.checkmate
              ? 'win'
              : mv.stalemate
                ? 'draw'
                : invertTablebaseCategory(mv.category);
            const mvTone = categoryTone(playerCat);
            const distText = mv.checkmate
              ? t('Mate')
              : mv.stalemate
                ? t('Stalemate')
                : mv.dtm !== null
                  ? `DTM ${Math.abs(mv.dtm)}`
                  : mv.dtz !== null && mv.dtz !== 0
                    ? `DTZ ${Math.abs(mv.dtz)}`
                    : mv.zeroing
                      ? t('Zeroing')
                      : '—';

            return (
              <button
                key={mv.uci}
                type="button"
                onClick={() => onPlayMove(mv.uci)}
                className="lm-tb-row"
              >
                <span className="lm-tb-san">{formatSan(mv.san, figurineNotation)}</span>
                <span className={`lm-tb-badge lm-tb-badge--${mvTone}`}>
                  {t(categoryLabel(playerCat))}
                </span>
                <span className="lm-tb-dist lm-mono">{distText}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
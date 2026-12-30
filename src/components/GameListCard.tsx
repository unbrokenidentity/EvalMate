import { memo, useMemo } from 'react';
import { Chess } from 'chess.js';
import { Clock } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { BoardTheme, PieceSetId } from '../types/chess';
import type { ChessPlatform } from '../types/profile';
import { getGameFinalFen } from '../utils/gameFen';
import { cleanUrlName } from '../utils/profileFormat';
import { PlatformBadge } from './profile/PlatformBadge';

export interface GameListCardData {
  uid: string;
  pgnOrMoves: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  playerSide: 'w' | 'b' | null;
  outcome: 'win' | 'loss' | 'draw' | null;
  opening?: string;
  eco?: string;
  metaText: string;
  dateText?: string;
  platform?: ChessPlatform;
  accuracy?: { white?: number; black?: number };
  finalFen?: string;
}

interface GameListCardProps {
  game: GameListCardData;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onClick: () => void;
}

export const MiniBoardThumbnail = memo(function MiniBoardThumbnail({
  fen,
  flipped,
  boardTheme,
  pieceSetId,
}: {
  fen: string;
  flipped: boolean;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
}) {
  const board = useMemo(() => {
    try {
      return new Chess(fen).board();
    } catch {
      return new Chess().board();
    }
  }, [fen]);

  return (
    <div className="lm-gcard-board" aria-hidden="true">
      {Array.from({ length: 64 }, (_, idx) => {
        const viewRow = Math.floor(idx / 8);
        const viewCol = idx % 8;
        const r = flipped ? 7 - viewRow : viewRow;
        const c = flipped ? 7 - viewCol : viewCol;
        const isLight = (r + c) % 2 === 0;
        const piece = board[r][c];
        const code = piece ? `${piece.color}${piece.type.toUpperCase()}` : null;

        return (
          <div
            key={`${viewRow}-${viewCol}`}
            className="lm-gcard-sq"
            style={{ backgroundColor: isLight ? boardTheme.light : boardTheme.dark }}
          >
            {code && (
              <img
                src={`/pieces/${pieceSetId}/${code}.svg`}
                alt=""
                draggable={false}
                loading="lazy"
              />
            )}
          </div>
        );
      })}
    </div>
  );
});

function formatAcc(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1);
}

export const GameListCard = memo(function GameListCard({
  game,
  boardTheme,
  pieceSetId,
  selectable = false,
  selected = false,
  onToggleSelect,
  onClick,
}: GameListCardProps) {
  const { t } = useI18n();

  const finalFen = useMemo(
    () => game.finalFen || getGameFinalFen(game.uid, game.pgnOrMoves),
    [game.finalFen, game.pgnOrMoves, game.uid]
  );

  const outcomeCode =
    game.outcome === 'win'
      ? t('W')
      : game.outcome === 'loss'
        ? t('L')
        : game.outcome === 'draw'
          ? t('D')
          : game.result === '1/2-1/2'
            ? '½'
            : game.result;

  const outcomeClass =
    game.outcome === 'win'
      ? 'lm-gcard-badge--win'
      : game.outcome === 'loss'
        ? 'lm-gcard-badge--loss'
        : 'lm-gcard-badge--draw';

  const rawEco = game.eco?.trim();
  const safeEco = rawEco && !rawEco.startsWith('http') ? rawEco : '';
  const safeOpening =
    cleanUrlName(game.opening) || (rawEco?.startsWith('http') ? cleanUrlName(rawEco) : '');
  const openingLine = safeOpening
    ? safeEco
      ? `${safeEco} · ${safeOpening}`
      : safeOpening
    : safeEco;

  const hasAcc =
    game.accuracy !== undefined &&
    (typeof game.accuracy.white === 'number' || typeof game.accuracy.black === 'number');

  return (
    <li className="lm-gcard-item">
      {selectable && (
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          aria-label={t('Select game')}
          className="lm-gcard-check"
        />
      )}

      <button type="button" onClick={onClick} className="lm-gcard">
        <MiniBoardThumbnail
          fen={finalFen}
          flipped={game.playerSide === 'b'}
          boardTheme={boardTheme}
          pieceSetId={pieceSetId}
        />

        <div className="lm-gcard-main">
          <div className="lm-gcard-players">
            <div className="lm-gcard-player">
              <span className="lm-archive-dot lm-archive-dot--w" aria-hidden="true" />
              <span className={`lm-gcard-name ${game.playerSide === 'w' ? 'is-self' : ''}`}>
                {game.white}
              </span>
              {game.whiteElo && <span className="lm-gcard-elo">({game.whiteElo})</span>}
            </div>

            <div className="lm-gcard-player">
              <span className="lm-archive-dot lm-archive-dot--b" aria-hidden="true" />
              <span className={`lm-gcard-name ${game.playerSide === 'b' ? 'is-self' : ''}`}>
                {game.black}
              </span>
              {game.blackElo && <span className="lm-gcard-elo">({game.blackElo})</span>}
            </div>
          </div>

          {openingLine && <div className="lm-gcard-opening">{openingLine}</div>}

          <div className="lm-gcard-meta">
            {game.platform && <PlatformBadge platform={game.platform} iconOnly />}
            <span className="lm-gcard-meta-text">
              <Clock className="h-3 w-3 shrink-0 opacity-70" />
              <span>{game.metaText}</span>
            </span>
          </div>
        </div>

        <div className="lm-gcard-right">
          <span className={`lm-gcard-badge ${outcomeClass}`}>{outcomeCode}</span>

          {hasAcc && (
            <div className="lm-gcard-acc-col">
              <span className="lm-gcard-acc-row">
                <span className="lm-archive-dot lm-archive-dot--w" aria-hidden="true" />
                <span className="lm-mono">{formatAcc(game.accuracy?.white)}</span>
              </span>
              <span className="lm-gcard-acc-row">
                <span className="lm-archive-dot lm-archive-dot--b" aria-hidden="true" />
                <span className="lm-mono">{formatAcc(game.accuracy?.black)}</span>
              </span>
            </div>
          )}

          {game.dateText && <span className="lm-gcard-date">{game.dateText}</span>}
        </div>
      </button>
    </li>
  );
});

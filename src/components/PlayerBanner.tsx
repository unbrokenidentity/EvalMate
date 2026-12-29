import { createElement } from 'react';
import { User } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { BotPreset } from '../types/chess';
import { BotIcon } from './BotIcon';
import { PlayerClock } from './PlayerClock';

interface PlayerBannerProps {
  side: 'w' | 'b';
  isBot: boolean;
  bot?: BotPreset;
  fen: string;
  isTurn: boolean;
  isThinking: boolean;
  isGameOver: boolean;
  compact?: boolean;
  showSideDot?: boolean;
  playerName?: string;
  playerElo?: string;
  showClock?: boolean;
  clockMs?: number;
  clockActive?: boolean;
  clockFlagged?: boolean;
}

type PieceName = 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
type PieceKey = 'q' | 'r' | 'b' | 'n' | 'p';

interface CapturedGroup {
  name: PieceName;
  count: number;
}

interface MaterialImbalance {
  groups: CapturedGroup[];
  advantage: number;
}

const PIECE_ORDER: Array<{ key: PieceKey; name: PieceName; value: number }> = [
  { key: 'q', name: 'queen', value: 9 },
  { key: 'r', name: 'rook', value: 5 },
  { key: 'b', name: 'bishop', value: 3 },
  { key: 'n', name: 'knight', value: 3 },
  { key: 'p', name: 'pawn', value: 1 },
];

function getMaterialImbalance(fen: string, side: 'w' | 'b'): MaterialImbalance {
  const placement = fen.split(' ')[0] ?? '';
  const counts: Record<'w' | 'b', Record<PieceKey, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };

  for (const ch of placement) {
    const lower = ch.toLowerCase() as PieceKey;
    if (!(lower in counts.w)) continue;
    const color = ch === ch.toUpperCase() ? 'w' : 'b';
    counts[color][lower] += 1;
  }

  const own = counts[side];
  const opp = counts[side === 'w' ? 'b' : 'w'];

  const groups: CapturedGroup[] = [];
  let ownPoints = 0;
  let oppPoints = 0;

  for (const item of PIECE_ORDER) {
    ownPoints += own[item.key] * item.value;
    oppPoints += opp[item.key] * item.value;

    const extra = own[item.key] - opp[item.key];
    if (extra > 0) {
      groups.push({ name: item.name, count: extra });
    }
  }

  return {
    groups,
    advantage: Math.max(0, ownPoints - oppPoints),
  };
}

function CapturedPiece({ name, color }: { name: PieceName; color: 'w' | 'b' }) {
  return (
    <span className="cg-wrap lm-cap">
      {createElement('piece', { className: `${name} ${color === 'w' ? 'white' : 'black'}` })}
    </span>
  );
}

export function PlayerBanner({
  side,
  isBot,
  bot,
  fen,
  isTurn,
  isThinking,
  isGameOver,
  compact = false,
  showSideDot = false,
  playerName,
  playerElo,
  showClock = false,
  clockMs,
  clockActive = false,
  clockFlagged = false,
}: PlayerBannerProps) {
  const { t } = useI18n();
  const name = playerName ?? (isBot ? (bot?.name ?? t('Bot')) : t('You'));
  const sideLabel = side === 'w' ? t('White') : t('Black');
  const subtitle = isBot
    ? `${t(bot?.styleLabel ?? 'Engine')} · ${t(bot?.title ?? 'BOT')}`
    : playerElo
      ? `${sideLabel} · ${playerElo}`
      : sideLabel;
  const capturedColor: 'w' | 'b' = side === 'w' ? 'b' : 'w';
  const { groups, advantage } = getMaterialImbalance(fen, side);
  const active = isTurn && !isGameOver;
  const showActiveHighlight = active && isBot;

  return (
    <div
      className={`lm-player ${compact ? 'lm-player--compact' : ''} ${
        showActiveHighlight ? 'lm-player--active' : ''
      }`}
    >
      <div className="lm-player-left">
        {!compact && (
          <div className="lm-player-avatar">
            {isBot && bot ? (
              <BotIcon botId={bot.id} className="h-full w-full" />
            ) : (
              <User className="h-4 w-4 text-[var(--text-muted)]" />
            )}
          </div>
        )}

        <div className="lm-player-info">
          <div className="lm-player-name-row">
            {showSideDot && (
              <span
                className={`lm-archive-dot lm-archive-dot--${side}`}
                aria-hidden="true"
              />
            )}
            <span className="lm-player-name">{name}</span>
            {isBot && bot && <span className="lm-rating">{bot.eloLabel}</span>}
            {!isBot && playerElo && <span className="lm-rating">{playerElo}</span>}
          </div>
          {!compact && <div className="lm-player-sub">{subtitle}</div>}
        </div>
      </div>

      <div className="lm-player-right">
        {(groups.length > 0 || advantage > 0) && (
          <span className="lm-captured" aria-label={t('Material advantage')}>
            {groups.map((group) => (
              <span key={group.name} className="lm-captured-group">
                {Array.from({ length: group.count }, (_, i) => (
                  <CapturedPiece key={i} name={group.name} color={capturedColor} />
                ))}
              </span>
            ))}
            {advantage > 0 && <span className="lm-mat-adv">+{advantage}</span>}
          </span>
        )}

        {showClock && clockMs !== undefined ? (
          <PlayerClock
            ms={clockMs}
            active={Boolean(clockActive)}
            flagged={Boolean(clockFlagged)}
            label={`${name} clock`}
          />
        ) : (
          <>
            {isThinking ? (
              <span className="lm-player-status">
                <span className="lm-dot lm-dot--muted" />
                {t('thinking…')}
              </span>
            ) : !showClock && active ? (
              <span className="lm-player-status">
                <span className="lm-dot" />
                {t('to move')}
              </span>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
import { User } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { BotPreset } from '../types/chess';
import type { LinkedAccount } from '../types/profile';
import { BotIcon } from './BotIcon';
import { PlayerClock } from './PlayerClock';
import { ProfileAvatar } from './profile/PlatformBadge';

interface PlayerBannerProps {
  side: 'w' | 'b';
  isBot: boolean;
  bot?: BotPreset;
  profileAccount?: LinkedAccount | null;
  fen: string;
  isTurn: boolean;
  isThinking: boolean;
  isGameOver: boolean;
  compact?: boolean;
  flipped?: boolean;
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

const CAPTURED_PATHS: Record<PieceName, string> = {
  pawn: 'M12 4.5a3 3 0 0 0-3 3c0 1.1.6 2.05 1.5 2.57-.8 1.4-1.5 3.1-1.9 4.93H7.5a1 1 0 0 0-.9 1.45L7.6 18.5h8.8l1-2.05a1 1 0 0 0-.9-1.45h-1.1c-.4-1.83-1.1-3.53-1.9-4.93A2.99 2.99 0 0 0 15 7.5a3 3 0 0 0-3-3Zm-5 15a1 1 0 0 0 0 2h10a1 1 0 1 0 0-2H7Z',
  knight: 'M16.5 4.5c-1.8 0-3.4.9-4.6 2.1L9.6 5.4l-.8 2.4c-1.7 1.1-3 3-3.3 5.2l2.4.7 1.9-1.2.4 1.3c-1.8 1.2-3 3-3.3 5.2h11.6c-.2-3.4-.6-6.9-1.9-9.8-.5-1.2.4-2.5.4-3.7 0-.6-.2-1-.5-1Z',
  bishop: 'M12 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 4c-2.6 1.5-4.2 4.1-4.2 6.8 0 1.6.7 3 1.8 4h4.8c1.1-1 1.8-2.4 1.8-4 0-2.7-1.6-5.3-4.2-6.8Zm-5 12a1 1 0 0 0 0 2h10a1 1 0 1 0 0-2H7Z',
  rook: 'M6 4v4l2 1.5V16l-1.5 2v2h11v-2L16 16V9.5L18 8V4h-2.5v2h-2V4h-3v2h-2V4H6Z',
  queen: 'M4 7l3 8h10l3-8-4.5 3.5L12 5l-3.5 5.5L4 7Zm2.5 10a1 1 0 0 0 0 2h11a1 1 0 1 0 0-2h-11Z',
};

function CapturedPiece({ name }: { name: PieceName }) {
  return (
    <svg viewBox="0 0 24 24" className="lm-cap-svg" aria-hidden="true">
      <path d={CAPTURED_PATHS[name]} />
    </svg>
  );
}

export function PlayerBanner({
  side,
  isBot,
  bot,
  profileAccount = null,
  fen,
  isTurn,
  isThinking,
  isGameOver,
  compact = false,
  flipped = false,
  showSideDot = false,
  playerName,
  playerElo,
  showClock = false,
  clockMs,
  clockActive = false,
  clockFlagged = false,
}: PlayerBannerProps) {
  const { t } = useI18n();
  const name =
    playerName ??
    (isBot ? (bot?.name ?? t('Bot')) : (profileAccount?.username ?? t('You')));
  const sideLabel = side === 'w' ? t('White') : t('Black');
  const subtitle = isBot
    ? `${t(bot?.styleLabel ?? 'Engine')} · ${t(bot?.title ?? 'BOT')}`
    : playerElo
      ? `${sideLabel} · ${playerElo}`
      : sideLabel;
  const { groups, advantage } = getMaterialImbalance(fen, side);
  const active = isTurn && !isGameOver;

  return (
    <div
      className={`lm-player ${compact ? 'lm-player--compact' : ''} ${
        active ? 'lm-player--active' : ''
      } ${flipped ? 'lm-player--flipped' : ''}`.trim()}
    >
      <div className="lm-player-left">
        <div className={`lm-player-avatar ${compact ? 'lm-player-avatar--compact' : ''}`}>
          {isBot && bot ? (
            <BotIcon botId={bot.id} avatarUrl={bot.avatarUrl} className="h-full w-full" />
          ) : profileAccount ? (
            <ProfileAvatar
              platform={profileAccount.platform}
              name={profileAccount.displayName}
              username={profileAccount.username}
              avatarUrl={profileAccount.avatarUrl}
              size="sm"
            />
          ) : (
            <User
              className={
                compact
                  ? 'h-3.5 w-3.5 text-[var(--text-muted)]'
                  : 'h-4 w-4 text-[var(--text-muted)]'
              }
            />
          )}
        </div>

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
                  <CapturedPiece key={i} name={group.name} />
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
            label={t('{name} clock', { name })}
          />
        ) : (
          <>
            {isThinking ? (
              <span className="lm-player-status">
                <span className="lm-dot lm-dot--muted" />
                {t('thinking…')}
              </span>
            ) : !showClock && active ? (
              <span className="lm-player-status lm-player-status--turn">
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
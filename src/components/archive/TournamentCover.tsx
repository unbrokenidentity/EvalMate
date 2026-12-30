import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { ArchivePlayerMeta, ArchiveTournamentMeta } from '../../types/archive';
import { getTournamentCoverUrl } from '../../utils/archiveDb';

interface TournamentCoverProps {
  tournament: ArchiveTournamentMeta;
  playersById: Map<string, ArchivePlayerMeta>;
  variant?: 'card' | 'hero';
  className?: string;
}

const POSTER_THEMES: Array<[string, string]> = [
  ['#16222a', '#2c5364'],
  ['#1f1c2c', '#4b3f72'],
  ['#1a2a1d', '#2f5d3a'],
  ['#2c1e1e', '#63322c'],
  ['#1b2336', '#324a72'],
  ['#262118', '#5c4928'],
];

function pickPosterGradient(id: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return POSTER_THEMES[hash % POSTER_THEMES.length];
}

export function TournamentCover({
  tournament,
  playersById,
  variant = 'card',
  className = '',
}: TournamentCoverProps) {
  const { t } = useI18n();
  const coverUrl = getTournamentCoverUrl(tournament.cover);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(coverUrl) && failedUrl !== coverUrl;

  if (showImage && coverUrl) {
    return (
      <div className={`lm-tour-cover lm-tour-cover--${variant} ${className}`.trim()}>
        <img
          src={coverUrl}
          alt={tournament.name}
          loading={variant === 'hero' ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailedUrl(coverUrl)}
        />
      </div>
    );
  }

  const [bgStart, bgEnd] = pickPosterGradient(tournament.id);
  const avatarPlayers = tournament.players
    .map((tp) => playersById.get(tp.id))
    .filter((p): p is ArchivePlayerMeta => Boolean(p && p.hasAvatar))
    .slice(0, 3);

  return (
    <div
      className={`lm-tour-cover lm-tour-poster lm-tour-cover--${variant} ${className}`.trim()}
      style={{
        background: `linear-gradient(135deg, ${bgStart} 0%, ${bgEnd} 100%)`,
      }}
    >
      <div className="lm-tour-poster-pattern" aria-hidden="true" />
      <div className="lm-tour-poster-top">
        <span className="lm-tour-poster-badge">
          <Trophy className="h-3 w-3" />
          <span>{tournament.year ?? t('Archive')}</span>
        </span>
        {tournament.tc && <span className="lm-tour-poster-tc">{tournament.tc}</span>}
      </div>

      <div className="lm-tour-poster-bottom">
        <div className="lm-tour-poster-title">{tournament.name}</div>
        {avatarPlayers.length > 0 && (
          <div className="lm-tour-poster-avatars" aria-hidden="true">
            {avatarPlayers.map((p) => (
              <img
                key={p.id}
                src={`/archive/avatars/${encodeURIComponent(p.id)}.webp`}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
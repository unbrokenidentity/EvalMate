import { useMemo, useState } from 'react';
import {
  ChevronRight,
  Crown,
  Download,
  Loader2,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { ArchiveCacheStatus, ArchiveEra, ArchivePlayerMeta } from '../../types/archive';

type EraFilter = 'all' | ArchiveEra | 'offline';
type SortMode = 'popular' | 'games' | 'alpha';

interface ArchivePlayersLobbyProps {
  players: ArchivePlayerMeta[];
  isLoading: boolean;
  error: string | null;
  cacheStatus: ArchiveCacheStatus;
  downloadingPlayerId: string | null;
  onSelectPlayer: (playerId: string) => void;
  onDownloadOffline: (player: ArchivePlayerMeta) => void;
  onRemoveOffline: (playerId: string) => void;
  onRetry: () => void;
}

const FILTER_TABS: Array<{ id: EraFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'champion', label: 'World Champions' },
  { id: 'classic', label: 'Classics' },
  { id: 'modern', label: 'Modern GM' },
  { id: 'women', label: 'Women' },
  { id: 'offline', label: 'Offline' },
];

export function ArchivePlayerAvatar({
  player,
  className = '',
}: {
  player: ArchivePlayerMeta;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!player.hasAvatar || failed) {
    return (
      <div
        className={`lm-learn-icon ${
          player.isChampion ? 'lm-learn-icon--done' : ''
        } ${className}`.trim()}
      >
        {player.isChampion ? <Crown className="h-5 w-5" /> : <User className="h-5 w-5" />}
      </div>
    );
  }

  return (
    <img
      src={`/archive/avatars/${encodeURIComponent(player.id)}.webp`}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`lm-archive-avatar ${className}`.trim()}
    />
  );
}

export function ArchivePlayersLobby({
  players,
  isLoading,
  error,
  cacheStatus,
  downloadingPlayerId,
  onSelectPlayer,
  onDownloadOffline,
  onRemoveOffline,
  onRetry,
}: ArchivePlayersLobbyProps) {
  const { lang, t } = useI18n();
  const [filter, setFilter] = useState<EraFilter>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('popular');

  const totalGames = useMemo(
    () => players.reduce((acc, p) => acc + p.gamesCount, 0),
    [players]
  );

  const offlineCount = useMemo(
    () =>
      players.filter(
        (p) => p.bundled || cacheStatus.pinnedIds.has(p.id)
      ).length,
    [cacheStatus.pinnedIds, players]
  );

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = players.filter((p) => {
      if (filter === 'offline') {
        if (!p.bundled && !cacheStatus.pinnedIds.has(p.id)) return false;
      } else if (filter === 'champion') {
        if (!p.isChampion) return false;
      } else if (filter !== 'all') {
        if (p.era !== filter) return false;
      }

      if (!q) return true;

      return (
        p.name.en.toLowerCase().includes(q) ||
        p.name.ru.toLowerCase().includes(q) ||
        p.name.es.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.aliases.some((alias) => alias.toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    if (sortBy === 'alpha') {
      sorted.sort((a, b) => a.name[lang].localeCompare(b.name[lang]));
    } else if (sortBy === 'games') {
      sorted.sort((a, b) => b.gamesCount - a.gamesCount);
    } else {
      sorted.sort((a, b) => {
        if (a.bundled !== b.bundled) return a.bundled ? -1 : 1;
        if (a.isChampion !== b.isChampion) return a.isChampion ? -1 : 1;
        return b.gamesCount - a.gamesCount;
      });
    }
    return sorted;
  }, [cacheStatus.pinnedIds, filter, lang, players, search, sortBy]);

  return (
    <div className="lm-learn lm-studio-lobby">
      <section className="lm-panel">
        <div className="lm-panel-header">
          <span>{t('Games Archive')}</span>
          <span className="lm-rating normal-case tracking-normal">
            {t('{players} players · {games} games', {
              players: players.length,
              games: totalGames.toLocaleString(),
            })}
          </span>
        </div>

        <div className="lm-lobby-top">
          <div className="min-w-0 flex-1">
            <h1 className="lm-lobby-title">{t('Master Games Archive')}</h1>
            <p className="lm-lobby-sub">
              {t('Browse complete game collections of world champions and legendary grandmasters. Filter by opponent, opening, or analyze any game with Stockfish 19.')}
            </p>
          </div>
        </div>
      </section>

      <section className="lm-panel">
        <div className="lm-panel-header !px-2 lm-studio-catalog-head">
          <div className="lm-tabs lm-tabs--flat lm-studio-cat-tabs">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`lm-tab ${active ? 'active' : ''}`}
                >
                  <span>
                    {tab.id === 'offline'
                      ? t('Offline ({count})', { count: offlineCount })
                      : t(tab.label)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lm-studio-catalog-filters">
            <div className="lm-studio-search-wrap">
              <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Search player name...')}
                className="lm-studio-search-input"
                aria-label={t('Search players')}
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="lm-select !mt-0 !h-8 !w-auto"
              aria-label={t('Sort players')}
            >
              <option value="popular">{t('Legends')}</option>
              <option value="games">{t('Most games')}</option>
              <option value="alpha">{t('A–Z')}</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="lm-empty gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t('Loading players…')}</span>
          </div>
        ) : error ? (
          <div className="lm-empty flex-col gap-3 py-8">
            <span>{error}</span>
            <button type="button" onClick={onRetry} className="lm-btn lm-btn-sm lm-btn-primary">
              {t('Retry')}
            </button>
          </div>
        ) : filteredPlayers.length === 0 ? (
          <div className="lm-empty py-8">{t('No players found.')}</div>
        ) : (
          <ul className="lm-bot-list">
            {filteredPlayers.map((player) => {
              const isPinned = cacheStatus.pinnedIds.has(player.id);
              const isCached = !player.bundled && !isPinned && cacheStatus.cachedIds.has(player.id);
              const isDownloading = downloadingPlayerId === player.id;
              const yearsLabel =
                player.yearFrom && player.yearTo
                  ? player.yearFrom === player.yearTo
                    ? String(player.yearFrom)
                    : `${player.yearFrom}–${player.yearTo}`
                  : null;
              const sizeLabel =
                player.tsvBytes >= 1024 * 1024
                  ? `${(player.tsvBytes / (1024 * 1024)).toFixed(1)} MB`
                  : `${Math.max(1, Math.round(player.tsvBytes / 1024))} KB`;

              return (
                <li key={player.id} className="lm-bot-row">
                  <ArchivePlayerAvatar key={player.id} player={player} />

                  <button
                    type="button"
                    onClick={() => onSelectPlayer(player.id)}
                    className="lm-archive-row-trigger"
                  >
                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{player.name[lang]}</span>
                        <span className="lm-rating">
                          {t('{count} games', { count: player.gamesCount })}
                        </span>
                        {player.bundled ? (
                          <span className="lm-learn-done-pill">{t('Built-in')}</span>
                        ) : isPinned ? (
                          <span className="lm-learn-done-pill">{t('Offline')}</span>
                        ) : isCached ? (
                          <span className="lm-learn-done-pill">{t('Cached')}</span>
                        ) : null}
                      </div>
                      <div className="lm-bot-desc">
                        {yearsLabel ? `${yearsLabel} · ` : ''}
                        +{player.stats.w} ={player.stats.d} -{player.stats.l}
                        {!player.bundled ? ` · ${sizeLabel}` : ''}
                      </div>
                    </div>
                  </button>

                  <div className="lm-bot-meta">
                    {!player.bundled && (
                      isPinned ? (
                        <button
                          type="button"
                          onClick={() => onRemoveOffline(player.id)}
                          className="lm-icon-btn lm-icon-btn--active"
                          title={t('Remove offline copy')}
                          aria-label={t('Remove offline copy')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={downloadingPlayerId !== null}
                          onClick={() => onDownloadOffline(player)}
                          className="lm-icon-btn"
                          title={t('Download for offline')}
                          aria-label={t('Download for offline')}
                        >
                          {isDownloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectPlayer(player.id)}
                      className="lm-btn lm-btn-sm lm-btn-primary"
                    >
                      <span>{t('Open')}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
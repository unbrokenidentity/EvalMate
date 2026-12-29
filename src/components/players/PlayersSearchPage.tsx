import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Loader2, Search } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import { fetchChessComPublicProfile } from '../../utils/chessComApi';
import { fetchLichessPlayerAutocomplete } from '../../utils/lichessApi';
import { PlatformBadge, ProfileAvatar } from '../profile/PlatformBadge';

interface PlatformResult {
  platform: 'lichess' | 'chesscom';
  username: string;
  displayName: string;
  title?: string;
  avatar?: string;
  online?: boolean;
}

interface PlayersSearchPageProps {
  onBack: (fallbackPath: string) => void;
  onSelectPlayer: (platform: string, username: string) => void;
}

export function PlayersSearchPage({
  onBack,
  onSelectPlayer,
}: PlayersSearchPageProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlatformResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    setError(null);

    if (trimmed.length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const [lichessRes, chessComRes] = await Promise.allSettled([
          fetchLichessPlayerAutocomplete(trimmed, controller.signal),
          fetchChessComPublicProfile(trimmed, controller.signal),
        ]);

        if (controller.signal.aborted) return;

        const chesscom: PlatformResult[] =
          chessComRes.status === 'fulfilled' && chessComRes.value
            ? [
                {
                  platform: 'chesscom',
                  username: chessComRes.value.username,
                  displayName: chessComRes.value.name || chessComRes.value.username,
                  title: chessComRes.value.title,
                  avatar: chessComRes.value.avatar,
                },
              ]
            : [];

        const lichess: PlatformResult[] =
          lichessRes.status === 'fulfilled'
            ? lichessRes.value.map((r) => ({
                platform: 'lichess',
                username: r.username,
                displayName: r.username,
                title: r.title,
                online: r.online,
              }))
            : [];

        if (
          lichessRes.status === 'rejected' &&
          chessComRes.status === 'rejected'
        ) {
          const reason = lichessRes.reason;
          setError(
            reason instanceof Error ? reason.message : t('Could not search players.')
          );
          setResults([]);
          return;
        }

        setResults([...chesscom, ...lichess]);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : t('Could not search players.'));
        setResults([]);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, t]);

  const handleSelect = useCallback(
    (platform: 'lichess' | 'chesscom', username: string) => {
      onSelectPlayer(platform, username);
    },
    [onSelectPlayer]
  );

  const trimmedQuery = query.trim();

  return (
    <div className="lm-learn lm-studio-lobby">
      <section className="lm-panel">
        <div className="lm-panel-header">
          <button type="button" onClick={() => onBack('more')} className="lm-btn lm-btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('Back')}</span>
          </button>
          <span className="lm-rating normal-case tracking-normal">
            {t('Players')}
          </span>
        </div>

        <div className="lm-lobby-top">
          <div className="min-w-0 flex-1">
            <h1 className="lm-lobby-title">{t('Find a player')}</h1>
            <p className="lm-lobby-sub">
              {t('Search for players on Chess.com and Lichess. View their profile, ratings, and games.')}
            </p>
          </div>
        </div>
      </section>

      <section className="lm-panel">
        <div className="lm-panel-header !px-3 lm-studio-catalog-head">
          <div className="lm-studio-search-wrap w-full">
            <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Enter Chess.com or Lichess username…')}
              className="lm-studio-search-input w-full"
              aria-label={t('Search players')}
              autoFocus
            />
          </div>
        </div>
        <p className="lm-search-hint">
          {t('Chess.com search requires the exact username. Lichess supports partial names.')}
        </p>

        {isLoading ? (
          <div className="lm-empty gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t('Searching…')}</span>
          </div>
        ) : error ? (
          <div className="lm-empty flex-col gap-3 py-8">
            <span>{error}</span>
          </div>
        ) : trimmedQuery.length < 2 ? (
          <div className="lm-empty py-8">
            <span>{t('Type a username to search.')}</span>
          </div>
        ) : results.length === 0 ? (
          <div className="lm-empty py-8">
            <span>{t('No players found.')}</span>
          </div>
        ) : (
          <ul className="lm-bot-list">
            {results.map((result) => (
              <li key={`${result.platform}-${result.username}`} className="lm-bot-row lm-search-row">
                <ProfileAvatar
                  platform={result.platform}
                  name={result.displayName}
                  username={result.username}
                  avatarUrl={result.avatar}
                  size="md"
                />

                <button
                  type="button"
                  onClick={() => handleSelect(result.platform, result.username)}
                  className="lm-archive-row-trigger"
                >
                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>{result.displayName}</span>
                      {result.title && <span className="lm-rating">{result.title}</span>}
                      {result.online && (
                        <span className="lm-rating" style={{ color: 'var(--success)' }}>
                          ● {t('Online')}
                        </span>
                      )}
                    </div>
                    <div className="lm-bot-desc lm-search-player-meta">
                      <PlatformBadge platform={result.platform} iconOnly />
                      <span>@{result.username}</span>
                    </div>
                  </div>
                </button>

                <div className="lm-bot-meta">
                  <button
                    type="button"
                    onClick={() => handleSelect(result.platform, result.username)}
                    className="lm-btn lm-btn-sm lm-btn-primary lm-search-open-btn"
                    title={t('Open profile')}
                    aria-label={t('Open profile')}
                  >
                    <span>{t('Open profile')}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, Loader2, RefreshCw, SlidersHorizontal, Trophy } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type {
  ExplorerDatabase,
  ExplorerFilters,
  ExplorerGame,
  ExplorerMove,
  ExplorerResponse,
  ExplorerSpeed,
} from '../types/explorer';
import {
  ExplorerError,
  fetchExplorerGamePgn,
  fetchOpeningExplorer,
  getSavedLichessToken,
  saveLichessToken,
} from '../utils/explorerApi';
import { formatSan } from '../utils/notation';

interface OpeningExplorerPanelProps {
  fen: string;
  figurineNotation?: boolean;
  defaultPlayerName?: string;
  onPlayMove: (uci: string) => void;
  onLoadPgn: (pgn: string) => void;
}

const SPEED_OPTIONS: ExplorerSpeed[] = ['bullet', 'blitz', 'rapid', 'classical'];
const RATING_OPTIONS = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function OpeningExplorerPanel({
  fen,
  figurineNotation = false,
  defaultPlayerName = '',
  onPlayMove,
  onLoadPgn,
}: OpeningExplorerPanelProps) {
  const { t } = useI18n();
  const [filters, setFilters] = useState<ExplorerFilters>(() => ({
    db: 'masters',
    speeds: ['blitz', 'rapid', 'classical'],
    ratings: [1600, 1800, 2000, 2200, 2500],
    player: defaultPlayerName,
    playerColor: 'white',
  }));
  const [playerInput, setPlayerInput] = useState(defaultPlayerName);
  const [showFilters, setShowFilters] = useState(false);

  const [data, setData] = useState<ExplorerResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [loadingGameId, setLoadingGameId] = useState<string | null>(null);

  const [tokenInput, setTokenInput] = useState(() => getSavedLichessToken());
  const [tokenVersion, setTokenVersion] = useState(0);

  useEffect(() => {
    if (defaultPlayerName && !filters.player && !playerInput) {
      setPlayerInput(defaultPlayerName);
      setFilters((prev) => ({ ...prev, player: defaultPlayerName }));
    }
  }, [defaultPlayerName, filters.player, playerInput]);

  useEffect(() => {
    if (filters.db === 'player' && !filters.player.trim()) {
      setData(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    let retryTimer: number | undefined;
    setIsLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      const load = async () => {
        try {
          const res = await fetchOpeningExplorer(fen, filters, controller.signal);
          if (controller.signal.aborted) return;
          setData(res);
          setIsLoading(false);
          if (res.queuePosition && res.queuePosition > 0) {
            retryTimer = window.setTimeout(() => {
              if (!controller.signal.aborted) void load();
            }, 1500);
          }
        } catch (err) {
          if (controller.signal.aborted) return;
          setIsLoading(false);
          if (err instanceof ExplorerError) {
            setError({ code: err.code, message: err.message });
          } else {
            setError({
              code: 'network',
              message: err instanceof Error ? err.message : t('Failed to load opening data.'),
            });
          }
        }
      };

      void load();
    }, 220);

    return () => {
      window.clearTimeout(timer);
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      controller.abort();
    };
  }, [fen, filters, t, tokenVersion]);

  const handleSaveToken = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      saveLichessToken(tokenInput);
      setTokenVersion((v) => v + 1);
    },
    [tokenInput]
  );

  const handlePlayerSearch = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      setFilters((prev) => ({ ...prev, player: playerInput.trim().replace(/^@/, '') }));
    },
    [playerInput]
  );

  const toggleSpeed = useCallback((speed: ExplorerSpeed) => {
    setFilters((prev) => {
      const exists = prev.speeds.includes(speed);
      const next = exists ? prev.speeds.filter((s) => s !== speed) : [...prev.speeds, speed];
      return { ...prev, speeds: next.length > 0 ? next : [speed] };
    });
  }, []);

  const toggleRating = useCallback((rating: number) => {
    setFilters((prev) => {
      const exists = prev.ratings.includes(rating);
      const next = exists ? prev.ratings.filter((r) => r !== rating) : [...prev.ratings, rating];
      return { ...prev, ratings: next.length > 0 ? next : [rating] };
    });
  }, []);

  const handleOpenGame = useCallback(
    async (game: ExplorerGame) => {
      if (loadingGameId) return;
      setLoadingGameId(game.id);
      try {
        const source = filters.db === 'masters' ? 'masters' : 'lichess';
        const pgn = await fetchExplorerGamePgn(source, game.id);
        onLoadPgn(pgn);
      } catch (err) {
        setError({
          code: 'network',
          message: err instanceof Error ? err.message : t('Could not load game PGN.'),
        });
      } finally {
        setLoadingGameId(null);
      }
    },
    [filters.db, loadingGameId, onLoadPgn, t]
  );

  const totalGames = data ? data.white + data.draws + data.black : 0;
  const gamesList = useMemo(() => {
    if (!data) return [];
    const top = data.topGames ?? [];
    const recent = data.recentGames ?? [];
    return top.length > 0 ? top : recent;
  }, [data]);

  return (
    <div className="lm-exp">
      <div className="lm-exp-head">
        <div className="lm-seg lm-exp-db-seg" role="tablist" aria-label={t('Explorer database')}>
          {(['masters', 'lichess', 'player'] as ExplorerDatabase[]).map((db) => (
            <button
              key={db}
              type="button"
              role="tab"
              aria-selected={filters.db === db}
              className={filters.db === db ? 'active' : ''}
              onClick={() => setFilters((prev) => ({ ...prev, db }))}
            >
              {db === 'masters' ? t('Masters') : db === 'lichess' ? 'Lichess' : t('Player')}
            </button>
          ))}
        </div>

        {filters.db !== 'masters' && (
          <button
            type="button"
            onClick={() => setShowFilters((p) => !p)}
            className={`lm-icon-btn ${showFilters ? 'lm-icon-btn--active' : ''}`}
            title={t('Explorer filters')}
            aria-label={t('Explorer filters')}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {filters.db === 'player' && (
        <form onSubmit={handlePlayerSearch} className="lm-exp-player-bar">
          <input
            type="text"
            value={playerInput}
            onChange={(e) => setPlayerInput(e.target.value)}
            placeholder={t('Lichess username')}
            className="lm-input !h-8 !text-xs"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <div className="lm-seg lm-archive-seg">
            {(['white', 'black'] as const).map((color) => (
              <button
                key={color}
                type="button"
                className={filters.playerColor === color ? 'active' : ''}
                onClick={() => setFilters((prev) => ({ ...prev, playerColor: color }))}
              >
                {color === 'white' ? t('White') : t('Black')}
              </button>
            ))}
          </div>
          <button type="submit" className="lm-btn lm-btn-sm lm-btn-primary">
            {t('Find')}
          </button>
        </form>
      )}

      {showFilters && filters.db !== 'masters' && (
        <div className="lm-exp-filters">
          <div className="lm-exp-chip-row">
            {SPEED_OPTIONS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => toggleSpeed(sp)}
                className={`lm-exp-chip ${filters.speeds.includes(sp) ? 'active' : ''}`}
              >
                {t(sp.charAt(0).toUpperCase() + sp.slice(1))}
              </button>
            ))}
          </div>
          {filters.db === 'lichess' && (
            <div className="lm-exp-chip-row">
              {RATING_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggleRating(r)}
                  className={`lm-exp-chip ${filters.ratings.includes(r) ? 'active' : ''}`}
                >
                  {r}+
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {data?.opening?.name && (
        <div className="lm-exp-opening">
          {data.opening.eco && <span className="lm-rating">{data.opening.eco}</span>}
          <span className="truncate">{data.opening.name}</span>
        </div>
      )}

      {error?.code === 'token_required' ? (
        <form onSubmit={handleSaveToken} className="lm-exp-token-box">
          <div className="lm-exp-token-title">
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span>{t('Lichess API token required')}</span>
          </div>
          <p className="lm-exp-token-sub">
            {t('Since 2026 Lichess requires a free token for Opening Explorer. Create one at lichess.org/account/oauth/token (no scopes needed) or configure LICHESS_API_TOKEN on the server.')}
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="lip_..."
              className="lm-input !h-8 !text-xs"
            />
            <button type="submit" className="lm-btn lm-btn-sm lm-btn-primary">
              {t('Save')}
            </button>
          </div>
        </form>
      ) : error ? (
        <div className="lm-empty flex-col gap-2 py-6 px-3 text-center">
          <span className="text-xs">{error.message}</span>
          <button
            type="button"
            onClick={() => setTokenVersion((v) => v + 1)}
            className="lm-btn lm-btn-sm"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t('Retry')}</span>
          </button>
        </div>
      ) : filters.db === 'player' && !filters.player.trim() ? (
        <div className="lm-empty py-6 px-3 text-center text-xs">
          {t('Enter a Lichess username to explore their opening repertoire.')}
        </div>
      ) : isLoading && !data ? (
        <div className="lm-empty gap-2 py-6">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="text-xs">{t('Loading opening tree…')}</span>
        </div>
      ) : !data || (data.moves.length === 0 && totalGames === 0) ? (
        <div className="lm-empty py-6 text-xs">{t('No games found in this position.')}</div>
      ) : (
        <div className="lm-exp-content">
          {data.queuePosition !== undefined && data.queuePosition > 0 && (
            <div className="lm-exp-indexing">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>{t('Indexing player games…')}</span>
            </div>
          )}

          <div className="lm-exp-moves">
            {data.moves.map((mv: ExplorerMove) => {
              const mvTotal = mv.white + mv.draws + mv.black;
              const wPct = pct(mv.white, mvTotal);
              const dPct = pct(mv.draws, mvTotal);
              const bPct = Math.max(0, 100 - wPct - dPct);
              const sharePct = totalGames > 0 ? Math.round((mvTotal / totalGames) * 100) : 0;

              return (
                <button
                  key={mv.uci}
                  type="button"
                  onClick={() => onPlayMove(mv.uci)}
                  className="lm-exp-move-row"
                >
                  <span className="lm-exp-san">{formatSan(mv.san, figurineNotation)}</span>
                  <span className="lm-exp-games lm-mono">
                    {formatCount(mvTotal)}
                    <small>{sharePct}%</small>
                  </span>
                  <div className="lm-exp-bar" aria-hidden="true">
                    {wPct > 0 && (
                      <span className="lm-exp-bar-w" style={{ width: `${wPct}%` }}>
                        {wPct >= 18 ? `${wPct}%` : ''}
                      </span>
                    )}
                    {dPct > 0 && (
                      <span className="lm-exp-bar-d" style={{ width: `${dPct}%` }}>
                        {dPct >= 18 ? `${dPct}%` : ''}
                      </span>
                    )}
                    {bPct > 0 && (
                      <span className="lm-exp-bar-b" style={{ width: `${bPct}%` }}>
                        {bPct >= 18 ? `${bPct}%` : ''}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {gamesList.length > 0 && (
            <div className="lm-exp-games-list">
              <div className="lm-exp-games-title">
                <Trophy className="h-3 w-3" />
                <span>{filters.db === 'masters' ? t('Top games') : t('Recent games')}</span>
              </div>
              {gamesList.map((g) => {
                const resText =
                  g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½';
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={loadingGameId === g.id}
                    onClick={() => void handleOpenGame(g)}
                    className="lm-exp-game-item"
                  >
                    <div className="lm-exp-game-players">
                      <span className="truncate">
                        {g.white.name}
                        {g.white.rating ? ` (${g.white.rating})` : ''}
                      </span>
                      <span className="truncate">
                        {g.black.name}
                        {g.black.rating ? ` (${g.black.rating})` : ''}
                      </span>
                    </div>
                    <div className="lm-exp-game-meta lm-mono">
                      {loadingGameId === g.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <>
                          <span>{resText}</span>
                          {g.year && <small>{g.year}</small>}
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
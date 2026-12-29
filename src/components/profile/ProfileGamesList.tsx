import { Link2, Loader2, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { BoardTheme, PieceSetId } from '../../types/chess';
import type { ProfileGameFilters, StoredProfileGame, TimeClass } from '../../types/profile';
import { formatGameDate, timeClassLabel } from '../../utils/profileFormat';
import { GameListCard } from '../GameListCard';

interface ProfileGamesListProps {
  hasAccounts: boolean;
  totalGames: number;
  filteredGames: StoredProfileGame[];
  filters: ProfileGameFilters;
  onChangeFilters: (next: ProfileGameFilters) => void;
  isLoading: boolean;
  isLoadingMore: boolean;
  canLoadMore: boolean;
  error: string | null;
  onSelectGame: (uid: string) => void;
  onLoadMore: () => void;
  onConnect: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
}

const TIME_CLASSES: TimeClass[] = [
  'bullet',
  'blitz',
  'rapid',
  'classical',
  'daily',
  'other',
];

export function ProfileGamesList({
  hasAccounts,
  totalGames,
  filteredGames,
  filters,
  onChangeFilters,
  isLoading,
  isLoadingMore,
  canLoadMore,
  error,
  onSelectGame,
  onLoadMore,
  onConnect,
  onRefresh,
  isRefreshing,
  boardTheme,
  pieceSetId,
}: ProfileGamesListProps) {
  const { lang, t } = useI18n();

  const hasActiveFilter =
    filters.search.trim() !== '' ||
    filters.platform !== 'all' ||
    filters.timeClass !== 'all' ||
    filters.side !== 'all' ||
    filters.outcome !== 'all';

  const resetFilters = () => {
    onChangeFilters({
      search: '',
      platform: 'all',
      timeClass: 'all',
      side: 'all',
      outcome: 'all',
    });
  };

  return (
    <section className="lm-panel lm-profile-games">
      <div className="lm-profile-games-head">
        <div>
          <h2 className="lm-profile-games-title">{t('Recent games')}</h2>
          <span className="lm-profile-games-count">
            {t('{count} games loaded', { count: totalGames })}
          </span>
        </div>
        {hasAccounts && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="lm-icon-btn"
            title={t('Refresh')}
            aria-label={t('Refresh')}
          >
            {isRefreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {hasAccounts && totalGames > 0 && (
        <div className="lm-archive-filters-bar lm-profile-games-filters">
          <div className="lm-studio-search-wrap lm-archive-search">
            <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
              placeholder={t('Opponent, opening, ECO...')}
              className="lm-studio-search-input"
              aria-label={t('Filter games')}
            />
          </div>

          <div className="lm-archive-filter-controls">
            <div className="lm-seg lm-archive-seg">
              {(['all', 'w', 'b'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, side })}
                  className={filters.side === side ? 'active' : ''}
                >
                  {side === 'all' ? t('All') : side === 'w' ? t('White') : t('Black')}
                </button>
              ))}
            </div>

            <select
              value={filters.platform}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  platform: e.target.value as ProfileGameFilters['platform'],
                })
              }
              className="lm-select !mt-0 !h-8 !w-auto"
              aria-label={t('Platform filter')}
            >
              <option value="all">{t('All platforms')}</option>
              <option value="lichess">Lichess</option>
              <option value="chesscom">Chess.com</option>
            </select>

            <select
              value={filters.timeClass}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  timeClass: e.target.value as ProfileGameFilters['timeClass'],
                })
              }
              className="lm-select !mt-0 !h-8 !w-auto"
              aria-label={t('Time control filter')}
            >
              <option value="all">{t('All controls')}</option>
              {TIME_CLASSES.map((timeClass) => (
                <option key={timeClass} value={timeClass}>
                  {timeClassLabel(timeClass)}
                </option>
              ))}
            </select>

            <select
              value={filters.outcome}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  outcome: e.target.value as ProfileGameFilters['outcome'],
                })
              }
              className="lm-select !mt-0 !h-8 !w-auto"
              aria-label={t('Result filter')}
            >
              <option value="all">{t('All results')}</option>
              <option value="win">{t('Wins')}</option>
              <option value="draw">{t('Draws')}</option>
              <option value="loss">{t('Losses')}</option>
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="lm-icon-btn"
                title={t('Reset filters')}
                aria-label={t('Reset filters')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {!hasAccounts ? (
        <div className="lm-empty lm-profile-games-empty">
          <div className="lm-profile-games-empty-icon">
            <Link2 className="h-5 w-5" />
          </div>
          <div className="lm-profile-games-empty-title">{t('Link a chess account')}</div>
          <p className="lm-profile-games-empty-sub">
            {t(
              'Connect Chess.com or Lichess to import your games and review them with Stockfish 19.'
            )}
          </p>
          <button type="button" onClick={onConnect} className="lm-btn lm-btn-sm lm-btn-primary">
            <Link2 className="h-3.5 w-3.5" />
            <span>{t('Connect account')}</span>
          </button>
        </div>
      ) : isLoading && totalGames === 0 ? (
        <div className="lm-empty gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{t('Loading games…')}</span>
        </div>
      ) : totalGames === 0 && error ? (
        <div className="lm-empty flex-col gap-3 py-8">
          <span>{error}</span>
          <button type="button" onClick={onLoadMore} className="lm-btn lm-btn-sm lm-btn-primary">
            {t('Retry')}
          </button>
        </div>
      ) : totalGames === 0 ? (
        <div className="lm-empty py-8">{t('No public games found yet.')}</div>
      ) : filteredGames.length === 0 ? (
        <div className="lm-empty py-8">{t('No games match your filters.')}</div>
      ) : (
        <>
          <div className="lm-archive-count-bar">
            <span>
              {t('Showing {shown} of {total} games', {
                shown: filteredGames.length,
                total: totalGames,
              })}
            </span>
          </div>

          <ul className="lm-gcard-list">
            {filteredGames.map((game) => {
              const moveCount = Math.ceil(game.plyCount / 2);
              return (
                <GameListCard
                  key={game.uid}
                  game={{
                    uid: game.uid,
                    pgnOrMoves: game.pgn,
                    white: game.white,
                    black: game.black,
                    whiteElo: game.whiteElo,
                    blackElo: game.blackElo,
                    result: game.result,
                    playerSide: game.playerSide,
                    outcome: game.playerOutcome,
                    opening: game.opening,
                    eco: game.eco,
                    metaText: [
                      game.timeControl || timeClassLabel(game.timeClass),
                      t('{count} moves', { count: moveCount }),
                    ]
                      .filter(Boolean)
                      .join(' · '),
                    dateText: formatGameDate(game.playedAt, lang),
                    platform: game.platform,
                    accuracy: game.platformAccuracy,
                  }}
                  boardTheme={boardTheme}
                  pieceSetId={pieceSetId}
                  onClick={() => onSelectGame(game.uid)}
                />
              );
            })}
          </ul>
        </>
      )}

      {hasAccounts && totalGames > 0 && error && (
        <div className="lm-profile-games-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="lm-btn lm-btn-sm"
          >
            {t('Retry')}
          </button>
        </div>
      )}

      {hasAccounts && totalGames > 0 && canLoadMore && (
        <div className="lm-profile-games-footer">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="lm-btn lm-btn-sm"
          >
            {isLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{t('Load more games')}</span>
          </button>
        </div>
      )}
    </section>
  );
}

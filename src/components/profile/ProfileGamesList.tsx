import { useState } from 'react';
import {
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { BoardTheme, PieceSetId } from '../../types/chess';
import type { ProfileGameFilters, StoredProfileGame, TimeClass } from '../../types/profile';
import { formatGameDate, timeClassLabel } from '../../utils/profileFormat';
import { GameListCard } from '../GameListCard';
import { Modal } from '../Modal';
import { SelectPicker } from '../SelectPicker';
import { SkeletonList } from '../SkeletonList';

interface ProfileGamesListProps {
  hasAccounts: boolean;
  totalGames: number;
  platformTotalGames?: number;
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
  platformTotalGames,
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
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<ProfileGameFilters>(filters);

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
            {!hasActiveFilter && platformTotalGames && platformTotalGames > totalGames
              ? t('{loaded} of {total} games loaded', {
                  loaded: totalGames.toLocaleString(),
                  total: platformTotalGames.toLocaleString(),
                })
              : t('{count} games loaded', { count: totalGames.toLocaleString() })}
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

          <button
            type="button"
            onClick={() => {
              setDraftFilters(filters);
              setIsFiltersOpen(true);
            }}
            className={`lm-filter-chip-btn lm-mobile-only ${hasActiveFilter ? 'active' : ''}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{t('Filters')}</span>
          </button>

          <div className="lm-archive-filter-controls lm-desktop-only">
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

            <SelectPicker
              value={filters.platform}
              options={[
                { value: 'all', label: t('All platforms') },
                { value: 'lichess', label: t('Lichess') },
                { value: 'chesscom', label: t('Chess.com') },
              ]}
              onChange={(v) =>
                onChangeFilters({
                  ...filters,
                  platform: v as ProfileGameFilters['platform'],
                })
              }
              ariaLabel={t('Platform filter')}
              className="!mt-0 !h-8 !w-auto"
            />

            <SelectPicker
              value={filters.timeClass}
              options={[
                { value: 'all', label: t('All controls') },
                ...TIME_CLASSES.map((timeClass) => ({
                  value: timeClass,
                  label: timeClassLabel(timeClass),
                })),
              ]}
              onChange={(v) =>
                onChangeFilters({
                  ...filters,
                  timeClass: v as ProfileGameFilters['timeClass'],
                })
              }
              ariaLabel={t('Time control filter')}
              className="!mt-0 !h-8 !w-auto"
            />

            <SelectPicker
              value={filters.outcome}
              options={[
                { value: 'all', label: t('All results') },
                { value: 'win', label: t('Wins') },
                { value: 'draw', label: t('Draws') },
                { value: 'loss', label: t('Losses') },
              ]}
              onChange={(v) =>
                onChangeFilters({
                  ...filters,
                  outcome: v as ProfileGameFilters['outcome'],
                })
              }
              ariaLabel={t('Result filter')}
              className="!mt-0 !h-8 !w-auto"
            />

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
        <SkeletonList rows={5} />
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
                shown: filteredGames.length.toLocaleString(),
                total: (hasActiveFilter ? totalGames : (platformTotalGames && platformTotalGames > totalGames ? platformTotalGames : totalGames)).toLocaleString(),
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
                    finalFen: game.finalFen,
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

      <Modal
        open={isFiltersOpen}
        onClose={() => setIsFiltersOpen(false)}
        label={t('Filters')}
        variant="sheet"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Filters')}</h2>
          <button
            type="button"
            onClick={() => setIsFiltersOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-puzzle-filters">
          <div className="lm-lobby-side">
            <span className="lm-field-label">{t('Playing as')}</span>
            <div className="lm-seg lm-seg--wrap">
              {(['all', 'w', 'b'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setDraftFilters((prev) => ({ ...prev, side }))}
                  className={draftFilters.side === side ? 'active' : ''}
                >
                  {side === 'all' ? t('All') : side === 'w' ? t('White') : t('Black')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="lm-field-label">{t('Platform filter')}</span>
            <SelectPicker
              value={draftFilters.platform}
              options={[
                { value: 'all', label: t('All platforms') },
                { value: 'lichess', label: t('Lichess') },
                { value: 'chesscom', label: t('Chess.com') },
              ]}
              onChange={(v) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  platform: v as ProfileGameFilters['platform'],
                }))
              }
              ariaLabel={t('Platform filter')}
              className="lm-select"
            />
          </div>

          <div>
            <span className="lm-field-label">{t('Time control filter')}</span>
            <SelectPicker
              value={draftFilters.timeClass}
              options={[
                { value: 'all', label: t('All controls') },
                ...TIME_CLASSES.map((timeClass) => ({
                  value: timeClass,
                  label: timeClassLabel(timeClass),
                })),
              ]}
              onChange={(v) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  timeClass: v as ProfileGameFilters['timeClass'],
                }))
              }
              ariaLabel={t('Time control filter')}
              className="lm-select"
            />
          </div>

          <div>
            <span className="lm-field-label">{t('Result')}</span>
            <SelectPicker
              value={draftFilters.outcome}
              options={[
                { value: 'all', label: t('All results') },
                { value: 'win', label: t('Wins') },
                { value: 'draw', label: t('Draws') },
                { value: 'loss', label: t('Losses') },
              ]}
              onChange={(v) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  outcome: v as ProfileGameFilters['outcome'],
                }))
              }
              ariaLabel={t('Result filter')}
              className="lm-select"
            />
          </div>
        </div>

        <div className="lm-dialog-footer">
          <button
            type="button"
            onClick={() =>
              setDraftFilters({
                search: '',
                platform: 'all',
                timeClass: 'all',
                side: 'all',
                outcome: 'all',
              })
            }
            className="lm-btn"
          >
            {t('Reset')}
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeFilters(draftFilters);
              setIsFiltersOpen(false);
            }}
            className="lm-btn lm-btn-primary"
          >
            {t('Apply')}
          </button>
        </div>
      </Modal>
    </section>
  );
}

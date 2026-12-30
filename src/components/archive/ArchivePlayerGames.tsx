import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type {
  ArchiveGameEntry,
  ArchiveOutcome,
  ArchivePlayerMeta,
  ArchiveTournamentMeta,
} from '../../types/archive';
import type { BoardTheme, PieceSetId } from '../../types/chess';
import { GameListCard } from '../GameListCard';
import { Modal } from '../Modal';
import { SelectPicker } from '../SelectPicker';
import { SkeletonList } from '../SkeletonList';
import { ArchivePlayerAvatar } from './ArchivePlayersLobby';

export interface ArchiveGamesFilterState {
  search: string;
  side: 'all' | 'w' | 'b';
  outcome: 'all' | ArchiveOutcome;
  opening: string;
  sort: 'newest' | 'oldest' | 'longest';
}

interface ArchivePlayerGamesProps {
  player: ArchivePlayerMeta;
  games: ArchiveGameEntry[];
  filteredGames: ArchiveGameEntry[];
  filters: ArchiveGamesFilterState;
  onChangeFilters: (next: ArchiveGamesFilterState) => void;
  isLoading: boolean;
  error: string | null;
  isPinnedOffline: boolean;
  isDownloading: boolean;
  activeTournament?: ArchiveTournamentMeta | null;
  onClearTournament?: () => void;
  onBack: () => void;
  onSelectGame: (gameId: string) => void;
  onDownloadOffline: () => void;
  onRemoveOffline: () => void;
  onRetry: () => void;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
}

const PAGE_SIZE = 50;

function pct(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

export function ArchivePlayerGames({
  player,
  games,
  filteredGames,
  filters,
  onChangeFilters,
  isLoading,
  error,
  isPinnedOffline,
  isDownloading,
  activeTournament,
  onClearTournament,
  onBack,
  onSelectGame,
  onDownloadOffline,
  onRemoveOffline,
  onRetry,
  boardTheme,
  pieceSetId,
}: ArchivePlayerGamesProps) {
  const { lang, t } = useI18n();
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<ArchiveGamesFilterState>(filters);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [player.id]);

  const topOpenings = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) {
      if (!g.opening) continue;
      counts.set(g.opening, (counts.get(g.opening) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40);
  }, [games]);

  const visibleGames = useMemo(
    () => filteredGames.slice(0, visibleLimit),
    [filteredGames, visibleLimit]
  );

  const hasActiveFilter =
    filters.search.trim() !== '' ||
    filters.side !== 'all' ||
    filters.outcome !== 'all' ||
    filters.opening !== 'all';

  const yearsLabel =
    player.yearFrom && player.yearTo
      ? player.yearFrom === player.yearTo
        ? String(player.yearFrom)
        : `${player.yearFrom}–${player.yearTo}`
      : null;

  const wdlTotal = player.stats.w + player.stats.d + player.stats.l;
  const wdlW = pct(player.stats.w, wdlTotal);
  const wdlD = pct(player.stats.d, wdlTotal);
  const wdlL = pct(player.stats.l, wdlTotal);

  return (
    <div className="lm-learn lm-studio-lobby lm-tab-enter">
      <section className="lm-panel">
        <div className="lm-panel-header">
          <button type="button" onClick={onBack} className="lm-btn lm-btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{activeTournament ? activeTournament.name : t('All players')}</span>
          </button>

          <div className="lm-panel-header-actions">
            {player.bundled ? (
              <span className="lm-learn-done-pill">{t('Built-in')}</span>
            ) : isPinnedOffline ? (
              <button
                type="button"
                onClick={onRemoveOffline}
                className="lm-btn lm-btn-sm"
                title={t('Remove offline copy')}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('Offline')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isDownloading}
                onClick={onDownloadOffline}
                className="lm-btn lm-btn-sm"
              >
                {isDownloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{t('Save offline')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="lm-lobby-top lm-archive-profile-top">
          <ArchivePlayerAvatar
            key={player.id}
            player={player}
            className="lm-archive-avatar--lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="lm-lobby-title">{player.name[lang]}</h1>
              {yearsLabel && <span className="lm-rating">{yearsLabel}</span>}
            </div>
            <p className="lm-lobby-sub lm-archive-profile-sub">
              {t('{count} games', { count: player.gamesCount })}
            </p>
            {wdlTotal > 0 && (
              <div className="lm-archive-wdl">
                <div className="lm-player-wdl-bar" aria-hidden="true">
                  <span className="lm-player-wdl-w" style={{ width: `${wdlW}%` }} />
                  <span className="lm-player-wdl-d" style={{ width: `${wdlD}%` }} />
                  <span className="lm-player-wdl-l" style={{ width: `${wdlL}%` }} />
                </div>
                <div className="lm-archive-wdl-legend lm-mono">
                  <span className="text-[var(--success)]">
                    {t('{pct}% W', { pct: wdlW })}
                  </span>
                  <span className="text-[var(--text-muted)]"> · </span>
                  <span className="text-[var(--text-muted)]">
                    {t('{pct}% D', { pct: wdlD })}
                  </span>
                  <span className="text-[var(--text-muted)]"> · </span>
                  <span className="text-[var(--red)]">
                    {t('{pct}% L', { pct: wdlL })}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="lm-panel">
        <div className="lm-panel-header !px-3 lm-archive-filters-bar">
          <div className="lm-studio-search-wrap lm-archive-search">
            <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => {
                setVisibleLimit(PAGE_SIZE);
                onChangeFilters({ ...filters, search: e.target.value });
              }}
              placeholder={t('Opponent, tournament, ECO...')}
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
                  onClick={() => {
                    setVisibleLimit(PAGE_SIZE);
                    onChangeFilters({ ...filters, side });
                  }}
                  className={filters.side === side ? 'active' : ''}
                >
                  {side === 'all' ? t('All') : side === 'w' ? t('White') : t('Black')}
                </button>
              ))}
            </div>

            <SelectPicker
              value={filters.outcome}
              options={[
                { value: 'all', label: t('All results') },
                { value: 'win', label: t('Wins') },
                { value: 'draw', label: t('Draws') },
                { value: 'loss', label: t('Losses') },
              ]}
              onChange={(v) => {
                setVisibleLimit(PAGE_SIZE);
                onChangeFilters({
                  ...filters,
                  outcome: v as 'all' | ArchiveOutcome,
                });
              }}
              ariaLabel={t('Result filter')}
              className="!mt-0 !h-8 !w-auto"
            />

            <SelectPicker
              value={filters.opening}
              options={[
                { value: 'all', label: t('All openings') },
                ...topOpenings.map(([name, count]) => ({
                  value: name,
                  label: `${name} (${count})`,
                })),
              ]}
              onChange={(v) => {
                setVisibleLimit(PAGE_SIZE);
                onChangeFilters({ ...filters, opening: v });
              }}
              ariaLabel={t('Opening filter')}
              className="!mt-0 !h-8 !w-auto lm-archive-opening-select"
            />

            <SelectPicker
              value={filters.sort}
              options={[
                { value: 'newest', label: t('Newest') },
                { value: 'oldest', label: t('Oldest') },
                { value: 'longest', label: t('Most moves') },
              ]}
              onChange={(v) => {
                setVisibleLimit(PAGE_SIZE);
                onChangeFilters({
                  ...filters,
                  sort: v as 'newest' | 'oldest' | 'longest',
                });
              }}
              ariaLabel={t('Sort games')}
              className="!mt-0 !h-8 !w-auto"
            />

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setVisibleLimit(PAGE_SIZE);
                  onChangeFilters({
                    search: '',
                    side: 'all',
                    outcome: 'all',
                    opening: 'all',
                    sort: filters.sort,
                  });
                }}
                className="lm-icon-btn"
                title={t('Reset filters')}
                aria-label={t('Reset filters')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {activeTournament && (
          <div className="lm-tour-active-bar">
            <span className="truncate text-xs font-semibold">
              {activeTournament.name}
            </span>
            {onClearTournament && (
              <button
                type="button"
                onClick={onClearTournament}
                className="lm-link-btn shrink-0"
              >
                {t('All games')}
              </button>
            )}
          </div>
        )}

        {isLoading ? (
          <SkeletonList rows={6} />
        ) : error ? (
          <div className="lm-empty flex-col gap-3 py-8">
            <span>{error}</span>
            <button type="button" onClick={onRetry} className="lm-btn lm-btn-sm lm-btn-primary">
              {t('Retry')}
            </button>
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="lm-empty py-8">{t('No games match your filters.')}</div>
        ) : (
          <>
            <div className="lm-archive-count-bar">
              <span>
                {t('Showing {shown} of {total} games', {
                  shown: visibleGames.length,
                  total: filteredGames.length,
                })}
              </span>
            </div>

            <ul className="lm-gcard-list">
              {visibleGames.map((game) => {
                const moveCount = Math.ceil(game.plyCount / 2);

                return (
                  <GameListCard
                    key={game.id}
                    game={{
                      uid: `archive:${player.id}:${game.id}`,
                      pgnOrMoves: game.moves,
                      white: game.white,
                      black: game.black,
                      whiteElo: game.whiteElo || undefined,
                      blackElo: game.blackElo || undefined,
                      result: game.result,
                      playerSide: game.playerSide,
                      outcome: game.playerOutcome,
                      opening: game.opening || undefined,
                      eco: game.eco || undefined,
                      metaText: [game.event, t('{count} moves', { count: moveCount })]
                        .filter(Boolean)
                        .join(' · '),
                      dateText: game.year ? String(game.year) : '',
                    }}
                    boardTheme={boardTheme}
                    pieceSetId={pieceSetId}
                    onClick={() => onSelectGame(game.id)}
                  />
                );
              })}
            </ul>

            {visibleGames.length < filteredGames.length && (
              <div className="flex justify-center border-t border-[var(--border)] p-3">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className="lm-btn lm-btn-sm"
                >
                  {t('Load more ({loaded} / {total})', {
                    loaded: visibleGames.length,
                    total: filteredGames.length,
                  })}
                </button>
              </div>
            )}
          </>
        )}
      </section>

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
                  outcome: v as 'all' | ArchiveOutcome,
                }))
              }
              ariaLabel={t('Result filter')}
              className="lm-select"
            />
          </div>

          <div>
            <span className="lm-field-label">{t('Opening')}</span>
            <SelectPicker
              value={draftFilters.opening}
              options={[
                { value: 'all', label: t('All openings') },
                ...topOpenings.map(([name, count]) => ({
                  value: name,
                  label: `${name} (${count})`,
                })),
              ]}
              onChange={(v) => setDraftFilters((prev) => ({ ...prev, opening: v }))}
              ariaLabel={t('Opening filter')}
              className="lm-select"
            />
          </div>

          <div>
            <span className="lm-field-label">{t('Sort games')}</span>
            <SelectPicker
              value={draftFilters.sort}
              options={[
                { value: 'newest', label: t('Newest') },
                { value: 'oldest', label: t('Oldest') },
                { value: 'longest', label: t('Most moves') },
              ]}
              onChange={(v) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  sort: v as 'newest' | 'oldest' | 'longest',
                }))
              }
              ariaLabel={t('Sort games')}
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
                side: 'all',
                outcome: 'all',
                opening: 'all',
                sort: draftFilters.sort,
              })
            }
            className="lm-btn"
          >
            {t('Reset')}
          </button>
          <button
            type="button"
            onClick={() => {
              setVisibleLimit(PAGE_SIZE);
              onChangeFilters(draftFilters);
              setIsFiltersOpen(false);
            }}
            className="lm-btn lm-btn-primary"
          >
            {t('Apply')}
          </button>
        </div>
      </Modal>
    </div>
  );
}

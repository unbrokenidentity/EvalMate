import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, Flame, Sparkles, Target, TrendingUp } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { TimeClass, UserGameEntry } from '../../types/profile';
import {
  computePlayerInsights,
  type OpeningInsight,
  type PhaseAccuracySummary,
} from '../../utils/playerInsights';
import { timeClassLabel } from '../../utils/profileFormat';
import {
  GameLengthBars,
  RatingTrendChart,
  SideComparisonCards,
  WdlStackedBar,
} from './InsightsCharts';

interface PlayerInsightsPanelProps {
  games: UserGameEntry[];
  phaseAccuracy?: PhaseAccuracySummary | null;
  onSelectGame?: (uid: string) => void;
  onSelectOpening?: (openingName: string, side: 'all' | 'w' | 'b') => void;
  onSelectTimeClass?: (timeClass: TimeClass) => void;
}

type OpeningSortMode = 'popular' | 'best' | 'worst';

export function PlayerInsightsPanel({
  games,
  phaseAccuracy = null,
  onSelectGame,
  onSelectOpening,
  onSelectTimeClass,
}: PlayerInsightsPanelProps) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(true);
  const [openingSide, setOpeningSide] = useState<'all' | 'w' | 'b'>('all');
  const [openingSort, setOpeningSort] = useState<OpeningSortMode>('popular');

  const insights = useMemo(() => computePlayerInsights(games), [games]);

  const displayedOpenings = useMemo(() => {
    const source =
      openingSide === 'w'
        ? insights.openingsWhite
        : openingSide === 'b'
          ? insights.openingsBlack
          : insights.openingsAll;

    const list = [...source];
    if (openingSort === 'best') {
      list.sort((a, b) => {
        const aQualified = a.games >= 2 ? 1 : 0;
        const bQualified = b.games >= 2 ? 1 : 0;
        if (aQualified !== bQualified) return bQualified - aQualified;
        return b.winRate - a.winRate || b.games - a.games;
      });
    } else if (openingSort === 'worst') {
      list.sort((a, b) => {
        const aQualified = a.games >= 2 ? 1 : 0;
        const bQualified = b.games >= 2 ? 1 : 0;
        if (aQualified !== bQualified) return bQualified - aQualified;
        return a.winRate - b.winRate || b.games - a.games;
      });
    }
    return list.slice(0, 6);
  }, [insights.openingsAll, insights.openingsBlack, insights.openingsWhite, openingSide, openingSort]);

  if (games.length === 0) return null;

  const renderHighlightOpening = (
    label: string,
    side: 'w' | 'b',
    item: OpeningInsight | null
  ) => {
    if (!item) return null;
    return (
      <button
        type="button"
        onClick={() => onSelectOpening?.(item.name, side)}
        className="lm-insights-fav-card"
      >
        <div className="lm-insights-fav-top">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
            <span className={`lm-archive-dot lm-archive-dot--${side}`} aria-hidden="true" />
            <span>{label}</span>
          </span>
          {item.eco && <span className="lm-rating">{item.eco}</span>}
        </div>
        <div className="lm-insights-fav-name">{item.name}</div>
        <div className="lm-insights-fav-sub lm-mono">
          <span className="text-[var(--success)]">{item.winRate}% W</span>
          <span> · </span>
          <span>{t('{count} games', { count: item.games })}</span>
          {item.avgAccuracy !== null && (
            <>
              <span> · </span>
              <span>{item.avgAccuracy.toFixed(1)}%</span>
            </>
          )}
        </div>
      </button>
    );
  };

  return (
    <section className="lm-insights-wrap">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="player-insights-panel"
        className="lm-profile-accounts-toggle"
      >
        <span className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[var(--success)]" />
          <span>{t('Player insights')}</span>
          <span className="lm-rating normal-case">
            {insights.winRate}% W
            {insights.overallAccuracy !== null ? ` · ${insights.overallAccuracy.toFixed(1)}%` : ''}
          </span>
        </span>
        <ChevronDown
          className={`lm-profile-accounts-chevron ${isOpen ? 'is-open' : ''}`}
          aria-hidden="true"
        />
      </button>

      <div
        id="player-insights-panel"
        className={`lm-profile-accounts-collapse ${isOpen ? 'is-open' : ''}`}
        aria-hidden={!isOpen}
        inert={!isOpen}
      >
        <div className="lm-profile-accounts-collapse-inner">
          <div className="lm-panel lm-insights-body">
            <div className="lm-insights-kpis">
              <div className="lm-insights-kpi">
                <div className="lm-insights-kpi-label">
                  <TrendingUp className="h-3.5 w-3.5 text-[var(--success)]" />
                  <span>{t('Win rate')}</span>
                </div>
                <div className="lm-insights-kpi-val lm-mono">{insights.winRate}%</div>
                <div className="lm-insights-kpi-sub lm-mono">
                  {insights.wins}W · {insights.draws}D · {insights.losses}L
                </div>
              </div>

              <div className="lm-insights-kpi">
                <div className="lm-insights-kpi-label">
                  <Target className="h-3.5 w-3.5 text-[var(--success)]" />
                  <span>{t('Accuracy')}</span>
                </div>
                <div className="lm-insights-kpi-val lm-mono">
                  {insights.overallAccuracy !== null ? `${insights.overallAccuracy.toFixed(1)}%` : '—'}
                </div>
                <div className="lm-insights-kpi-sub">
                  {insights.accuracyCount > 0
                    ? t('{count} analyzed', { count: insights.accuracyCount })
                    : t('Review games to track')}
                </div>
              </div>

              <div className="lm-insights-kpi">
                <div className="lm-insights-kpi-label">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--amber)]" />
                  <span>{t('Favorite opening')}</span>
                </div>
                <div className="lm-insights-kpi-val truncate !text-sm">
                  {insights.openingsAll[0]?.name ?? '—'}
                </div>
                <div className="lm-insights-kpi-sub lm-mono">
                  {insights.openingsAll[0]
                    ? `${insights.openingsAll[0].winRate}% W · ${insights.openingsAll[0].games}`
                    : t('No opening data')}
                </div>
              </div>

              <div className="lm-insights-kpi">
                <div className="lm-insights-kpi-label">
                  <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                  <span>{t('Best streak')}</span>
                </div>
                <div className="lm-insights-kpi-val lm-mono">{insights.longestWinStreak}W</div>
                <div className="lm-insights-kpi-sub">
                  {insights.avgMoves > 0
                    ? t('Avg {count} moves', { count: insights.avgMoves })
                    : t('{count} games', { count: insights.totalGames })}
                </div>
              </div>
            </div>

            {insights.recentForm.length > 0 && (
              <div className="lm-insights-form-bar">
                <span className="lm-insights-block-title">{t('Recent form')}</span>
                <div className="lm-insights-form-pills">
                  {insights.recentForm.map((item) => {
                    const cls =
                      item.outcome === 'win'
                        ? 'is-win'
                        : item.outcome === 'loss'
                          ? 'is-loss'
                          : 'is-draw';
                    const letter = item.outcome === 'win' ? 'W' : item.outcome === 'loss' ? 'L' : 'D';
                    return (
                      <button
                        key={item.uid}
                        type="button"
                        onClick={() => onSelectGame?.(item.uid)}
                        title={`vs ${item.opponent}${item.opening ? ` · ${item.opening}` : ''}`}
                        className={`lm-insights-form-pill ${cls}`}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {insights.defaultRatingTimeClass && (
              <RatingTrendChart
                seriesMap={insights.ratingSeriesByTimeClass}
                defaultTimeClass={insights.defaultRatingTimeClass}
                onSelectGame={onSelectGame}
              />
            )}

            <SideComparisonCards white={insights.white} black={insights.black} />

            <div className="lm-insights-split-grid">
              {insights.byTimeControl.length > 0 && (
                <div className="lm-insights-subcard">
                  <div className="lm-insights-block-title">{t('By time control')}</div>
                  <div className="lm-insights-rows">
                    {insights.byTimeControl.map((tc) => (
                      <button
                        key={tc.timeClass}
                        type="button"
                        onClick={() => onSelectTimeClass?.(tc.timeClass)}
                        className="lm-insights-tc-row"
                      >
                        <span className="lm-insights-tc-name">
                          {timeClassLabel(tc.timeClass)}
                          {tc.latestElo ? (
                            <small className="lm-mono ml-1 text-[var(--text-faint)]">
                              {tc.latestElo}
                            </small>
                          ) : null}
                        </span>
                        <WdlStackedBar wins={tc.wins} draws={tc.draws} losses={tc.losses} compact />
                        <span className="lm-insights-len-val lm-mono">
                          {tc.winRate}% W<small> ({tc.games})</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <GameLengthBars items={insights.byLength} />
            </div>

            {phaseAccuracy && phaseAccuracy.reviewedGames > 0 && (
              <div className="lm-insights-subcard">
                <div className="flex items-center justify-between gap-2">
                  <span className="lm-insights-block-title">{t('Accuracy by phase')}</span>
                  <span className="text-[11px] text-[var(--text-faint)]">
                    {t('{count} analyzed', { count: phaseAccuracy.reviewedGames })}
                  </span>
                </div>
                <div className="lm-insights-phase-grid">
                  {(
                    [
                      ['opening', 'Opening'],
                      ['middlegame', 'Middlegame'],
                      ['endgame', 'Endgame'],
                    ] as const
                  ).map(([key, label]) => {
                    const item = phaseAccuracy[key];
                    const pctVal = item.accuracy ?? 0;
                    return (
                      <div key={key} className="lm-insights-phase-item">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--text-muted)]">{t(label)}</span>
                          <span className="lm-mono font-bold">
                            {item.accuracy !== null ? `${item.accuracy.toFixed(1)}%` : '—'}
                          </span>
                        </div>
                        <div className="lm-profile-progress-tile-bar">
                          <span style={{ width: `${Math.min(100, Math.max(0, pctVal))}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {insights.openingsAll.length > 0 && (
              <div className="lm-insights-openings">
                <div className="lm-insights-openings-head">
                  <span className="lm-insights-block-title">{t('Openings')}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="lm-seg lm-insights-mini-seg">
                      {(['all', 'w', 'b'] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          onClick={() => setOpeningSide(side)}
                          className={openingSide === side ? 'active' : ''}
                        >
                          {side === 'all' ? t('All') : side === 'w' ? t('White') : t('Black')}
                        </button>
                      ))}
                    </div>
                    <select
                      value={openingSort}
                      onChange={(e) => setOpeningSort(e.target.value as OpeningSortMode)}
                      className="lm-select !mt-0 !h-7 !w-auto !text-xs"
                      aria-label={t('Sort openings')}
                    >
                      <option value="popular">{t('Most played')}</option>
                      <option value="best">{t('Best winrate')}</option>
                      <option value="worst">{t('Needs work')}</option>
                    </select>
                  </div>
                </div>

                {openingSide === 'all' && (insights.favoriteWhite || insights.favoriteBlack) && (
                  <div className="lm-insights-fav-grid">
                    {renderHighlightOpening(
                      openingSort === 'best'
                        ? t('Best as White')
                        : openingSort === 'worst'
                          ? t('Weakest as White')
                          : t('Favorite as White'),
                      'w',
                      openingSort === 'best'
                        ? insights.bestWhite
                        : openingSort === 'worst'
                          ? insights.worstWhite ?? insights.favoriteWhite
                          : insights.favoriteWhite
                    )}
                    {renderHighlightOpening(
                      openingSort === 'best'
                        ? t('Best as Black')
                        : openingSort === 'worst'
                          ? t('Weakest as Black')
                          : t('Favorite as Black'),
                      'b',
                      openingSort === 'best'
                        ? insights.bestBlack
                        : openingSort === 'worst'
                          ? insights.worstBlack ?? insights.favoriteBlack
                          : insights.favoriteBlack
                    )}
                  </div>
                )}

                <div className="lm-insights-opening-list">
                  {displayedOpenings.map((op) => (
                    <button
                      key={op.key}
                      type="button"
                      onClick={() => onSelectOpening?.(op.name, openingSide)}
                      className="lm-insights-opening-row"
                    >
                      <div className="lm-insights-opening-info">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {op.eco && <span className="lm-rating shrink-0">{op.eco}</span>}
                          <span className="truncate font-semibold text-xs text-[var(--text)]">
                            {op.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          <span>{t('{count} games', { count: op.games })}</span>
                          <span>·</span>
                          <span className="lm-mono">{op.sharePct}%</span>
                          {op.avgAccuracy !== null && (
                            <>
                              <span>·</span>
                              <span className="lm-mono">{op.avgAccuracy.toFixed(1)}%</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="lm-insights-opening-bar">
                        <WdlStackedBar wins={op.wins} draws={op.draws} losses={op.losses} compact />
                        <span className="lm-mono text-[11px] font-semibold text-[var(--text)]">
                          {op.winRate}% W
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
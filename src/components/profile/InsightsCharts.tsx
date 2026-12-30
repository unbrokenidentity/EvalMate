import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n/locales';
import type { TimeClass } from '../../types/profile';
import type { GameLengthInsight, RatingSeries, SideInsight } from '../../utils/playerInsights';
import { formatGameDate, timeClassLabel } from '../../utils/profileFormat';

export function WdlStackedBar({
  wins,
  draws,
  losses,
  compact = false,
}: {
  wins: number;
  draws: number;
  losses: number;
  compact?: boolean;
}) {
  const total = wins + draws + losses;
  const wPct = total > 0 ? (wins / total) * 100 : 0;
  const dPct = total > 0 ? (draws / total) * 100 : 0;
  const lPct = total > 0 ? (losses / total) * 100 : 0;

  return (
    <div
      className={`lm-player-wdl-bar ${compact ? 'lm-insights-bar--sm' : ''}`.trim()}
      aria-hidden="true"
    >
      {wPct > 0 && <span className="lm-player-wdl-w" style={{ width: `${wPct}%` }} />}
      {dPct > 0 && <span className="lm-player-wdl-d" style={{ width: `${dPct}%` }} />}
      {lPct > 0 && <span className="lm-player-wdl-l" style={{ width: `${lPct}%` }} />}
    </div>
  );
}

export function SideComparisonCards({
  white,
  black,
}: {
  white: SideInsight;
  black: SideInsight;
}) {
  const { t } = useI18n();

  const renderCard = (side: 'w' | 'b', data: SideInsight) => (
    <div className="lm-insights-side-card">
      <div className="lm-insights-side-head">
        <span className="lm-insights-side-title">
          <span className={`lm-archive-dot lm-archive-dot--${side}`} aria-hidden="true" />
          <span>{side === 'w' ? t('As White') : t('As Black')}</span>
        </span>
        <span className="lm-mono text-xs text-[var(--text-muted)]">
          {t('{count} games', { count: data.games })}
        </span>
      </div>

      <div className="lm-insights-side-metrics">
        <span className="lm-insights-side-pct lm-mono">
          {t('{pct}% Win', { pct: data.winRate })}
        </span>
        {data.avgAccuracy !== null && (
          <span className="lm-rating">
            {t('Acc {acc}%', { acc: data.avgAccuracy.toFixed(1) })}
          </span>
        )}
      </div>

      <WdlStackedBar wins={data.wins} draws={data.draws} losses={data.losses} compact />

      <div className="lm-insights-side-legend lm-mono">
        <span className="text-[var(--success)]">
          {t('{wins}W', { wins: data.wins })}
        </span>
        <span className="text-[var(--text-faint)]">·</span>
        <span className="text-[var(--text-muted)]">
          {t('{draws}D', { draws: data.draws })}
        </span>
        <span className="text-[var(--text-faint)]">·</span>
        <span className="text-[var(--red)]">
          {t('{losses}L', { losses: data.losses })}
        </span>
      </div>
    </div>
  );

  return (
    <div className="lm-insights-side-grid">
      {renderCard('w', white)}
      {renderCard('b', black)}
    </div>
  );
}

export function RatingTrendChart({
  seriesMap,
  defaultTimeClass,
  onSelectGame,
}: {
  seriesMap: Partial<Record<TimeClass, RatingSeries>>;
  defaultTimeClass: TimeClass;
  onSelectGame?: (uid: string) => void;
}) {
  const { lang, t } = useI18n();
  const availableKeys = useMemo(
    () => (Object.keys(seriesMap) as TimeClass[]).filter((k) => Boolean(seriesMap[k])),
    [seriesMap]
  );

  const [selectedTc, setSelectedTc] = useState<TimeClass>(defaultTimeClass);
  const activeTc = seriesMap[selectedTc] ? selectedTc : availableKeys[0] ?? defaultTimeClass;
  const activeSeries = seriesMap[activeTc];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const geometry = useMemo(() => {
    if (!activeSeries || activeSeries.points.length < 2) return null;
    const pts = activeSeries.points;
    const width = 420;
    const height = 96;
    const padX = 8;
    const padY = 12;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const span = Math.max(20, activeSeries.max - activeSeries.min);
    const minVal = activeSeries.min - span * 0.12;
    const maxVal = activeSeries.max + span * 0.12;
    const range = Math.max(1, maxVal - minVal);

    const coords = pts.map((p, idx) => {
      const x = pts.length === 1 ? width / 2 : padX + (idx / (pts.length - 1)) * innerW;
      const y = padY + (1 - (p.elo - minVal) / range) * innerH;
      return { x, y, point: p };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${height - 2} L${coords[0].x.toFixed(1)},${height - 2} Z`;

    return { coords, linePath, areaPath, width, height };
  }, [activeSeries]);

  if (!activeSeries || !geometry) return null;

  const focused =
    hoverIdx !== null && activeSeries.points[hoverIdx]
      ? activeSeries.points[hoverIdx]
      : activeSeries.points[activeSeries.points.length - 1];

  return (
    <div className="lm-insights-chart-box">
      <div className="lm-insights-chart-head">
        <div className="flex flex-wrap items-center gap-2">
          <span className="lm-insights-block-title">{t('Rating trend')}</span>
          <span className="lm-mono text-xs font-bold">{activeSeries.current}</span>
          <span
            className={`lm-profile-rating-prog ${
              activeSeries.delta > 0 ? 'is-up' : activeSeries.delta < 0 ? 'is-down' : ''
            }`}
          >
            {activeSeries.delta > 0 ? `+${activeSeries.delta}` : activeSeries.delta}
          </span>
          <span className="lm-rating">
            {t('Peak {elo}', { elo: activeSeries.peak })}
          </span>
        </div>

        {availableKeys.length > 1 && (
          <div className="lm-seg lm-insights-mini-seg">
            {availableKeys.map((tc) => (
              <button
                key={tc}
                type="button"
                onClick={() => {
                  setSelectedTc(tc);
                  setHoverIdx(null);
                }}
                className={activeTc === tc ? 'active' : ''}
              >
                {timeClassLabel(tc)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="lm-insights-svg-wrap">
        <svg viewBox={`0 0 ${geometry.width} ${geometry.height}`} className="lm-insights-svg">
          <defs>
            <linearGradient id="lm-rating-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--success)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--success)" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line
            x1="0"
            y1={geometry.height * 0.25}
            x2={geometry.width}
            y2={geometry.height * 0.25}
            stroke="var(--border)"
            strokeDasharray="3 3"
          />
          <line
            x1="0"
            y1={geometry.height * 0.55}
            x2={geometry.width}
            y2={geometry.height * 0.55}
            stroke="var(--border)"
            strokeDasharray="3 3"
          />
          <path d={geometry.areaPath} fill="url(#lm-rating-grad)" />
          <path
            d={geometry.linePath}
            fill="none"
            stroke="var(--success)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {geometry.coords.map((c, idx) => {
            const isSelected = hoverIdx === idx;
            const dotColor =
              c.point.outcome === 'win'
                ? 'var(--success)'
                : c.point.outcome === 'loss'
                  ? 'var(--red)'
                  : 'var(--text-muted)';
            return (
              <circle
                key={c.point.uid}
                cx={c.x}
                cy={c.y}
                r={isSelected ? 4.4 : geometry.coords.length > 35 ? 2.1 : 3}
                fill={dotColor}
                stroke="var(--panel)"
                strokeWidth="1"
                className="lm-insights-chart-dot"
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => {
                  setHoverIdx(idx);
                  if (c.point.playedAt && !c.point.uid.startsWith('rh-')) onSelectGame?.(c.point.uid);
                }}
              />
            );
          })}
        </svg>

        <div className="lm-insights-chart-meta">
          <span className="truncate">
            <strong className="lm-mono">{focused.elo}</strong> ·{' '}
            {t('vs {name}', { name: focused.opponent })}
          </span>
          <span className="shrink-0 text-[var(--text-faint)]">
            {formatGameDate(focused.playedAt, lang)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function GameLengthBars({ items }: { items: GameLengthInsight[] }) {
  const { t } = useI18n();
  const total = items.reduce((sum, i) => sum + i.games, 0);
  if (total === 0) return null;

  const labelFor = (id: GameLengthInsight['id']) => {
    if (id === 'short') return t('≤ 20 moves');
    if (id === 'medium') return t('21–40 moves');
    return t('41+ moves');
  };

  return (
    <div className="lm-insights-subcard">
      <div className="lm-insights-block-title">{t('Game length')}</div>
      <div className="lm-insights-rows">
        {items.map((item) => (
          <div key={item.id} className="lm-insights-len-row">
            <span className="lm-insights-len-label">{labelFor(item.id)}</span>
            <WdlStackedBar wins={item.wins} draws={item.draws} losses={item.losses} compact />
            <span className="lm-insights-len-val lm-mono">
              {item.games > 0 ? t('{pct}% W', { pct: item.winRate }) : '—'}
              <small> ({item.games})</small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
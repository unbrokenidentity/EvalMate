import { useEffect, useMemo, useState } from 'react';
import { Brain, ChevronDown, Clock, Play, RefreshCw, Search, Shuffle, X } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import { BOT_PRESETS } from '../types/bots';
import type { BotEra, BotLevelId, ColorChoice } from '../types/chess';
import type { GameVariant } from '../types/gameVariants';
import { TIME_CONTROL_PRESETS, type TimeControlId } from '../types/timeControl';
import type { MaiaStatus } from '../engine/maiaEngine';
import type { PassViewMode } from '../hooks/useLocalGame';
import { BotIcon } from './BotIcon';
import { Modal } from './Modal';
import { TimeControlPicker } from './TimeControlPicker';
import { VariantPicker } from './VariantPicker';

export type BotLobbyMode = 'masters' | 'maia' | 'pass';

interface BotLobbyProps {
  colorChoice: ColorChoice;
  onChangeColorChoice: (choice: ColorChoice) => void;
  onPlayBot: (botId: BotLevelId) => void;
  onPlayMaia: (elo: number) => void;
  maiaElo: number;
  onChangeMaiaElo: (elo: number) => void;
  isEngineReady: boolean;
  maiaStatus?: MaiaStatus;
  maiaProgress?: number;
  timeControlId: TimeControlId;
  onChangeTimeControlId: (id: TimeControlId) => void;
  variant: GameVariant;
  onChangeVariant: (variant: GameVariant) => void;
  initialMode?: BotLobbyMode;
  onModeChange?: (mode: BotLobbyMode) => void;
  passViewMode?: PassViewMode;
  onChangePassViewMode?: (mode: PassViewMode) => void;
  hasActiveLocalGame?: boolean;
  onStartPassAndPlay: () => void;
  onResumePassAndPlay?: () => void;
}

type EraFilter = 'all' | BotEra;

const COLOR_OPTIONS: Array<{ value: ColorChoice; label: string; icon: string }> = [
  { value: 'w', label: 'White', icon: '♔' },
  { value: 'random', label: 'Random', icon: '⚄' },
  { value: 'b', label: 'Black', icon: '♚' },
];

const MODE_LABELS: Record<BotLobbyMode, string> = {
  masters: 'Masters',
  maia: 'Maia AI',
  pass: 'Pass & Play',
};

const MAIA_PRESETS = [800, 1200, 1500, 1800, 2100, 2400];

export function BotLobby({
  colorChoice,
  onChangeColorChoice,
  onPlayBot,
  onPlayMaia,
  maiaElo,
  onChangeMaiaElo,
  maiaStatus,
  maiaProgress,
  timeControlId,
  onChangeTimeControlId,
  variant,
  onChangeVariant,
  initialMode = 'masters',
  onModeChange,
  passViewMode = 'auto',
  onChangePassViewMode,
  hasActiveLocalGame = false,
  onStartPassAndPlay,
  onResumePassAndPlay,
}: BotLobbyProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<BotLobbyMode>(initialMode);
  const [eraFilter, setEraFilter] = useState<EraFilter>('all');
  const [search, setSearch] = useState('');
  const [isSetupOpen, setIsSetupOpen] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const handleSelectMode = (nextMode: BotLobbyMode) => {
    setMode(nextMode);
    onModeChange?.(nextMode);
  };

  const filterTabs: Array<{ value: EraFilter; label: string; count: number }> = [
    { value: 'all', label: 'All', count: BOT_PRESETS.length },
    {
      value: 'champion',
      label: 'World Champions',
      count: BOT_PRESETS.filter((b) => b.era === 'champion').length,
    },
    {
      value: 'classic',
      label: 'Classics',
      count: BOT_PRESETS.filter((b) => b.era === 'classic').length,
    },
    {
      value: 'modern',
      label: 'Modern',
      count: BOT_PRESETS.filter((b) => b.era === 'modern').length,
    },
  ];

  const visibleBots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return BOT_PRESETS.filter((bot) => {
      if (eraFilter !== 'all' && bot.era !== eraFilter) return false;
      if (!q) return true;
      return (
        bot.name.toLowerCase().includes(q) ||
        bot.title.toLowerCase().includes(q) ||
        bot.styleLabel.toLowerCase().includes(q) ||
        bot.eloLabel.includes(q)
      );
    });
  }, [eraFilter, search]);

  const maiaTierLabel =
    maiaElo >= 2100 ? 'Master' : maiaElo >= 1500 ? 'Club' : maiaElo >= 1000 ? 'Casual' : 'Beginner';

  const activeColorOption =
    COLOR_OPTIONS.find((opt) => opt.value === colorChoice) ?? COLOR_OPTIONS[0];
  const activeTimePreset =
    TIME_CONTROL_PRESETS.find((p) => p.id === timeControlId) ?? TIME_CONTROL_PRESETS[2];
  const activeTimeLabel =
    activeTimePreset.id === 'none' ? t('No timer') : activeTimePreset.label;
  const activeVariantLabel = variant === 'chess960' ? t('Chess960') : t('Standard');

  return (
    <>
      <div className="lm-lobby">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Play')}</span>
            <span className="normal-case tracking-normal">
              {mode === 'masters'
                ? t('{count} opponents', { count: BOT_PRESETS.length })
                : mode === 'maia'
                  ? t('Maia-3 Neural')
                  : t('Local game')}
            </span>
          </div>

          <div className="lm-lobby-mode-bar">
            <div className="lm-seg lm-seg--wrap">
              {(['masters', 'maia', 'pass'] as const).map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectMode(m)}
                    className={`lm-seg-btn ${active ? 'active' : ''}`}
                    aria-pressed={active}
                  >
                    {t(MODE_LABELS[m])}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lm-lobby-top">
            <div>
              <h1 className="lm-lobby-title">
                {mode === 'maia'
                  ? t('Play vs Maia AI')
                  : mode === 'pass'
                    ? t('Pass & Play')
                    : t('Choose a legend')}
              </h1>
              <p className={`lm-lobby-sub ${mode === 'masters' ? 'lm-desktop-only' : ''}`}>
                {mode === 'maia'
                  ? t('Human-like neural chess engine trained on millions of real games. Pick any rating from 600 to 2600.')
                  : mode === 'pass'
                    ? t('Play on the same device with a friend, or try Chess960 random starting positions.')
                    : t('Challenge world champions and grandmasters powered by Rodent IV personalities and opening books.')}
              </p>
            </div>

            {mode !== 'pass' && (
              <div className="lm-lobby-side lm-desktop-only">
                <span className="lm-field-label">{t('Play as')}</span>
                <div className="lm-seg lm-seg--wrap">
                  {COLOR_OPTIONS.map((option) => {
                    const selected = colorChoice === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => onChangeColorChoice(option.value)}
                        className={selected ? 'active' : ''}
                        aria-pressed={selected}
                      >
                        <span aria-hidden="true">{option.icon}</span>
                        <span>{t(option.label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="lm-lobby-options lm-desktop-only">
            <TimeControlPicker
              value={timeControlId}
              onChange={onChangeTimeControlId}
              label={t('Time control')}
            />
            {mode !== 'maia' && (
              <VariantPicker value={variant} onChange={onChangeVariant} label={t('Variant')} />
            )}
          </div>

          <div className="lm-lobby-quick-bar lm-mobile-only">
            {mode !== 'pass' && (
              <button
                type="button"
                onClick={() => setIsSetupOpen(true)}
                className="lm-lobby-quick-chip"
              >
                <span aria-hidden="true">{activeColorOption.icon}</span>
                <span>{t(activeColorOption.label)}</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsSetupOpen(true)}
              className="lm-lobby-quick-chip"
            >
              <Clock className="h-3.5 w-3.5 opacity-75" />
              <span>{activeTimeLabel}</span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>
            {mode !== 'maia' && (
              <button
                type="button"
                onClick={() => setIsSetupOpen(true)}
                className="lm-lobby-quick-chip"
              >
                <Shuffle className="h-3.5 w-3.5 opacity-75" />
                <span>{activeVariantLabel}</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>
            )}
          </div>
        </section>

        {mode === 'pass' ? (
          <section className="lm-panel lm-pass-card">
            {onChangePassViewMode && (
              <div className="lm-lobby-side">
                <span className="lm-field-label">{t('Board mode')}</span>
                <div className="lm-seg lm-seg--wrap">
                  {(
                    [
                      { id: 'auto', label: 'Auto-flip' },
                      { id: 'tabletop', label: 'Face-to-face' },
                      { id: 'fixed', label: 'Fixed' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangePassViewMode(opt.id)}
                      className={passViewMode === opt.id ? 'active' : ''}
                      aria-pressed={passViewMode === opt.id}
                    >
                      {t(opt.label)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="lm-pass-actions">
              {hasActiveLocalGame && onResumePassAndPlay && (
                <button
                  type="button"
                  onClick={onResumePassAndPlay}
                  className="lm-btn lm-btn-accent"
                >
                  <RefreshCw className="h-3.5 w-3.5 fill-current" />
                  {t('Resume Pass & Play')}
                </button>
              )}
              <button
                type="button"
                onClick={onStartPassAndPlay}
                className="lm-btn lm-btn-accent"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {t('Start Pass & Play')}
              </button>
            </div>
            <p className="lm-lobby-sub">
              {t('Play on the same device with a friend, or try Chess960 random starting positions.')}
            </p>
          </section>
        ) : mode === 'maia' ? (
          <section className="lm-panel lm-maia-card">
            <div className="lm-panel-header">
              <span className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-[var(--green)]" />
                <span>{t('Maia-3 Rating')}</span>
              </span>
              {maiaStatus === 'loading' ? (
                <span className="lm-rating">
                  {t('Loading Maia-3… {progress}%', { progress: maiaProgress ?? 0 })}
                </span>
              ) : maiaStatus === 'ready' ? (
                <span className="lm-learn-done-pill">{t('Ready')}</span>
              ) : maiaStatus === 'error' ? (
                <span className="lm-rating text-[var(--red)]">{t('Offline / Retry on play')}</span>
              ) : (
                <span className="lm-rating">{t('Maia-3 Neural')}</span>
              )}
            </div>

            <div className="lm-maia-body">
              <div className="lm-maia-elo-head">
                <div>
                  <div className="lm-maia-elo-val lm-mono">{maiaElo}</div>
                  <div className="lm-maia-elo-sub">{t(maiaTierLabel)}</div>
                </div>
                <span className="lm-bot-style">{t('Standard chess')}</span>
              </div>

              <div className="lm-maia-slider-wrap">
                <input
                  type="range"
                  min={600}
                  max={2600}
                  step={50}
                  value={maiaElo}
                  onChange={(e) => onChangeMaiaElo(Number(e.target.value))}
                  className="lm-maia-slider"
                  aria-label={t('Maia rating')}
                />
                <div className="lm-maia-scale lm-mono">
                  <span>600</span>
                  <span>1100</span>
                  <span>1600</span>
                  <span>2100</span>
                  <span>2600</span>
                </div>
              </div>

              <div className="lm-maia-presets">
                {MAIA_PRESETS.map((presetElo) => (
                  <button
                    key={presetElo}
                    type="button"
                    onClick={() => onChangeMaiaElo(presetElo)}
                    className={`lm-btn lm-btn-sm ${maiaElo === presetElo ? 'lm-btn-primary' : ''}`}
                  >
                    {presetElo}
                  </button>
                ))}
              </div>

              <div className="lm-maia-actions">
                <button
                  type="button"
                  onClick={() => onPlayMaia(maiaElo)}
                  className="lm-btn lm-btn-accent lm-home-play-btn"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{t('Play vs Maia ({elo})', { elo: maiaElo })}</span>
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="lm-panel">
            <div className="lm-panel-header !px-2 lm-studio-catalog-head">
              <div className="lm-tabs lm-tabs--flat lm-studio-cat-tabs">
                {filterTabs.map((tab) => {
                  const active = eraFilter === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      onClick={() => setEraFilter(tab.value)}
                      className={`lm-tab ${active ? 'active' : ''}`}
                      aria-pressed={active}
                    >
                      <span>{t(tab.label)}</span>
                      <span className="lm-count">{tab.count}</span>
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
                    aria-label={t('Search opponents')}
                  />
                </div>
              </div>
            </div>

            {visibleBots.length === 0 ? (
              <div className="lm-empty py-8">{t('No opponents found.')}</div>
            ) : (
              <ul key={eraFilter} className="lm-bot-list lm-tab-enter">
                {visibleBots.map((bot) => (
                  <li key={bot.id} className="lm-bot-row">
                    <BotIcon botId={bot.id} avatarUrl={bot.avatarUrl} className="lm-bot-avatar" />

                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{bot.name}</span>
                        <span className="lm-rating">{bot.eloLabel}</span>
                        {bot.years && (
                          <span className="lm-bot-years">{bot.years}</span>
                        )}
                      </div>
                      <div className="lm-bot-desc">{t(bot.description)}</div>
                    </div>

                    <div className="lm-bot-meta">
                      <span className="lm-bot-style">{t(bot.styleLabel)}</span>
                      <span className="lm-rating lm-desktop-only">{t('Rodent IV')}</span>
                      <button
                        type="button"
                        onClick={() => onPlayBot(bot.id)}
                        className="lm-btn lm-btn-accent lm-btn-sm"
                        title={t('Play {name} ({elo})', { name: bot.name, elo: bot.eloLabel })}
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span>{t('Play')}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <Modal
        open={isSetupOpen}
        onClose={() => setIsSetupOpen(false)}
        label={t('Match setup')}
        variant="sheet"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Match setup')}</h2>
          <button
            type="button"
            onClick={() => setIsSetupOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-puzzle-filters">
          {mode !== 'pass' && (
            <div className="lm-lobby-side">
              <span className="lm-field-label">{t('Play as')}</span>
              <div className="lm-seg lm-seg--wrap">
                {COLOR_OPTIONS.map((option) => {
                  const selected = colorChoice === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onChangeColorChoice(option.value)}
                      className={selected ? 'active' : ''}
                      aria-pressed={selected}
                    >
                      <span aria-hidden="true">{option.icon}</span>
                      <span>{t(option.label)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <TimeControlPicker
            value={timeControlId}
            onChange={onChangeTimeControlId}
            label={t('Time control')}
          />

          {mode !== 'maia' && (
            <VariantPicker value={variant} onChange={onChangeVariant} label={t('Variant')} />
          )}
        </div>

        <div className="lm-dialog-footer">
          <button
            type="button"
            onClick={() => setIsSetupOpen(false)}
            className="lm-btn lm-btn-primary lm-btn-block"
          >
            {t('Done')}
          </button>
        </div>
      </Modal>
    </>
  );
}
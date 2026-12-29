import { useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import { BOT_PRESETS, type BotLevelId, type ColorChoice } from '../types/chess';
import type { GameVariant } from '../types/gameVariants';
import type { TimeControlId } from '../types/timeControl';
import type { MaiaStatus } from '../engine/maiaEngine';
import { BotIcon } from './BotIcon';
import { TimeControlPicker } from './TimeControlPicker';
import { VariantPicker } from './VariantPicker';

interface BotLobbyProps {
  colorChoice: ColorChoice;
  onChangeColorChoice: (choice: ColorChoice) => void;
  onPlayBot: (botId: BotLevelId) => void;
  isEngineReady: boolean;
  maiaStatus?: MaiaStatus;
  maiaProgress?: number;
  timeControlId: TimeControlId;
  onChangeTimeControlId: (id: TimeControlId) => void;
  variant: GameVariant;
  onChangeVariant: (variant: GameVariant) => void;
  initialMode?: 'bot' | 'pass';
  hasActiveLocalGame?: boolean;
  onStartPassAndPlay: () => void;
  onResumePassAndPlay?: () => void;
}

type TierFilter = 'all' | 1 | 2 | 3;

const COLOR_OPTIONS: Array<{ value: ColorChoice; label: string; icon: string }> = [
  { value: 'w', label: 'White', icon: '♔' },
  { value: 'random', label: 'Random', icon: '⚄' },
  { value: 'b', label: 'Black', icon: '♚' },
];

const MODE_LABELS: Record<'bot' | 'pass', string> = {
  bot: 'vs Computer',
  pass: 'Pass & Play',
};

export function BotLobby({
  colorChoice,
  onChangeColorChoice,
  onPlayBot,
  isEngineReady,
  maiaStatus,
  maiaProgress,
  timeControlId,
  onChangeTimeControlId,
  variant,
  onChangeVariant,
  initialMode = 'bot',
  hasActiveLocalGame = false,
  onStartPassAndPlay,
  onResumePassAndPlay,
}: BotLobbyProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'bot' | 'pass'>(initialMode);
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');

  const filterTabs: Array<{ value: TierFilter; label: string; count: number }> = [
    { value: 'all', label: 'All', count: BOT_PRESETS.length },
    { value: 1, label: 'Beginner', count: BOT_PRESETS.filter((b) => b.tier === 1).length },
    { value: 2, label: 'Club', count: BOT_PRESETS.filter((b) => b.tier === 2).length },
    { value: 3, label: 'Master', count: BOT_PRESETS.filter((b) => b.tier === 3).length },
  ];

  const visibleBots =
    tierFilter === 'all' ? BOT_PRESETS : BOT_PRESETS.filter((b) => b.tier === tierFilter);

  return (
    <div className="lm-lobby">
      <section className="lm-panel">
        <div className="lm-panel-header">
          <span>{t('Play with the computer')}</span>
          <span className="normal-case tracking-normal">
            {t('{count} opponents', { count: BOT_PRESETS.length })}
          </span>
        </div>

        <div className="lm-lobby-mode-bar">
          <div className="lm-seg lm-seg--wrap">
            {(['bot', 'pass'] as const).map((m) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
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
            <h1 className="lm-lobby-title">{t('Choose an opponent')}</h1>
            <p className="lm-lobby-sub">
              {t(
                'Pick a side, then challenge a bot. Games run locally in your browser with Stockfish 19 - no account needed.'
              )}
            </p>
          </div>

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
        </div>
      </section>

      <div className="lm-lobby-options">
        <TimeControlPicker
          value={timeControlId}
          onChange={onChangeTimeControlId}
          label={t('Time control')}
        />
        <VariantPicker value={variant} onChange={onChangeVariant} label={t('Variant')} />
      </div>

      {mode === 'pass' ? (
        <section className="lm-panel lm-pass-card">
          <div className="lm-pass-actions">
            {hasActiveLocalGame && onResumePassAndPlay ? (
              <button
                type="button"
                disabled={!isEngineReady}
                onClick={onResumePassAndPlay}
                className="lm-btn lm-btn-primary"
              >
                <RefreshCw className="h-3.5 w-3.5 fill-current" />
                {t('Resume Pass & Play')}
              </button>
            ) : (
              <button
                type="button"
                disabled={!isEngineReady}
                onClick={onStartPassAndPlay}
                className="lm-btn lm-btn-primary"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {t('Start Pass & Play')}
              </button>
            )}
          </div>
          <p className="lm-lobby-sub">
            {t(
              'Play on the same device with a friend, or try Chess960 random starting positions.'
            )}
          </p>
        </section>
      ) : (
        <section className="lm-panel">
          <div className="lm-panel-header !px-2">
            <div className="lm-tabs lm-tabs--flat">
              {filterTabs.map((tab) => {
                const active = tierFilter === tab.value;
                return (
                  <button
                    key={String(tab.value)}
                    type="button"
                    onClick={() => setTierFilter(tab.value)}
                    className={`lm-tab ${active ? 'active' : ''}`}
                    aria-pressed={active}
                  >
                    <span>{t(tab.label)}</span>
                    <span className="lm-count">{tab.count}</span>
                  </button>
                );
              })}
            </div>
            {maiaStatus === 'loading' ? (
              <span className="lm-rating">
                {t('Loading Maia-3… {progress}%', { progress: maiaProgress ?? 0 })}
              </span>
            ) : maiaStatus === 'ready' ? (
              <span className="lm-rating">{t('Maia-3 Neural')}</span>
            ) : null}
          </div>

          <ul key={tierFilter} className="lm-bot-list lm-tab-enter">
            {visibleBots.map((bot) => (
              <li key={bot.id} className="lm-bot-row">
                <BotIcon botId={bot.id} className="lm-bot-avatar" />

                <div className="lm-bot-info">
                  <div className="lm-bot-name">
                    <span>{bot.name}</span>
                    <span className="lm-rating">{bot.eloLabel}</span>
                  </div>
                  <div className="lm-bot-desc">{t(bot.description)}</div>
                </div>

                <div className="lm-bot-meta">
                  <span className="lm-bot-style">{t(bot.styleLabel)}</span>
                  <span className="lm-rating">
                    {bot.id === 'titan' ? 'Stockfish 19' : 'Maia-3'}
                  </span>
                  <button
                    type="button"
                    disabled={!isEngineReady}
                    onClick={() => onPlayBot(bot.id)}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                    title={t('Play {name} ({elo})', { name: bot.name, elo: bot.eloLabel })}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>{t('Play')}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

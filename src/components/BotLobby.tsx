import { useState } from 'react';
import { Play } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import { BOT_PRESETS, type BotLevelId, type ColorChoice } from '../types/chess';
import { BotIcon } from './BotIcon';

interface BotLobbyProps {
  colorChoice: ColorChoice;
  onChangeColorChoice: (choice: ColorChoice) => void;
  onPlayBot: (botId: BotLevelId) => void;
  isEngineReady: boolean;
}

type TierFilter = 'all' | 1 | 2 | 3;

const COLOR_OPTIONS: Array<{ value: ColorChoice; label: string; icon: string }> = [
  { value: 'w', label: 'White', icon: '♔' },
  { value: 'random', label: 'Random', icon: '⚄' },
  { value: 'b', label: 'Black', icon: '♚' },
];

export function BotLobby({
  colorChoice,
  onChangeColorChoice,
  onPlayBot,
  isEngineReady,
}: BotLobbyProps) {
  const { t } = useI18n();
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
            <div className="lm-seg">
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
    </div>
  );
}
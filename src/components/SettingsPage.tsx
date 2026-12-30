import { useState } from 'react';
import { ArrowLeft, Check, Cpu, Gamepad2, Grid, Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { LANGUAGES, useI18n } from '../i18n/locales';
import type { GameSettings } from '../hooks/useGameSettings';
import type { Theme } from '../hooks/useTheme';
import {
  BOARD_THEMES,
  PIECE_SETS,
  type BoardThemeId,
  type PieceSetId,
} from '../types/chess';

type SettingsTab = 'theme' | 'board' | 'gameplay' | 'analysis';

interface SettingsPageProps {
  theme: Theme;
  onSetTheme: (theme: Theme) => void;
  accentColor: string | null;
  onSetAccentColor: (color: string | null) => void;
  settings: GameSettings;
  onSetBoardThemeId: (id: BoardThemeId) => void;
  onSetPieceSetId: (id: PieceSetId) => void;
  onUpdateSetting: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void;
  hasActiveGame: boolean;
  onBack: () => void;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Palette }> = [
  { id: 'theme', label: 'General', icon: Palette },
  { id: 'board', label: 'Board & Pieces', icon: Grid },
  { id: 'gameplay', label: 'Gameplay', icon: Gamepad2 },
  { id: 'analysis', label: 'Engine & Eval', icon: Cpu },
];

const ACCENT_PRESETS: Array<{ id: string; hex: string | null; preview: string; label: string }> = [
  { id: 'default', hex: null, preview: '#22c55e', label: 'Default' },
  { id: 'emerald', hex: '#10b981', preview: '#10b981', label: 'Emerald' },
  { id: 'teal', hex: '#14b8a6', preview: '#14b8a6', label: 'Teal' },
  { id: 'blue', hex: '#3b82f6', preview: '#3b82f6', label: 'Blue' },
  { id: 'indigo', hex: '#6366f1', preview: '#6366f1', label: 'Indigo' },
  { id: 'violet', hex: '#8b5cf6', preview: '#8b5cf6', label: 'Violet' },
  { id: 'rose', hex: '#f43f5e', preview: '#f43f5e', label: 'Rose' },
  { id: 'orange', hex: '#f97316', preview: '#f97316', label: 'Orange' },
  { id: 'amber', hex: '#eab308', preview: '#eab308', label: 'Amber' },
];

const PREVIEW_GRID: Array<Array<string | null>> = [
  ['bR', 'bN', 'bB', 'bQ'],
  ['bP', 'bP', null, 'bP'],
  [null, null, 'wP', null],
  ['wR', 'wN', 'wB', 'wQ'],
];

function SettingSwitch({
  checked,
  onChange,
  title,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  description: string;
}) {
  return (
    <label className="lm-check-row lm-check-row--switch">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="lm-sr-only"
      />
      <span className="lm-check-copy">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <span className={`lm-switch ${checked ? 'is-on' : ''}`} aria-hidden="true">
        <span className="lm-switch-thumb" />
      </span>
    </label>
  );
}

export function SettingsPage({
  theme,
  onSetTheme,
  accentColor,
  onSetAccentColor,
  settings,
  onSetBoardThemeId,
  onSetPieceSetId,
  onUpdateSetting,
  hasActiveGame,
  onBack,
}: SettingsPageProps) {
  const { lang, setLang, t } = useI18n();
  const [tab, setTab] = useState<SettingsTab>('theme');
  const activeBoard =
    BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const activePieceSet =
    PIECE_SETS.find((p) => p.id === settings.pieceSetId) ?? PIECE_SETS[0];
  const defaultAccentHex = theme === 'light' ? '#15803d' : '#22c55e';
  const pickerHex = accentColor ?? defaultAccentHex;

  return (
    <div className="lm-settings-page">
      <div className="lm-settings-top">
        <h1 className="lm-lobby-title">{t('Settings')}</h1>
        <button type="button" onClick={onBack} className="lm-btn lm-btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{hasActiveGame ? t('Back to game') : t('Back to lobby')}</span>
        </button>
      </div>

      <div className="lm-settings-shell">
        <nav className="lm-panel lm-settings-nav" aria-label={t('Settings categories')}>
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`lm-settings-tab ${active ? 'active' : ''}`}
              >
                <Icon className="h-4 w-4" />
                <span>{t(item.label)}</span>
              </button>
            );
          })}
        </nav>

        <section className="lm-panel lm-settings-content">
          <div className="lm-panel-header">
            <span>{t(TABS.find((item) => item.id === tab)?.label ?? 'Settings')}</span>
          </div>

          <div key={tab} className="lm-panel-body lm-settings lm-tab-enter">
            {tab === 'theme' && (
              <>
                <section>
                  <h2 className="lm-section-title">{t('Language')}</h2>
                  <div className="lm-seg">
                    {LANGUAGES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLang(item.id)}
                        className={lang === item.id ? 'active' : ''}
                      >
                        <span>{item.nativeLabel}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">{t('Theme')}</h2>
                  <div className="lm-seg lm-seg--wrap">
                    <button
                      type="button"
                      onClick={() => onSetTheme('light')}
                      className={theme === 'light' ? 'active' : ''}
                    >
                      <Sun className="h-3.5 w-3.5" />
                      <span>{t('Light')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetTheme('dark')}
                      className={theme === 'dark' ? 'active' : ''}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      <span>{t('Dark')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetTheme('black')}
                      className={theme === 'black' ? 'active' : ''}
                    >
                      <span className="lm-theme-dot lm-theme-dot--black" aria-hidden="true" />
                      <span>{t('Pure black')}</span>
                    </button>
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">{t('Accent color')}</h2>
                  <div className="lm-accent-controls">
                    <div className="lm-accent-swatches">
                      {ACCENT_PRESETS.map((preset) => {
                        const isSelected =
                          preset.hex === null
                            ? accentColor === null
                            : accentColor === preset.hex;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onSetAccentColor(preset.hex)}
                            className={`lm-accent-swatch ${isSelected ? 'active' : ''}`}
                            aria-label={t(preset.label)}
                            title={t(preset.label)}
                          >
                            <span
                              className="lm-accent-swatch-fill"
                              style={{ backgroundColor: preset.preview }}
                            >
                              {isSelected && <Check className="h-3.5 w-3.5" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="lm-accent-picker-row">
                      <label className="lm-accent-picker">
                        <input
                          type="color"
                          value={pickerHex}
                          onChange={(e) => onSetAccentColor(e.target.value)}
                          className="lm-accent-native"
                          aria-label={t('Accent color')}
                        />
                        <span
                          className="lm-accent-picker-dot"
                          style={{ backgroundColor: pickerHex }}
                          aria-hidden="true"
                        />
                        <span>{t('Custom')}</span>
                        <span className="lm-mono lm-accent-hex">
                          {pickerHex.toUpperCase()}
                        </span>
                      </label>

                      {accentColor !== null && (
                        <button
                          type="button"
                          onClick={() => onSetAccentColor(null)}
                          className="lm-btn lm-btn-sm"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>{t('Reset')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              </>
            )}

            {tab === 'board' && (
              <>
                <section>
                  <h2 className="lm-section-title">{t('Preview')}</h2>
                  <div className="lm-board-preview-wrap">
                    <div className="lm-board-preview">
                      {PREVIEW_GRID.map((row, r) =>
                        row.map((piece, c) => {
                          const isLight = (r + c) % 2 === 0;
                          const isHighlighted =
                            settings.highlightLastMove &&
                            ((r === 2 && c === 2) || (r === 3 && c === 2));
                          return (
                            <div
                              key={`${r}-${c}`}
                              className="lm-board-preview-sq"
                              style={{
                                backgroundColor: isLight ? activeBoard.light : activeBoard.dark,
                              }}
                            >
                              {isHighlighted && (
                                <span
                                  className="lm-board-preview-hl"
                                  style={{
                                    backgroundColor:
                                      activeBoard.lastMove ?? 'rgba(155, 199, 0, 0.41)',
                                  }}
                                />
                              )}
                              {piece && (
                                <img
                                  src={`/pieces/${settings.pieceSetId}/${piece}.svg`}
                                  alt=""
                                  draggable={false}
                                />
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                    <div className="lm-board-preview-info">
                      <div className="lm-board-preview-name">{t(activeBoard.name)}</div>
                      <div className="lm-board-preview-sub">
                        {t('{name} pieces', { name: t(activePieceSet.name) })}
                      </div>
                    </div>
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">{t('Board palette')}</h2>
                  <div className="lm-theme-grid">
                    {BOARD_THEMES.map((bt) => (
                      <button
                        key={bt.id}
                        type="button"
                        onClick={() => onSetBoardThemeId(bt.id)}
                        className={`lm-theme ${settings.boardThemeId === bt.id ? 'active' : ''}`}
                      >
                        <span className="lm-theme-preview" aria-hidden="true">
                          <span style={{ backgroundColor: bt.light }} />
                          <span style={{ backgroundColor: bt.dark }} />
                          <span style={{ backgroundColor: bt.dark }} />
                          <span style={{ backgroundColor: bt.light }} />
                        </span>
                        <span>{t(bt.name)}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">{t('Piece set')}</h2>
                  <div className="lm-piece-grid">
                    {PIECE_SETS.map((ps) => (
                      <button
                        key={ps.id}
                        type="button"
                        onClick={() => onSetPieceSetId(ps.id)}
                        className={`lm-piece-card ${settings.pieceSetId === ps.id ? 'active' : ''}`}
                      >
                        <span className="lm-piece-card-icons" aria-hidden="true">
                          <img src={`/pieces/${ps.id}/wN.svg`} alt="" draggable={false} />
                          <img src={`/pieces/${ps.id}/bQ.svg`} alt="" draggable={false} />
                        </span>
                        <span>{t(ps.name)}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">{t('Display')}</h2>
                  <SettingSwitch
                    checked={settings.showCoordinates}
                    onChange={(v) => onUpdateSetting('showCoordinates', v)}
                    title={t('Board coordinates')}
                    description={t('Show rank and file labels (a–h, 1–8).')}
                  />
                  <SettingSwitch
                    checked={settings.highlightLastMove}
                    onChange={(v) => onUpdateSetting('highlightLastMove', v)}
                    title={t('Highlight last move')}
                    description={t('Mark the origin and destination squares of the previous move.')}
                  />
                  <SettingSwitch
                    checked={settings.pieceAnimation}
                    onChange={(v) => onUpdateSetting('pieceAnimation', v)}
                    title={t('Piece animations')}
                    description={t('Smoothly slide pieces when moving on the board.')}
                  />
                  <SettingSwitch
                    checked={settings.figurineNotation}
                    onChange={(v) => onUpdateSetting('figurineNotation', v)}
                    title={t('Figurine notation')}
                    description={t('Show piece icons instead of letters in move lists (♘f3).')}
                  />
                </section>
              </>
            )}

            {tab === 'gameplay' && (
              <section>
                <SettingSwitch
                  checked={settings.soundEnabled}
                  onChange={(v) => onUpdateSetting('soundEnabled', v)}
                  title={t('Move sounds')}
                  description={t('Play sound effects for moves, captures, checks, and game end.')}
                />
                <SettingSwitch
                  checked={settings.premovesEnabled}
                  onChange={(v) => onUpdateSetting('premovesEnabled', v)}
                  title={t('Premoves')}
                  description={t('Queue a move while the bot is thinking.')}
                />
                <SettingSwitch
                  checked={settings.autoQueen}
                  onChange={(v) => onUpdateSetting('autoQueen', v)}
                  title={t('Always promote to Queen')}
                  description={t('Skip the promotion picker and automatically promote pawns to a queen.')}
                />
              </section>
            )}

            {tab === 'analysis' && (
              <section>
                <SettingSwitch
                  checked={settings.showEvalBar}
                  onChange={(v) => onUpdateSetting('showEvalBar', v)}
                  title={t('Evaluation bar')}
                  description={t('Show real-time Stockfish advantage bar beside the board.')}
                />
                <SettingSwitch
                  checked={settings.moveAnalysisEnabled}
                  onChange={(v) => onUpdateSetting('moveAnalysisEnabled', v)}
                  title={t('Live move evaluation')}
                  description={t('Rate your moves with badges and short explanations while you play.')}
                />
                <SettingSwitch
                  checked={settings.showBestMoveArrow}
                  onChange={(v) => onUpdateSetting('showBestMoveArrow', v)}
                  title={t('Best move arrow on mistakes')}
                  description={t('Show the best move arrow when you make an inaccuracy, mistake, or miss.')}
                />

                <section className="mt-4">
                  <h2 className="lm-section-title">{t('Review depth')}</h2>
                  <div className="lm-seg lm-seg--wrap">
                    {([12, 14, 16] as const).map((depth) => (
                      <button
                        key={depth}
                        type="button"
                        onClick={() => onUpdateSetting('reviewDepth', depth)}
                        className={settings.reviewDepth === depth ? 'active' : ''}
                      >
                        <span>
                          {depth === 12
                            ? t('Fast · depth 12')
                            : depth === 14
                              ? t('Balanced · depth 14')
                              : t('Deep · depth 16')}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="lm-muted mt-2 text-xs">
                    {t('Choose how deep Stockfish analyzes each move during game review.')}
                  </p>
                </section>
              </section>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
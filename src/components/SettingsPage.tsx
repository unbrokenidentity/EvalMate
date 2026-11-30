import { useState } from 'react';
import { ArrowLeft, Cpu, Gamepad2, Grid, Moon, Palette, Sun } from 'lucide-react';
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
  settings: GameSettings;
  onSetBoardThemeId: (id: BoardThemeId) => void;
  onSetPieceSetId: (id: PieceSetId) => void;
  onUpdateSetting: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void;
  hasActiveGame: boolean;
  onBack: () => void;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Palette }> = [
  { id: 'theme', label: 'Theme', icon: Palette },
  { id: 'board', label: 'Board & Pieces', icon: Grid },
  { id: 'gameplay', label: 'Gameplay', icon: Gamepad2 },
  { id: 'analysis', label: 'Engine & Eval', icon: Cpu },
];

const PREVIEW_GRID: Array<Array<string | null>> = [
  ['bR', 'bN', 'bB', 'bQ'],
  ['bP', 'bP', null, 'bP'],
  [null, null, 'wP', null],
  ['wR', 'wN', 'wB', 'wQ'],
];

export function SettingsPage({
  theme,
  onSetTheme,
  settings,
  onSetBoardThemeId,
  onSetPieceSetId,
  onUpdateSetting,
  hasActiveGame,
  onBack,
}: SettingsPageProps) {
  const [tab, setTab] = useState<SettingsTab>('theme');
  const activeBoard =
    BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  return (
    <div className="lm-settings-page">
      <div className="lm-settings-top">
        <h1 className="lm-lobby-title">Settings</h1>
        <button type="button" onClick={onBack} className="lm-btn lm-btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{hasActiveGame ? 'Back to game' : 'Back to lobby'}</span>
        </button>
      </div>

      <div className="lm-settings-shell">
        <nav className="lm-panel lm-settings-nav" aria-label="Settings categories">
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
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <section className="lm-panel lm-settings-content">
          <div className="lm-panel-header">
            <span>{TABS.find((t) => t.id === tab)?.label}</span>
          </div>

          <div key={tab} className="lm-panel-body lm-settings lm-tab-enter">
            {tab === 'theme' && (
              <section>
                <div className="lm-seg">
                  {(['light', 'dark'] as const).map((t) => {
                    const Icon = t === 'light' ? Sun : Moon;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onSetTheme(t)}
                        className={theme === t ? 'active' : ''}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{t === 'light' ? 'Light' : 'Dark'}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {tab === 'board' && (
              <>
                <section>
                  <h2 className="lm-section-title">Preview</h2>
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
                      <div className="lm-board-preview-name">{activeBoard.name}</div>
                      <div className="lm-board-preview-sub">
                        {PIECE_SETS.find((p) => p.id === settings.pieceSetId)?.name} pieces
                      </div>
                    </div>
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">Board palette</h2>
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
                        <span>{bt.name}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">Piece set</h2>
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
                        <span>{ps.name}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="lm-section-title">Display</h2>
                  <label className="lm-check-row">
                    <input
                      type="checkbox"
                      checked={settings.showCoordinates}
                      onChange={(e) => onUpdateSetting('showCoordinates', e.target.checked)}
                    />
                    <span>
                      <strong>Board coordinates</strong>
                      <small>Show rank and file labels (a–h, 1–8).</small>
                    </span>
                  </label>

                  <label className="lm-check-row">
                    <input
                      type="checkbox"
                      checked={settings.highlightLastMove}
                      onChange={(e) => onUpdateSetting('highlightLastMove', e.target.checked)}
                    />
                    <span>
                      <strong>Highlight last move</strong>
                      <small>Mark the origin and destination squares of the previous move.</small>
                    </span>
                  </label>

                  <label className="lm-check-row">
                    <input
                      type="checkbox"
                      checked={settings.pieceAnimation}
                      onChange={(e) => onUpdateSetting('pieceAnimation', e.target.checked)}
                    />
                    <span>
                      <strong>Piece animations</strong>
                      <small>Smoothly slide pieces when moving on the board.</small>
                    </span>
                  </label>
                </section>
              </>
            )}

            {tab === 'gameplay' && (
              <section>
                <label className="lm-check-row">
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => onUpdateSetting('soundEnabled', e.target.checked)}
                  />
                  <span>
                    <strong>Move sounds</strong>
                    <small>Play sound effects for moves, captures, checks, and game end.</small>
                  </span>
                </label>

                <label className="lm-check-row">
                  <input
                    type="checkbox"
                    checked={settings.premovesEnabled}
                    onChange={(e) => onUpdateSetting('premovesEnabled', e.target.checked)}
                  />
                  <span>
                    <strong>Premoves</strong>
                    <small>Queue a move while the bot is thinking.</small>
                  </span>
                </label>

                <label className="lm-check-row">
                  <input
                    type="checkbox"
                    checked={settings.autoQueen}
                    onChange={(e) => onUpdateSetting('autoQueen', e.target.checked)}
                  />
                  <span>
                    <strong>Always promote to Queen</strong>
                    <small>Skip the promotion picker and automatically promote pawns to a queen.</small>
                  </span>
                </label>
              </section>
            )}

            {tab === 'analysis' && (
              <section>
                <label className="lm-check-row">
                  <input
                    type="checkbox"
                    checked={settings.showEvalBar}
                    onChange={(e) => onUpdateSetting('showEvalBar', e.target.checked)}
                  />
                  <span>
                    <strong>Evaluation bar</strong>
                    <small>Show real-time Stockfish advantage bar beside the board.</small>
                  </span>
                </label>

                <label className="lm-check-row">
                  <input
                    type="checkbox"
                    checked={settings.moveAnalysisEnabled}
                    onChange={(e) => onUpdateSetting('moveAnalysisEnabled', e.target.checked)}
                  />
                  <span>
                    <strong>Live move evaluation</strong>
                    <small>Rate your moves with badges and short explanations while you play.</small>
                  </span>
                </label>
              </section>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

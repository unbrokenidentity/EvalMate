import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from '@lichess-org/chessground/api';
import type { Color, Role } from '@lichess-org/chessground/types';
import {
  ArrowUpDown,
  BarChart3,
  Check,
  Copy,
  Eraser,
  Hand,
  RotateCcw,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { useI18n } from '../i18n/locales';
import { BOARD_THEMES, BOT_PRESETS, type BotLevelId } from '../types/chess';
import {
  buildEditorFen,
  detectStandardCastlingAvailability,
  EMPTY_PLACEMENT,
  parseEditorFen,
  STANDARD_FEN,
  STANDARD_PLACEMENT,
  validateEditorPosition,
  type CastlingFlags,
  type EditorPositionState,
} from '../utils/fenEditor';
import { BoardTopBar } from './BoardTopBar';
import { BoardEditorBoard, type EditorTool } from './BoardEditorBoard';
import { Modal } from './Modal';
import { SelectPicker } from './SelectPicker';

interface BoardEditorWorkspaceProps {
  settings: GameSettings;
  initialFen?: string | null;
  onAnalyzePosition: (fen: string) => void;
  onPlayVsBotFromFen: (fen: string, side: 'w' | 'b', botId: BotLevelId) => void;
  onBack?: () => void;
}

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];

function createInitialState(initialFen?: string | null): EditorPositionState {
  if (initialFen) {
    const parsed = parseEditorFen(initialFen);
    if (parsed) return parsed;
  }
  return {
    placement: STANDARD_PLACEMENT,
    turn: 'w',
    castling: { K: true, Q: true, k: true, q: true },
    epSquare: '-',
  };
}

export function BoardEditorWorkspace({
  settings,
  initialFen = null,
  onAnalyzePosition,
  onPlayVsBotFromFen,
  onBack,
}: BoardEditorWorkspaceProps) {
  const { t } = useI18n();
  const [posState, setPosState] = useState<EditorPositionState>(() =>
    createInitialState(initialFen)
  );
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [tool, setTool] = useState<EditorTool>({ kind: 'move' });
  const [fenInput, setFenInput] = useState(() => buildEditorFen(createInitialState(initialFen)));
  const [copiedFen, setCopiedFen] = useState(false);

  const [isPlayModalOpen, setIsPlayModalOpen] = useState(false);
  const [chosenSide, setChosenSide] = useState<'w' | 'b'>('w');
  const [chosenBotId, setChosenBotId] = useState<BotLevelId>('tal');

  const cgApiRef = useRef<Api | null>(null);

  useEffect(() => {
    if (!initialFen) return;
    const next = createInitialState(initialFen);
    setPosState(next);
    setFenInput(buildEditorFen(next));
  }, [initialFen]);

  const currentFen = useMemo(() => buildEditorFen(posState), [posState]);
  const validation = useMemo(() => validateEditorPosition(posState), [posState]);
  const castlingAvail = useMemo(
    () => detectStandardCastlingAvailability(posState.placement),
    [posState.placement]
  );

  useEffect(() => {
    setFenInput(currentFen);
  }, [currentFen]);

  useEffect(() => {
    if (!copiedFen) return;
    const timer = window.setTimeout(() => setCopiedFen(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copiedFen]);

  const handlePlacementChange = useCallback((nextPlacement: string) => {
    setPosState((prev) => {
      const avail = detectStandardCastlingAvailability(nextPlacement);
      return {
        ...prev,
        placement: nextPlacement,
        castling: {
          K: prev.castling.K && avail.K,
          Q: prev.castling.Q && avail.Q,
          k: prev.castling.k && avail.k,
          q: prev.castling.q && avail.q,
        },
      };
    });
  }, []);

  const handleFenInputChange = useCallback((value: string) => {
    setFenInput(value);
    const parsed = parseEditorFen(value);
    if (parsed) {
      setPosState(parsed);
    }
  }, []);

  const handleCopyFen = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(currentFen);
      setCopiedFen(true);
    } catch {
      // ignore clipboard errors
    }
  }, [currentFen]);

  const toggleCastling = useCallback((key: keyof CastlingFlags) => {
    setPosState((prev) => ({
      ...prev,
      castling: { ...prev.castling, [key]: !prev.castling[key] },
    }));
  }, []);

  const startPaletteDrag = useCallback(
    (color: Color, role: Role, event: React.PointerEvent<HTMLButtonElement>) => {
      setTool({ kind: 'piece', color, role });
      cgApiRef.current?.dragNewPiece({ color, role }, event.nativeEvent);
    },
    []
  );

  const renderPaletteRow = (color: Color) => (
    <div className="lm-ed-palette">
      {ROLES.map((role) => {
        const active =
          tool.kind === 'piece' && tool.color === color && tool.role === role;
        return (
          <button
            key={`${color}-${role}`}
            type="button"
            onPointerDown={(e) => startPaletteDrag(color, role, e)}
            onClick={() => setTool({ kind: 'piece', color, role })}
            className={`lm-ed-piece-btn ${active ? 'active' : ''}`}
            aria-label={`${t(color === 'white' ? 'White' : 'Black')} ${t(
              role.charAt(0).toUpperCase() + role.slice(1)
            )}`}
            title={`${t(color === 'white' ? 'White' : 'Black')} ${t(
              role.charAt(0).toUpperCase() + role.slice(1)
            )}`}
          >
            <span className="cg-wrap lm-ed-piece-cg">
              <span
                dangerouslySetInnerHTML={{
                  __html: `<piece class="${role} ${color}"></piece>`,
                }}
              />
            </span>
          </button>
        );
      })}
    </div>
  );

  const topColor: Color = boardOrientation === 'white' ? 'black' : 'white';
  const bottomColor: Color = boardOrientation === 'white' ? 'white' : 'black';
  const boardTheme =
    BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const epOptions =
    posState.turn === 'w'
      ? ['-', 'a6', 'b6', 'c6', 'd6', 'e6', 'f6', 'g6', 'h6']
      : ['-', 'a3', 'b3', 'c3', 'd3', 'e3', 'f3', 'g3', 'h3'];

  return (
    <>
      <div className="lm-game lm-game--no-eval lm-game--archive">
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            title={t('Board editor')}
            badge={
              <span className="lm-rating">
                {validation.ok ? t('Valid') : t('Invalid')}
              </span>
            }
            onBack={() => onBack?.()}
            right={
              <button
                type="button"
                disabled={!validation.ok}
                onClick={() => onAnalyzePosition(validation.fen)}
                className="lm-btn lm-btn-primary lm-btn-sm"
              >
                {t('Analyze')}
              </button>
            }
          />
          <div className="lm-panel lm-ed-bar">
            {renderPaletteRow(topColor)}
            <div className="lm-ed-tools">
              <button
                type="button"
                onClick={() => setTool({ kind: 'move' })}
                className={`lm-icon-btn ${tool.kind === 'move' ? 'lm-icon-btn--active' : ''}`}
                title={t('Move pieces')}
                aria-label={t('Move pieces')}
              >
                <Hand className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setTool({ kind: 'trash' })}
                className={`lm-icon-btn ${tool.kind === 'trash' ? 'lm-icon-btn--active' : ''}`}
                title={t('Remove piece')}
                aria-label={t('Remove piece')}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-board-row">
            <div className="lm-board-holder">
              <BoardEditorBoard
                placement={posState.placement}
                boardOrientation={boardOrientation}
                boardTheme={boardTheme}
                showCoordinates={settings.showCoordinates}
                tool={tool}
                onChangePlacement={handlePlacementChange}
                onApiReady={(api) => {
                  cgApiRef.current = api;
                }}
              />
            </div>
          </div>

          <div className="lm-panel lm-ed-bar">
            {renderPaletteRow(bottomColor)}
            <div className="lm-ed-tools">
              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="lm-icon-btn"
                title={t('Flip board')}
                aria-label={t('Flip board')}
              >
                <ArrowUpDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPosState(createInitialState(STANDARD_FEN))}
                className="lm-icon-btn"
                title={t('Starting position')}
                aria-label={t('Starting position')}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setPosState({
                    placement: EMPTY_PLACEMENT,
                    turn: 'w',
                    castling: { K: false, Q: false, k: false, q: false },
                    epSquare: '-',
                  })
                }
                className="lm-icon-btn"
                title={t('Clear board')}
                aria-label={t('Clear board')}
              >
                <Eraser className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <aside className="lm-game-side lm-an-side">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Board editor')}</span>
              <span className="lm-muted text-xs normal-case">
                {validation.ok ? t('Valid') : t('Invalid')}
              </span>
            </div>

            <div className="lm-panel-body lm-ed-side-body">
              <div>
                <span className="lm-field-label">{t('Side to move')}</span>
                <div className="lm-seg mt-1.5 w-full">
                  <button
                    type="button"
                    onClick={() => setPosState((p) => ({ ...p, turn: 'w', epSquare: '-' }))}
                    className={`flex-1 ${posState.turn === 'w' ? 'active' : ''}`}
                  >
                    {t('White')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosState((p) => ({ ...p, turn: 'b', epSquare: '-' }))}
                    className={`flex-1 ${posState.turn === 'b' ? 'active' : ''}`}
                  >
                    {t('Black')}
                  </button>
                </div>
              </div>

              <div>
                <span className="lm-field-label">{t('Castling')}</span>
                <div className="lm-ed-castling-grid mt-1.5">
                  {(
                    [
                      ['K', 'White O-O'],
                      ['Q', 'White O-O-O'],
                      ['k', 'Black O-O'],
                      ['q', 'Black O-O-O'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="lm-ed-castling-opt">
                      <input
                        type="checkbox"
                        checked={posState.castling[key] && castlingAvail[key]}
                        disabled={!castlingAvail[key]}
                        onChange={() => toggleCastling(key)}
                      />
                      <span>{t(label)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <span className="lm-field-label">{t('En passant')}</span>
                <SelectPicker
                  value={epOptions.includes(posState.epSquare) ? posState.epSquare : '-'}
                  options={epOptions.map((sq) => ({
                    value: sq,
                    label: sq === '-' ? t('None') : sq,
                  }))}
                  onChange={(value) => setPosState((p) => ({ ...p, epSquare: value }))}
                  ariaLabel={t('En passant')}
                  className="w-full !mt-1.5"
                />
              </div>

              <div>
                <label className="lm-field-label" htmlFor="ed-fen-input">
                  FEN
                </label>
                <div className="lm-studio-input-row mt-1.5">
                  <input
                    id="ed-fen-input"
                    type="text"
                    value={fenInput}
                    onChange={(e) => handleFenInputChange(e.target.value)}
                    className="lm-input lm-mono !text-xs"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyFen()}
                    className="lm-icon-btn !h-[38px] !w-[38px] border border-[var(--border-strong)]"
                    title={t('Copy')}
                    aria-label={t('Copy')}
                  >
                    {copiedFen ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {!validation.ok && validation.error && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error" role="alert">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{validation.error}</span>
                </div>
              )}

              <div className="lm-puzzle-post-actions">
                <button
                  type="button"
                  disabled={!validation.ok}
                  onClick={() => onAnalyzePosition(validation.fen)}
                  className="lm-btn lm-btn-primary lm-btn-block"
                >
                  <BarChart3 className="h-4 w-4" />
                  <span>{t('Analyze position')}</span>
                </button>
                <button
                  type="button"
                  disabled={!validation.ok}
                  onClick={() => {
                    setChosenSide(posState.turn);
                    setIsPlayModalOpen(true);
                  }}
                  className="lm-btn lm-btn-block"
                >
                  <Swords className="h-4 w-4" />
                  <span>{t('Play vs Bot from here')}</span>
                </button>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <Modal
        open={isPlayModalOpen}
        onClose={() => setIsPlayModalOpen(false)}
        label={t('Play vs Bot from here')}
        variant="compact"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Play vs Bot from here')}</h2>
          <button
            type="button"
            onClick={() => setIsPlayModalOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-profile-connect">
          <div className="lm-profile-connect-field">
            <span className="lm-field-label">{t('Play as')}</span>
            <div className="lm-seg lm-profile-connect-tabs">
              {(['w', 'b'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setChosenSide(side)}
                  className={chosenSide === side ? 'active' : ''}
                >
                  {side === 'w' ? t('White') : t('Black')}
                </button>
              ))}
            </div>
          </div>

          <div className="lm-profile-connect-field">
            <span className="lm-field-label">{t('Opponent')}</span>
            <SelectPicker
              value={chosenBotId}
              options={BOT_PRESETS.map((bot) => ({
                value: bot.id,
                label: `${bot.name} (${bot.eloLabel})`,
              }))}
              onChange={(value) => setChosenBotId(value as BotLevelId)}
              ariaLabel={t('Opponent')}
              className="w-full !mt-0"
            />
          </div>

          <div className="lm-profile-connect-actions">
            <button type="button" onClick={() => setIsPlayModalOpen(false)} className="lm-btn">
              {t('Cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlayModalOpen(false);
                onPlayVsBotFromFen(validation.fen, chosenSide, chosenBotId);
              }}
              className="lm-btn lm-btn-primary"
            >
              <Swords className="h-3.5 w-3.5" />
              <span>{t('Play')}</span>
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
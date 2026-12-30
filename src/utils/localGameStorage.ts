import type { PositionSnapshot } from '../types/chess';
import { isGameVariant, type GameVariant } from '../types/gameVariants';
import {
  isTimeControlId,
  type PersistedClockState,
  type TimeControlId,
} from '../types/timeControl';
import type { LocalGameConfig, PassViewMode } from '../hooks/useLocalGame';
import { STANDARD_START_FEN, VariantChess, type PromotionPiece } from './chess960';

const STORAGE_KEY = 'evalmate-local-game-v1';

export interface PersistedLocalMove {
  from: string;
  to: string;
  rawTo?: string;
  promotion?: string;
}

export interface PersistedLocalGame {
  moves: PersistedLocalMove[];
  snapshots: PositionSnapshot[];
  config: LocalGameConfig;
  boardOrientation: 'white' | 'black';
  autoFlip: boolean;
  passViewMode?: PassViewMode;
  resignedSide: 'w' | 'b' | null;
  flaggedSide: 'w' | 'b' | null;
  startFen: string;
  clock?: PersistedClockState;
}

function isSnapshot(value: unknown): value is PositionSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snap = value as Partial<PositionSnapshot>;
  return typeof snap.fen === 'string';
}

function isMove(value: unknown): value is PersistedLocalMove {
  if (!value || typeof value !== 'object') return false;
  const move = value as Partial<PersistedLocalMove>;
  return typeof move.from === 'string' && typeof move.to === 'string';
}

function normalizePassViewMode(value: unknown, autoFlip: boolean): PassViewMode {
  if (value === 'auto' || value === 'tabletop' || value === 'fixed') return value;
  return autoFlip ? 'auto' : 'fixed';
}

export function buildChessFromPersistedLocal(game: PersistedLocalGame | null): VariantChess {
  const fen = game?.startFen || STANDARD_START_FEN;
  const chess = new VariantChess(fen);
  if (!game) return chess;
  for (const move of game.moves) {
    try {
      chess.move({
        from: move.from,
        to: move.rawTo ?? move.to,
        promotion: move.promotion as PromotionPiece | undefined,
      });
    } catch {
      break;
    }
  }
  return chess;
}

export function loadPersistedLocalGame(): PersistedLocalGame | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedLocalGame>;
    if (!Array.isArray(parsed.moves) || !parsed.moves.every(isMove)) return null;
    if (
      !Array.isArray(parsed.snapshots) ||
      parsed.snapshots.length === 0 ||
      !parsed.snapshots.every(isSnapshot)
    ) {
      return null;
    }

    const rawConfig = parsed.config as Partial<LocalGameConfig> | undefined;
    if (!rawConfig || rawConfig.mode !== 'pass') return null;
    const variant: GameVariant = isGameVariant(rawConfig.variant) ? rawConfig.variant : 'standard';
    const timeControlId: TimeControlId = isTimeControlId(rawConfig.timeControlId)
      ? rawConfig.timeControlId
      : 'none';
    const autoFlip = typeof parsed.autoFlip === 'boolean' ? parsed.autoFlip : true;
    const passViewMode = normalizePassViewMode(
      parsed.passViewMode ?? rawConfig.passViewMode,
      autoFlip
    );
    const config: LocalGameConfig = {
      mode: 'pass',
      variant,
      timeControlId,
      backRank: typeof rawConfig.backRank === 'string' ? rawConfig.backRank : undefined,
      passViewMode,
    };
    const startFen =
      typeof parsed.startFen === 'string' && parsed.startFen
        ? parsed.startFen
        : parsed.snapshots[0].fen;
    const boardOrientation: 'white' | 'black' =
      parsed.boardOrientation === 'black' ? 'black' : 'white';
    const resignedSide =
      parsed.resignedSide === 'w' || parsed.resignedSide === 'b' ? parsed.resignedSide : null;
    const flaggedSide =
      parsed.flaggedSide === 'w' || parsed.flaggedSide === 'b' ? parsed.flaggedSide : null;

    const candidate: PersistedLocalGame = {
      moves: parsed.moves,
      snapshots: parsed.snapshots,
      config,
      boardOrientation,
      autoFlip: passViewMode === 'auto',
      passViewMode,
      resignedSide,
      flaggedSide,
      startFen,
      clock:
        parsed.clock &&
        typeof parsed.clock === 'object' &&
        isTimeControlId(parsed.clock.timeControlId)
          ? parsed.clock
          : undefined,
    };

    const chess = buildChessFromPersistedLocal(candidate);
    const lastSnapshot = candidate.snapshots[candidate.snapshots.length - 1];
    if (lastSnapshot.fen !== chess.fen()) return null;

    return candidate;
  } catch {
    return null;
  }
}

export function savePersistedLocalGame(game: PersistedLocalGame): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
  }
}

export function clearPersistedLocalGame(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
  }
}

export function hasPersistedLocalGame(): boolean {
  return loadPersistedLocalGame() !== null;
}
import type { BotLevelId, ColorChoice, PositionSnapshot } from '../types/chess';
import { isGameVariant, type GameVariant } from '../types/gameVariants';
import type { PersistedClockState } from '../types/timeControl';
import { type PromotionPiece, VariantChess, chess960Fen, STANDARD_START_FEN } from './chess960';

const STORAGE_KEY = 'evalmate-bot-game-v1';

export interface PersistedBotMove {
  from: string;
  to: string;
  rawTo?: string;
  promotion?: string;
}

export interface PersistedBotGame {
  moves: PersistedBotMove[];
  snapshots: PositionSnapshot[];
  botId: BotLevelId;
  playerColor: 'w' | 'b';
  boardOrientation: 'white' | 'black';
  colorChoice: ColorChoice;
  resignedSide: 'w' | 'b' | null;
  variant?: GameVariant;
  backRank?: string;
  startFen?: string;
  flaggedSide?: 'w' | 'b' | null;
  clock?: PersistedClockState;
}

function isSnapshot(value: unknown): value is PositionSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snap = value as Partial<PositionSnapshot>;
  return typeof snap.fen === 'string';
}

export function loadPersistedBotGame(): PersistedBotGame | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedBotGame>;
    if (!Array.isArray(parsed.moves) || !Array.isArray(parsed.snapshots)) return null;
    if (parsed.snapshots.length === 0 || !parsed.snapshots.every(isSnapshot)) return null;
    if (parsed.playerColor !== 'w' && parsed.playerColor !== 'b') return null;

    const variant: GameVariant = isGameVariant(parsed.variant) ? parsed.variant : 'standard';
    const startFen =
      typeof parsed.startFen === 'string' && parsed.startFen ? parsed.startFen : undefined;
    if (variant === 'chess960' && !startFen && (!parsed.backRank || parsed.backRank.length !== 8)) {
      return null;
    }

    const chess = buildChessFromPersisted(parsed as PersistedBotGame);
    const lastSnapshot = parsed.snapshots[parsed.snapshots.length - 1];
    if (lastSnapshot.fen !== chess.fen()) return null;

    const validBotIds: BotLevelId[] = [
      'leo',
      'maya',
      'oliver',
      'chloe',
      'marcus',
      'elena',
      'viktor',
      'aria',
      'titan',
    ];
    const botId = validBotIds.includes(parsed.botId as BotLevelId)
      ? (parsed.botId as BotLevelId)
      : 'oliver';
    const colorChoice: ColorChoice =
      parsed.colorChoice === 'w' || parsed.colorChoice === 'b' || parsed.colorChoice === 'random'
        ? parsed.colorChoice
        : parsed.playerColor;
    const boardOrientation: 'white' | 'black' =
      parsed.boardOrientation === 'black' ? 'black' : 'white';
    const resignedSide =
      parsed.resignedSide === 'w' || parsed.resignedSide === 'b' ? parsed.resignedSide : null;

    return {
      moves: parsed.moves as PersistedBotMove[],
      snapshots: parsed.snapshots,
      botId,
      playerColor: parsed.playerColor,
      boardOrientation,
      colorChoice,
      resignedSide,
      variant,
      backRank: parsed.backRank,
      startFen,
      flaggedSide: parsed.flaggedSide === 'w' || parsed.flaggedSide === 'b' ? parsed.flaggedSide : null,
      clock: parsed.clock,
    };
  } catch {
    return null;
  }
}

export function savePersistedBotGame(game: PersistedBotGame): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
  }
}

export function clearPersistedBotGame(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
  }
}

export function hasPersistedBotGame(): boolean {
  return loadPersistedBotGame() !== null;
}

export function buildChessFromPersisted(game: PersistedBotGame | null): VariantChess {
  const fen = game?.startFen
    ? game.startFen
    : game?.variant === 'chess960' && game.backRank
      ? chess960Fen(game.backRank)
      : STANDARD_START_FEN;
  const chess = new VariantChess(fen);
  if (!game) return chess;
  for (const move of game.moves) {
    try {
      chess.move({ from: move.from, to: move.rawTo ?? move.to, promotion: (move.promotion ?? 'q') as PromotionPiece });
    } catch {
      break;
    }
  }
  return chess;
}

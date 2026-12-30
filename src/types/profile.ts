import type { BestMove, GameReviewReport, MoveClassification } from './chess';

export type ChessPlatform = 'lichess' | 'chesscom';

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily' | 'other';

export type PlayerOutcome = 'win' | 'loss' | 'draw';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface AccountRatings {
  bullet?: number;
  blitz?: number;
  rapid?: number;
  classical?: number;
  daily?: number;
}

export interface LinkedAccount {
  platform: ChessPlatform;
  username: string;
  displayName: string;
  avatarUrl?: string;
  title?: string;
  bio?: string;
  profileUrl: string;
  ratings: AccountRatings;
  totalGames?: number;
  linkedAt: number;
  lastSyncedAt: number;
}

export interface UserGameEntry {
  uid: string;
  platform: ChessPlatform;
  id: string;
  url?: string;
  playedAt: number;
  timeClass: TimeClass;
  timeControl: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: GameResult;
  playerSide: 'w' | 'b';
  playerOutcome: PlayerOutcome;
  eco?: string;
  opening?: string;
  pgn: string;
  plyCount: number;
  platformAccuracy?: { white?: number; black?: number };
  accuracySource?: 'platform' | 'evalmate';
  finalFen?: string;
}

export interface ProfileState {
  accounts: LinkedAccount[];
  bannerDismissed: boolean;
}

export interface StoredProfileGame extends UserGameEntry {
  accountKey: string;
  cachedAt: number;
}

export interface GameReviewMistake {
  ply: number;
  classification: MoveClassification;
  playedSan: string | null;
  bestMoveSan: string | null;
  bestMove?: BestMove | null;
  refutationPv?: string[];
  reason: string | null;
  fenBefore: string | null;
}

export interface GameReviewRecord {
  uid: string;
  report: GameReviewReport;
  mistakes: GameReviewMistake[];
  analyzedAt: number;
}

export interface ProfileGameFilters {
  search: string;
  platform: 'all' | ChessPlatform;
  timeClass: 'all' | TimeClass;
  side: 'all' | 'w' | 'b';
  outcome: 'all' | PlayerOutcome;
}

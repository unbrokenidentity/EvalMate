export type ExplorerDatabase = 'masters' | 'lichess' | 'player';

export type ExplorerSpeed = 'bullet' | 'blitz' | 'rapid' | 'classical';

export interface ExplorerMove {
  uci: string;
  san: string;
  averageRating?: number;
  white: number;
  draws: number;
  black: number;
  game?: ExplorerGame | null;
  opening?: {
    eco?: string;
    name?: string;
  } | null;
}

export interface ExplorerGamePlayer {
  name: string;
  rating?: number;
}

export interface ExplorerGame {
  id: string;
  winner?: 'white' | 'black' | null;
  speed?: string;
  mode?: string;
  white: ExplorerGamePlayer;
  black: ExplorerGamePlayer;
  year?: number;
  month?: string;
}

export interface ExplorerResponse {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames?: ExplorerGame[];
  recentGames?: ExplorerGame[];
  opening?: {
    eco?: string;
    name?: string;
  } | null;
  queuePosition?: number;
}

export interface ExplorerFilters {
  db: ExplorerDatabase;
  speeds: ExplorerSpeed[];
  ratings: number[];
  player: string;
  playerColor: 'white' | 'black';
}
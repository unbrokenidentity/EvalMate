import type { AppLanguage } from '../i18n/locales';

export type ArchiveEra = 'champion' | 'classic' | 'modern' | 'women';

export type ArchiveOutcome = 'win' | 'loss' | 'draw';

export interface ArchivePlayerMeta {
  id: string;
  name: Record<AppLanguage, string>;
  aliases: string[];
  era: ArchiveEra;
  isChampion: boolean;
  gamesCount: number;
  stats: {
    w: number;
    d: number;
    l: number;
  };
  yearFrom: number | null;
  yearTo: number | null;
  bundled: boolean;
  hasAvatar?: boolean;
  tsvBytes: number;
}

export interface ArchiveIndexPayload {
  version: number;
  generatedAt: string;
  players: ArchivePlayerMeta[];
}

export interface ArchiveGameEntry {
  id: string;
  white: string;
  black: string;
  whiteElo: string;
  blackElo: string;
  result: string;
  date: string;
  year: number | null;
  event: string;
  eco: string;
  opening: string;
  plyCount: number;
  moves: string;
  playerSide: 'w' | 'b' | null;
  playerOutcome: ArchiveOutcome | null;
}

export interface ArchiveCacheStatus {
  cachedIds: Set<string>;
  pinnedIds: Set<string>;
}
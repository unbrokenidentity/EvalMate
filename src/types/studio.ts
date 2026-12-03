import type { BoardShape, EvalInfo } from './chess';

export type StudioCategoryId = 'openings' | 'games' | 'endgames' | 'tactics';

export type StudioDefaultMode = 'study' | 'interactive';

export interface CuratedStudyMeta {
  id: string;
  title: string;
  author: string;
  category: StudioCategoryId;
  level: string;
  description: string;
  tags: string[];
  defaultMode: StudioDefaultMode;
  chaptersCount?: number;
  views?: number;
  sourceFetchedAt?: string;
  chapterModes?: Record<string, StudioDefaultMode>;
}

export interface StudyNode {
  id: string; // e.g. '0', '0.0', '0.1'
  ply: number; // 0 for root/starting position
  san: string | null;
  uci: string | null;
  from: string | null;
  to: string | null;
  fen: string;
  comment: string; // cleaned comment text (markdown like)
  startingComment: string; // comment before move (if present)
  shapes: BoardShape[];
  startingShapes: BoardShape[];
  nags: number[];
  evalInfo: EvalInfo | null;
  children: StudyNode[]; // children[0] = mainline, children[1..] = variations
}

export interface StudioChapter {
  id: string; // lichess chapter id (from ChapterURL/Site) or fallback index
  index: number;
  name: string;
  studyName: string | null;
  annotator: string | null;
  white: string | null;
  black: string | null;
  whiteElo: string | null;
  blackElo: string | null;
  result: string | null;
  eco: string | null;
  opening: string | null;
  date: string | null;
  orientation: 'white' | 'black';
  startFen: string;
  isTextOnly: boolean; // true for intro chapters without moves
  root: StudyNode;
  nodeMap: Record<string, StudyNode>;
  defaultMode?: StudioDefaultMode;
}

export interface ParsedStudio {
  id: string;
  title: string;
  author: string | null;
  chapters: StudioChapter[];
  rawPgn: string;
  fetchedAt: number;
  chapterModes?: Record<string, StudioDefaultMode>;
}

export interface RecentStudioEntry {
  id: string;
  title: string;
  author: string | null;
  chaptersCount: number;
  lastOpenedAt: number;
}
import type { BoardShape, LearnCheckpoint } from './chess';

export type OpeningSide = 'w' | 'b';

export type OpeningCategoryId = '1.e4' | '1.d4' | 'flank' | 'vs-e4' | 'vs-d4' | 'gambit';

export type OpeningLineStatus = 'new' | 'learning' | 'mastered';

export interface OpeningIntroSlide {
  text: string;
  fen?: string;
  lastMove?: {
    from: string;
    to: string;
  };
  shapes?: BoardShape[];
}

export interface OpeningMoveStep {
  uci: string;
  san: string;
  fenAfter: string;
  actor: 'player' | 'opponent';
  note?: string;
  mistakeNotes?: Record<string, string>;
  shapes?: BoardShape[];
  altValidUcis?: string[];
}

export interface OpeningLine {
  id: string;
  title: string;
  idea?: string;
  checkpoint?: LearnCheckpoint;
  frequencyPct?: number;
  setupMoves?: string[];
  setupNotes?: Array<string | undefined>;
  steps: OpeningMoveStep[];
}

export interface OpeningSection {
  id: string;
  title: string;
  description: string;
  lines: OpeningLine[];
}

export interface OpeningCourseMeta {
  id: string;
  title: string;
  eco: string;
  side: OpeningSide;
  category: OpeningCategoryId;
  description: string;
  ideas?: string[];
  rootMoves?: string[];
  introSlides?: OpeningIntroSlide[];
  previewFen: string;
  previewLastMove?: {
    from: string;
    to: string;
  };
  linesCount: number;
}

export interface OpeningCourse extends OpeningCourseMeta {
  sections: OpeningSection[];
}

export interface OpeningLineProgress {
  status: OpeningLineStatus;
  level: number;
  nextReviewAt: number;
  mistakesCount: number;
  lastPracticedAt: number;
}

export interface OpeningProgressState {
  lines: Record<string, OpeningLineProgress>;
  completedIntros?: string[];
}
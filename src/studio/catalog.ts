import type { CuratedStudyMeta, StudioCategoryId } from '../types/studio';

export const STUDIO_CATEGORIES: Array<{ id: StudioCategoryId | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'openings', label: 'Openings' },
  { id: 'games', label: 'Annotated Games' },
  { id: 'endgames', label: 'Endgames' },
  { id: 'tactics', label: 'Tactics' },
];

export const CURATED_STUDIES: CuratedStudyMeta[] = [
  {
    id: 'iCORwmvf',
    title: 'Gukesh vs Sindarov (2026)',
    author: 'Lichess Community',
    category: 'games',
    level: 'Master Games',
    description:
      'Annotated review of all 6 classical & tournament games between Gukesh and Sindarov with move-by-move explanations.',
    tags: ['Tournament', 'Game Review', '6 Chapters'],
    defaultMode: 'study',
  },
  {
    id: '8jeA0WqK',
    title: "King's Indian Defence",
    author: 'Lichess Community',
    category: 'openings',
    level: 'Beginner - Club',
    description:
      'Introductory overview (pros & cons) plus practical lines against the Main Line, f4, and f3 setups with board arrows.',
    tags: ['KID', 'Black Repertoire', 'Arrows'],
    defaultMode: 'study',
  },
  {
    id: 'Hzjha2b5',
    title: 'Italian Game: All Variations',
    author: 'Lichess Community',
    category: 'openings',
    level: 'Club - Advanced',
    description:
      'Comprehensive repertoire covering the main Italian Game branches with visual arrows and sideline explanations.',
    tags: ['1.e4 e5', 'Italian Game', 'Theory'],
    defaultMode: 'interactive',
  },
];
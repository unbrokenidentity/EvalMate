import type { LearnCategory, LearnLesson } from '../types/chess';
import { distantOppositionAndTriangulationLesson } from './endgame-basics/distant-opposition-and-triangulation';
import { kingBeforePawnLesson } from './endgame-basics/king-before-pawn';
import { rookPawnLesson } from './endgame-basics/rook-pawn';
import { ruleOfTheSquareLesson } from './endgame-basics/rule-of-the-square';
import { buildingABridgeLesson } from './rook-endgames/building-a-bridge';
import { cuttingOffTheKingLesson } from './rook-endgames/cutting-off-the-king';
import { philidorPositionLesson } from './rook-endgames/philidor-position';
import { sideDefenseLesson } from './rook-endgames/side-defense';

export const LEARN_CATEGORIES: LearnCategory[] = [
  {
    id: 'endgame-basics',
    title: 'Endgame Basics',
    description: 'Essential king and pawn endgame techniques every player must know.',
  },
  {
    id: 'rook-endgames',
    title: 'Rook Endgames',
    description:
      'Master key rook endgame ideas: Lucena bridge, Philidor defense, side checks, and cutting off the king.',
  },
];

export const LEARN_LESSONS: LearnLesson[] = [
  kingBeforePawnLesson,
  ruleOfTheSquareLesson,
  rookPawnLesson,
  distantOppositionAndTriangulationLesson,
  philidorPositionLesson,
  buildingABridgeLesson,
  sideDefenseLesson,
  cuttingOffTheKingLesson,
];
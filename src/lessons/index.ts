import type { LearnCategory, LearnLesson } from '../types/chess';
import { backRankMateLesson } from './attack-patterns/back-rank-mate';
import { greekGiftLesson } from './attack-patterns/greek-gift';
import { knightMatingNetsLesson } from './attack-patterns/knight-mating-nets';
import { oppositeSideCastlingLesson } from './attack-patterns/opposite-side-castling';
import { distantOppositionAndTriangulationLesson } from './endgame-basics/distant-opposition-and-triangulation';
import { kingBeforePawnLesson } from './endgame-basics/king-before-pawn';
import { rookPawnLesson } from './endgame-basics/rook-pawn';
import { ruleOfTheSquareLesson } from './endgame-basics/rule-of-the-square';
import { buildingABridgeLesson } from './rook-endgames/building-a-bridge';
import { cuttingOffTheKingLesson } from './rook-endgames/cutting-off-the-king';
import { philidorPositionLesson } from './rook-endgames/philidor-position';
import { sideDefenseLesson } from './rook-endgames/side-defense';
import { deflectionAndRemovingDefenderLesson } from './tactics/deflection-and-removing-defender';
import { discoveredAndDoubleCheckLesson } from './tactics/discovered-and-double-check';
import { forksAndDoubleAttacksLesson } from './tactics/forks-and-double-attacks';
import { pinsAndSkewersLesson } from './tactics/pins-and-skewers';
import { zwischenzugLesson } from './tactics/zwischenzug';

export const LEARN_CATEGORIES: LearnCategory[] = [
  {
    id: 'attack-patterns',
    title: 'Attack & Mating Patterns',
    description: 'Master decisive mating nets, back-rank vulnerabilities, and tactical sacrifices.',
  },
  {
    id: 'tactics',
    title: 'Tactics & Calculation',
    description: 'Forks, pins, discovered attacks, deflections, and intermediate moves against Stockfish.',
  },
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
  backRankMateLesson,
  knightMatingNetsLesson,
  greekGiftLesson,
  oppositeSideCastlingLesson,
  forksAndDoubleAttacksLesson,
  pinsAndSkewersLesson,
  discoveredAndDoubleCheckLesson,
  deflectionAndRemovingDefenderLesson,
  zwischenzugLesson,
  kingBeforePawnLesson,
  ruleOfTheSquareLesson,
  rookPawnLesson,
  distantOppositionAndTriangulationLesson,
  philidorPositionLesson,
  buildingABridgeLesson,
  sideDefenseLesson,
  cuttingOffTheKingLesson,
];
export type BotLevelId =
  | 'leo'
  | 'maya'
  | 'oliver'
  | 'chloe'
  | 'marcus'
  | 'elena'
  | 'viktor'
  | 'aria'
  | 'titan';

export type BotStyle =
  | 'aggressive'
  | 'defensive'
  | 'tactical'
  | 'positional'
  | 'universal';

export type ColorChoice = 'w' | 'b' | 'random';

export type BoardThemeId =
  | 'slate'
  | 'graphite'
  | 'walnut'
  | 'sand'
  | 'tournament'
  | 'emerald'
  | 'maple'
  | 'mahogany'
  | 'icy'
  | 'sky'
  | 'purple'
  | 'coral'
  | 'tan'
  | 'newspaper'
  | 'dark-slate'
  | 'midnight';

export type PieceSetId =
  | 'cburnett'
  | 'merida'
  | 'alpha'
  | 'california'
  | 'cardinal'
  | 'maestro'
  | 'staunty'
  | 'tatiana'
  | 'dubrovny'
  | 'chessnut'
  | 'caliente'
  | 'pixel';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  lastMove?: string;
  selected?: string;
}

export interface PieceSet {
  id: PieceSetId;
  name: string;
}

export interface BotPreset {
  id: BotLevelId;
  name: string;
  title: string;
  eloLabel: string;
  style: BotStyle;
  styleLabel: string;
  engineType?: 'maia' | 'stockfish';
  description: string;
  depth: number;
  multiPv: number;
  temperature: number;
  maxLossCp: number;
  inaccuracyChance: number;
  mistakeChance: number;
  blunderMaxLossCp: number;
  missMateChance: number;
  styleWeight: number;
  tier: 1 | 2 | 3;
}

export type EvalWdl = {
  win: number;
  draw: number;
  loss: number;
};

export interface EvalInfo {
  type: 'cp' | 'mate';
  value: number;
  wdl?: EvalWdl;
}

export type ReviewDepth = 12 | 14 | 16;

export interface EnginePvLine {
  multipv: number;
  depth: number;
  evalInfo: EvalInfo;
  pv: string[];
}

export interface BestMove {
  from: string;
  to: string;
  promotion?: string;
}

export interface HintState {
  fen: string;
  from: string;
  to: string;
  stage: 1 | 2;
}

export interface MoveEvaluationResult {
  classification: MoveClassification;
  reason: string;
  bestMoveSan: string | null;
  openingName: string | null;
  bestMove?: BestMove | null;
  refutationPv?: string[];
  evalAfter?: EvalInfo | null;
  epLoss?: number;
  epBefore?: number;
  epAfter?: number;
}

export interface PositionSnapshot {
  fen: string;
  san: string | null;
  from: string | null;
  to: string | null;
  classification?: MoveClassification | null;
  classificationReason?: string | null;
  bestMoveSan?: string | null;
  bestMove?: BestMove | null;
  refutationPv?: string[];
  evalAfter?: EvalInfo | null;
  openingName?: string | null;
  timeMs?: number | null;
}

export interface VariationState {
  baseIndex: number;
  snapshots: PositionSnapshot[];
  viewIndex: number;
}

export type ClassificationCounts = Record<MoveClassification, number>;

export interface SideReviewSummary {
  accuracy: number | null;
  counts: ClassificationCounts;
  totalMoves: number;
  gameRating: number | null;
}

export interface PhaseAccuracy {
  accuracy: number | null;
  moves: number;
}

export interface SidePhaseBreakdown {
  opening: PhaseAccuracy;
  middlegame: PhaseAccuracy;
  endgame: PhaseAccuracy;
}

export interface GameReviewReport {
  white: SideReviewSummary;
  black: SideReviewSummary;
  evalTimeline: EvalInfo[];
  classifications: Array<MoveClassification | null>;
  reasons: Array<string | null>;
  bestMovesSan: Array<string | null>;
  bestMoves: Array<BestMove | null>;
  refutationPvs: string[][];
  phases: {
    white: SidePhaseBreakdown;
    black: SidePhaseBreakdown;
  };
  openingName: string | null;
  resultTitle: string;
  resultSubtitle: string;
  reviewVersion: 5;
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'tournament', name: 'Tournament', light: '#eeeed2', dark: '#769656' },
  { id: 'walnut', name: 'Walnut', light: '#f0d9b5', dark: '#b58863' },
  { id: 'slate', name: 'Slate', light: '#dee3e6', dark: '#8ca2ad', lastMove: 'rgba(84, 154, 214, 0.42)', selected: 'rgba(37, 99, 235, 0.42)' },
  { id: 'emerald', name: 'Emerald', light: '#dcebe3', dark: '#2f7d5b', lastMove: 'rgba(52, 211, 153, 0.38)', selected: 'rgba(5, 150, 105, 0.45)' },
  { id: 'icy', name: 'Icy Sea', light: '#eaf2f8', dark: '#7b9bb8', lastMove: 'rgba(56, 189, 248, 0.42)', selected: 'rgba(2, 132, 199, 0.45)' },
  { id: 'sky', name: 'Sky', light: '#e6eef5', dark: '#5d8ab8', lastMove: 'rgba(56, 189, 248, 0.42)', selected: 'rgba(2, 132, 199, 0.45)' },
  { id: 'maple', name: 'Maple', light: '#e8cfa6', dark: '#ab7546' },
  { id: 'mahogany', name: 'Mahogany', light: '#d8b498', dark: '#7b442b' },
  { id: 'tan', name: 'Sandstone', light: '#edd6b0', dark: '#b88762' },
  { id: 'sand', name: 'Olive', light: '#ebecd0', dark: '#779556' },
  { id: 'purple', name: 'Purple', light: '#e9e2f2', dark: '#7d5ba6', lastMove: 'rgba(168, 85, 247, 0.38)', selected: 'rgba(126, 34, 206, 0.42)' },
  { id: 'coral', name: 'Coral', light: '#f7e2de', dark: '#c96963', lastMove: 'rgba(244, 63, 94, 0.34)', selected: 'rgba(225, 29, 72, 0.42)' },
  { id: 'graphite', name: 'Graphite', light: '#e8e8e8', dark: '#7f7f7f', lastMove: 'rgba(245, 158, 11, 0.38)' },
  { id: 'newspaper', name: 'Newspaper', light: '#f4f4f5', dark: '#a1a1aa', lastMove: 'rgba(234, 179, 8, 0.38)' },
  { id: 'dark-slate', name: 'Dark Slate', light: '#727985', dark: '#3e434b', lastMove: 'rgba(52, 211, 153, 0.35)', selected: 'rgba(16, 185, 129, 0.45)' },
  { id: 'midnight', name: 'Midnight', light: '#4b5563', dark: '#1f2937', lastMove: 'rgba(52, 211, 153, 0.35)', selected: 'rgba(16, 185, 129, 0.45)' },
];

export const PIECE_SETS: PieceSet[] = [
  { id: 'cburnett', name: 'Classic' },
  { id: 'merida', name: 'Merida' },
  { id: 'alpha', name: 'Alpha' },
  { id: 'california', name: 'California' },
  { id: 'cardinal', name: 'Cardinal' },
  { id: 'maestro', name: 'Maestro' },
  { id: 'staunty', name: 'Staunty' },
  { id: 'tatiana', name: 'Tatiana' },
  { id: 'dubrovny', name: 'Dubrovny' },
  { id: 'chessnut', name: 'Chessnut' },
  { id: 'caliente', name: 'Caliente' },
  { id: 'pixel', name: 'Pixel' },
];

export const BOT_PRESETS: BotPreset[] = [
  {
    id: 'leo',
    name: 'Leo',
    title: 'Novice',
    eloLabel: '450',
    engineType: 'maia',
    style: 'aggressive',
    styleLabel: 'Aggressive',
    description: 'Pushes pawns forward and goes for early attacks, often neglecting defense.',
    depth: 2,
    multiPv: 20,
    temperature: 150,
    maxLossCp: 160,
    inaccuracyChance: 0.30,
    mistakeChance: 0.38,
    blunderMaxLossCp: 950,
    missMateChance: 0.35,
    styleWeight: 70,
    tier: 1,
  },
  {
    id: 'maya',
    name: 'Maya',
    title: 'Beginner',
    eloLabel: '750',
    engineType: 'maia',
    style: 'tactical',
    styleLabel: 'Tactical',
    description: 'Looks for quick checks and captures, sometimes missing deeper counterplay.',
    depth: 3,
    multiPv: 18,
    temperature: 105,
    maxLossCp: 110,
    inaccuracyChance: 0.30,
    mistakeChance: 0.28,
    blunderMaxLossCp: 650,
    missMateChance: 0.18,
    styleWeight: 55,
    tier: 1,
  },
  {
    id: 'oliver',
    name: 'Oliver',
    title: 'Casual',
    eloLabel: '1050',
    engineType: 'maia',
    style: 'defensive',
    styleLabel: 'Defensive',
    description: 'Castles early, keeps the king safe, and prefers solid simplifications.',
    depth: 3,
    multiPv: 16,
    temperature: 70,
    maxLossCp: 85,
    inaccuracyChance: 0.28,
    mistakeChance: 0.20,
    blunderMaxLossCp: 480,
    missMateChance: 0.08,
    styleWeight: 45,
    tier: 1,
  },
  {
    id: 'chloe',
    name: 'Chloe',
    title: 'Intermediate',
    eloLabel: '1350',
    engineType: 'maia',
    style: 'positional',
    styleLabel: 'Positional',
    description: 'Fights for central squares and develops pieces cleanly before attacking.',
    depth: 4,
    multiPv: 14,
    temperature: 45,
    maxLossCp: 55,
    inaccuracyChance: 0.26,
    mistakeChance: 0.14,
    blunderMaxLossCp: 380,
    missMateChance: 0.03,
    styleWeight: 38,
    tier: 2,
  },
  {
    id: 'marcus',
    name: 'Marcus',
    title: 'Club',
    eloLabel: '1600',
    engineType: 'maia',
    style: 'tactical',
    styleLabel: 'Tactical',
    description: 'Sharp calculator who favors active pieces, forks, and forcing lines.',
    depth: 5,
    multiPv: 12,
    temperature: 30,
    maxLossCp: 40,
    inaccuracyChance: 0.22,
    mistakeChance: 0.09,
    blunderMaxLossCp: 280,
    missMateChance: 0,
    styleWeight: 30,
    tier: 2,
  },
  {
    id: 'elena',
    name: 'Elena',
    title: 'Advanced',
    eloLabel: '1850',
    engineType: 'maia',
    style: 'defensive',
    styleLabel: 'Solid',
    description: 'Patiently neutralizes threats and grinds down small endgame edges.',
    depth: 7,
    multiPv: 8,
    temperature: 20,
    maxLossCp: 30,
    inaccuracyChance: 0.16,
    mistakeChance: 0.05,
    blunderMaxLossCp: 190,
    missMateChance: 0,
    styleWeight: 26,
    tier: 2,
  },
  {
    id: 'viktor',
    name: 'Viktor',
    title: 'Expert',
    eloLabel: '2150',
    engineType: 'maia',
    style: 'aggressive',
    styleLabel: 'Aggressive',
    description: 'Builds kingside pressure, keeps queens on, and creates complex complications.',
    depth: 9,
    multiPv: 5,
    temperature: 14,
    maxLossCp: 22,
    inaccuracyChance: 0.10,
    mistakeChance: 0.02,
    blunderMaxLossCp: 125,
    missMateChance: 0,
    styleWeight: 20,
    tier: 3,
  },
  {
    id: 'aria',
    name: 'Aria',
    title: 'Master',
    eloLabel: '2450',
    engineType: 'maia',
    style: 'positional',
    styleLabel: 'Positional',
    description: 'Strong central control, clean piece coordination, and clinical technique.',
    depth: 11,
    multiPv: 3,
    temperature: 7,
    maxLossCp: 15,
    inaccuracyChance: 0.05,
    mistakeChance: 0,
    blunderMaxLossCp: 55,
    missMateChance: 0,
    styleWeight: 14,
    tier: 3,
  },
  {
    id: 'titan',
    name: 'Titan',
    title: 'Grandmaster',
    eloLabel: '2850+',
    engineType: 'stockfish',
    style: 'universal',
    styleLabel: 'Universal',
    description: 'Full-strength Stockfish 19 search with uncompromising precision.',
    depth: 14,
    multiPv: 1,
    temperature: 0,
    maxLossCp: 0,
    inaccuracyChance: 0,
    mistakeChance: 0,
    blunderMaxLossCp: 0,
    missMateChance: 0,
    styleWeight: 0,
    tier: 3,
  },
];

export type PuzzleDifficultyId = 'adaptive' | '0600' | '1000' | '1400' | '1800' | '2200';

export type PuzzleBucketId = '0600' | '1000' | '1400' | '1800' | '2200';

export interface ChessPuzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
}

export interface PuzzleProgress {
  rating: number;
  solved: number;
  failed: number;
  streak: number;
  bestStreak: number;
  difficulty: PuzzleDifficultyId;
  theme: string;
  solvedIds: string[];
  stormBestScore?: number;
  stormBestCombo?: number;
  survivalBestStreak?: number;
  dailySolvedDates?: string[];
}

export interface BoardShape {
  orig: string;
  dest?: string;
  brush: 'green' | 'blue' | 'red' | 'yellow' | 'best-arrow' | 'refutation-arrow' | 'second-arrow';
}

export type LearnCategoryId =
  | 'endgame-basics'
  | 'rook-endgames'
  | 'attack-patterns'
  | 'tactics';

export type LearnGoal = 'win' | 'draw';

export type LearnLevelFocus = 'theory' | 'basics' | 'technique' | 'defense' | 'challenge';

export interface LearnCategory {
  id: LearnCategoryId;
  title: string;
  description: string;
}

export interface LearnMistakeDemo {
  replyMove?: string;
  shapes?: BoardShape[];
  message: string;
}

export interface LearnStep {
  prompt: string;
  expectedMoves: string[];
  shapes: BoardShape[];
  contextShapes?: BoardShape[];
  wrongHint: string;
  replyMove?: string;
  mistakeDemos?: Record<string, LearnMistakeDemo>;
}

export interface LearnAntiExample {
  label: string;
  fen?: string;
  moves: string[];
  shapes?: BoardShape[];
  explanation: string;
}

export interface LearnCheckpointOption {
  label: string;
  correct: boolean;
  feedback: string;
}

export interface LearnCheckpoint {
  question: string;
  options: LearnCheckpointOption[];
}

export interface LearnTheoryLevel {
  id: string;
  kind: 'theory';
  title: string;
  subtitle: string;
  focus: 'theory';
  introFen: string;
  introShapes?: BoardShape[];
  introText: string;
  antiExample?: LearnAntiExample;
  checkpoint?: LearnCheckpoint;
  guidedStartFen: string;
  playerColor: 'w' | 'b';
  boardOrientation: 'white' | 'black';
  steps: LearnStep[];
}

export interface LearnPracticeLevel {
  id: string;
  kind: 'practice';
  title: string;
  subtitle: string;
  focus: Exclude<LearnLevelFocus, 'theory'>;
  startFen: string;
  playerColor: 'w' | 'b';
  boardOrientation: 'white' | 'black';
  goal: LearnGoal;
  drawTargetMoves?: number;
  winOnSafePromotion?: boolean;
  objectiveText: string;
  failureHint: string;
  successText: string;
}

export type LearnLevel = LearnTheoryLevel | LearnPracticeLevel;

export interface LearnLesson {
  id: string;
  categoryId: LearnCategoryId;
  title: string;
  subtitle: string;
  badge: string;
  goalLabel: string;
  summary: string;
  levels: LearnLevel[];
}

export interface LearnProgress {
  completedIds: string[];
}
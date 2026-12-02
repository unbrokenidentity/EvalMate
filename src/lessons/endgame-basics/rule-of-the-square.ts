import type { LearnLesson } from '../../types/chess';

export const ruleOfTheSquareLesson: LearnLesson = {
  id: 'rule-of-the-square',
  categoryId: 'endgame-basics',
  title: 'Rule of the Square',
  subtitle: 'Tell at a glance whether a lone king can catch a passed pawn',
  badge: 'Pawn Endgame',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Draw a mental square from the pawn to its promotion rank to judge races instantly, including the starting-rank two-square jump and path obstructions.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'Entering the Square',
      subtitle: 'Guided walkthrough of catching a passed pawn',
      focus: 'theory',
      introFen: 'k7/8/8/p7/5K2/8/8/8 w - - 0 1',
      introShapes: [
        { orig: 'a5', dest: 'a1', brush: 'blue' },
        { orig: 'a1', dest: 'e1', brush: 'blue' },
        { orig: 'e1', dest: 'e5', brush: 'blue' },
        { orig: 'e5', dest: 'a5', brush: 'blue' },
        { orig: 'f4', dest: 'e4', brush: 'green' },
      ],
      introText:
        'Draw a square from the pawn to its promotion square: a5 is 4 squares from a1, so the square spans 4 files across to the e-file (a5–a1–e1–e5). If your king can step inside (or onto the edge of) that square on your turn, you catch the pawn.',
      antiExample: {
        label: 'See why stepping away fails',
        moves: ['f4g4', 'a5a4', 'g4f3', 'a4a3'],
        shapes: [
          { orig: 'a4', dest: 'd4', brush: 'red' },
          { orig: 'd4', dest: 'd1', brush: 'red' },
        ],
        explanation:
          'Stepping to g4 leaves your king outside the square. After 1...a4 the new square shrinks to the d-file, and the pawn promotes cleanly.',
      },
      checkpoint: {
        question: 'Black pawn on a5, White king on f4 (White to move). Can White catch the pawn?',
        options: [
          {
            label: 'Yes - step onto the e-file edge of the square right now (Ke4)',
            correct: true,
            feedback:
              'Correct! Because it is White to move, stepping onto the e-file puts your king inside the square and catches the pawn.',
          },
          {
            label: 'No - f4 is too far from the a-file',
            correct: false,
            feedback:
              'Count the square: a5 to a1 is 4 steps, so the square reaches the e-file. White reaches it on this move!',
          },
        ],
      },
      guidedStartFen: 'k7/8/8/p7/5K2/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Enter the square of the a5-pawn immediately before Black pushes it.',
          expectedMoves: ['f4e4', 'f4e5', 'f4e3'],
          contextShapes: [
            { orig: 'e5', brush: 'blue' },
            { orig: 'e4', brush: 'blue' },
            { orig: 'e3', brush: 'blue' },
            { orig: 'e2', brush: 'blue' },
            { orig: 'e1', brush: 'blue' },
          ],
          shapes: [{ orig: 'f4', dest: 'e4', brush: 'green' }],
          wrongHint: 'Step onto the e-file (Ke4, Ke5, or Ke3) to enter the pawn’s square.',
          replyMove: 'a5a4',
          mistakeDemos: {
            f4f5: {
              replyMove: 'a5a4',
              shapes: [{ orig: 'd4', dest: 'd1', brush: 'red' }],
              message:
                'Staying on the f-file lets Black play ...a4, shrinking the square to the d-file out of your reach.',
            },
            f4f3: {
              replyMove: 'a5a4',
              shapes: [{ orig: 'd4', dest: 'd1', brush: 'red' }],
              message:
                'You must move horizontally onto the e-file right away - staying on the f-file loses the race.',
            },
          },
        },
        {
          prompt:
            'Step 2: Black pushes ...a4, shrinking the square to the d-file. Step onto the d-file inside ranks 1–4.',
          expectedMoves: ['e4d4', 'e4d3', 'e5d4', 'e3d3', 'e3d2', 'e3d4'],
          contextShapes: [
            { orig: 'd4', brush: 'blue' },
            { orig: 'd3', brush: 'blue' },
            { orig: 'd2', brush: 'blue' },
          ],
          shapes: [{ orig: 'e4', dest: 'd3', brush: 'green' }],
          wrongHint: 'Move onto d4, d3, or d2 to stay inside the shrinking square.',
          replyMove: 'a4a3',
          mistakeDemos: {
            e5d5: {
              replyMove: 'a4a3',
              shapes: [{ orig: 'd5', brush: 'red' }],
              message:
                'd5 is above the square of a4 (ranks 1–4)! Step down to d4 so you stay inside.',
            },
          },
        },
        {
          prompt:
            'Step 3: Black plays ...a3. Keep pace by stepping onto the c-file inside ranks 1–3.',
          expectedMoves: ['d4c3', 'd3c3', 'd3c2', 'd2c3', 'd2c2', 'd2c1'],
          contextShapes: [
            { orig: 'c3', brush: 'blue' },
            { orig: 'c2', brush: 'blue' },
            { orig: 'c1', brush: 'blue' },
          ],
          shapes: [{ orig: 'd3', dest: 'c2', brush: 'green' }],
          wrongHint: 'Step onto c3, c2, or c1 to remain inside the square of a3.',
          replyMove: 'a3a2',
          mistakeDemos: {
            d4c4: {
              replyMove: 'a3a2',
              shapes: [{ orig: 'c4', brush: 'red' }],
              message:
                'c4 is outside the square of a3 (ranks 1–3)! Step diagonally down to c3.',
            },
          },
        },
        {
          prompt:
            'Step 4: Black reaches a2. Step onto the b-file (Kb2 or Kb1) to stop promotion.',
          expectedMoves: ['c3b2', 'c2b2', 'c2b1', 'c1b2', 'c1b1'],
          contextShapes: [{ orig: 'a1', brush: 'red' }],
          shapes: [{ orig: 'c2', dest: 'b2', brush: 'green' }],
          wrongHint: 'Move to b2 or b1 to control both a2 and a1.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Run Away From the King',
      subtitle: 'Check the square first - do not waste time bringing your king',
      focus: 'basics',
      startFen: '8/8/5k2/8/P7/8/8/3K4 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Push your passed pawn and promote safely.',
      failureHint:
        'Walking your king wastes a move and lets Black enter the square. Push a5 immediately!',
      successText: 'Clean race! After 1. a5 Black remained one file outside the square.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Starting-Rank Leap',
      subtitle: 'A pawn on its home square can jump two squares, shrinking its square by one extra rank',
      focus: 'technique',
      startFen: '8/8/8/1k6/8/8/7P/K7 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Use the starting two-square push to outrun the Black king.',
      failureHint:
        'Playing 1. h3 lets Black step to c5 inside the square. Jump two squares with 1. h4!',
      successText: 'Sharp eye! From h2 the double push puts h4’s square just out of Black’s reach.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Catch the Pawn as Black',
      subtitle: 'Step into the square right away before the g-pawn escapes',
      focus: 'defense',
      startFen: '8/8/8/2k5/6P1/8/8/K7 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Enter the square of the g4-pawn and capture it.',
      failureHint:
        'Do not step away from the pawn. Move onto the d-file (Kd5 or Kd4) to enter the square.',
      successText: 'Caught it just in time! Entering the square on move 1 saved the game.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Blocked Out of the Square',
      subtitle: 'Black looks inside the square, but the blocked f-pawns and your king seal the path',
      focus: 'technique',
      startFen: '8/8/5p2/4kP2/6KP/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Exploit the blocked f6-square and promote your h-pawn.',
      failureHint:
        'Black’s f6-pawn blocks f6 and your f5-pawn stops ...Ke6. Push 1. h5 right away to outrun Black!',
      successText: 'Great calculation! Always check whether obstacles actually keep a king out of the square.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'The Réti Geometry',
      subtitle: 'White looks hopelessly outside the h5-pawn’s square - chase two goals at once',
      focus: 'challenge',
      startFen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Catch the h-pawn or promote your c-pawn simultaneously to hold the draw.',
      failureHint:
        'Pushing c7 loses to ...Kb7. March diagonally toward both squares with 1. Kg7 and 2. Kf6!',
      successText: 'Masterpiece! Diagonal king moves let you catch Black’s pawn or support your own.',
    },
  ],
};
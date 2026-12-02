import type { LearnLesson } from '../../types/chess';

export const distantOppositionAndTriangulationLesson: LearnLesson = {
  id: 'distant-opposition-and-triangulation',
  categoryId: 'endgame-basics',
  title: 'Distant Opposition & Triangulation',
  subtitle: 'Control key squares from afar and pass the turn using a king triangle',
  badge: 'Pawn Endgame',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Master distant opposition (keeping an odd number of squares between kings) and king triangulation to lose a tempo and put your opponent in zugzwang when no pawn moves remain.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The King Triangle',
      subtitle: 'Guided walkthrough of losing a tempo with triangulation',
      focus: 'theory',
      introFen: '8/1p1k4/1P6/2PK4/8/8/8/8 w - - 0 1',
      introShapes: [
        { orig: 'd5', dest: 'e5', brush: 'green' },
        { orig: 'e5', dest: 'd4', brush: 'blue' },
        { orig: 'd4', dest: 'd5', brush: 'blue' },
      ],
      introText:
        'When both kings face each other and no spare pawn push exists, you can pass the move by walking your king in a 3-move triangle (Ke5 → Kd4 → Kd5). Because Black’s pawn on b7 blocks c6-related choices and leaves fewer safe squares, Black cannot copy your triangle and lands in zugzwang.',
      antiExample: {
        label: 'See why 1. c6+? fails',
        moves: ['c5c6', 'd7c8', 'c6b7', 'c8b7'],
        shapes: [
          { orig: 'c8', brush: 'red' },
          { orig: 'b7', brush: 'blue' },
        ],
        explanation:
          'Pushing 1. c6+? allows 1...Kc8! and after 2. cxb7+ Kxb7 Black easily reaches the corner and holds a stalemate draw.',
      },
      checkpoint: {
        question: 'White to move (Kd5, b6, c5 vs Kd7, b7). If it were Black to move, Black would lose. What should White do?',
        options: [
          {
            label: 'Walk in a 3-square triangle (Ke5 → Kd4 → Kd5) to hand the move to Black',
            correct: true,
            feedback:
              'Exactly! Taking 3 king moves returns to d5 with Black to move, forcing Black to give way.',
          },
          {
            label: 'Force the breakthrough right now with 1. c6+',
            correct: false,
            feedback:
              '1. c6+? Kc8! 2. cxb7+ Kxb7 throws away the win into a simple rook-pawn draw.',
          },
        ],
      },
      guidedStartFen: '8/1p1k4/1P6/2PK4/8/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Begin the triangulation maneuver so you can return to d5 with Black to move.',
          expectedMoves: ['d5e5', 'd5d4'],
          contextShapes: [{ orig: 'd7', brush: 'red' }],
          shapes: [
            { orig: 'd5', dest: 'e5', brush: 'green' },
            { orig: 'e5', dest: 'd4', brush: 'blue' },
            { orig: 'd4', dest: 'd5', brush: 'blue' },
          ],
          wrongHint: 'Step to e5 (or d4) to start the three-square triangle.',
          replyMove: 'd7c6',
          mistakeDemos: {
            c5c6: {
              replyMove: 'd7c8',
              shapes: [{ orig: 'c8', brush: 'red' }],
              message:
                '1. c6+? lets Black sidestep with 1...Kc8! and hold a stalemate draw after 2. cxb7+ Kxb7.',
            },
          },
        },
        {
          prompt:
            'Step 2: Black attacks c5 with ...Kc6. Complete the second corner of your triangle.',
          expectedMoves: ['e5d4', 'd4e5', 'd4c4'],
          contextShapes: [{ orig: 'c5', brush: 'blue' }],
          shapes: [{ orig: 'e5', dest: 'd4', brush: 'green' }],
          wrongHint: 'Move to d4 (or e5/c4 if you started with Kd4) while keeping c5 defended.',
          replyMove: 'c6d7',
        },
        {
          prompt:
            'Step 3: Black returns to d7. Step back onto d5 - same position, now Black to move!',
          expectedMoves: ['d4d5', 'e5d5', 'c4d5'],
          contextShapes: [{ orig: 'd5', brush: 'blue' }],
          shapes: [{ orig: 'd4', dest: 'd5', brush: 'green' }],
          wrongHint: 'Return to d5 to hand the opposition and zugzwang over to Black.',
          replyMove: 'd7c8',
        },
        {
          prompt:
            'Step 4: Black was forced to retreat with ...Kc8. Invade forward to d6!',
          expectedMoves: ['d5d6'],
          contextShapes: [{ orig: 'c8', brush: 'red' }],
          shapes: [{ orig: 'd5', dest: 'd6', brush: 'green' }],
          wrongHint: 'Step into d6 to control the promotion squares.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Distant Opposition Hold',
      subtitle: 'Keep an odd number of squares (3) between kings on the same file to defend',
      focus: 'basics',
      startFen: '3k4/8/8/8/8/4K3/4P3/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Seize distant opposition and hold the draw for 8 moves.',
      failureHint:
        'Only 1...Ke7 takes distant opposition (3 empty squares between e3 and e7). Mirror White’s moves from there!',
      successText: 'Perfect defense! Taking distant opposition neutralized White’s spare pawn move.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Kingside Triangulation',
      subtitle: 'Apply the triangle maneuver on the kingside without pushing f6+ too early',
      focus: 'technique',
      startFen: '8/4k1p1/6P1/4KP2/8/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Triangulate to pass the move to Black and promote safely.',
      failureHint:
        '1. f6+? Kf8! draws. Step back in a triangle (Kf4–Ke4–Ke5 or Kd4–Ke4–Ke5) to put Black in zugzwang.',
      successText: 'Clean execution! Triangulation forced the Black king aside and decided the game.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Diagonal Jump to Opposition',
      subtitle: 'Find the single 7th-rank square that gives you distant opposition',
      focus: 'defense',
      startFen: '4k3/8/8/8/8/3K4/3P4/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Take distant opposition on the d-file and hold for 8 moves.',
      failureHint:
        '1...Kd7 puts 3 squares between d3 and d7 with White to move - every other move loses!',
      successText: 'Sharp endgame eye! Catching the distant opposition saved a lost-looking position.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Triangulate as Black',
      subtitle: 'Flip the board and win with a king triangle from Black’s side',
      focus: 'technique',
      startFen: '8/8/8/8/2pk4/1p6/1P1K4/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Triangulate around d4/e4/d5 and promote safely.',
      failureHint:
        'Do not push ...c3+ yet! Step back in a triangle (...Ke4–...Kd5–...Kd4) to force White off d2.',
      successText: 'Great flexibility! You spotted the exact same triangulation pattern from Black’s side.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'The Mined Squares',
      subtitle: 'Use a three-square triangle when stepping directly to e3 or pushing e5 throws away the win',
      focus: 'challenge',
      startFen: '8/8/3p1k2/3P4/4PK2/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Pass the move with 1. Kf3–Ke3–Kf4 and promote a pawn.',
      failureHint:
        '1. e5+ draws after 1...dxe5+, and 1. Ke3 allows 1...Ke5. Play 1. Kf3! so ...Ke5 is met by 2. Ke3!',
      successText: 'Clinical endgame mastery! Kf3–Ke3–Kf4 put Black in fatal zugzwang.',
    },
  ],
};
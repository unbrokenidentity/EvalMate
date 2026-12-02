import type { LearnLesson } from '../../types/chess';

export const cuttingOffTheKingLesson: LearnLesson = {
  id: 'cutting-off-the-king',
  categoryId: 'rook-endgames',
  title: 'Cutting Off the King',
  subtitle: 'Trap the defending king away from your passed pawn along a file',
  badge: 'Rook Endgame',
  goalLabel: 'Goal: Win',
  summary:
    'Before pushing your passed pawn or walking your king, use your rook to lock the defending king out along a file or rank.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'Cut Off Along the File',
      subtitle: 'Guided walkthrough of trapping the defending king',
      focus: 'theory',
      introFen: '8/6r1/5k2/8/3P4/3K4/8/R7 w - - 0 1',
      introShapes: [
        { orig: 'a1', dest: 'e1', brush: 'green' },
        { orig: 'e6', brush: 'red' },
        { orig: 'e5', brush: 'red' },
      ],
      introText:
        'In rook endgames with an extra pawn, your first priority is cutting off the enemy king from the pawn. If Black reaches e6 and d6, the position is a draw. Cut off the king along the e-file first, then advance your king and pawn together.',
      antiExample: {
        label: 'See why pushing the pawn early fails',
        moves: ['d4d5', 'f6e5', 'd3c4', 'g7c7'],
        shapes: [
          { orig: 'e5', brush: 'red' },
          { orig: 'g7', dest: 'c7', brush: 'red' },
        ],
        explanation:
          'Pushing d5 without cutting off Black’s king first lets Black step straight onto e5 in front of the pawn and hold an easy draw.',
      },
      checkpoint: {
        question: 'You are up a passed d4-pawn. What should you do before advancing?',
        options: [
          {
            label: 'Cut off the Black king along the e-file (Re1)',
            correct: true,
            feedback:
              'Spot on! Locking the enemy king out on the kingside gives your king and pawn a free road.',
          },
          {
            label: 'Push the passed pawn right away (d5)',
            correct: false,
            feedback:
              'After 1. d5?, Black plays 1...Ke5! and immediately blockades your pawn.',
          },
        ],
      },
      guidedStartFen: '8/6r1/5k2/8/3P4/3K4/8/R7 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Block Black’s king from crossing toward the d-pawn along the e-file.',
          expectedMoves: ['a1e1'],
          contextShapes: [
            { orig: 'e6', brush: 'red' },
            { orig: 'e5', brush: 'red' },
          ],
          shapes: [{ orig: 'a1', dest: 'e1', brush: 'green' }],
          wrongHint: 'Do not push the pawn or king yet - play Re1 to cut off the Black king.',
          replyMove: 'g7g3',
          mistakeDemos: {
            d4d5: {
              replyMove: 'f6e5',
              shapes: [{ orig: 'e5', brush: 'red' }],
              message:
                'Pushing d5 lets Black’s king jump straight to e5 and blockade the pawn for a draw.',
            },
            d3c4: {
              replyMove: 'f6e6',
              shapes: [{ orig: 'e6', brush: 'red' }],
              message:
                'Walking your king first lets Black race across to e6/d6 and neutralize the pawn.',
            },
          },
        },
        {
          prompt:
            'Step 2: Black checks from behind. Step forward with your king while keeping the rook on e1.',
          expectedMoves: ['d3c4'],
          contextShapes: [{ orig: 'e1', brush: 'blue' }],
          shapes: [{ orig: 'd3', dest: 'c4', brush: 'green' }],
          wrongHint: 'Advance your king toward the pawn with Kc4.',
          replyMove: 'g3g4',
        },
        {
          prompt:
            'Step 3: Black pins your pawn. Unpin and clear the way by stepping forward.',
          expectedMoves: ['c4c5'],
          contextShapes: [{ orig: 'd4', brush: 'blue' }],
          shapes: [{ orig: 'c4', dest: 'c5', brush: 'green' }],
          wrongHint: 'Step forward with Kc5 to support the pawn’s advance.',
          replyMove: 'g4g8',
        },
        {
          prompt:
            'Step 4: With Black’s king still trapped on the kingside, push your passed pawn or advance your king.',
          expectedMoves: ['d4d5', 'c5c6'],
          contextShapes: [{ orig: 'f6', brush: 'red' }],
          shapes: [{ orig: 'd4', dest: 'd5', brush: 'green' }],
          wrongHint: 'Push your passed pawn forward with d5 (or advance with Kc6).',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'D-File Cutoff',
      subtitle: 'Lock Black’s king out on the queenside and promote the e-pawn',
      focus: 'basics',
      startFen: '8/1r6/2k5/4P3/8/4K3/8/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Cut off the Black king and safely promote your pawn to a queen.',
      failureHint:
        'You let the Black king reach the pawn or slipped into a draw. Cut off the king along the d-file with your rook first.',
      successText: 'Clinical technique! Cutting off the king made the promotion effortless.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Horizontal Cutoff',
      subtitle: 'Cut off the Black king along a rank or file before walking your king up',
      focus: 'technique',
      startFen: 'r7/4k3/8/8/2P5/1K6/8/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Keep the Black king away from the c-pawn and promote safely.',
      failureHint:
        'If you walk your king first, Black races to d6-c5. Cut off the king with your rook on the d-file or 6th rank first.',
      successText: 'Great control! Trapping the Black king made the pawn unstoppable.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Two-File Buffer',
      subtitle: 'Cut off the king far from your b-pawn to prevent counterplay',
      focus: 'technique',
      startFen: '8/r7/5k2/8/1P6/1K6/8/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Lock out the Black king and promote your b-pawn safely.',
      failureHint:
        'Do not let the Black king cross toward the queenside. Place your rook on the d- or e-file before advancing.',
      successText: 'Smooth conversion! Keeping a wide barrier left Black helpless.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Cut Off as Black',
      subtitle: 'Win from the Black side by locking out the White king',
      focus: 'technique',
      startFen: '7r/8/4k3/4p3/8/2K5/1R6/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Cut off the White king along the d-file and promote your e-pawn.',
      failureHint:
        'Place your rook on the d-file (Rd8) to stop the White king from approaching e5.',
      successText: 'Clean win from the Black side! The White king stayed shut out.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Drive Back, Then Cut Off',
      subtitle: 'Black’s king is right next to the pawn - push it back first',
      focus: 'challenge',
      startFen: '8/2r5/3k4/8/3KP3/8/8/R7 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Push Black’s king away from the e-pawn and promote safely.',
      failureHint:
        'Use a rook check (Ra6+) to drive Black’s king back and create space for your king and pawn.',
      successText: 'Decisive technique! Driving the king away opened the road to promotion.',
    },
  ],
};
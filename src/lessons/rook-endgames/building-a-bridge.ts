import type { LearnLesson } from '../../types/chess';

export const buildingABridgeLesson: LearnLesson = {
  id: 'building-a-bridge',
  categoryId: 'rook-endgames',
  title: 'Building a Bridge',
  subtitle: 'Escape checks and promote using the classic Lucena bridge',
  badge: 'Rook Endgame',
  goalLabel: 'Goal: Win',
  summary:
    'Drive the defending king away, place your rook on the 4th rank to build a shield, walk your king out, and block checks from behind.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Lucena Bridge',
      subtitle: 'Guided walkthrough of escaping checks to promote',
      focus: 'theory',
      introFen: '4K3/2k1P3/8/8/8/8/5r2/R7 w - - 0 1',
      introShapes: [
        { orig: 'a1', dest: 'c1', brush: 'green' },
        { orig: 'c1', dest: 'c4', brush: 'blue' },
      ],
      introText:
        'In the Lucena position, your king is trapped in front of its own pawn. First drive the enemy king away with a check, then place your rook on the 4th rank to "build a bridge" that will later block checks from behind.',
      antiExample: {
        label: 'See why stepping out immediately fails',
        moves: ['e8f7', 'f2f1', 'f7e6', 'f1e1'],
        shapes: [
          { orig: 'f1', dest: 'e1', brush: 'red' },
          { orig: 'c7', brush: 'red' },
        ],
        explanation:
          'Stepping out without driving Black’s king back and building a 4th-rank shield lets the Black rook check your king endlessly from behind.',
      },
      checkpoint: {
        question: 'Your king is boxed in on e8. What is the first step of the Lucena bridge?',
        options: [
          {
            label: 'Check Black’s king away from the pawn (Rc1+)',
            correct: true,
            feedback:
              'Yes! Pushing Black’s king one file further away creates space for your king to exit.',
          },
          {
            label: 'Step out with your king right away (Kf7)',
            correct: false,
            feedback:
              'Too early! Without Rc1+ and a rook on the 4th rank, 1...Rf1+ and 2...Re1+ chase your king back.',
          },
          {
            label: 'Lift your rook to the 4th rank immediately (Ra4)',
            correct: false,
            feedback:
              'If you do not drive Black’s king back first, 1...Kd6 attacks your e7-pawn right away.',
          },
        ],
      },
      guidedStartFen: '4K3/2k1P3/8/8/8/8/5r2/R7 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Your king is boxed in on e8. Force the Black king away from the d-file with a check.',
          expectedMoves: ['a1c1'],
          contextShapes: [{ orig: 'c7', brush: 'red' }],
          shapes: [{ orig: 'a1', dest: 'c1', brush: 'green' }],
          wrongHint: 'Give check along the c-file with Rc1+ first.',
          replyMove: 'c7b7',
          mistakeDemos: {
            e8f7: {
              replyMove: 'f2f1',
              shapes: [{ orig: 'f2', dest: 'f1', brush: 'red' }],
              message:
                'Stepping out right away allows 1...Rf1+ followed by 2...Re1+ with endless checks. Play Rc1+ first!',
            },
            a1a4: {
              replyMove: 'c7d6',
              shapes: [{ orig: 'c7', dest: 'd6', brush: 'red' }],
              message:
                'Without checking Black’s king away first, 1...Kd6 immediately attacks your e7-pawn!',
            },
          },
        },
        {
          prompt:
            'Step 2: Now lift your rook to the 4th rank to prepare the bridge.',
          expectedMoves: ['c1c4', 'c1d4'],
          contextShapes: [{ orig: 'c4', brush: 'blue' }],
          shapes: [{ orig: 'c1', dest: 'c4', brush: 'green' }],
          wrongHint: 'Place your rook on the 4th rank with Rc4 (or Rd4).',
          replyMove: 'f2f1',
          mistakeDemos: {
            e8d7: {
              replyMove: 'f2d2',
              shapes: [{ orig: 'f2', dest: 'd2', brush: 'red' }],
              message:
                'You stepped out before building the 4th-rank bridge! Now 2...Rd2+ gives Black endless checks.',
            },
            c1c5: {
              shapes: [{ orig: 'c4', brush: 'green' }],
              message:
                'The 5th rank is too close to Black’s king — the 4th rank (Rc4) is the ideal shield.',
            },
          },
        },
        {
          prompt:
            'Step 3: Step out with your king to clear the promotion square.',
          expectedMoves: ['e8d7'],
          contextShapes: [{ orig: 'e8', brush: 'blue' }],
          shapes: [{ orig: 'e8', dest: 'd7', brush: 'green' }],
          wrongHint: 'Move your king out to d7.',
          replyMove: 'f1d1',
        },
        {
          prompt:
            'Step 4: Black starts checking from behind. Walk toward your rook while keeping your pawn protected.',
          expectedMoves: ['d7e6'],
          contextShapes: [{ orig: 'e7', brush: 'blue' }],
          shapes: [{ orig: 'd7', dest: 'e6', brush: 'green' }],
          wrongHint: 'Step out of check to e6.',
          replyMove: 'd1e1',
        },
        {
          prompt:
            'Step 5: Keep zigzagging down toward the 4th rank while defending e7.',
          expectedMoves: ['e6d6'],
          contextShapes: [{ orig: 'd6', brush: 'blue' }],
          shapes: [{ orig: 'e6', dest: 'd6', brush: 'green' }],
          wrongHint: 'Move your king to d6, still protecting e7.',
          replyMove: 'e1d1',
        },
        {
          prompt:
            'Step 6: One more step down to the 5th rank so your rook can shield you.',
          expectedMoves: ['d6e5'],
          contextShapes: [{ orig: 'c4', brush: 'blue' }],
          shapes: [{ orig: 'd6', dest: 'e5', brush: 'green' }],
          wrongHint: 'Step to e5 - your rook on the 4th rank is ready to shield you.',
          replyMove: 'd1e1',
        },
        {
          prompt:
            'Step 7: Complete the bridge! Block the check with your rook so the pawn promotes next move.',
          expectedMoves: ['c4e4', 'd4e4'],
          contextShapes: [{ orig: 'e4', brush: 'blue' }],
          shapes: [{ orig: 'c4', dest: 'e4', brush: 'green' }],
          wrongHint: 'Interpose your rook on e4 to stop the checks.',
          mistakeDemos: {
            e5d4: {
              replyMove: 'e1d1',
              shapes: [{ orig: 'c4', dest: 'e4', brush: 'green' }],
              message:
                'Running further with your king allows Black to keep checking! Block the check on e4 with your rook.',
            },
          },
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'D-File Bridge',
      subtitle: 'Execute the classic Lucena bridge on the d-file',
      focus: 'basics',
      startFen: '3K4/3P1k2/8/8/8/8/2r5/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Build the bridge and safely promote your pawn to a queen.',
      failureHint:
        'You lost the winning advantage. Push the enemy king away with a check, put your rook on the 4th rank, then bring your king down to shield it.',
      successText: 'Textbook Lucena technique! You built the bridge and promoted safely.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'C-File Bridge',
      subtitle: 'Push the Black king away and build the bridge on the d- or e-file',
      focus: 'technique',
      startFen: '2K5/2P1k3/8/8/8/8/5r2/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Drive the Black king away, set up the 4th-rank bridge, and promote.',
      failureHint:
        'Check along the e-file first to push Black’s king back, then lift your rook to the 4th rank.',
      successText: 'Clean conversion! You built the shield on the queenside.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Lucena as Black',
      subtitle: 'Flip the board and build the bridge from the Black side (5th rank)',
      focus: 'technique',
      startFen: '7r/2R5/8/8/8/8/3p1K2/3k4 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Build the bridge on the 5th rank and promote your d-pawn.',
      failureHint:
        'Check White’s king away with ...Rf8+, then lift your rook to the 5th rank before stepping out with your king.',
      successText: 'Great adaptability! You executed the Lucena bridge from Black’s perspective.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Knight-Pawn Bridge',
      subtitle: 'Convert a b-pawn Lucena where your king has room on both sides',
      focus: 'technique',
      startFen: '1K6/1P1k4/8/8/8/8/5r2/6R1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Drive Black’s king back, build the 4th-rank bridge, and promote.',
      failureHint:
        'Push Black’s king off the c-file with Rd1+ before setting up the 4th-rank shield.',
      successText: 'Precise technique! Even on the edge of the board, the bridge wins cleanly.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Reach Lucena First',
      subtitle: 'Your pawn is still on the 6th rank - push it to the 7th, then build the bridge',
      focus: 'challenge',
      startFen: '8/3K1k2/3P4/8/8/8/2r5/R7 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Set up the Lucena position and safely promote your pawn.',
      failureHint:
        'Use a rook check to drive Black’s king back so your king can step to d8 and push d7.',
      successText: 'Masterful conversion! You created the Lucena setup from scratch and won.',
    },
  ],
};
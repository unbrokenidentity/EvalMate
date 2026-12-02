import type { LearnLesson } from '../../types/chess';

export const sideDefenseLesson: LearnLesson = {
  id: 'side-defense',
  categoryId: 'rook-endgames',
  title: 'Side Defense',
  subtitle: 'Hold a draw by checking from the long side when your king is cut off',
  badge: 'Rook Endgame',
  goalLabel: 'Goal: Draw',
  summary:
    'When your king is trapped on the short side of a passed pawn, send your rook to the long side (at least 3 files away) and give endless side checks.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'Checking From the Long Side',
      subtitle: 'Guided walkthrough of long-side rook checks',
      focus: 'theory',
      introFen: '7k/8/4KP2/8/8/8/6r1/3R4 b - - 0 1',
      introShapes: [
        { orig: 'g2', dest: 'a2', brush: 'green' },
        { orig: 'a2', dest: 'a6', brush: 'blue' },
      ],
      introText:
        'When your king is cut off on the short side of an advanced pawn, passive defense fails. Send your rook to the long side - at least three files away from the pawn - so the enemy king can never hide from your side checks.',
      antiExample: {
        label: 'See why staying on the short side fails',
        moves: ['g2g5', 'd1d8', 'h8h7', 'f6f7'],
        shapes: [
          { orig: 'd8', brush: 'red' },
          { orig: 'f7', brush: 'red' },
        ],
        explanation:
          'Staying passive on the short side gives White time for Rd8+ and f7, leaving your rook too close to the White king to give effective checks.',
      },
      checkpoint: {
        question: 'Your king is stuck on h8 (the short side). Where must your rook go?',
        options: [
          {
            label: 'Swing across to the long side (a/b/c-file), at least 3 files away',
            correct: true,
            feedback:
              'Right! Checking from at least 3 files away guarantees the White king can never escape your checks.',
          },
          {
            label: 'Stay on the g-file and defend passively',
            correct: false,
            feedback:
              'Passive play on the short side fails to Rd8+ and f7 — your rook needs checking distance on the long side.',
          },
        ],
      },
      guidedStartFen: '7k/8/4KP2/8/8/8/6r1/3R4 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      steps: [
        {
          prompt:
            'Step 1: Your rook is cramped on the short side (g-file). Swing it across to the long side (at least 3 files from the f-pawn).',
          expectedMoves: ['g2a2', 'g2b2', 'g2c2'],
          contextShapes: [
            { orig: 'g2', brush: 'red' },
            { orig: 'a2', brush: 'blue' },
          ],
          shapes: [{ orig: 'g2', dest: 'a2', brush: 'green' }],
          wrongHint: 'Move your rook to the long side (Ra2, Rb2, or Rc2) to get checking distance.',
          replyMove: 'f6f7',
          mistakeDemos: {
            g2g5: {
              replyMove: 'd1d8',
              shapes: [{ orig: 'd1', dest: 'd8', brush: 'red' }],
              message:
                'Staying on the short side lets White play 2. Rd8+ and 3. f7 with a winning attack!',
            },
            g2g1: {
              replyMove: 'd1g1',
              shapes: [{ orig: 'd1', dest: 'g1', brush: 'red' }],
              message: 'Careful! The White rook on d1 defends g1.',
            },
          },
        },
        {
          prompt:
            'Step 2: White pushes the pawn to f7. Immediately begin checking from the side.',
          expectedMoves: ['a2a6', 'b2b6', 'c2c6'],
          contextShapes: [{ orig: 'e6', brush: 'red' }],
          shapes: [{ orig: 'a2', dest: 'a6', brush: 'green' }],
          wrongHint: 'Give check along the 6th rank with your rook.',
          replyMove: 'e6e7',
        },
        {
          prompt:
            'Step 3: White steps toward the promotion square. Keep checking from the side.',
          expectedMoves: ['a6a7', 'b6b7', 'c6c7'],
          contextShapes: [{ orig: 'e7', brush: 'red' }],
          shapes: [{ orig: 'a6', dest: 'a7', brush: 'green' }],
          wrongHint: 'Check again on the 7th rank.',
          replyMove: 'e7f6',
        },
        {
          prompt:
            'Step 4: White goes back to f6. Continue the perpetual check so White can make no progress.',
          expectedMoves: ['a7a6', 'b7b6', 'c7c6'],
          contextShapes: [{ orig: 'f6', brush: 'red' }],
          shapes: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
          wrongHint: 'Check again on the 6th rank to keep the White king under endless side checks.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Queenside Long-Side Defense',
      subtitle: 'Switch your rook to the kingside and check from afar',
      focus: 'basics',
      startFen: '8/k7/2PK4/8/8/8/1r6/5R2 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Hold a drawn evaluation for 10 moves (or reach a theoretical draw).',
      failureHint:
        'You lost the draw. Transfer your rook to the long side (g- or h-file) right away and check the White king from the side.',
      successText: 'Great defense! Long-side checks easily neutralized Stockfish.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Early Transition to the Long Side',
      subtitle: 'Swing your rook to the a-file before the f-pawn advances',
      focus: 'technique',
      startFen: '8/7k/4K3/5P2/8/8/6r1/3R4 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Move your rook to the long side and hold the draw for 10 moves.',
      failureHint:
        'Do not stay passive on the g-file. Move your rook immediately to the a-file and prepare side checks.',
      successText: 'Clean defense! Getting to the long side early stopped White’s plan.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Side Defense as White',
      subtitle: 'Hold the draw from White’s perspective when cut off on the queenside',
      focus: 'defense',
      startFen: '5r2/1R6/8/8/8/2pk4/K7/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Send your rook to the kingside long side and hold for 10 moves.',
      failureHint:
        'Your rook on b7 is too close to the Black king. Swing it to the g- or h-file to give effective side checks.',
      successText: 'Well held! Long-side checks work from either color.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Choose the Longest Side',
      subtitle: 'With a d-pawn, the kingside gives you more checking distance than the queenside',
      focus: 'technique',
      startFen: '8/1k6/3PK3/8/8/8/2r5/5R2 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Transfer your rook to the g/h-file and hold for 10 moves.',
      failureHint:
        'The a/b/c-files are the short side here! Swing your rook across to the g- or h-file for maximum distance.',
      successText: 'Smart judgment! Picking the longer side left White’s king nowhere to hide.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Under Immediate Threat',
      subtitle: 'White threatens Rg7+ and e7 — find the active long-side counterplay at once',
      focus: 'challenge',
      startFen: '8/7k/4PK2/8/8/8/6R1/2r5 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Find active checks / long-side counterplay and hold the draw for 10 moves.',
      failureHint:
        'Passive defense loses to Rg7+ and e7. Use active checks (...Rf1+) or reach the a-file immediately.',
      successText: 'Clutch defense! Active counterplay saved a razor-sharp endgame.',
    },
  ],
};
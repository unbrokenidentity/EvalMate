import type { LearnLesson } from '../../types/chess';

export const philidorPositionLesson: LearnLesson = {
  id: 'philidor-position',
  categoryId: 'rook-endgames',
  title: 'Philidor Position',
  subtitle: 'Hold a rook-down-a-pawn endgame using the 6th-rank defense',
  badge: 'Rook Endgame',
  goalLabel: 'Goal: Draw',
  summary:
    'Cut off the attacking king along the 6th (or 3rd) rank, wait patiently until the pawn advances, and then check relentlessly from behind.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The 6th-Rank Cutoff',
      subtitle: 'Guided walkthrough of the Philidor drawing method',
      focus: 'theory',
      introFen: 'r3k3/8/8/4P3/2RK4/8/8/8 b - - 0 1',
      introShapes: [
        { orig: 'a8', dest: 'a6', brush: 'green' },
        { orig: 'c6', brush: 'blue' },
        { orig: 'd6', brush: 'blue' },
        { orig: 'e6', brush: 'blue' },
        { orig: 'f6', brush: 'blue' },
      ],
      introText:
        'The Philidor Position is the cornerstone of rook endgame defense. Keep your rook on the 6th (or 3rd) rank to cut off the enemy king. Only when the pawn advances to the 6th rank do you drop your rook behind their king to give endless checks.',
      antiExample: {
        label: 'See why dropping back early fails',
        moves: ['a8a1', 'd4d5', 'a1d1', 'd5e6'],
        shapes: [
          { orig: 'e6', brush: 'red' },
          { orig: 'e5', dest: 'e6', brush: 'blue' },
        ],
        explanation:
          'If you drop to the back rank while the pawn is still on e5, White’s king marches straight onto the 6th rank (e6) and gains decisive shelter.',
      },
      checkpoint: {
        question: 'Black to move (pawn on e5, White king on d4). How do you stop White’s king?',
        options: [
          {
            label: 'Place your rook on the 6th rank to cut off the king (Ra6)',
            correct: true,
            feedback:
              'Exactly! Hold the 6th rank until White pushes e6 — only then do you drop behind for checks.',
          },
          {
            label: 'Drop straight to the 1st rank to check from behind (Ra1)',
            correct: false,
            feedback:
              'Too early! White’s king will simply walk up to e6, sheltering behind the pawn.',
          },
        ],
      },
      guidedStartFen: 'r3k3/8/8/4P3/2RK4/8/8/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      steps: [
        {
          prompt:
            'Step 1: Cut off the White king so it cannot step onto the 6th rank.',
          expectedMoves: ['a8a6'],
          contextShapes: [
            { orig: 'c6', brush: 'blue' },
            { orig: 'd6', brush: 'blue' },
            { orig: 'e6', brush: 'blue' },
            { orig: 'f6', brush: 'blue' },
          ],
          shapes: [{ orig: 'a8', dest: 'a6', brush: 'green' }],
          wrongHint: 'Place your rook on the 6th rank with Ra6.',
          replyMove: 'd4d5',
          mistakeDemos: {
            a8a1: {
              replyMove: 'd4d5',
              shapes: [{ orig: 'd5', dest: 'e6', brush: 'red' }],
              message:
                'Dropping to the 1st rank too early hands the 6th rank straight to White’s king!',
            },
          },
        },
        {
          prompt:
            'Step 2: White brings the king forward. Stay patient along the 6th rank - do not drop back yet.',
          expectedMoves: ['a6b6', 'a6g6', 'a6h6'],
          contextShapes: [{ orig: 'b6', brush: 'blue' }],
          shapes: [{ orig: 'a6', dest: 'b6', brush: 'green' }],
          wrongHint: 'Wait passively along the 6th rank (Rb6, Rg6, or Rh6).',
          replyMove: 'e5e6',
          mistakeDemos: {
            a6a1: {
              replyMove: 'd5d6',
              shapes: [{ orig: 'd5', dest: 'd6', brush: 'red' }],
              message:
                'Too soon! The pawn is still on e5, so leaving the 6th rank lets White’s king walk to d6.',
            },
            e8e7: {
              replyMove: 'c4c7',
              shapes: [{ orig: 'c4', dest: 'c7', brush: 'red' }],
              message:
                'Stepping to e7 runs into 2. Rc7+!, driving your king away from the defense.',
            },
          },
        },
        {
          prompt:
            'Step 3: White pushed the pawn to e6, removing their king shelter! Drop your rook to the 1st rank to prepare checks from behind.',
          expectedMoves: ['b6b1', 'g6g1', 'h6h1'],
          contextShapes: [{ orig: 'e6', brush: 'red' }],
          shapes: [{ orig: 'b6', dest: 'b1', brush: 'green' }],
          wrongHint: 'Now that the pawn is on e6, drop your rook to the 1st rank (b1/g1/h1).',
          replyMove: 'd5d6',
          mistakeDemos: {
            b6a6: {
              replyMove: 'd5d6',
              shapes: [{ orig: 'd5', dest: 'd6', brush: 'red' }],
              message:
                'Once the pawn advances to e6, staying on the 6th rank no longer helps — drop to the 1st rank right away!',
            },
          },
        },
        {
          prompt:
            'Step 4: White threatens to break through. Start checking from behind so White can never escape.',
          expectedMoves: ['b1d1', 'g1d1', 'h1d1'],
          contextShapes: [{ orig: 'd6', brush: 'red' }],
          shapes: [{ orig: 'b1', dest: 'd1', brush: 'green' }],
          wrongHint: 'Give check from behind along the d-file with Rd1+.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'D-File Defense',
      subtitle: 'Hold the classic Philidor setup on the d-file',
      focus: 'basics',
      startFen: 'r2k4/8/8/3P4/4K3/8/8/6R1 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Hold a drawn evaluation for 10 moves (or reach a theoretical draw).',
      failureHint:
        'You lost the drawing setup. Cut off the king on the 6th rank first, and only drop behind after the pawn reaches the 6th rank.',
      successText: 'Solid defense! You neutralized Stockfish using the Philidor technique.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Claim the 6th Rank Safely',
      subtitle: 'Activate your rook onto the 6th rank without walking into the pawn',
      focus: 'technique',
      startFen: '3k4/7r/8/2P5/3K4/8/4R3/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Seize the 6th rank safely and hold the draw for 10 moves.',
      failureHint:
        'Keep your rook off squares attacked by the c5 pawn. Place it on h6 or a6 and wait for the pawn push.',
      successText: 'Clean execution! You locked out the White king from the 6th rank.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Defend as White (3rd Rank)',
      subtitle: 'Apply the same Philidor idea from White’s side along the 3rd rank',
      focus: 'defense',
      startFen: '8/8/8/3kr3/4p3/8/4K3/R7 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Cut off the Black king along the 3rd rank and hold for 10 moves.',
      failureHint:
        'Play Ra3 to keep the Black king off the 3rd rank, and drop to the 8th rank only after ...e3.',
      successText: 'Well defended! The 3rd-rank Philidor works identically from White’s side.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Patience Against a 4th-Rank Pawn',
      subtitle: 'Do not panic with premature checks while the pawn is still far back',
      focus: 'technique',
      startFen: '4k3/r7/8/8/4P3/3K4/6R1/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Hold the 6th rank patiently and keep the draw for 10 moves.',
      failureHint:
        'Avoid pointless checks that let the White king climb forward. Anchor your rook on the 6th rank.',
      successText: 'Great patience! Maintaining the 6th-rank barrier made progress impossible.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Last-Second Cutoff',
      subtitle: 'White’s king is already on e5 threatening Ke6 - stop it right away',
      focus: 'challenge',
      startFen: '4k3/8/8/3PK3/8/8/r7/5R2 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 10,
      objectiveText: 'Prevent Ke6 immediately and hold the draw for 10 moves.',
      failureHint:
        'Checking immediately lets the White king step to d6 or e6. Cut off the 6th rank right now with Ra6.',
      successText: 'Sharp defense! Catching the 6th rank just in time saved the game.',
    },
  ],
};
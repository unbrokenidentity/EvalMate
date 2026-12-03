import type { LearnLesson } from '../../types/chess';

export const backRankMateLesson: LearnLesson = {
  id: 'back-rank-mate',
  categoryId: 'attack-patterns',
  title: 'Back Rank Mate',
  subtitle: 'Exploit the trapped king behind a wall of pawns',
  badge: 'Checkmate Pattern',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Punish an uncastled or back-rank trapped king, deflect defending rooks, open escape squares, and execute devastating corridor mates.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Trapped King',
      subtitle: 'Guided walkthrough of back-rank weakness and queen sacrifice',
      focus: 'theory',
      introFen: '3r2k1/5ppp/8/q7/4Q3/8/5PPP/4R1K1 w - - 0 1',
      introShapes: [
        { orig: 'e4', dest: 'e8', brush: 'green' },
        { orig: 'e1', dest: 'e8', brush: 'blue' },
        { orig: 'f7', brush: 'red' },
        { orig: 'g7', brush: 'red' },
        { orig: 'h7', brush: 'red' },
      ],
      introText:
        'When a castled king is shielded by its own pawns (f7, g7, h7) and has no escape square (luft), any check along the 8th rank is fatal. If the defender has only one piece guarding the back rank, a sacrifice on that rank overloads or removes the guard.',
      antiExample: {
        label: 'See why waiting allows an escape square',
        moves: ['h2h3', 'h7h6'],
        shapes: [
          { orig: 'h6', brush: 'blue' },
          { orig: 'h7', brush: 'red' },
        ],
        explanation:
          'Hesitating with 1. h3 gives Black time to play 1...h6, creating an escape square for the king and permanently neutralizing the back-rank mate.',
      },
      checkpoint: {
        question: 'White to move (Qe4, Re1 vs Rd8, Qa5). Why is Black’s king vulnerable on the back rank?',
        options: [
          {
            label: 'The pawns on f7, g7, and h7 block all escape squares (no luft)',
            correct: true,
            feedback:
              'Correct! The king has zero squares to run to, making a rook check on e8 immediately decisive.',
          },
          {
            label: 'Black’s queen on a5 is unprotected',
            correct: false,
            feedback:
              'The queen is unprotected, but the immediate winning tactic is a forced mate on the 8th rank.',
          },
        ],
      },
      guidedStartFen: '3r2k1/5ppp/8/q7/4Q3/8/5PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Sacrifice the queen on e8 to eliminate the defending rook’s coverage.',
          expectedMoves: ['e4e8'],
          contextShapes: [{ orig: 'e8', brush: 'red' }],
          shapes: [{ orig: 'e4', dest: 'e8', brush: 'green' }],
          wrongHint: 'Play 1. Qe8+ directly to force Black to recapture.',
          replyMove: 'd8e8',
          mistakeDemos: {
            h2h3: {
              replyMove: 'h7h6',
              shapes: [{ orig: 'h6', brush: 'red' }],
              message:
                '1. h3? gives Black time to open a luft with 1...h6, completely escaping the mate.',
            },
          },
        },
        {
          prompt:
            'Step 2: Recapture on e8 with your rook to deliver back-rank checkmate.',
          expectedMoves: ['e1e8'],
          contextShapes: [{ orig: 'g8', brush: 'red' }],
          shapes: [{ orig: 'e1', dest: 'e8', brush: 'green' }],
          wrongHint: 'Play Rxe8# with checkmate.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Open File Battery',
      subtitle: 'Break through Black’s back rank with an overloaded defense',
      focus: 'basics',
      startFen: '1r4k1/2Q2ppp/8/8/q7/8/5PPP/3R2K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Exploit the back-rank weakness and deliver checkmate.',
      failureHint:
        'White has two crushing moves: 1. Qxb8+! or 1. Rd8+! forcing mate in 2.',
      successText: 'Clean finish! The queen and rook overpowered the lone defender.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Deflection of the Guard',
      subtitle: 'Remove White’s back-rank defender with a queen sacrifice',
      focus: 'technique',
      startFen: 'r5k1/5ppp/8/8/1Q6/8/5PPP/q2R2K1 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      objectiveText: 'Sacrifice the queen on d1 to force checkmate.',
      failureHint:
        'Play 1...Qxd1+! After 2. Qe1 Qxe1# White has no escape.',
      successText: 'Brilliant deflection! Removing the d1-rook left White defenseless.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Perpetual Check Under Threat',
      subtitle: 'Black threatens back-rank mate on b1/c2 - force a draw by perpetual check',
      focus: 'defense',
      startFen: '4Q3/5p1k/6pp/8/8/7P/2q3PK/1r6 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Hold the draw by checking between f7 and f8 endlessly.',
      failureHint:
        'Passive moves allow Black to mate on the 1st rank. Give perpetual check: 1. Qxf7+ Kh8 2. Qf8+ Kh7 3. Qf7+.',
      successText: 'Incredible defense! Perpetual check saved the game under mate threat.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Two-Rook Corridor',
      subtitle: 'Invade the 8th rank when the opponent has no escape square',
      focus: 'technique',
      startFen: 'r5k1/5ppp/8/8/8/8/1R3PPP/1R4K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Break through on the back rank and mate in 2.',
      failureHint:
        'Play 1. Rb8+! After 1...Rxb8 2. Rxb8# the back-rank corridor is fatal.',
      successText: 'Devastating corridor breakthrough! The doubled rooks decided the game.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Double Rook Elimination',
      subtitle: 'Break through against two defenders with an exchange on d8 followed by Qe8+',
      focus: 'challenge',
      startFen: '2rr2k1/5ppp/8/q7/4Q3/8/5PPP/3RR1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Execute the forced 3-move combination to deliver back-rank mate.',
      failureHint:
        'Play 1. Rxd8+! Whether Black recaptures with rook or queen, follow with 2. Qe8+! and 3. Rxe8#.',
      successText: 'Masterful calculation! You dismantled both defenders and delivered mate.',
    },
  ],
};
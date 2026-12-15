import type { LearnLesson } from '../../types/chess';

export const oppositeSideCastlingLesson: LearnLesson = {
  id: 'opposite-side-castling',
  categoryId: 'attack-patterns',
  title: 'Opposite-Side Castling',
  subtitle: 'Pawn storms, opening files, and racing attacks',
  badge: 'Attacking Strategy',
  goalLabel: 'Goal: Win',
  summary:
    'Master the race when kings castle on opposite flanks: pry open the h-file with pawn hooks, sacrifice the exchange to rip apart the pawn shield, and strike with overwhelming force.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Pawn Storm Hook',
      subtitle: 'Guided walkthrough of prying open the h-file with h4–h5',
      focus: 'theory',
      introFen: 'r1bq1rk1/pp2ppbp/2np2p1/8/3NP1P1/2N1BP2/PPPQ3P/2KR3R w - - 0 1',
      introShapes: [
        { orig: 'h2', dest: 'h4', brush: 'green' },
        { orig: 'h4', dest: 'h5', brush: 'green' },
        { orig: 'g6', brush: 'red' },
      ],
      introText:
        'When kings castle on opposite flanks, positional subtleties vanish - whoever opens files against the enemy king first wins. Black’s g6 pawn serves as a "hook": White pushes h4–h5 to force an open h-file for the h1 rook and queen.',
      antiExample: {
        label: 'See why slow center play loses the race',
        moves: ['a2a3', 'c6e5', 'b2b3', 'c8d7'],
        shapes: [
          { orig: 'c8', dest: 'c2', brush: 'red' },
          { orig: 'a2', brush: 'blue' },
        ],
        explanation:
          'Wasting time with passive pawn moves like a3 gives Black full freedom to storm the queenside and break through first.',
      },
      checkpoint: {
        question: 'Why is Black’s pawn on g6 a target for White’s attack?',
        options: [
          {
            label: 'It creates a hook that allows White to pry open the h-file with h4–h5',
            correct: true,
            feedback:
              'Spot on! The g6 pawn guarantees contact when White pushes h5, blowing open the h-file.',
          },
          {
            label: 'It leaves the f7 pawn backward',
            correct: false,
            feedback:
              'In opposite-side castling, opening lines against the king matters far more than pawn weaknesses.',
          },
        ],
      },
      guidedStartFen: 'r1bq1rk1/pp2ppbp/2np2p1/8/3NP1P1/2N1BP2/PPPQ3P/2KR3R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Launch the h-pawn forward to begin the storm against Black’s g6 hook.',
          expectedMoves: ['h2h4'],
          contextShapes: [{ orig: 'h4', brush: 'green' }],
          shapes: [{ orig: 'h2', dest: 'h4', brush: 'green' }],
          wrongHint: 'Play 1. h4 to start prying open the kingside.',
          replyMove: 'c6e5',
        },
        {
          prompt:
            'Step 2: Advance the h-pawn to h5 to create contact with the g6 pawn.',
          expectedMoves: ['h4h5'],
          contextShapes: [{ orig: 'g6', brush: 'red' }],
          shapes: [{ orig: 'h4', dest: 'h5', brush: 'green' }],
          wrongHint: 'Play 2. h5 to force the file open.',
          replyMove: 'c8d7',
        },
        {
          prompt:
            'Step 3: Offer the trade of dark-squared bishops on h6 to eliminate Black’s primary king defender.',
          expectedMoves: ['e3h6'],
          contextShapes: [{ orig: 'g7', brush: 'blue' }],
          shapes: [{ orig: 'e3', dest: 'h6', brush: 'green' }],
          wrongHint: 'Play 3. Bh6 to trade off Black’s protective dragon bishop.',
          replyMove: 'g7h6',
        },
        {
          prompt:
            'Step 4: Recapture on h6 with your queen, setting up a lethal battery on the h-file.',
          expectedMoves: ['d2h6'],
          contextShapes: [{ orig: 'h6', dest: 'h7', brush: 'red' }],
          shapes: [{ orig: 'd2', dest: 'h6', brush: 'green' }],
          wrongHint: 'Play 4. Qxh6 with decisive threats along the h-file.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'The Opened h-File',
      subtitle: 'The h-file is pried open - invade with the queen to force mate in 3',
      focus: 'basics',
      startFen: 'r4rk1/pp2pp1p/2np2P1/8/4P3/8/PPPQ1PP1/2KR3R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Invade the h-file with your queen and force checkmate in 3.',
      failureHint:
        'Play 1. Qh6! If 1...fxg6, 2. Qxg6+ Kh8 3. Qxh7#. Black has no defense against the mate.',
      successText: 'Crushing invasion! Qh6 left Black with zero defensive resources.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Sicilian Exchange Sacrifice',
      subtitle: 'Shatter White’s queenside pawn shield with a classic ...Rxc3 strike',
      focus: 'technique',
      startFen: '2r3k1/5pbp/3p4/q7/8/2N5/PP2QPPP/1K1R4 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      objectiveText: 'Sacrifice the rook on c3 and force checkmate with the queen.',
      failureHint:
        'Play 1...Rxc3! After 2. bxc3 Qxc3, the bishop on g7 supports unstoppable mate on b2 or a1.',
      successText: 'Spectacular ...Rxc3 sacrifice! The shredded pawn cover sealed White’s fate.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Coordinated h-File Battery',
      subtitle: 'Queen and rook along the h-file deliver checkmate on the back rank',
      focus: 'technique',
      startFen: '4r1k1/5pp1/8/6B1/8/8/PPP4Q/2KR3R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver checkmate in 2 moves using the open h-file.',
      failureHint:
        'Play 1. Qh7+! Kf8 2. Qh8# - the bishop on g5 cuts off the e7 escape square.',
      successText: 'Flawless execution! Qh7+ and Qh8# gave the king no escape.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'The Yugoslav Finale',
      subtitle: 'Eliminate the dragon bishop on g7 and deliver mate with the queen',
      focus: 'challenge',
      startFen: '5rk1/pp3pbp/3p3B/8/8/5P2/PP1Q4/1K5R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Execute the forced 3-move combination to checkmate the Black king.',
      failureHint:
        'Play 1. Bxg7! Kxg7 2. Qh6+! Kg8 (or Kh8) 3. Qxh7# with support from the h1 rook.',
      successText: 'Masterful attack! Removing the g7 bishop opened the gates to checkmate.',
    },
  ],
};
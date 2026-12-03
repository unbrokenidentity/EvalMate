import type { LearnLesson } from '../../types/chess';

export const pinsAndSkewersLesson: LearnLesson = {
  id: 'pins-and-skewers',
  categoryId: 'tactics',
  title: 'Pins & Skewers',
  subtitle: 'Paralyze enemy pieces and slice through high-value targets',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Exploit absolute and relative pins, pile pressure on immobilized defenders, execute skewers against lined-up pieces, and break through with cross-pins.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Absolute Pin',
      subtitle: 'Guided walkthrough of piling pressure on an immobilized piece',
      focus: 'theory',
      introFen: '4k3/8/4r3/8/8/4R3/4P3/4K3 w - - 0 1',
      introShapes: [
        { orig: 'e3', dest: 'e6', brush: 'green' },
        { orig: 'e6', dest: 'e8', brush: 'red' },
      ],
      introText:
        'A pin occurs when a piece cannot move without exposing a more valuable piece behind it. An absolute pin shields the king - moving the pinned piece is illegal. The core rule: do not rush to trade; pile up more attackers on the pinned piece.',
      antiExample: {
        label: 'See why a hasty trade loses the edge',
        moves: ['e3e6', 'e8e6'],
        shapes: [
          { orig: 'e6', brush: 'blue' },
        ],
        explanation:
          'Trading immediately with 1. Rxe6+? Kxe6 simplifies into a drawn pawn endgame instead of winning an entire rook.',
      },
      checkpoint: {
        question: 'White has a rook on e3 pinning Black’s rook on e6 to the king on e8. What is the winning plan?',
        options: [
          {
            label: 'Advance the pawn with 1. e4 and 2. Kd2–e3 to add pressure on e6',
            correct: true,
            feedback:
              'Spot on! Pinned pieces cannot run away, so bringing up cheaper attackers wins maximum material.',
          },
          {
            label: 'Trade immediately with 1. Rxe6+',
            correct: false,
            feedback:
              'Trading releases all tension and allows Black’s king to recapture without losing extra material.',
          },
        ],
      },
      guidedStartFen: '4k3/8/4r3/8/8/4R3/4P3/4K3 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: The Black rook on e6 is absolutely pinned. Push your pawn to add a second attacker.',
          expectedMoves: ['e2e4'],
          contextShapes: [{ orig: 'e6', brush: 'red' }],
          shapes: [{ orig: 'e2', dest: 'e4', brush: 'green' }],
          wrongHint: 'Play 1. e4 to attack the pinned rook with a pawn.',
          replyMove: 'e8d7',
        },
        {
          prompt:
            'Step 2: Advance your king to e2 to prepare Kd3 and win the piece cleanly.',
          expectedMoves: ['e1e2', 'e1d2'],
          contextShapes: [{ orig: 'e6', brush: 'blue' }],
          shapes: [{ orig: 'e1', dest: 'e2', brush: 'green' }],
          wrongHint: 'Play 2. Ke2 (or Kd2) to walk your king to support the win on e6.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Exploiting the Paralyzed Defender',
      subtitle: 'The f7 pawn is pinned to the king - strike with checkmate',
      focus: 'basics',
      startFen: 'r1bq1rk1/pp3ppp/8/6N1/2Q5/8/PPP2PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver checkmate in 2 or 3 moves exploiting the f7 pin.',
      failureHint:
        'Play 1. Qxf7+! After 1...Rxf7 2. Re8+ Rf8 3. Rxf8# the pinned defense crumbles.',
      successText: 'Brilliant execution! The pinned f7 pawn could not stop the combination.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Long-Diagonal Skewer',
      subtitle: 'Attack the king and harvest the rook behind it along the file',
      focus: 'technique',
      startFen: '8/8/8/8/4k3/8/4R3/r2K4 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Hold the position against Black’s skewer threats for 6 moves.',
      failureHint:
        'Step out of check with 1. Kd2 to keep White’s rook defended and stop the skewer.',
      successText: 'Solid composure! Evading the skewer preserved equality.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Pin Against the King for Mate',
      subtitle: 'Use the pinned d6 pawn to deliver checkmate on the back rank',
      focus: 'technique',
      startFen: '5rk1/pp3pbp/3p3B/6P1/8/5P2/PP1Q4/1K5R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Eliminate the defender on g7 and deliver checkmate in 3.',
      failureHint:
        'Play 1. Bxg7! Kxg7 2. Qh6+! Kg8 3. Qxh7# with support from the h1 rook.',
      successText: 'Deadly pin exploit! The immobilized king fell to the h-file assault.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Cross-Pin Breakthrough',
      subtitle: 'Overload White’s pinned pieces and deliver mate with the queen',
      focus: 'challenge',
      startFen: '2r3k1/5ppp/3p1b2/8/8/q1N5/PP1Q1PPP/1K1R4 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      objectiveText: 'Shatter the pinned c3 knight with 1...Rxc3 and mate in 2.',
      failureHint:
        'Play 1...Rxc3! After 2. bxc3 Qb2# the bishop on f6 seals the win.',
      successText: 'Masterful cross-pin destruction! The queen and bishop delivered mate.',
    },
  ],
};
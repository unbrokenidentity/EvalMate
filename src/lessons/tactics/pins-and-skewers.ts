import type { LearnLesson } from '../../types/chess';

export const pinsAndSkewersLesson: LearnLesson = {
  id: 'pins-and-skewers',
  categoryId: 'tactics',
  title: 'Pins & Skewers',
  subtitle: 'Paralyze enemy pieces and slice through high-value targets',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win',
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
            label: 'Advance the pawn with 1. e4 (preparing e5) and 2. Ke2–d3 to add pressure on e6',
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
            'Step 1: The Black rook on e6 is absolutely pinned. Push your pawn to e4 (preparing e5) to threaten the rook.',
          expectedMoves: ['e2e4'],
          contextShapes: [{ orig: 'e6', brush: 'red' }],
          shapes: [{ orig: 'e2', dest: 'e4', brush: 'green' }],
          wrongHint: 'Play 1. e4 to advance your pawn toward the pinned rook.',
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
      subtitle: 'The e6 bishop is pinned to the king - capture it with your bishop',
      focus: 'basics',
      startFen: '3qk3/5ppp/4b3/8/2B5/8/4QPPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Exploit the pin on the e-file with 1. Bxe6 and win cleanly.',
      failureHint:
        'Play 1. Bxe6! If 1...fxe6, then 2. Qxe6+ Qe7 3. Qxe7#.',
      successText: 'Brilliant execution! The pinned bishop could not be defended.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Long-Diagonal Skewer',
      subtitle: 'Check the king on the long diagonal and win the rook behind it',
      focus: 'technique',
      startFen: 'r7/8/8/8/4k3/8/5PPP/3B2K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Skewer the king and rook along the a8–h1 diagonal and win the rook.',
      failureHint:
        'Play 1. Bf3+! After Black’s king moves out of check, capture the rook with 2. Bxa8.',
      successText: 'Sharp diagonal vision! The skewer won a full rook.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Pin Against the King for Mate',
      subtitle: 'Exploit the absolutely pinned f7-pawn to deliver checkmate in 2',
      focus: 'technique',
      startFen: 'r4rk1/ppq2p2/6p1/8/2B3Q1/7R/PP3PP1/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Use the pin on the f7-pawn to force checkmate in 2 moves.',
      failureHint:
        'Play 1. Qxg6+! Black cannot play 1...fxg6 because f7 is pinned by Bc4, so 1...Kh8 2. Qh7# follows.',
      successText: 'Deadly pin exploit! The paralyzed f7-pawn left Black defenseless.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Cross-Pin Breakthrough',
      subtitle: 'Attack White’s pinned knight on c3 to break open the queenside',
      focus: 'challenge',
      startFen: '2r3k1/pp3pp1/7p/q7/1b6/2N5/PP1Q1PPP/2KR4 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Exploit the pin on c3 with 1...Bxc3 (or 1...Rxc3+) and win material.',
      failureHint:
        'White’s knight on c3 is pinned to the king and queen! Play 1...Bxc3! (or 1...Rxc3+ 2. bxc3 Bxc3).',
      successText: 'Masterful cross-pin destruction! The overloaded knight collapsed.',
    },
  ],
};
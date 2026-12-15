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
      introFen: '4k3/4b3/8/3P4/8/8/3K4/4R3 w - - 0 1',
      introShapes: [
        { orig: 'e1', dest: 'e7', brush: 'green' },
        { orig: 'e7', dest: 'e8', brush: 'red' },
      ],
      introText:
        'A pin occurs when a piece cannot move without exposing a more valuable piece behind it. An absolute pin shields the king - moving the pinned piece is illegal. Here Black’s bishop on e7 is frozen in front of the king on e8. The core rule: do not rush to trade; pile up more attackers on the pinned piece.',
      antiExample: {
        label: 'See why a hasty trade loses the edge',
        moves: ['e1e7', 'e8e7'],
        shapes: [
          { orig: 'e7', brush: 'blue' },
        ],
        explanation:
          'Trading immediately with 1. Rxe7+? Kxe7 simplifies into a drawn pawn endgame instead of winning the pinned bishop.',
      },
      checkpoint: {
        question: 'White has a rook on e1 pinning Black’s bishop on e7 to the king on e8. What is the winning plan?',
        options: [
          {
            label: 'Advance the pawn with 1. d6! to add a second attacker on e7; after Black’s king moves, 2. dxe7+ wins the pinned bishop',
            correct: true,
            feedback:
              'Spot on! Pinned pieces cannot run away, so bringing up another attacker wins maximum material.',
          },
          {
            label: 'Trade immediately with 1. Rxe7+',
            correct: false,
            feedback:
              'Trading releases all tension and lets Black’s king recapture on e7, leaving a drawn pawn endgame.',
          },
        ],
      },
      guidedStartFen: '4k3/4b3/8/3P4/8/8/3K4/4R3 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: The Black bishop on e7 is absolutely pinned. Push your pawn to d6 to attack the pinned bishop.',
          expectedMoves: ['d5d6'],
          contextShapes: [{ orig: 'e7', brush: 'red' }],
          shapes: [{ orig: 'd5', dest: 'd6', brush: 'green' }],
          wrongHint: 'Play 1. d6 to bring a second attacker onto the pinned bishop.',
          replyMove: 'e8d8',
        },
        {
          prompt:
            'Step 2: Black’s king stepped aside to d8, but the bishop on e7 is still pinned and attacked. Capture it with check!',
          expectedMoves: ['d6e7'],
          contextShapes: [{ orig: 'e7', brush: 'red' }],
          shapes: [{ orig: 'd6', dest: 'e7', brush: 'green' }],
          wrongHint: 'Play 2. dxe7+ to win the pinned bishop.',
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
      subtitle: 'Exploit the absolutely pinned f7-pawn to deliver checkmate in 1',
      focus: 'technique',
      startFen: 'r4rk1/ppq2p2/6p1/8/2B3Q1/7R/PP3PP1/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Use the pin on the f7-pawn to deliver checkmate in 1 move.',
      failureHint:
        'Play 1. Qxg6#! Black cannot play 1...fxg6 because f7 is pinned by Bc4, and the rook on h3 already covers h8 — checkmate in one.',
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
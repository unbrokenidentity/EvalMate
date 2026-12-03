import type { LearnLesson } from '../../types/chess';

export const zwischenzugLesson: LearnLesson = {
  id: 'zwischenzug',
  categoryId: 'tactics',
  title: 'Zwischenzug',
  subtitle: 'Disrupt automatic recaptures with lethal in-between moves',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Learn how an intermediate check or tempo-gaining counterattack breaks expected sequences, turns passive positions into wins, and punishes automatic recaptures.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The In-Between Check',
      subtitle: 'Guided walkthrough of breaking an automatic sequence with an intermediate check',
      focus: 'theory',
      introFen: 'r1bq1r2/pp1n1ppk/2p1p1N1/3pP3/3P3P/3Q4/PPP2PP1/R3K2R w KQ - 0 1',
      introShapes: [
        { orig: 'g6', dest: 'f8', brush: 'green' },
        { orig: 'd3', dest: 'h7', brush: 'blue' },
      ],
      introText:
        'A Zwischenzug (in-between move) is an unexpected intermediate step played instead of an automatic recapture. Often an in-between check or counter-threat completely alters the evaluation before the intended recapture occurs.',
      antiExample: {
        label: 'See why an automatic move loses the advantage',
        moves: ['g6f4', 'f8e8'],
        shapes: [
          { orig: 'f4', brush: 'blue' },
          { orig: 'e8', brush: 'red' },
        ],
        explanation:
          'Retreating the knight passively with 1. Nf4 gives Black time to save the rook with 1...Re8, throwing away a forced checkmate.',
      },
      checkpoint: {
        question: 'Why is an in-between check so effective in tactical sequences?',
        options: [
          {
            label: 'It forces an immediate king reply, allowing you to improve your position before recapturing',
            correct: true,
            feedback:
              'Spot on! The opponent must respond to the check, robbing them of the tempo needed to execute their own plan.',
          },
          {
            label: 'Checks automatically result in stalemate',
            correct: false,
            feedback:
              'Checks never force stalemate on their own; they simply demand an immediate response.',
          },
        ],
      },
      guidedStartFen: 'r1bq1r2/pp1n1ppk/2p1p1N1/3pP3/3P3P/3Q4/PPP2PP1/R3K2R w KQ - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Deliver a devastating in-between double check on f8 with your knight.',
          expectedMoves: ['g6f8'],
          contextShapes: [
            { orig: 'f8', dest: 'h7', brush: 'blue' },
            { orig: 'd3', dest: 'h7', brush: 'blue' },
          ],
          shapes: [{ orig: 'g6', dest: 'f8', brush: 'green' }],
          wrongHint: 'Play 1. Nxf8+ with double check from knight and queen.',
          replyMove: 'h7g8',
        },
        {
          prompt:
            'Step 2: Finish the game by delivering checkmate on h7 with your queen.',
          expectedMoves: ['d3h7'],
          contextShapes: [{ orig: 'f8', brush: 'blue' }],
          shapes: [{ orig: 'd3', dest: 'h7', brush: 'green' }],
          wrongHint: 'Play 2. Qh7# - the knight on f8 protects the queen.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Intermediate Check Before Mate',
      subtitle: 'Deliver check on h7 to drive the king into position, then finish on h8',
      focus: 'basics',
      startFen: '4r1k1/5pp1/8/6B1/8/8/PPP4Q/2KR3R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Play the in-between check 1. Qh7+ and mate on h8.',
      failureHint:
        'Play 1. Qh7+! Kf8 2. Qh8# - the bishop on g5 cuts off the e7 escape square.',
      successText: 'Clean execution! The intermediate check forced the king onto the mating square.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Perpetual Zwischenzug',
      subtitle: 'Black threatens back-rank mate - insert perpetual checks to hold the draw',
      focus: 'defense',
      startFen: '4Q3/5p1k/6pp/8/8/7P/2q3PK/1r6 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Hold the draw by checking between f7 and f8 endlessly.',
      failureHint:
        'Play 1. Qxf7+! Kh8 2. Qf8+! Kh7 3. Qxf7+! forcing a draw by repetition.',
      successText: 'Brilliant defense! The in-between check sequence averted the loss.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Decisive Tactical Shootout',
      subtitle: 'Break through with 1. Rxd8+! inserting the check before queen invasion',
      focus: 'challenge',
      startFen: '2rr2k1/5ppp/8/q7/4Q3/8/5PPP/3RR1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Execute the forced 3-move combination to deliver checkmate.',
      failureHint:
        'Play 1. Rxd8+! After 1...Rxd8 2. Qe8+! Rxe8 3. Rxe8# the intermediate check wins.',
      successText: 'Masterful tactical vision! The intermediate exchange decided the game.',
    },
  ],
};
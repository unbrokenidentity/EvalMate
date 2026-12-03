import type { LearnLesson } from '../../types/chess';

export const discoveredAndDoubleCheckLesson: LearnLesson = {
  id: 'discovered-and-double-check',
  categoryId: 'tactics',
  title: 'Discovered & Double Check',
  subtitle: 'Unleash hidden batteries, double checks, and the unstoppable windmill',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win',
  summary:
    'Discover why a double check paralyzes the opponent by forcing a king move, build unblockable batteries, and grind down entire armies with the classic windmill.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Power of Double Check',
      subtitle: 'Guided walkthrough of unblockable double checks',
      focus: 'theory',
      introFen: '5rk1/5Npp/8/8/2Q5/8/5PPP/7K w - - 0 1',
      introShapes: [
        { orig: 'f7', dest: 'h6', brush: 'green' },
        { orig: 'c4', dest: 'g8', brush: 'blue' },
        { orig: 'h6', dest: 'g8', brush: 'blue' },
      ],
      introText:
        'A discovered attack occurs when moving one piece reveals an attack from another piece behind it. If both pieces give check simultaneously, it is a double check. In a double check, the opponent cannot block or capture either piece - the king must move.',
      antiExample: {
        label: 'See why a single check can be blocked',
        moves: ['f7d8', 'f8f7'],
        shapes: [
          { orig: 'd8', brush: 'red' },
          { orig: 'f7', brush: 'blue' },
        ],
        explanation:
          'A single check with 1. Nd8+? allows Black to block or capture with 1...Rf7, breaking the combination immediately.',
      },
      checkpoint: {
        question: 'When placed in a double check, what defensive options are available?',
        options: [
          {
            label: 'Only king moves - blocking and capturing are impossible against two pieces at once',
            correct: true,
            feedback:
              'Correct! Capturing one checker leaves the other active, so the king must flee.',
          },
          {
            label: 'The king can castle out of check',
            correct: false,
            feedback:
              'Castling out of check is always illegal in chess.',
          },
        ],
      },
      guidedStartFen: '5rk1/5Npp/8/8/2Q5/8/5PPP/7K w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Unleash the double check by jumping to h6 with your knight.',
          expectedMoves: ['f7h6'],
          contextShapes: [
            { orig: 'c4', dest: 'g8', brush: 'blue' },
            { orig: 'h6', dest: 'g8', brush: 'blue' },
          ],
          shapes: [{ orig: 'f7', dest: 'h6', brush: 'green' }],
          wrongHint: 'Play 1. Nh6+ giving check from both knight and queen.',
          replyMove: 'g8h8',
        },
        {
          prompt:
            'Step 2: Sacrifice the queen on g8 with protection from the h6 knight.',
          expectedMoves: ['c4g8'],
          contextShapes: [{ orig: 'h6', brush: 'blue' }],
          shapes: [{ orig: 'c4', dest: 'g8', brush: 'green' }],
          wrongHint: 'Play 2. Qg8+ forcing the rook to recapture.',
          replyMove: 'f8g8',
        },
        {
          prompt:
            'Step 3: Deliver the smothered checkmate with your knight on f7.',
          expectedMoves: ['h6f7'],
          contextShapes: [{ orig: 'h8', brush: 'red' }],
          shapes: [{ orig: 'h6', dest: 'f7', brush: 'green' }],
          wrongHint: 'Play 3. Nf7# to finish the checkmate.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Discovered Double Check Mate',
      subtitle: 'Move the knight with double check to force mate in 2',
      focus: 'basics',
      startFen: 'r1bq1r2/pp1n1ppk/2p1p1N1/3pP3/3P3P/3Q4/PPP2PP1/R3K2R w KQ - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver double check with 1. Nxf8+ and mate on h7.',
      failureHint:
        'Play 1. Nxf8+! After 1...Kg8 (or 1...Kh8) finish with 2. Qh7#.',
      successText: 'Devastating double check! The queen and knight mated without reply.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Windmill Battery',
      subtitle: 'Alternate discovered checks with bishop and rook to dismantle Black',
      focus: 'technique',
      startFen: '3r3k/p1R5/5N2/8/8/8/8/5K2 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver Arabian checkmate in 1 move.',
      failureHint:
        'Play 1. Rh7# - the knight on f6 guards the rook and covers g8.',
      successText: 'Classic coordinate mate! The battery was completely unstoppable.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Smothered Geometry in 3',
      subtitle: 'Double check followed by queen sacrifice and knight mate',
      focus: 'technique',
      startFen: '5rk1/5Npp/8/8/2Q5/8/5PPP/7K w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver checkmate in 3 moves using the double check.',
      failureHint:
        'Play 1. Nh6+! Kh8 2. Qg8+! Rxg8 3. Nf7#.',
      successText: 'Flawless smothered mate! Double checks leave the king with zero defense.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'The Immortal Windmill Strike',
      subtitle: 'Use the discovered check battery to force checkmate in 2 moves',
      focus: 'challenge',
      startFen: '4r1k1/5pp1/8/6B1/8/8/PPP4Q/2KR3R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Invade the open h-file and force checkmate in 2.',
      failureHint:
        'Play 1. Qh7+! Kf8 2. Qh8# with the bishop on g5 sealing the e7 square.',
      successText: 'Grandmaster precision! Discovered coordination ended the game instantly.',
    },
  ],
};
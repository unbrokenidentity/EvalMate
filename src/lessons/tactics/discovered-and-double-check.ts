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
      startFen: 'r1bq1r2/pp1n1ppk/2p1p1N1/3pP3/3P3P/3Q4/PPP2PP1/R1B1K2R w KQ - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver double check with 1. Nxf8+ and mate on h7.',
      failureHint:
        'Play 1. Nxf8+! (Bc1 covers h6). After 1...Kg8 or 1...Kh8, finish with 2. Qh7#.',
      successText: 'Devastating double check! The queen and knight mated without reply.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Discovered Check Wins the Queen',
      subtitle: 'Unleash a discovered check along the e-file while attacking Black’s queen',
      focus: 'technique',
      startFen: 'r3k2r/pp3ppp/8/4N3/1q6/8/PP3PPP/R3R1K1 w kq - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Play 1. Nd3+! to uncover a check and win Black’s queen.',
      failureHint:
        'Play 1. Nd3+! Re1 checks the king while your knight attacks the queen on b4.',
      successText: 'Clean discovered attack! The king could not save the queen.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'The Windmill',
      subtitle: 'Alternate discovered checks with bishop and rook to win the Black queen',
      focus: 'technique',
      startFen: 'r4r1k/ppq2pR1/5B2/4P3/8/8/PP3PPP/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Start the windmill with 1. Rxf7+! and capture the queen on c7.',
      failureHint:
        'Play 1. Rxf7+! Kg8 (Rxf7 is illegal against Bf6) 2. Rg7+! Kh8 3. Rxc7+ winning the queen.',
      successText: 'Classic windmill! The bishop and rook tore through Black’s position.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'The Immortal Double Check',
      subtitle: 'Sacrifice the queen on d8 to unleash a lethal double check mate in 3',
      focus: 'challenge',
      startFen: 'rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR w kq - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Find the queen sacrifice and finish with double check mate in 3.',
      failureHint:
        'Play 1. Qd8+! Kxd8 2. Bg5+! (double check). After 2...Kc7 play 3. Bd8#, or after 2...Ke8 play 3. Rd8#.',
      successText: 'Grandmaster precision! The Reti–Tartakower double check delivered mate.',
    },
  ],
};
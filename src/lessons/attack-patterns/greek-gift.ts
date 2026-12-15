import type { LearnLesson } from '../../types/chess';

export const greekGiftLesson: LearnLesson = {
  id: 'greek-gift',
  categoryId: 'attack-patterns',
  title: 'The Greek Gift',
  subtitle: 'The classic bishop sacrifice on h7 (or h2)',
  badge: 'Tactical Sacrifice',
  goalLabel: 'Goal: Win',
  summary:
    'Destroy the pawn shield of the castled king with a classic Bxh7+ sacrifice, bring up the knight to g5 and queen to h5, and crush the king or punish flawed sacrifices.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Classic Sacrifice',
      subtitle: 'Guided walkthrough of the Bxh7+ sacrifice and queen follow-up',
      focus: 'theory',
      introFen: 'r2qr1k1/pb1n1ppp/2p1p3/3pP3/3P4/2PB1N2/PP3PPP/R1BQR1K1 w - - 0 1',
      introShapes: [
        { orig: 'd3', dest: 'h7', brush: 'green' },
        { orig: 'f3', dest: 'g5', brush: 'blue' },
        { orig: 'd1', dest: 'h5', brush: 'blue' },
        { orig: 'e5', brush: 'green' },
      ],
      introText:
        'The Greek Gift sacrifice (Bxh7+) is possible when the f6-square is controlled (here by White’s e5-pawn), denying Black the defensive knight. After 1. Bxh7+ Kxh7 2. Ng5+ Kg8 3. Qh5, White creates unstoppable mating threats against h7 and f7.',
      antiExample: {
        label: 'See why a defender on f6 refutes it',
        fen: 'r2qr1k1/pb3ppp/2p1pn2/3pP3/3P4/2PB1N2/PP3PPP/R1BQR1K1 w - - 0 1',
        moves: ['d3h7', 'f6h7'],
        shapes: [
          { orig: 'f6', brush: 'red' },
          { orig: 'h7', brush: 'blue' },
        ],
        explanation:
          'If Black has a knight on f6 or can trade on g5, the sacrifice fails and White is left down a full piece with no attack.',
      },
      checkpoint: {
        question: 'What is the most crucial requirement before playing Bxh7+?',
        options: [
          {
            label: 'Black’s f6-square must be neutralized so no knight can defend h7',
            correct: true,
            feedback:
              'Exactly! The pawn on e5 keeps the defender away, allowing Ng5+ and Qh5 without interference.',
          },
          {
            label: 'White must castle queenside first',
            correct: false,
            feedback:
              'King position is secondary; the essential factor is king safety on the kingside and the Ng5/Qh5 battery.',
          },
        ],
      },
      guidedStartFen: 'r2qr1k1/pb1n1ppp/2p1p3/3pP3/3P4/2PB1N2/PP3PPP/R1BQR1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Sacrifice the bishop on h7 to rip open the Black king’s shelter.',
          expectedMoves: ['d3h7'],
          contextShapes: [{ orig: 'h7', brush: 'red' }],
          shapes: [{ orig: 'd3', dest: 'h7', brush: 'green' }],
          wrongHint: 'Play 1. Bxh7+ to pull the Black king onto the open square.',
          replyMove: 'g8h7',
        },
        {
          prompt:
            'Step 2: Jump into g5 with check. Black cannot capture because the f6-defender is absent.',
          expectedMoves: ['f3g5'],
          contextShapes: [{ orig: 'g5', brush: 'blue' }],
          shapes: [{ orig: 'f3', dest: 'g5', brush: 'green' }],
          wrongHint: 'Play 2. Ng5+ to force the king back.',
          replyMove: 'h7g8',
        },
        {
          prompt:
            'Step 3: Bring your queen into the attack on h5, threatening immediate mate on h7.',
          expectedMoves: ['d1h5'],
          contextShapes: [
            { orig: 'h5', dest: 'h7', brush: 'red' },
            { orig: 'h5', dest: 'f7', brush: 'red' },
          ],
          shapes: [{ orig: 'd1', dest: 'h5', brush: 'green' }],
          wrongHint: 'Play 3. Qh5 to threaten 4. Qh7# and 4. Qxf7+.',
          replyMove: 'd7f8',
        },
        {
          prompt:
            'Step 4: Black guards h7 with ...Nf8. Capture on f7 with check.',
          expectedMoves: ['h5f7'],
          contextShapes: [{ orig: 'h8', brush: 'red' }],
          shapes: [{ orig: 'h5', dest: 'f7', brush: 'green' }],
          wrongHint: 'Play 4. Qxf7+ forcing Black’s king into the corner.',
          replyMove: 'g8h8',
        },
        {
          prompt:
            'Step 5: Lift your rook along the 3rd rank to prepare a decisive checkmate on the h-file.',
          expectedMoves: ['e1e3'],
          contextShapes: [{ orig: 'h3', brush: 'blue' }],
          shapes: [{ orig: 'e1', dest: 'e3', brush: 'green' }],
          wrongHint: 'Play 5. Re3 to bring the rook into the kingside attack via h3.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Classic Greek Gift Attack',
      subtitle: 'Launch Bxh7+, follow with Ng5+ and Qh5, and crush Black’s king',
      focus: 'basics',
      startFen: 'r1b2rk1/ppqn1ppp/2p1p3/3pP3/3P4/2PB1N2/PP3PPP/R1BQR1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Execute the Greek Gift sacrifice on h7 and convert the winning attack.',
      failureHint:
        'Play 1. Bxh7+! If 1...Kxh7 2. Ng5+ Kg8 3. Qh5 wins; if 1...Kh8 2. Ng5 with a crushing kingside attack.',
      successText: 'Textbook Greek Gift! Destroying the h7 pawn shield left Black defenseless.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The King Hunt on the Flank',
      subtitle: 'Black stepped to h7 after the sacrifice - deliver double check and mate in 2',
      focus: 'technique',
      startFen: 'r1bq1r2/pp1n1ppk/2p1p1N1/3pP3/3P3P/3Q4/PPP2PP1/R1B1K2R w KQ - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Unleash the double check and force checkmate in 2 moves.',
      failureHint:
        'Play 1. Nxf8+! (double check; Bc1 covers h6). On either 1...Kg8 or 1...Kh8, finish with 2. Qh7#.',
      successText: 'Lethal king hunt! The double check left Black with zero defense against Qh7#.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Refuting a Flawed Greek Gift',
      subtitle: 'White sacrificed prematurely on h7 - eliminate the knight and win as Black',
      focus: 'defense',
      startFen: 'r1bq1rk1/pp2bpp1/2n1p3/3p2N1/3P4/3B4/PPP2PPP/R1BQR1K1 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Capture the attacking knight and safely convert your extra piece.',
      failureHint:
        'Play 1...Bxg5! removing White’s sole attacking piece and leaving you a full piece up.',
      successText: 'Textbook defense! Taking the knight on g5 dismantled White’s attack.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Removing the f6 Defender',
      subtitle: 'Exploit the pin on f6 with 1. exf6 to win a full piece',
      focus: 'challenge',
      startFen: 'r2q1rk1/ppp2ppp/2n2n2/3pP1B1/3P4/2PB1N2/PP3PPP/R2Q1RK1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Capture on f6 with 1. exf6 and convert your extra piece.',
      failureHint:
        'Black’s knight on f6 is pinned to the queen! Play 1. exf6! to win material cleanly.',
      successText: 'Excellent preparation! Exploiting the pin cleared the path to victory.',
    },
  ],
};
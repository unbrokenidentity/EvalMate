import type { LearnLesson } from '../../types/chess';

export const zwischenzugLesson: LearnLesson = {
  id: 'zwischenzug',
  categoryId: 'tactics',
  title: 'Zwischenzug',
  subtitle: 'Disrupt automatic recaptures with lethal in-between moves',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win',
  summary:
    'Learn how an intermediate check or tempo-gaining counterattack breaks expected sequences, turns equal trades into decisive wins, and punishes automatic recaptures.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The In-Between Check',
      subtitle: 'Guided walkthrough of inserting an intermediate check before recapturing',
      focus: 'theory',
      introFen: '4r1k1/pp3pp1/2p4p/3q4/3Q4/7P/PP3PP1/4R1K1 w - - 0 1',
      introShapes: [
        { orig: 'e1', dest: 'e8', brush: 'green' },
        { orig: 'd4', dest: 'd5', brush: 'blue' },
      ],
      introText:
        'A Zwischenzug (in-between move) is an unexpected intermediate step played instead of an automatic recapture or queen trade. If you trade queens immediately with 1. Qxd5?, Black inserts 1...Rxe1+ and then recaptures on d5 with ...cxd5, leaving White a full rook down. Inserting 1. Rxe8+! first wins a full rook with check.',
      antiExample: {
        label: 'See why trading queens immediately fails to win',
        moves: ['d4d5', 'e8e1', 'g1h2', 'c6d5'],
        shapes: [
          { orig: 'e1', brush: 'red' },
          { orig: 'd5', brush: 'blue' },
        ],
        explanation:
          'Automatically playing 1. Qxd5? allows Black to insert 1...Rxe1+ 2. Kh2 cxd5, winning a full rook and turning the game upside down.',
      },
      checkpoint: {
        question: 'White to move (Qd4, Re1 vs Qd5, Re8, c6-pawn). Why should White play 1. Rxe8+ instead of 1. Qxd5?',
        options: [
          {
            label: '1. Rxe8+ wins a full rook with check, and White can still trade queens on d5 afterwards',
            correct: true,
            feedback:
              'Spot on! Because 1. Rxe8+ is check, Black has no time to save the e8-rook; after 1...Kh7 2. Qxd5 cxd5 White stays a full rook ahead.',
          },
          {
            label: '1. Rxe8+ is an immediate checkmate',
            correct: false,
            feedback:
              'Black’s king escapes to h7, but White wins the rook on e8 with check and remains a full rook ahead after the queens come off.',
          },
        ],
      },
      guidedStartFen: '4r1k1/pp3pp1/2p4p/3q4/3Q4/7P/PP3PP1/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Instead of trading queens on d5, insert the in-between check on e8!',
          expectedMoves: ['e1e8'],
          contextShapes: [{ orig: 'd5', brush: 'blue' }],
          shapes: [{ orig: 'e1', dest: 'e8', brush: 'green' }],
          wrongHint: 'Play 1. Rxe8+ first - do not trade queens yet.',
          replyMove: 'g8h7',
          mistakeDemos: {
            d4d5: {
              replyMove: 'e8e1',
              shapes: [{ orig: 'e8', dest: 'e1', brush: 'red' }],
              message:
                '1. Qxd5? lets Black counter with 1...Rxe1+ 2. Kh2 cxd5, losing a full rook.',
            },
          },
        },
        {
          prompt:
            'Step 2: Now that Black’s king stepped to h7, take the queen on d5 — after 2...cxd5 you stay a full rook ahead.',
          expectedMoves: ['d4d5'],
          contextShapes: [{ orig: 'd5', brush: 'red' }],
          shapes: [{ orig: 'd4', dest: 'd5', brush: 'green' }],
          wrongHint: 'Play 2. Qxd5 to trade queens and keep your extra rook.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Check Before Capturing',
      subtitle: 'Taking on c5 immediately allows back-rank mate - insert a rook check first',
      focus: 'basics',
      startFen: '3r2k1/ppq2ppp/8/2b5/8/2Q2N1P/PP3PP1/3R2K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Play the intermediate 1. Rxd8+! before winning the bishop on c5.',
      failureHint:
        '1. Qxc5?? walks into 1...Rxd1+ 2. Ne1 Rxe1# mate! Insert 1. Rxd8+! Qxd8 2. Qxc5 to win a full piece.',
      successText: 'Sharp calculation! Eliminating the back-rank threat with check won a piece.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'In-Between Bishop Strike',
      subtitle: 'Do not automatically trade on d4 - insert 1. Bxf7+! first to win the queen',
      focus: 'technique',
      startFen: 'rn3b1r/pp3pp1/2p3B1/3k4/1P1q1P2/8/P4NPP/R2QR2K w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Insert 1. Bxf7+! before capturing the queen on d4.',
      failureHint:
        '1. Qxd4+? Kxd4 only trades queens and gives up the win. Play 1. Bxf7+! Kd6 (forced) 2. Qxd4+ winning the queen.',
      successText: 'Brilliant Zwischenzug! The f7+ check turned an equal trade into a decisive win.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Counter-Zwischenzug as Black',
      subtitle: 'Trading queens on d3 loses a rook to 2. Rxe8+! - strike f2 with check instead',
      focus: 'challenge',
      startFen: '4r1k1/pp3ppp/2p5/2b5/3q4/2NQ3P/PPP2PP1/4R1K1 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Find Black’s winning in-between check 1...Qxf2+! and capture the e1 rook.',
      failureHint:
        '1...Qxd3?? loses to White’s Zwischenzug 2. Rxe8+ Bf8 3. cxd3. Play 1...Qxf2+! 2. Kh2 Rxe1!',
      successText: 'Masterful tactical vision! Your in-between check refuted White’s back-rank trap.',
    },
  ],
};
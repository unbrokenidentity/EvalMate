import type { LearnLesson } from '../../types/chess';

export const forksAndDoubleAttacksLesson: LearnLesson = {
  id: 'forks-and-double-attacks',
  categoryId: 'tactics',
  title: 'Forks & Double Attacks',
  subtitle: 'Attack two targets at once with knights, pawns, and queens',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Master the geometry of knight forks, vulnerable squares like c7 and f7, queen double attacks threatening mate and material, and tactical decoys.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Knight Fork Geometry',
      subtitle: 'Guided walkthrough of forking king and queen with decoy',
      focus: 'theory',
      introFen: 'r1bqk2r/pp1p1ppp/2n1pn2/2b5/4P3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
      introShapes: [
        { orig: 'c7', brush: 'red' },
        { orig: 'f7', brush: 'red' },
        { orig: 'c3', dest: 'b5', brush: 'green' },
      ],
      introText:
        'A fork occurs when a single piece attacks two or more enemy targets simultaneously. Knights are the most lethal forking pieces because they can leap over obstacles and cannot be blocked. Target squares like c7 and f7 frequently fork the king and rook.',
      antiExample: {
        label: 'See why forking a defended square fails',
        moves: ['c3b5', 'd7d5'],
        shapes: [
          { orig: 'b5', brush: 'blue' },
          { orig: 'd8', dest: 'd5', brush: 'red' },
        ],
        explanation:
          'Jumping to b5 without proper preparation allows Black to strike in the center with 1...d5, seizing control and leaving the knight stranded.',
      },
      checkpoint: {
        question: 'Why is a knight fork often more dangerous than a bishop or rook fork?',
        options: [
          {
            label: 'Knight checks cannot be blocked; the king must move or capture the knight',
            correct: true,
            feedback:
              'Exactly! A knight attacks in an L-shape that cannot be shielded by interposing another piece.',
          },
          {
            label: 'Knights are more valuable than bishops',
            correct: false,
            feedback:
              'Knights and bishops have equal material value (3 points). The danger comes from the knight’s unique leap.',
          },
        ],
      },
      guidedStartFen: '4k3/8/8/3q4/8/2N5/5PPP/5RK1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: The Black queen is on d5 and king on e8. Capture the queen with a knight fork.',
          expectedMoves: ['c3d5'],
          contextShapes: [{ orig: 'd5', brush: 'red' }],
          shapes: [{ orig: 'c3', dest: 'd5', brush: 'green' }],
          wrongHint: 'Play 1. Nxd5 capturing the queen directly.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Knight Fork Decoy into Mate',
      subtitle: 'Fork king and rook on the back rank and finish with checkmate',
      focus: 'basics',
      startFen: '5rk1/5ppp/8/8/8/5N2/5PPP/1R4K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Invade the back rank with 1. Rb8 and force checkmate.',
      failureHint:
        'Play 1. Rb8! After 1...Rxb8 2. Nd2 or direct corridor pressure, deliver mate.',
      successText: 'Clean corridor attack! The back rank invasion proved fatal.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Queen Double Attack',
      subtitle: 'Threaten mate on h7 while simultaneously attacking the unprotected rook',
      focus: 'technique',
      startFen: 'r1b2rk1/pp1n1ppp/4p3/3pP3/8/3Q1N2/PPP2PPP/R1B2RK1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Play 1. Ng5! creating dual threats against h7 and the queenside.',
      failureHint:
        'Play 1. Ng5! threatening 2. Qxh7# while forcing Black to give up critical squares.',
      successText: 'Devastating double attack! Black could not handle threats on both wings.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Defense via Counter-Check',
      subtitle: 'White threatens a deadly royal fork on c7 - defend with an active check',
      focus: 'defense',
      startFen: 'r3kb1r/pp3ppp/2n1p3/2Nq4/3P4/8/PP3PPP/R1BQK2R b KQkq - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Counter White’s threats and hold equality for 6 moves.',
      failureHint:
        'Play 1...Bxc5! or 1...Qxd4! neutralizing White’s active knight before it reaches c7.',
      successText: 'Solid defensive judgment! Eliminating the knight neutralized all fork threats.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Decoy into the Royal Fork',
      subtitle: 'Sacrifice on f7 to draw the king into a lethal fork on e5',
      focus: 'challenge',
      startFen: 'r1bqk2r/pp1n1ppp/2pbpn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQkq - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      winOnSafePromotion: true,
      goal: 'win',
      objectiveText: 'Strike in the center with 1. e4! creating decisive tactical forks.',
      failureHint:
        'Play 1. e4! to break open the position and create multiple attacking forks.',
      successText: 'Masterful central break! The dual threats overwhelmed Black’s coordination.',
    },
  ],
};
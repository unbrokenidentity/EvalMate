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
      subtitle: 'Guided walkthrough of forking king and rook on c7',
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
      guidedStartFen: 'r3k3/8/8/3N4/8/8/5PPP/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Jump to c7 with your knight to fork Black’s king on e8 and rook on a8.',
          expectedMoves: ['d5c7'],
          contextShapes: [
            { orig: 'e8', brush: 'red' },
            { orig: 'a8', brush: 'red' },
          ],
          shapes: [{ orig: 'd5', dest: 'c7', brush: 'green' }],
          wrongHint: 'Play 1. Nc7+ to attack both the king and the rook.',
          replyMove: 'e8d7',
        },
        {
          prompt:
            'Step 2: Black’s king moved out of check. Capture the undefended rook on a8.',
          expectedMoves: ['c7a8'],
          contextShapes: [{ orig: 'a8', brush: 'red' }],
          shapes: [{ orig: 'c7', dest: 'a8', brush: 'green' }],
          wrongHint: 'Play 2. Nxa8 to win the rook.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Knight Fork Decoy into Mate',
      subtitle: 'Capture the queen and punish the recapture with back-rank mate',
      focus: 'basics',
      startFen: '3r2k1/5ppp/8/3q4/8/4N2P/5PP1/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Capture the queen with 1. Nxd5 and convert your winning advantage.',
      failureHint:
        'Play 1. Nxd5! Capturing the queen wins cleanly because 1...Rxd5 allows 2. Re8# back-rank mate.',
      successText: 'Clean tactical vision! The back-rank threat won the queen cleanly.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Queen Double Attack',
      subtitle: 'Check the king while simultaneously attacking the unprotected bishop on b4',
      focus: 'technique',
      startFen: 'r2qk2r/pp3ppp/3p4/8/1b6/8/PP3PPP/R2Q1RK1 w kq - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Play 1. Qa4+! to fork the king and bishop.',
      failureHint:
        'Play 1. Qa4+! giving check while attacking the undefended bishop on b4.',
      successText: 'Devastating double attack! Black could not save both the king and the bishop.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Neutralizing the Fork Threat',
      subtitle: 'White threatens a deadly royal fork on c7 - eliminate the knight before it lands',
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
      title: 'The Royal Knight Fork',
      subtitle: 'Fork the king and queen on f6 while exploiting the open e-file',
      focus: 'challenge',
      startFen: '4q1k1/5ppp/8/8/4N3/8/5PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Play 1. Nf6+! to fork the king and queen.',
      failureHint:
        'Play 1. Nf6+! If 1...gxf6 then 2. Rxe8+ wins the queen cleanly.',
      successText: 'Masterful royal fork! Capturing the knight allows a lethal rook check.',
    },
  ],
};
import type { LearnLesson } from '../../types/chess';

export const deflectionAndRemovingDefenderLesson: LearnLesson = {
  id: 'deflection-and-removing-defender',
  categoryId: 'tactics',
  title: 'Deflection & Removing the Defender',
  subtitle: 'Lure key protectors away or destroy them to crack the position',
  badge: 'Tactical Motifs',
  goalLabel: 'Goal: Win',
  summary:
    'Identify overloaded pieces that perform too many defensive duties, deflect them with forcing sacrifices, and eliminate key defenders protecting checkmate squares.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'Deflection vs Elimination',
      subtitle: 'Guided walkthrough of removing a critical back-rank defender',
      focus: 'theory',
      introFen: 'r5k1/5ppp/8/8/1Q6/8/5PPP/q2R2K1 b - - 0 1',
      introShapes: [
        { orig: 'a1', dest: 'd1', brush: 'green' },
        { orig: 'b4', dest: 'e1', brush: 'blue' },
      ],
      introText:
        'Defending pieces often have two duties at once. When a piece is overloaded, you can either eliminate it directly or deflect it with a sacrifice. Here, White’s d1-rook is the only defender of the 1st rank. Capturing it destroys the defense immediately.',
      antiExample: {
        label: 'See why passive moves let the defender escape',
        moves: ['h7h6', 'h2h3'],
        shapes: [
          { orig: 'h6', brush: 'blue' },
          { orig: 'h3', brush: 'red' },
        ],
        explanation:
          'Making a passive waiting move gives White time to open luft with h3, saving the king and ending all tactical chances.',
      },
      checkpoint: {
        question: 'What is the tactical role of Black’s queen sacrifice on d1?',
        options: [
          {
            label: 'It eliminates the only defender of the back rank and forces mate',
            correct: true,
            feedback:
              'Correct! Taking on d1 leaves White with no pieces guarding the 1st rank, forcing 2. Qe1 Qxe1#.',
          },
          {
            label: 'It wins a pawn on the queenside',
            correct: false,
            feedback:
              'The sacrifice directly forces checkmate on the next move.',
          },
        ],
      },
      guidedStartFen: 'r5k1/5ppp/8/8/1Q6/8/5PPP/q2R2K1 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      steps: [
        {
          prompt:
            'Step 1: Destroy White’s back-rank defender by capturing the rook on d1 with check.',
          expectedMoves: ['a1d1'],
          contextShapes: [{ orig: 'd1', brush: 'red' }],
          shapes: [{ orig: 'a1', dest: 'd1', brush: 'green' }],
          wrongHint: 'Play 1...Qxd1+ sacrificing the queen to remove the defender.',
          replyMove: 'b4e1',
        },
        {
          prompt:
            'Step 2: Recapture on e1 with your queen to deliver checkmate.',
          expectedMoves: ['d1e1'],
          contextShapes: [{ orig: 'g1', brush: 'red' }],
          shapes: [{ orig: 'd1', dest: 'e1', brush: 'green' }],
          wrongHint: 'Play 2...Qxe1# to finish the checkmate.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Overloaded Back-Rank Guard',
      subtitle: 'Black’s rook on d8 is pinned to defending the back rank - strike on d7',
      focus: 'basics',
      startFen: '3r2k1/1p1q1ppp/p7/8/8/1Q6/PP3PPP/3RR1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Exploit the overloaded Rd8 with 1. Rxd7! and win decisively.',
      failureHint:
        'Play 1. Rxd7! If 1...Rxd7 then 2. Re8# is checkmate, so Black loses the queen.',
      successText: 'Decisive overload! Rd8 could not defend both d7 and the back rank.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Anastasia’s Queen Deflection',
      subtitle: 'Sacrifice your queen on h7 to deflect the king into the open corridor',
      focus: 'technique',
      startFen: 'r6k/4Nppp/8/7Q/8/3R4/5PPP/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Sacrifice on h7 and deliver checkmate with the rook.',
      failureHint:
        'Play 1. Qxh7+! Kxh7 2. Rh3# with the knight on e7 cutting off g8 and g6.',
      successText: 'Pure aesthetic beauty! The deflection on h7 created Anastasia’s mate.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Overloaded Rook Deflection',
      subtitle: 'Sacrifice on f7 to deflect Black’s rook and force mate in 3',
      focus: 'challenge',
      startFen: 'r1b2rk1/pp3ppp/8/6N1/2Q5/8/PPP2PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Play 1. Qxf7+! deflecting Black’s rook and mate in 3.',
      failureHint:
        'Play 1. Qxf7+! After 1...Rxf7 2. Re8+ Rf8 3. Rxf8# the knight on g5 seals the win.',
      successText: 'Masterful deflection! The overloaded rook could not hold the back rank.',
    },
  ],
};
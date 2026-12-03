import type { LearnLesson } from '../../types/chess';

export const kingBeforePawnLesson: LearnLesson = {
  id: 'king-before-pawn',
  categoryId: 'endgame-basics',
  title: 'King Before Pawn',
  subtitle: 'Lead with your king and seize the opposition to promote',
  badge: 'Pawn Endgame',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Learn why the king must lead the pawn, how to use a spare pawn tempo, outflank the defender, and hold a draw when the attacker pushes too early.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'Opposition & Key Squares',
      subtitle: 'Guided walkthrough of leading with the king',
      focus: 'theory',
      introFen: '8/3k4/8/8/3K4/4P3/8/8 w - - 0 1',
      introShapes: [
        { orig: 'd4', dest: 'e5', brush: 'green' },
        { orig: 'e5', brush: 'blue' },
      ],
      introText:
        'In king and pawn endgames, never rush to push your pawn. If you push e4 right away, Black steps in front with Ke6 and holds a draw. Always lead with your king first to clear the path and take the opposition.',
      antiExample: {
        label: 'See why 1. e4? fails',
        moves: ['e3e4', 'd7e6'],
        shapes: [
          { orig: 'e6', brush: 'red' },
          { orig: 'd4', brush: 'blue' },
        ],
        explanation:
          'Pushing e4 immediately allows 1...Ke6! Black steps onto the key square right in front of the pawn and holds the draw with the opposition.',
      },
      checkpoint: {
        question: 'White to move (Kd4, e3 vs Kd7). What is your first priority?',
        options: [
          {
            label: 'Bring the king in front of the pawn (Ke5 or Kd5)',
            correct: true,
            feedback:
              'Correct! Always lead with your king to clear the way and claim the key squares ahead of your pawn.',
          },
          {
            label: 'Push the pawn right away (e4)',
            correct: false,
            feedback:
              'Not yet - after 1. e4?, Black plays 1...Ke6! and easily neutralizes your king.',
          },
        ],
      },
      guidedStartFen: '8/3k4/8/8/3K4/4P3/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Put your king in front of the pawn instead of pushing it.',
          expectedMoves: ['d4e5', 'd4d5'],
          contextShapes: [{ orig: 'e5', brush: 'blue' }],
          shapes: [{ orig: 'd4', dest: 'e5', brush: 'green' }],
          wrongHint: 'Do not push the pawn yet - bring your king to the 5th rank (Ke5 or Kd5) first.',
          replyMove: 'd7e7',
          mistakeDemos: {
            e3e4: {
              replyMove: 'd7e6',
              shapes: [{ orig: 'e6', brush: 'red' }],
              message:
                'Pushing e4 right away lets Black step onto e6 in front of your pawn and hold a draw.',
            },
          },
        },
        {
          prompt:
            'Step 2: Black blocks on e7. Use your spare pawn tempo to pass the move back and force their king aside.',
          expectedMoves: ['e3e4'],
          contextShapes: [{ orig: 'e7', brush: 'red' }],
          shapes: [{ orig: 'e3', dest: 'e4', brush: 'green' }],
          wrongHint: 'Push the pawn one square to e4 to seize the opposition.',
          replyMove: 'e7d7',
          mistakeDemos: {
            e5d4: {
              replyMove: 'e7d6',
              shapes: [{ orig: 'd6', brush: 'red' }],
              message:
                'Retreating to d4 lets Black step to d6, take the opposition, and hold the draw.',
            },
            e5f4: {
              replyMove: 'e7f6',
              shapes: [{ orig: 'f6', brush: 'red' }],
              message:
                'Stepping back to f4 allows 2...Kf6!, seizing the opposition and drawing.',
            },
            d5d4: {
              replyMove: 'e7d6',
              shapes: [{ orig: 'd6', brush: 'red' }],
              message:
                'Retreating to d4 allows 2...Kd6! with the opposition and an easy draw.',
            },
            d5c5: {
              replyMove: 'e7e6',
              shapes: [{ orig: 'e6', brush: 'red' }],
              message:
                'Drifting to c5 lets Black step to e6, stop e4, and hold the draw.',
            },
          },
        },
        {
          prompt:
            'Step 3: Black stepped away. Outflank diagonally to claim the key squares on the 6th rank ahead of your pawn.',
          expectedMoves: ['e5f6', 'd5c6'],
          contextShapes: [{ orig: 'f6', brush: 'blue' }],
          shapes: [{ orig: 'e5', dest: 'f6', brush: 'green' }],
          wrongHint: 'Advance your king diagonally to the 6th rank (Kf6 or Kc6).',
          replyMove: 'd7e8',
        },
        {
          prompt:
            'Step 4: Lock down the promotion path on the 6th rank so your pawn promotes cleanly.',
          expectedMoves: ['f6e6', 'c6d6'],
          contextShapes: [{ orig: 'e8', brush: 'blue' }],
          shapes: [
            { orig: 'f6', dest: 'e6', brush: 'green' },
            { orig: 'e8', brush: 'blue' },
          ],
          wrongHint: 'Move your king to e6 (or d6) to control the promotion path.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'C-File Conversion',
      subtitle: 'Apply the basic principle on the queenside',
      focus: 'basics',
      startFen: '8/2k5/8/8/2K5/2P5/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Promote your pawn safely to a queen.',
      failureHint:
        'You let the win slip into a draw. Keep your king in front of the pawn and avoid stalemate.',
      successText: 'Well played! You safely promoted your pawn to a queen.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'The Reserve Tempo',
      subtitle: 'Pass the turn with a pawn move to break direct opposition',
      focus: 'technique',
      startFen: '8/3k4/8/3K4/8/8/3P4/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Use your spare pawn tempo and promote safely.',
      failureHint:
        'You lost the winning opposition. Keep your king on the 5th rank and use a pawn move to pass the turn.',
      successText: 'Great tempo control! Passing the move forced the Black king aside.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Outflanking to Key Squares',
      subtitle: 'A careless pawn push draws - outflank with your king instead',
      focus: 'technique',
      startFen: '8/3k4/8/1K6/2P5/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Claim a key square in front of the pawn and promote.',
      failureHint:
        'Pushing c5 too early lets Black hold the draw. Outflank with Kb6 first to seize the key square.',
      successText: 'Spot on! Outflanking to b6 made the promotion unstoppable.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Hold the Draw as Black',
      subtitle: 'Switch sides and neutralize an attacker whose pawn is not ahead enough',
      focus: 'defense',
      startFen: '8/4k3/8/3K4/4P3/8/8/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Take the opposition and hold the draw for 8 moves.',
      failureHint:
        'You gave up the opposition. Step directly in front of the White king (Kd7) and mirror its moves.',
      successText: 'Textbook defense! Taking the opposition left White no way through.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Race From Afar',
      subtitle: 'Bring your king into the center before touching the e2 pawn',
      focus: 'challenge',
      startFen: '8/5k2/8/8/8/1K6/4P3/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Outrace the Black king with yours and promote safely.',
      failureHint:
        'Pushing e4 too early lets Black blockade on e5/e6. March your king to c4-d4 first, keeping the spare e2-e3 tempo.',
      successText: 'Excellent endgame judgment! Your king cleared the path before the pawn moved.',
    },
  ],
};
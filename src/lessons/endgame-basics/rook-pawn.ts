import type { LearnLesson } from '../../types/chess';

export const rookPawnLesson: LearnLesson = {
  id: 'rook-pawn',
  categoryId: 'endgame-basics',
  title: 'The Rook Pawn',
  subtitle: 'Why an extra a- or h-pawn often draws against a defender in the corner',
  badge: 'Pawn Endgame',
  goalLabel: 'Goal: Win & Defend',
  summary:
    'Learn how a defending king holds a draw against an a- or h-pawn by reaching the corner stalemate, trapping the attacking king on a8, or how the attacker shuts the defender out.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'The Corner Stalemate',
      subtitle: 'Guided walkthrough of holding a rook pawn with the corner fortress',
      focus: 'theory',
      introFen: '8/8/2k5/P7/1K6/8/8/8 b - - 0 1',
      introShapes: [
        { orig: 'c6', dest: 'b7', brush: 'green' },
        { orig: 'b7', dest: 'a8', brush: 'blue' },
      ],
      introText:
        'With a central pawn, reaching the 6th rank in front of the pawn wins. With an a- or h-pawn, there is no room to outflank on the edge: if the defending king reaches the corner (a8 or h8), the attacker can never drive it out without stalemating.',
      antiExample: {
        label: 'See why wandering away fails',
        moves: ['c6d5', 'b4b5', 'd5d6', 'b5b6', 'd6d7', 'b6b7'],
        shapes: [
          { orig: 'b7', brush: 'red' },
          { orig: 'c8', brush: 'red' },
        ],
        explanation:
          'Drifting toward the center lets White’s king march to b7, sealing off c8 and b8. Once shut out of the corner, Black loses cleanly.',
      },
      checkpoint: {
        question: 'Black to move against Kb4 and a5. Where must your king go?',
        options: [
          {
            label: 'Head straight for the a8 corner (Kb7–Kb8–Ka8)',
            correct: true,
            feedback:
              'Correct! Once your king reaches a8/b8, White can never push you out without stalemate.',
          },
          {
            label: 'Step to d5 to fight for the opposition in the center',
            correct: false,
            feedback:
              'Opposition does not save you if White reaches b7! Race to b7 and the a8 corner first.',
          },
        ],
      },
      guidedStartFen: '8/8/2k5/P7/1K6/8/8/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      steps: [
        {
          prompt:
            'Step 1: Block White from reaching b7 by stepping toward the corner.',
          expectedMoves: ['c6b7'],
          contextShapes: [{ orig: 'a8', brush: 'blue' }],
          shapes: [{ orig: 'c6', dest: 'b7', brush: 'green' }],
          wrongHint: 'Move your king to b7 to secure the path to a8.',
          replyMove: 'b4b5',
          mistakeDemos: {
            c6d5: {
              replyMove: 'b4b5',
              shapes: [{ orig: 'b5', dest: 'b7', brush: 'red' }],
              message:
                'Chasing White’s king to d5 lets White play 2. Kb5 and 3. Kb6, shutting your king out of the corner!',
            },
            c6d6: {
              replyMove: 'b4b5',
              shapes: [{ orig: 'b5', dest: 'b7', brush: 'red' }],
              message:
                'Moving away from the a-file gives White time to reach b7 and seal you out.',
            },
          },
        },
        {
          prompt:
            'Step 2: White presses forward to b5. Step toward the corner.',
          expectedMoves: ['b7b8'],
          contextShapes: [{ orig: 'a8', brush: 'blue' }],
          shapes: [{ orig: 'b7', dest: 'b8', brush: 'green' }],
          wrongHint: 'Step back to b8 so you can enter a8 next.',
          replyMove: 'b5b6',
          mistakeDemos: {
            b7c6: {
              replyMove: 'b5a6',
              shapes: [{ orig: 'b5', dest: 'a6', brush: 'red' }],
              message:
                'Stepping back to c6 lets White invade with 3. Ka6! Head to b8 and a8 instead.',
            },
          },
        },
        {
          prompt:
            'Step 3: White tries to crowd you with Kb6. Step directly into the a8 corner.',
          expectedMoves: ['b8a8'],
          contextShapes: [{ orig: 'a8', brush: 'blue' }],
          shapes: [{ orig: 'b8', dest: 'a8', brush: 'green' }],
          wrongHint: 'Step into the corner with Ka8.',
          replyMove: 'a5a6',
        },
        {
          prompt:
            'Step 4: White pushes a6. Only one square is legal - step out to b8.',
          expectedMoves: ['a8b8'],
          contextShapes: [{ orig: 'b8', brush: 'blue' }],
          shapes: [{ orig: 'a8', dest: 'b8', brush: 'green' }],
          wrongHint: 'Play the only legal move Kb8.',
          replyMove: 'a6a7',
        },
        {
          prompt:
            'Step 5: White checks with a7+. Return to a8 so White cannot protect the pawn without stalemate!',
          expectedMoves: ['b8a8'],
          contextShapes: [{ orig: 'a6', brush: 'blue' }],
          shapes: [{ orig: 'b8', dest: 'a8', brush: 'green' }],
          wrongHint: 'Step back into a8 - if White plays Ka6 it is stalemate!',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'Hold the Corner Fortress',
      subtitle: 'Reach a8/b8 and toggle patiently until White concedes the draw',
      focus: 'basics',
      startFen: '8/2k5/8/P7/1K6/8/8/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Hold the draw in the corner for 8 moves (or force stalemate).',
      failureHint:
        'Never leave the a8/b8 corner zone. Play ...Kb7 and toggle between a8 and b8.',
      successText: 'Fortress locked! Against an a-pawn, the corner is completely impregnable.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Trap the King in Front',
      subtitle: 'When the attacking king gets stuck ahead of its rook pawn, seal it on the a-file',
      focus: 'defense',
      startFen: '8/K2k4/P7/8/8/8/8/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 6,
      objectiveText: 'Lock White’s king on the a-file to force stalemate.',
      failureHint:
        'Play ...Kc7 and then ...Kc8! Blocking White’s king inside the a-file forces stalemate.',
      successText: 'Classic stalemate trap! White’s king had no way out of its own pawn’s shadow.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Shut Out the Defender',
      subtitle: 'Switch to White and shoulder Black away from the corner before pushing your pawn',
      focus: 'technique',
      startFen: '8/4k3/8/1K6/P7/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Keep Black out of c8/b8/a8 and promote your a-pawn safely.',
      failureHint:
        'Pushing a5 too early lets Black reach c8 and draw. Play 1. Kb6 and 2. Kb7 to seal the corner!',
      successText: 'Clean conversion! Reaching b7 shut the door on Black’s king completely.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Kingside H-Pawn Defense',
      subtitle: 'Apply the same corner defense on the kingside as White',
      focus: 'defense',
      startFen: '8/8/8/7p/5k2/3K4/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Reach the h1 corner and hold the draw for 8 moves.',
      failureHint:
        'Only 1. Ke2 reaches g1/h1 in time! Going to the d-file lets Black seal you out with ...Kf3 and ...Kg2.',
      successText: 'Clutch save! Racing straight to e2–f1–g1–h1 saved the h-pawn endgame.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'Shoulder First, Push Later',
      subtitle: 'Only one king move keeps Black from reaching the drawing corner',
      focus: 'challenge',
      startFen: '8/4k3/8/3K4/P7/8/8/8 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Shoulder Black away from the queenside and promote your a-pawn.',
      failureHint:
        'Pushing a5 or drifting to c5 lets Black reach d7–c8–b8. Play 1. Kc6 to cut Black off!',
      successText: 'Masterful shouldering! Kc6 blocked every path toward the c8 corner.',
    },
  ],
};
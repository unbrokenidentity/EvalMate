import type { LearnCategory, LearnLesson } from '../types/chess';

export const LEARN_CATEGORIES: LearnCategory[] = [
  {
    id: 'endgame-basics',
    title: 'Endgame Basics',
    description: 'Essential king and pawn endgame techniques every player must know.',
  },
  {
    id: 'rook-endgames',
    title: 'Rook Endgames',
    description:
      'Master key rook endgame ideas: Lucena bridge, Philidor defense, side checks, and cutting off the king.',
  },
];

export const LEARN_LESSONS: LearnLesson[] = [
  {
    id: 'king-before-pawn',
    categoryId: 'endgame-basics',
    title: 'King Before Pawn',
    subtitle: 'Lead with your king and seize the opposition to promote',
    badge: 'Pawn Endgame',
    goalLabel: 'Goal: Win',
    introFen: '8/3k4/8/8/3K4/4P3/8/8 w - - 0 1',
    introShapes: [
      { orig: 'd4', dest: 'e5', brush: 'green' },
      { orig: 'e5', brush: 'blue' },
    ],
    introText:
      'In king and pawn endgames, never rush to push your pawn. If you push e4 right away, Black steps in front with Ke6 and holds a draw. Always lead with your king first to clear the path and take the opposition.',
    guidedStartFen: '8/3k4/8/8/3K4/4P3/8/8 w - - 0 1',
    playerColor: 'w',
    boardOrientation: 'white',
    steps: [
      {
        prompt:
          'Step 1: Put your king in front of the pawn. Play Ke5 instead of pushing the pawn.',
        expectedMove: 'd4e5',
        shapes: [{ orig: 'd4', dest: 'e5', brush: 'green' }],
        wrongHint: 'Do not push the pawn yet - bring your king to e5 first.',
        replyMove: 'd7e7',
      },
      {
        prompt:
          'Step 2: Black tries to block with Ke7. Now use your spare pawn tempo (e4) to pass the move back to Black and force their king aside.',
        expectedMove: 'e3e4',
        shapes: [{ orig: 'e3', dest: 'e4', brush: 'green' }],
        wrongHint: 'Push the pawn one square to e4 to seize the opposition.',
        replyMove: 'e7d7',
      },
      {
        prompt:
          'Step 3: Black stepped away from the kingside. Outflank with Kf6 to claim the key squares ahead of your pawn.',
        expectedMove: 'e5f6',
        shapes: [{ orig: 'e5', dest: 'f6', brush: 'green' }],
        wrongHint: 'Advance your king diagonally to f6.',
        replyMove: 'd7e8',
      },
      {
        prompt:
          'Step 4: Finish taking direct opposition on the 6th rank with Ke6. Now your pawn promotes cleanly.',
        expectedMove: 'f6e6',
        shapes: [
          { orig: 'f6', dest: 'e6', brush: 'green' },
          { orig: 'e8', brush: 'blue' },
        ],
        wrongHint: 'Move your king to e6 to take opposition in front of e8.',
      },
    ],
    practiceIntro:
      'Now apply the same principle on the c-file against Stockfish. Keep your king ahead of the pawn, avoid stalemate, and safely promote to a queen.',
    practice: {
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
  },
  {
    id: 'philidor-position',
    categoryId: 'rook-endgames',
    title: 'Philidor Position',
    subtitle: 'Hold a rook-down-a-pawn endgame using the 6th-rank defense',
    badge: 'Rook Endgame',
    goalLabel: 'Goal: Draw',
    introFen: 'r3k3/8/8/4P3/2RK4/8/8/8 b - - 0 1',
    introShapes: [
      { orig: 'a8', dest: 'a6', brush: 'green' },
      { orig: 'c6', brush: 'blue' },
      { orig: 'd6', brush: 'blue' },
      { orig: 'e6', brush: 'blue' },
      { orig: 'f6', brush: 'blue' },
    ],
    introText:
      'The Philidor Position is the cornerstone of rook endgame defense. Keep your rook on the 6th (or 3rd) rank to cut off the enemy king. Only when the pawn advances to the 6th rank do you drop your rook behind their king to give endless checks.',
    guidedStartFen: 'r3k3/8/8/4P3/2RK4/8/8/8 b - - 0 1',
    playerColor: 'b',
    boardOrientation: 'black',
    steps: [
      {
        prompt:
          'Step 1: Cut off the White king! Move your rook to a6 so White cannot step onto the 6th rank.',
        expectedMove: 'a8a6',
        shapes: [{ orig: 'a8', dest: 'a6', brush: 'green' }],
        wrongHint: 'Place your rook on the 6th rank with Ra6.',
        replyMove: 'd4d5',
      },
      {
        prompt:
          'Step 2: White brings the king forward. Stay patient on the 6th rank with Rb6 - do not drop back yet.',
        expectedMove: 'a6b6',
        shapes: [{ orig: 'a6', dest: 'b6', brush: 'green' }],
        wrongHint: 'Wait passively along the 6th rank with Rb6.',
        replyMove: 'e5e6',
      },
      {
        prompt:
          'Step 3: White pushed the pawn to e6, removing their king shelter! Immediately drop your rook behind White with Rb1.',
        expectedMove: 'b6b1',
        shapes: [{ orig: 'b6', dest: 'b1', brush: 'green' }],
        wrongHint: 'Now that the pawn is on e6, drop the rook to b1 to check from behind.',
        replyMove: 'd5d6',
      },
      {
        prompt:
          'Step 4: White threatens to break through. Start checking from behind with Rd1+ - White can never escape the checks.',
        expectedMove: 'b1d1',
        shapes: [{ orig: 'b1', dest: 'd1', brush: 'green' }],
        wrongHint: 'Give check from behind along the d-file with Rd1+.',
      },
    ],
    practiceIntro:
      'Now defend a similar rook endgame against full-strength Stockfish. Cut off the king on the 6th rank, wait for the pawn push, then check from behind.',
    practice: {
      startFen: 'r2k4/8/8/3P4/4K1R1/8/8/8 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Hold a drawn evaluation for 8 moves (or reach a theoretical draw).',
      failureHint:
        'You lost the drawing setup. Remember: cut off the king on the 6th rank first, and only drop behind after the pawn reaches the 6th rank.',
      successText: 'Solid defense! You neutralized Stockfish using the Philidor technique.',
    },
  },
  {
    id: 'building-a-bridge',
    categoryId: 'rook-endgames',
    title: 'Building a Bridge',
    subtitle: 'Escape checks and promote using the classic Lucena bridge',
    badge: 'Rook Endgame',
    goalLabel: 'Goal: Win',
    introFen: '4K3/2k1P3/8/8/8/8/5r2/R7 w - - 0 1',
    introShapes: [
      { orig: 'a1', dest: 'c1', brush: 'green' },
      { orig: 'c1', dest: 'c4', brush: 'blue' },
    ],
    introText:
      'In the Lucena position, your king is trapped in front of its own pawn. First drive the enemy king away with a check, then place your rook on the 4th rank to "build a bridge" that will later block checks from behind.',
    guidedStartFen: '4K3/2k1P3/8/8/8/8/5r2/R7 w - - 0 1',
    playerColor: 'w',
    boardOrientation: 'white',
    steps: [
      {
        prompt:
          'Step 1: Your king is boxed in on e8. Force the Black king away from the d-file with Rc1+.',
        expectedMove: 'a1c1',
        shapes: [{ orig: 'a1', dest: 'c1', brush: 'green' }],
        wrongHint: 'Give check along the c-file with Rc1+ first.',
        replyMove: 'c7b7',
      },
      {
        prompt:
          'Step 2: Now build the bridge on the 4th rank! Move your rook to c4 so it stays safe from the Black king.',
        expectedMove: 'c1c4',
        shapes: [{ orig: 'c1', dest: 'c4', brush: 'green' }],
        wrongHint: 'Place your rook on the 4th rank with Rc4.',
        replyMove: 'f2f1',
      },
      {
        prompt:
          'Step 3: Step out with your king to d7 so the promotion square e8 is cleared.',
        expectedMove: 'e8d7',
        shapes: [{ orig: 'e8', dest: 'd7', brush: 'green' }],
        wrongHint: 'Move your king out to d7.',
        replyMove: 'f1d1',
      },
      {
        prompt:
          'Step 4: Black starts checking from behind. Walk toward your rook along the e-file with Ke6.',
        expectedMove: 'd7e6',
        shapes: [{ orig: 'd7', dest: 'e6', brush: 'green' }],
        wrongHint: 'Step out of check to e6.',
        replyMove: 'd1e1',
      },
      {
        prompt:
          'Step 5: Keep zigzagging down toward the 4th rank. Play Kd6.',
        expectedMove: 'e6d6',
        shapes: [{ orig: 'e6', dest: 'd6', brush: 'green' }],
        wrongHint: 'Move your king to d6, still protecting e7.',
        replyMove: 'e1d1',
      },
      {
        prompt:
          'Step 6: One more step down to the 5th rank! Play Ke5.',
        expectedMove: 'd6e5',
        shapes: [{ orig: 'd6', dest: 'e5', brush: 'green' }],
        wrongHint: 'Step to e5 - your rook on c4 is ready to shield you.',
        replyMove: 'd1e1',
      },
      {
        prompt:
          'Step 7: Complete the bridge! Block the check with Re4 so your pawn promotes next move.',
        expectedMove: 'c4e4',
        shapes: [{ orig: 'c4', dest: 'e4', brush: 'green' }],
        wrongHint: 'Interpose your rook on e4 to stop the checks.',
      },
    ],
    practiceIntro:
      'Now execute the Lucena bridge on the d-file against Stockfish. Push the defending king aside, set up the 4th-rank bridge, and safely promote your pawn.',
    practice: {
      startFen: '3K4/3P1k2/8/8/8/8/2r5/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Build the bridge and safely promote your pawn to a queen.',
      failureHint:
        'You lost the winning advantage. Push the enemy king away with a check, put your rook on the 4th rank, then bring your king down to shield it.',
      successText: 'Textbook Lucena technique! You built the bridge and promoted safely.',
    },
  },
  {
    id: 'side-defense',
    categoryId: 'rook-endgames',
    title: 'Side Defense',
    subtitle: 'Hold a draw by checking from the long side when your king is cut off',
    badge: 'Rook Endgame',
    goalLabel: 'Goal: Draw',
    introFen: '7k/8/4KP2/8/8/8/6r1/3R4 b - - 0 1',
    introShapes: [
      { orig: 'g2', dest: 'a2', brush: 'green' },
      { orig: 'a2', dest: 'a6', brush: 'blue' },
    ],
    introText:
      'When your king is cut off on the short side of an advanced pawn, passive defense fails. Send your rook to the long side - at least three files away from the pawn - so the enemy king can never hide from your side checks.',
    guidedStartFen: '7k/8/4KP2/8/8/8/6r1/3R4 b - - 0 1',
    playerColor: 'b',
    boardOrientation: 'black',
    steps: [
      {
        prompt:
          'Step 1: Your rook is cramped on the short side (g-file). Swing it all the way to the long side with Ra2.',
        expectedMove: 'g2a2',
        shapes: [{ orig: 'g2', dest: 'a2', brush: 'green' }],
        wrongHint: 'Move your rook to the a-file (Ra2) to get checking distance.',
        replyMove: 'f6f7',
      },
      {
        prompt:
          'Step 2: White pushes the pawn to f7. Immediately begin checking from the side with Ra6+!',
        expectedMove: 'a2a6',
        shapes: [{ orig: 'a2', dest: 'a6', brush: 'green' }],
        wrongHint: 'Give check along the 6th rank with Ra6+.',
        replyMove: 'e6e7',
      },
      {
        prompt:
          'Step 3: White steps toward the promotion square. Keep checking from the side with Ra7+.',
        expectedMove: 'a6a7',
        shapes: [{ orig: 'a6', dest: 'a7', brush: 'green' }],
        wrongHint: 'Check again on the 7th rank with Ra7+.',
        replyMove: 'e7f6',
      },
      {
        prompt:
          'Step 4: White goes back to f6. Continue the perpetual check with Ra6+ - White can make no progress.',
        expectedMove: 'a7a6',
        shapes: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
        wrongHint: 'Play Ra6+ to keep the White king under endless side checks.',
      },
    ],
    practiceIntro:
      'Defend a similar position on the queenside against Stockfish. Switch your rook to the long side (the g- or h-file) and hold the draw with side checks.',
    practice: {
      startFen: '8/k7/2PK4/8/8/8/1r6/5R2 b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'draw',
      drawTargetMoves: 8,
      objectiveText: 'Hold a drawn evaluation for 8 moves (or reach a theoretical draw).',
      failureHint:
        'You lost the draw. Transfer your rook to the long side (g- or h-file) right away and check the White king from the side.',
      successText: 'Great defense! Long-side checks easily neutralized Stockfish.',
    },
  },
  {
    id: 'cutting-off-the-king',
    categoryId: 'rook-endgames',
    title: 'Cutting Off the King',
    subtitle: 'Trap the defending king away from your passed pawn along a file',
    badge: 'Rook Endgame',
    goalLabel: 'Goal: Win',
    introFen: '8/6r1/5k2/8/3P4/3K4/8/R7 w - - 0 1',
    introShapes: [
      { orig: 'a1', dest: 'e1', brush: 'green' },
      { orig: 'e6', brush: 'red' },
      { orig: 'e5', brush: 'red' },
    ],
    introText:
      'In rook endgames with an extra pawn, your first priority is cutting off the enemy king from the pawn. If Black reaches e6 and d6, the position is a draw. Cut off the king along the e-file first, then advance your king and pawn together.',
    guidedStartFen: '8/6r1/5k2/8/3P4/3K4/8/R7 w - - 0 1',
    playerColor: 'w',
    boardOrientation: 'white',
    steps: [
      {
        prompt:
          'Step 1: Block Black’s king from crossing to e6! Place your rook on e1 to cut off the entire e-file.',
        expectedMove: 'a1e1',
        shapes: [{ orig: 'a1', dest: 'e1', brush: 'green' }],
        wrongHint: 'Do not push the pawn or king yet - play Re1 to cut off the Black king.',
        replyMove: 'g7g3',
      },
      {
        prompt:
          'Step 2: Black checks from behind. Step forward with Kc4, keeping your rook on e1.',
        expectedMove: 'd3c4',
        shapes: [{ orig: 'd3', dest: 'c4', brush: 'green' }],
        wrongHint: 'Advance your king toward the pawn with Kc4.',
        replyMove: 'g3g4',
      },
      {
        prompt:
          'Step 3: Black pins your pawn. Unpin and clear the way by stepping to c5.',
        expectedMove: 'c4c5',
        shapes: [{ orig: 'c4', dest: 'c5', brush: 'green' }],
        wrongHint: 'Step forward with Kc5 to support the pawn’s advance.',
        replyMove: 'g4g8',
      },
      {
        prompt:
          'Step 4: With Black’s king still trapped on the kingside, push your pawn to d5!',
        expectedMove: 'd4d5',
        shapes: [{ orig: 'd4', dest: 'd5', brush: 'green' }],
        wrongHint: 'Push your passed pawn forward with d5.',
      },
    ],
    practiceIntro:
      'Now apply the same idea on the e-file against Stockfish. Cut off the Black king along the d-file first, then march your king and pawn to safe promotion.',
    practice: {
      startFen: '8/1r6/2k5/4P3/8/4K3/8/7R w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      winOnSafePromotion: true,
      objectiveText: 'Cut off the Black king and safely promote your pawn to a queen.',
      failureHint:
        'You let the Black king reach the pawn or slipped into a draw. Cut off the king along the d-file with your rook first.',
      successText: 'Clinical technique! Cutting off the king made the promotion effortless.',
    },
  },
];
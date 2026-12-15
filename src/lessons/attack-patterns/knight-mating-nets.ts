import type { LearnLesson } from '../../types/chess';

export const knightMatingNetsLesson: LearnLesson = {
  id: 'knight-mating-nets',
  categoryId: 'attack-patterns',
  title: 'Knight Mating Nets',
  subtitle: 'Smothered mates, Arabian mate, and Anastasia’s mate',
  badge: 'Checkmate Pattern',
  goalLabel: 'Goal: Win',
  summary:
    'Master the iconic mating patterns where the knight dominates: Philidor’s smothered mate, the Arabian mate with rook and knight, and Anastasia’s corridor mate along the edge.',
  levels: [
    {
      id: 'theory',
      kind: 'theory',
      title: 'Philidor’s Legacy',
      subtitle: 'Guided walkthrough of the classic smothered checkmate',
      focus: 'theory',
      introFen: '3r3k/5ppp/8/6N1/2Q5/8/5PPP/6K1 w - - 0 1',
      introShapes: [
        { orig: 'g5', dest: 'f7', brush: 'green' },
        { orig: 'c4', dest: 'f7', brush: 'blue' },
        { orig: 'h8', brush: 'red' },
      ],
      introText:
        'Philidor’s Smothered Mate is chess geometry at its finest: the knight checks on f7, jumps to h6 with double check, the queen sacrifices on g8 to force the rook onto the king’s escape square, and the knight returns to f7 for smothered mate.',
      antiExample: {
        label: 'See why 1. Qh4? fails',
        moves: ['c4h4', 'h7h6'],
        shapes: [
          { orig: 'h6', brush: 'red' },
          { orig: 'g5', brush: 'blue' },
        ],
        explanation:
          '1. Qh4? allows 1...h6, kicking the knight away and breaking the coordination needed for the combination.',
      },
      checkpoint: {
        question: 'After 1. Nf7+ Kg8, why is 2. Nh6+! completely unstoppable?',
        options: [
          {
            label: 'It is a double check from queen and knight, forcing the king to move',
            correct: true,
            feedback:
              'Spot on! In a double check, Black cannot capture the knight or block the queen - the king must step to h8.',
          },
          {
            label: 'The knight on h6 is protected by a pawn',
            correct: false,
            feedback:
              'There is no pawn protecting h6. It works because the king is attacked by two pieces at once.',
          },
        ],
      },
      guidedStartFen: '3r3k/5ppp/8/6N1/2Q5/8/5PPP/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      steps: [
        {
          prompt:
            'Step 1: Check the king on f7 with your knight to force it toward the corner.',
          expectedMoves: ['g5f7'],
          contextShapes: [{ orig: 'f7', brush: 'blue' }],
          shapes: [{ orig: 'g5', dest: 'f7', brush: 'green' }],
          wrongHint: 'Play 1. Nf7+ to start the smothered mate sequence.',
          replyMove: 'h8g8',
          mistakeDemos: {
            c4h4: {
              replyMove: 'h7h6',
              shapes: [{ orig: 'h6', brush: 'red' }],
              message:
                '1. Qh4 allows 1...h6, letting Black survive by driving your knight away.',
            },
          },
        },
        {
          prompt:
            'Step 2: Deliver double check with your knight and queen. The king must retreat to h8.',
          expectedMoves: ['f7h6'],
          contextShapes: [
            { orig: 'c4', dest: 'g8', brush: 'blue' },
            { orig: 'h6', dest: 'g8', brush: 'blue' },
          ],
          shapes: [{ orig: 'f7', dest: 'h6', brush: 'green' }],
          wrongHint: 'Jump to h6 with check from both the knight and queen.',
          replyMove: 'g8h8',
        },
        {
          prompt:
            'Step 3: Sacrifice your queen on g8! The knight on h6 protects the square, forcing the rook to capture.',
          expectedMoves: ['c4g8'],
          contextShapes: [{ orig: 'h6', brush: 'blue' }],
          shapes: [{ orig: 'c4', dest: 'g8', brush: 'green' }],
          wrongHint: 'Play Qg8+ - Black must recapture with the rook.',
          replyMove: 'd8g8',
        },
        {
          prompt:
            'Step 4: The Black king is completely smothered by its own pieces. Deliver the checkmate on f7!',
          expectedMoves: ['h6f7'],
          contextShapes: [
            { orig: 'h8', brush: 'red' },
            { orig: 'g8', brush: 'blue' },
            { orig: 'g7', brush: 'blue' },
            { orig: 'h7', brush: 'blue' },
          ],
          shapes: [{ orig: 'h6', dest: 'f7', brush: 'green' }],
          wrongHint: 'Play Nf7# to finish the smothered mate.',
        },
      ],
    },
    {
      id: 'drill-1',
      kind: 'practice',
      title: 'The Arabian Corner',
      subtitle: 'The knight on f6 covers g8 and protects the rook on h7',
      focus: 'basics',
      startFen: '3r3k/p1R5/5N2/8/8/8/8/5K2 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Deliver Arabian checkmate in 1 move.',
      failureHint:
        'Play 1. Rh7# - the knight on f6 protects the rook and covers g8.',
      successText: 'Textbook Arabian mate! Knight and rook form an unbreakable corner trap.',
    },
    {
      id: 'drill-2',
      kind: 'practice',
      title: 'Anastasia’s Edge Mate',
      subtitle: 'Sacrifice the queen on h7 and seal the king with Ne7 and Rh3#',
      focus: 'technique',
      startFen: 'r6k/4Nppp/8/7Q/8/3R4/5PPP/6K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Sacrifice your queen on h7 and mate with the rook.',
      failureHint:
        'Play 1. Qxh7+! Kxh7 2. Rh3# - the knight on e7 cuts off g8 and g6.',
      successText: 'Pure aesthetic beauty! Anastasia’s mate executed with surgical precision.',
    },
    {
      id: 'drill-3',
      kind: 'practice',
      title: 'Smothered Execution',
      subtitle: 'Execute the full 3-move smothered combination starting from the double check',
      focus: 'technique',
      startFen: '5rk1/5Npp/8/8/2Q5/8/5PPP/7K w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Start with the double check and deliver smothered mate in 3.',
      failureHint:
        'Play 1. Nh6+! Kh8 2. Qg8+! Rxg8 3. Nf7#.',
      successText: 'Immortal pattern! Philidor’s smothered mate executed flawlessly.',
    },
    {
      id: 'drill-4',
      kind: 'practice',
      title: 'Arabian Mate as Black',
      subtitle: 'Spot the rook and knight corner mate from the Black side',
      focus: 'technique',
      startFen: '6k1/8/8/8/8/5n2/1r6/R6K b - - 0 1',
      playerColor: 'b',
      boardOrientation: 'black',
      goal: 'win',
      objectiveText: 'Deliver Arabian checkmate with Black in 1 move.',
      failureHint:
        'Play 1...Rh2# - the knight on f3 covers g1 and protects h2.',
      successText: 'Sharp eye! The Arabian mate works identically from both sides of the board.',
    },
    {
      id: 'drill-5',
      kind: 'practice',
      title: 'The Queen Deflection Strike',
      subtitle: 'Sacrifice on f7 with queen and knight to force mate in 3',
      focus: 'challenge',
      startFen: 'r1b2rk1/pp3ppp/8/6N1/2Q5/8/PPP2PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      boardOrientation: 'white',
      goal: 'win',
      objectiveText: 'Find the winning sacrifice on f7 and mate in 3 moves.',
      failureHint:
        'Play 1. Qxf7+! After 1...Rxf7 2. Re8+ Rf8 3. Rxf8# the knight on g5 seals the win.',
      successText: 'Phenomenal calculation! The sacrifice on f7 broke all resistance.',
    },
  ],
};
import { Chess } from 'chess.js';
import type { BoardShape } from '../types/chess';
import type { OpeningCourse, OpeningMoveStep, OpeningSide } from '../types/openings';

interface RawStep {
  uci: string;
  note?: string;
  shapes?: BoardShape[];
  altValidUcis?: string[];
}

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
  };
}

function buildPreview(ucis: string[]): {
  previewFen: string;
  previewLastMove?: { from: string; to: string };
} {
  const chess = new Chess();
  let lastMove: { from: string; to: string } | undefined;
  for (const uci of ucis) {
    const mv = chess.move(parseUci(uci));
    lastMove = { from: mv.from, to: mv.to };
  }
  return {
    previewFen: chess.fen(),
    previewLastMove: lastMove,
  };
}

function buildSteps(side: OpeningSide, rawSteps: RawStep[], setupMoves: string[] = []): OpeningMoveStep[] {
  const chess = new Chess();
  for (const uci of setupMoves) {
    chess.move(parseUci(uci));
  }

  return rawSteps.map((step) => {
    const turn = chess.turn();
    const mv = chess.move(parseUci(step.uci));
    return {
      uci: step.uci,
      san: mv.san,
      fenAfter: chess.fen(),
      actor: turn === side ? 'player' : 'opponent',
      note: step.note,
      shapes: step.shapes,
      altValidUcis: step.altValidUcis,
    };
  });
}

export const STARTER_OPENING_COURSES: OpeningCourse[] = [
  {
    id: 'queens-gambit',
    title: "Queen's Gambit",
    eco: 'D06',
    side: 'w',
    category: '1.d4',
    description: 'Fight for central dominance on move 2 by offering the c4 flank pawn.',
    ...buildPreview(['d2d4', 'd7d5', 'c2c4']),
    linesCount: 4,
    sections: [
      {
        id: 'main-lines',
        title: 'Main Lines',
        description: 'Core plans against the Declined, Slav, and Accepted setups.',
        lines: [
          {
            id: 'qgd-main',
            title: "Queen's Gambit Declined (2...e6)",
            frequencyPct: 36,
            steps: buildSteps('w', [
              { uci: 'd2d4', note: 'Claim the center and open lines for your dark-squared bishop.' },
              { uci: 'd7d5' },
              { uci: 'c2c4', note: 'Challenge Black’s d5 pawn from the flank.' },
              { uci: 'e7e6' },
              { uci: 'b1c3', note: 'Develop the knight and increase pressure on d5.' },
              { uci: 'g8f6' },
              { uci: 'c1g5', note: 'Pin the f6 knight to the queen and keep central tension.' },
            ]),
          },
          {
            id: 'slav-main',
            title: 'Slav Defense (2...c6)',
            frequencyPct: 24,
            steps: buildSteps('w', [
              { uci: 'd2d4', note: 'Occupy the d4 outpost.' },
              { uci: 'd7d5' },
              { uci: 'c2c4', note: 'Put immediate pressure on d5.' },
              { uci: 'c7c6' },
              { uci: 'g1f3', note: 'Control e5 and develop smoothly before committing the c1 bishop.' },
              { uci: 'g8f6' },
              { uci: 'b1c3', note: 'Add pressure to d5 while keeping e4 and cxd5 options ready.' },
            ]),
          },
          {
            id: 'qga-main',
            title: "Queen's Gambit Accepted (2...dxc4)",
            frequencyPct: 18,
            steps: buildSteps('w', [
              { uci: 'd2d4', note: 'Open with the queen’s pawn.' },
              { uci: 'd7d5' },
              { uci: 'c2c4', note: 'Offer the c4 pawn.' },
              { uci: 'd5c4' },
              { uci: 'e2e3', note: 'Open the f1–a6 diagonal to recapture c4 with development.' },
              { uci: 'g8f6' },
              { uci: 'f1c4', note: 'Win the pawn back cleanly with active piece play.' },
            ]),
          },
        ],
      },
      {
        id: 'traps',
        title: 'Sidelines & Traps',
        description: 'Punish greedy pawn-grabbing when Black tries to hold c4.',
        lines: [
          {
            id: 'qga-b5-trap',
            title: 'Punishing 3...b5 in the QGA',
            frequencyPct: 9,
            steps: buildSteps('w', [
              { uci: 'd2d4' },
              { uci: 'd7d5' },
              { uci: 'c2c4' },
              { uci: 'd5c4' },
              { uci: 'e2e3', note: 'Prepare Bxc4.' },
              { uci: 'b7b5' },
              { uci: 'a2a4', note: 'Immediately undermine Black’s queenside pawn chain.' },
              { uci: 'c7c6' },
              { uci: 'a4b5', note: 'Open the a-file; if Black recaptures, a8 becomes exposed.' },
              { uci: 'c6b5' },
              { uci: 'd1f3', note: 'Attack the trapped rook on a8 along the long diagonal.' },
            ]),
          },
        ],
      },
    ],
  },
  {
    id: 'italian-game',
    title: 'Italian Game',
    eco: 'C50',
    side: 'w',
    category: '1.e4',
    description: 'Rapid development targeting f7 and fighting for the center with c3 and d4.',
    ...buildPreview(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']),
    linesCount: 3,
    sections: [
      {
        id: 'main-lines',
        title: 'Main Lines',
        description: 'Essential responses against 3...Bc5 and 3...Nf6.',
        lines: [
          {
            id: 'giuoco-piano',
            title: 'Giuoco Piano (3...Bc5)',
            frequencyPct: 41,
            steps: buildSteps('w', [
              { uci: 'e2e4', note: 'Take space in the center and free the queen and bishop.' },
              { uci: 'e7e5' },
              { uci: 'g1f3', note: 'Develop the knight and attack e5.' },
              { uci: 'b8c6' },
              { uci: 'f1c4', note: 'Aim straight at Black’s vulnerable f7 square.' },
              { uci: 'f8c5' },
              { uci: 'c2c3', note: 'Prepare d4 to build a broad pawn center.' },
              { uci: 'g8f6' },
              { uci: 'd2d4', note: 'Strike in the center with tempo against the c5 bishop.' },
            ]),
          },
          {
            id: 'two-knights-quiet',
            title: 'Two Knights: Quiet d3 Setup',
            frequencyPct: 27,
            steps: buildSteps('w', [
              { uci: 'e2e4' },
              { uci: 'e7e5' },
              { uci: 'g1f3' },
              { uci: 'b8c6' },
              { uci: 'f1c4' },
              { uci: 'g8f6' },
              { uci: 'd2d3', note: 'Guard e4 solidly and prepare c3, O-O, and Nbd2.' },
              { uci: 'f8c5' },
              { uci: 'e1g1', note: 'Castle early and keep the king safe before opening the center.' },
            ]),
          },
          {
            id: 'knight-attack',
            title: 'Knight Attack (4. Ng5)',
            frequencyPct: 16,
            steps: buildSteps('w', [
              { uci: 'e2e4' },
              { uci: 'e7e5' },
              { uci: 'g1f3' },
              { uci: 'b8c6' },
              { uci: 'f1c4' },
              { uci: 'g8f6' },
              { uci: 'f3g5', note: 'Double-attack f7 right away before Black can castle.' },
              { uci: 'd7d5' },
              { uci: 'e4d5', note: 'Take the central pawn while keeping f7 under fire.' },
            ]),
          },
        ],
      },
    ],
  },
  {
    id: 'french-defense',
    title: 'French Defense',
    eco: 'C00',
    side: 'b',
    category: 'vs-e4',
    description: 'Solidly counter 1.e4 with ...e6 and ...d5, then attack White’s pawn chain with ...c5.',
    ...buildPreview(['e2e4', 'e7e6']),
    linesCount: 3,
    sections: [
      {
        id: 'main-lines',
        title: 'Main Lines',
        description: 'How to meet White’s three most common third moves.',
        lines: [
          {
            id: 'french-advance',
            title: 'Advance Variation (3. e5)',
            frequencyPct: 34,
            steps: buildSteps('b', [
              { uci: 'e2e4' },
              { uci: 'e7e6', note: 'Prepare to challenge the e4 pawn with ...d5.' },
              { uci: 'd2d4' },
              { uci: 'd7d5', note: 'Strike at the center immediately.' },
              { uci: 'e4e5' },
              { uci: 'c7c5', note: 'Attack the base of White’s pawn chain on d4.' },
              { uci: 'c2c3' },
              { uci: 'b8c6', note: 'Pile more pressure onto d4.' },
              { uci: 'g1f3' },
              { uci: 'd8b6', note: 'Increase pressure on d4 and eye the b2 pawn.' },
            ]),
          },
          {
            id: 'french-exchange',
            title: 'Exchange Variation (3. exd5)',
            frequencyPct: 26,
            steps: buildSteps('b', [
              { uci: 'e2e4' },
              { uci: 'e7e6' },
              { uci: 'd2d4' },
              { uci: 'd7d5' },
              { uci: 'e4d5' },
              { uci: 'e6d5', note: 'Recapture toward the center and free the c8 bishop.' },
              { uci: 'g1f3' },
              { uci: 'g8f6', note: 'Develop cleanly and control e4.' },
              { uci: 'f1d3' },
              { uci: 'f8d6', note: 'Place the bishop on an active diagonal toward the kingside.' },
            ]),
          },
          {
            id: 'french-winawer',
            title: 'Winawer Variation (3. Nc3 Bb4)',
            frequencyPct: 21,
            steps: buildSteps('b', [
              { uci: 'e2e4' },
              { uci: 'e7e6' },
              { uci: 'd2d4' },
              { uci: 'd7d5' },
              { uci: 'b1c3' },
              { uci: 'f8b4', note: 'Pin the c3 knight to remove the defender of e4.' },
              { uci: 'e4e5' },
              { uci: 'c7c5', note: 'Undermine White’s d4 center right away.' },
            ]),
          },
        ],
      },
    ],
  },
  {
    id: 'caro-kann-defense',
    title: 'Caro-Kann Defense',
    eco: 'B10',
    side: 'b',
    category: 'vs-e4',
    description: 'Support ...d5 with ...c6 so your light-squared bishop stays active outside the pawn chain.',
    ...buildPreview(['e2e4', 'c7c6']),
    linesCount: 3,
    sections: [
      {
        id: 'main-lines',
        title: 'Main Lines',
        description: 'Classical, Advance, and Exchange structures from Black’s side.',
        lines: [
          {
            id: 'caro-classical',
            title: 'Classical Variation (3. Nc3 dxe4)',
            frequencyPct: 33,
            steps: buildSteps('b', [
              { uci: 'e2e4' },
              { uci: 'c7c6', note: 'Prepare ...d5 without blocking the c8 bishop.' },
              { uci: 'd2d4' },
              { uci: 'd7d5', note: 'Contest the center immediately.' },
              { uci: 'b1c3' },
              { uci: 'd5e4', note: 'Release the tension to clear the c8–h3 diagonal.' },
              { uci: 'c3e4' },
              { uci: 'c8f5', note: 'Develop the light-squared bishop with tempo against the knight.' },
            ]),
          },
          {
            id: 'caro-advance',
            title: 'Advance Variation (3. e5 Bf5)',
            frequencyPct: 37,
            steps: buildSteps('b', [
              { uci: 'e2e4' },
              { uci: 'c7c6' },
              { uci: 'd2d4' },
              { uci: 'd7d5' },
              { uci: 'e4e5' },
              { uci: 'c8f5', note: 'Bring the bishop outside the pawn chain before playing ...e6.' },
              { uci: 'g1f3' },
              { uci: 'e7e6', note: 'Lock in a rock-solid structure and prepare ...c5.' },
            ]),
          },
          {
            id: 'caro-exchange',
            title: 'Exchange Variation (3. exd5 cxd5)',
            frequencyPct: 19,
            steps: buildSteps('b', [
              { uci: 'e2e4' },
              { uci: 'c7c6' },
              { uci: 'd2d4' },
              { uci: 'd7d5' },
              { uci: 'e4d5' },
              { uci: 'c6d5', note: 'Keep c6 open for your knight and fight along the c-file.' },
              { uci: 'f1d3' },
              { uci: 'b8c6', note: 'Develop actively with pressure on d4.' },
            ]),
          },
        ],
      },
    ],
  },
];
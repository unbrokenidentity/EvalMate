import { Chess } from 'chess.js';
import { getBookMoves } from 'polyglot-book-js';
import { tr } from '../i18n/locales';

interface OpeningLine {
  name: string;
  moves: string[];
}

interface TrieNode {
  name?: string;
  children: Map<string, TrieNode>;
}

const BOOK_FILES = [
  '/openings/a.tsv',
  '/openings/b.tsv',
  '/openings/c.tsv',
  '/openings/d.tsv',
  '/openings/e.tsv',
];

const BASE_PREFIXES: OpeningLine[] = [
  { name: "King's Pawn Opening", moves: ['e4'] },
  { name: "King's Pawn Game", moves: ['e4', 'e5'] },
  { name: "King's Knight Opening", moves: ['e4', 'e5', 'Nf3'] },
  { name: "King's Knight Opening", moves: ['e4', 'e5', 'Nf3', 'Nc6'] },
  { name: "Queen's Pawn Opening", moves: ['d4'] },
  { name: "Queen's Pawn Game", moves: ['d4', 'd5'] },
  { name: 'Indian Defense', moves: ['d4', 'Nf6'] },
  { name: 'Indian Game', moves: ['d4', 'Nf6', 'c4'] },
  { name: "Queen's Gambit", moves: ['d4', 'd5', 'c4'] },
  { name: 'Sicilian Defense', moves: ['e4', 'c5'] },
  { name: 'French Defense', moves: ['e4', 'e6'] },
  { name: 'Caro-Kann Defense', moves: ['e4', 'c6'] },
  { name: 'English Opening', moves: ['c4'] },
  { name: 'Reti Opening', moves: ['Nf3'] },
];

const FALLBACK_LINES: OpeningLine[] = [
  { name: 'Italian Game: Giuoco Piano', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4'] },
  { name: 'Italian Game: Two Knights Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Be7', 'O-O', 'O-O'] },
  { name: 'Italian Game: Knight Attack', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5'] },
  { name: 'Italian Game: Evans Gambit', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5'] },
  { name: 'Ruy Lopez: Morphy Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'] },
  { name: 'Ruy Lopez: Berlin Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O', 'Nxe4', 'd4', 'Nd6'] },
  { name: 'Ruy Lopez: Exchange Variation', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O', 'f6'] },
  { name: 'Scotch Game: Classical Variation', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5', 'Be3', 'Qf6'] },
  { name: 'Scotch Game: Schmidt Variation', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6', 'Nxc6', 'bxc6'] },
  { name: "Petrov's Defense", moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5'] },
  { name: 'Four Knights Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Bb4', 'O-O', 'O-O'] },
  { name: 'Vienna Game', moves: ['e4', 'e5', 'Nc3', 'Nf6', 'f4', 'd5', 'fxe5', 'Nxe4'] },
  { name: "King's Gambit", moves: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'Bc4', 'Bg7'] },
  { name: 'Philidor Defense', moves: ['e4', 'e5', 'Nf3', 'd6', 'd4', 'exd4', 'Nxd4', 'Nf6'] },
  { name: 'Sicilian Defense: Najdorf Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { name: 'Sicilian Defense: Dragon Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { name: 'Sicilian Defense: Classical Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'] },
  { name: 'Sicilian Defense: Scheveningen', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6'] },
  { name: 'Sicilian Defense: Sveshnikov', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'] },
  { name: 'Sicilian Defense: Accelerated Dragon', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6', 'Nc3', 'Bg7'] },
  { name: 'Sicilian Defense: Taimanov', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7'] },
  { name: 'Sicilian Defense: Kan Variation', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'a6', 'Bd3', 'Nf6'] },
  { name: 'Sicilian Defense: Alapin Variation', moves: ['e4', 'c5', 'c3', 'd5', 'exd5', 'Qxd5', 'd4', 'Nf6'] },
  { name: 'Sicilian Defense: Closed Variation', moves: ['e4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7'] },
  { name: 'Sicilian Defense: Rossolimo', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5', 'g6', 'O-O', 'Bg7'] },
  { name: 'French Defense: Advance Variation', moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6'] },
  { name: 'French Defense: Winawer Variation', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5', 'a3', 'Bxc3+'] },
  { name: 'French Defense: Classical Variation', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e5', 'Nfd7'] },
  { name: 'French Defense: Tarrasch Variation', moves: ['e4', 'e6', 'd4', 'd5', 'Nd2', 'c5', 'exd5', 'exd5'] },
  { name: 'French Defense: Exchange Variation', moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5', 'Nf3', 'Nf6'] },
  { name: 'Caro-Kann Defense: Classical', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6'] },
  { name: 'Caro-Kann Defense: Advance', moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6', 'Be2', 'c5'] },
  { name: 'Caro-Kann Defense: Exchange', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'Bd3', 'Nc6', 'c3', 'Nf6'] },
  { name: 'Caro-Kann Defense: Panov Attack', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'c4', 'Nf6', 'Nc3', 'e6'] },
  { name: 'Scandinavian Defense', moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6'] },
  { name: 'Scandinavian Defense: Modern', moves: ['e4', 'd5', 'exd5', 'Nf6', 'd4', 'Nxd5', 'Nf3', 'g6'] },
  { name: 'Pirc Defense', moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7'] },
  { name: "Alekhine's Defense", moves: ['e4', 'Nf6', 'e5', 'Nd5', 'd4', 'd6', 'Nf3', 'Bg4'] },
  { name: 'Modern Defense', moves: ['e4', 'g6', 'd4', 'Bg7', 'Nc3', 'd6', 'Nf3', 'a6'] },
  { name: "Queen's Gambit Declined", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O'] },
  { name: 'Slav Defense', moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5'] },
  { name: 'Semi-Slav Defense', moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7'] },
  { name: "Queen's Gambit Accepted", moves: ['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5'] },
  { name: 'London System', moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'Bd6', 'Bg3', 'O-O'] },
  { name: 'London System', moves: ['d4', 'Nf6', 'Bf4', 'd5', 'e3', 'c5', 'c3', 'Nc6'] },
  { name: 'Catalan Opening', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7', 'Nf3', 'O-O'] },
  { name: 'Nimzo-Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3', 'O-O', 'Bd3', 'd5'] },
  { name: "Queen's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6', 'g3', 'Bb7', 'Bg2', 'Be7'] },
  { name: "King's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O'] },
  { name: 'Grunfeld Defense', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3'] },
  { name: 'Modern Benoni', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6', 'Nc3', 'exd5', 'cxd5', 'd6'] },
  { name: 'Dutch Defense', moves: ['d4', 'f5', 'g3', 'Nf6', 'Bg2', 'e6', 'Nf3', 'Be7'] },
  { name: 'Trompowsky Attack', moves: ['d4', 'Nf6', 'Bg5', 'e6', 'e4', 'h6', 'Bxf6', 'Qxf6'] },
  { name: 'English Opening: Symmetrical', moves: ['c4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7'] },
  { name: 'English Opening: Reversed Sicilian', moves: ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5'] },
  { name: 'Reti Opening', moves: ['Nf3', 'd5', 'c4', 'e6', 'g3', 'Nf6', 'Bg2', 'Be7'] },
  { name: "King's Indian Attack", moves: ['Nf3', 'd5', 'g3', 'Nf6', 'Bg2', 'e6', 'O-O', 'Be7', 'd3', 'O-O'] },
];

export function normalizeFen(fen: string): string {
  return fen.split(' ').slice(0, 3).join(' ');
}

let cachedBookMap: Map<string, string> | null = null;
let cachedTheorySet: Set<string> | null = null;
let loadPromise: Promise<void> | null = null;
let polyglotBuffers: ArrayBuffer[] = [];

const CASTLE_MAP: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

function registerFallbackLine(map: Map<string, string>, line: OpeningLine) {
  try {
    const chess = new Chess();
    for (const san of line.moves) {
      chess.move(san);
      const key = normalizeFen(chess.fen());
      if (!map.has(key)) {
        map.set(key, line.name);
      }
    }
  } catch {
    return;
  }
}

function getBaseBookMap(): Map<string, string> {
  if (cachedBookMap) return cachedBookMap;
  const map = new Map<string, string>();
  for (const prefix of BASE_PREFIXES) {
    registerFallbackLine(map, prefix);
  }
  for (const line of FALLBACK_LINES) {
    registerFallbackLine(map, line);
  }
  cachedBookMap = map;
  return map;
}

function parsePgnMoves(pgn: string): string[] {
  return pgn
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\d+\.+/g, ' ')
    .replace(/\s+(1-0|0-1|1\/2-1\/2|\*)\s*$/g, '')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function insertTrieLine(root: TrieNode, moves: string[], name: string) {
  let node = root;
  for (const san of moves) {
    let next = node.children.get(san);
    if (!next) {
      next = { children: new Map() };
      node.children.set(san, next);
    }
    node = next;
  }
  if (!node.name) {
    node.name = name;
  }
}

async function populateMapFromTrie(root: TrieNode, target: Map<string, string>) {
  const chess = new Chess();
  const stack: Array<{
    node: TrieNode;
    san: string | null;
    entered: boolean;
    inheritedName?: string;
  }> = [{ node: root, san: null, entered: false, inheritedName: undefined }];
  let processed = 0;

  while (stack.length > 0) {
    const top = stack[stack.length - 1];

    if (!top.entered) {
      if (top.san !== null) {
        try {
          chess.move(top.san);
        } catch {
          stack.pop();
          continue;
        }
      }
      top.entered = true;

      const resolvedName = top.node.name ?? top.inheritedName;
      if (top.san !== null && resolvedName) {
        const key = normalizeFen(chess.fen());
        if (!target.has(key)) {
          target.set(key, resolvedName);
        }
      }

      const entries = Array.from(top.node.children.entries());
      for (let i = entries.length - 1; i >= 0; i--) {
        stack.push({
          node: entries[i][1],
          san: entries[i][0],
          entered: false,
          inheritedName: resolvedName,
        });
      }

      processed += 1;
      if (processed % 400 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    } else {
      stack.pop();
      if (top.san !== null) {
        chess.undo();
      }
    }
  }
}

async function loadTheorySet(): Promise<Set<string>> {
  if (cachedTheorySet) return cachedTheorySet;
  const set = new Set<string>();
  try {
    const res = await fetch('/openings/theory-fens.txt');
    if (res.ok) {
      const text = await res.text();
      if (!text.trimStart().startsWith('<')) {
        for (const line of text.split(/\r?\n/)) {
          const value = line.trim();
          if (value) set.add(value);
        }
      }
    }
  } catch {
  }
  cachedTheorySet = set;
  return set;
}

async function loadPolyglotBooks(): Promise<ArrayBuffer[]> {
  if (polyglotBuffers.length > 0) return polyglotBuffers;
  const urls = ['/openings/komodo.bin'];
  const loaded: ArrayBuffer[] = [];
  await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        loaded.push(await res.arrayBuffer());
      } catch {
      }
    })
  );
  polyglotBuffers = loaded;
  return polyglotBuffers;
}

export function loadOpeningBook(): Promise<void> {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const baseMap = getBaseBookMap();
    const [responses, theory] = await Promise.all([
      Promise.allSettled(
        BOOK_FILES.map(async (url) => {
          const res = await fetch(url);
          if (!res.ok) return '';
          const text = await res.text();
          if (text.trimStart().startsWith('<')) return '';
          return text;
        })
      ),
      loadTheorySet(),
      loadPolyglotBooks(),
    ]);

    const root: TrieNode = { children: new Map() };
    let lineCount = 0;

    for (const outcome of responses) {
      if (outcome.status !== 'fulfilled' || !outcome.value) continue;
      const lines = outcome.value.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const parts = line.split('\t');
        if (parts.length < 3) continue;
        if (i === 0 && parts[0].toLowerCase() === 'eco') continue;
        const name = parts[1].trim();
        const moves = parsePgnMoves(parts[2]);
        if (!name || moves.length === 0) continue;
        insertTrieLine(root, moves, name);
        lineCount += 1;
      }
    }

    if (lineCount === 0) {
      cachedTheorySet = theory;
      return;
    }

    const expandedMap = new Map<string, string>();
    await populateMapFromTrie(root, expandedMap);

    for (const [fen, name] of baseMap.entries()) {
      if (!expandedMap.has(fen)) {
        expandedMap.set(fen, name);
      }
    }

    cachedBookMap = expandedMap;
    cachedTheorySet = theory;
  })();

  return loadPromise;
}

export function isTheoryPosition(fen: string): boolean {
  if (!cachedTheorySet) return false;
  return cachedTheorySet.has(normalizeFen(fen));
}

export function isBookMove(fenBefore: string, playedUci: string): boolean {
  if (!playedUci || polyglotBuffers.length === 0) return false;
  for (const buf of polyglotBuffers) {
    try {
      const moves = getBookMoves(fenBefore, buf) as Array<{ uci: string; weight: number }>;
      for (const mv of moves) {
        const normalized = CASTLE_MAP[mv.uci] ?? mv.uci;
        if (normalized === playedUci && mv.weight > 0) {
          return true;
        }
      }
    } catch {
    }
  }
  return false;
}

export function isBookPosition(fen: string): boolean {
  const map = getBaseBookMap();
  const normalized = normalizeFen(fen);
  if (map.has(normalized) || isTheoryPosition(fen)) return true;
  if (polyglotBuffers.length === 0) return false;
  try {
    for (const buf of polyglotBuffers) {
      const moves = getBookMoves(fen, buf) as Array<{ weight: number }>;
      if (moves.some((m) => m.weight > 0)) return true;
    }
  } catch {
  }
  return false;
}

export function lookupOpening(fen: string): string | null {
  const map = getBaseBookMap();
  const normalized = normalizeFen(fen);
  return map.get(normalized) ?? (isTheoryPosition(fen) ? tr('Theory') : null);
}

export function pickBookMove(
  fen: string,
  maxMoveNumber = 7
): { from: string; to: string; promotion?: string } | null {
  if (polyglotBuffers.length === 0) return null;

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }

  if (chess.moveNumber() > maxMoveNumber) return null;

  const candidates: Array<{ uci: string; weight: number }> = [];
  for (const buf of polyglotBuffers) {
    try {
      const moves = getBookMoves(fen, buf) as Array<{ uci: string; weight: number }>;
      for (const mv of moves) {
        if (mv.weight > 0) {
          candidates.push({
            uci: CASTLE_MAP[mv.uci] ?? mv.uci,
            weight: mv.weight,
          });
        }
      }
    } catch {
    }
  }

  if (candidates.length === 0) return null;

  const totalWeight = candidates.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * totalWeight;
  let pickedUci = candidates[0].uci;

  for (const item of candidates) {
    roll -= item.weight;
    if (roll <= 0) {
      pickedUci = item.uci;
      break;
    }
  }

  const order = [pickedUci, ...candidates.map((item) => item.uci)];
  for (const uci of order) {
    if (uci.length < 4) continue;
    try {
      const mv = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: (uci.length > 4 ? uci[4] : undefined) as 'q' | 'r' | 'b' | 'n' | undefined,
      });
      if (mv) {
        return {
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion,
        };
      }
    } catch {
    }
  }

  return null;
}

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Chess } from 'chess.js';

const ROOT_DIR = process.cwd();
const SEED_PATH = path.join(ROOT_DIR, 'scripts', 'openings-seed.json');
const CACHE_PATH = path.join(ROOT_DIR, 'scripts', '.cache', 'explorer-cache.json');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'openings-db');
const BOOK_DIR = path.join(ROOT_DIR, 'public', 'openings');

const LICHESS_TOKEN = process.env.LICHESS_TOKEN?.trim() || '';

function parseArgs(argv) {
  const opts = {
    only: null,
    maxLines: null,
    depth: 10,
    opponentRatings: '1200,1400,1600,1800,2000',
    playerRatings: '1800,2000,2200,2500',
    delayMs: 350,
    fresh: false,
  };

  for (const arg of argv) {
    if (arg.startsWith('--only=')) {
      opts.only = new Set(arg.slice(7).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--max-lines=')) {
      opts.maxLines = Math.max(1, parseInt(arg.slice(12), 10) || 15);
    } else if (arg.startsWith('--depth=')) {
      opts.depth = Math.max(4, parseInt(arg.slice(8), 10) || 10);
    } else if (arg.startsWith('--delay=')) {
      opts.delayMs = Math.max(100, parseInt(arg.slice(8), 10) || 350);
    } else if (arg.startsWith('--ratings=')) {
      opts.opponentRatings = arg.slice(10).trim();
    } else if (arg.startsWith('--player-ratings=')) {
      opts.playerRatings = arg.slice(17).trim();
    } else if (arg === '--fresh') {
      opts.fresh = true;
    }
  }
  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeFenKey(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

function hashMoves(sig) {
  return crypto.createHash('sha1').update(sig).digest('hex').slice(0, 8);
}

function getLineSignature(steps) {
  return steps.map((s) => s.uci).join(' ');
}

function normalizeExplorerUci(chess, uci) {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.length > 4 ? uci[4] : '';
  const piece = chess.get(from);
  if (piece && piece.type === 'k') {
    if (from === 'e1' && to === 'h1') return 'e1g1';
    if (from === 'e1' && to === 'a1') return 'e1c1';
    if (from === 'e8' && to === 'h8') return 'e8g8';
    if (from === 'e8' && to === 'a8') return 'e8c8';
  }
  return `${from}${to}${promo}`;
}

function parseUci(uci) {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

async function loadBookNames() {
  const map = new Map();
  const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
  for (const file of files) {
    try {
      const text = await fs.readFile(path.join(BOOK_DIR, file), 'utf8');
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const parts = line.split('\t');
        if (parts.length < 3) continue;
        if (i === 0 && parts[0].toLowerCase() === 'eco') continue;
        const name = parts[1].trim();
        const moves = parts[2]
          .replace(/\{[^}]*\}/g, ' ')
          .replace(/\d+\.+/g, ' ')
          .trim()
          .split(/\s+/)
          .filter(Boolean);
        const chess = new Chess();
        try {
          for (const san of moves) {
            chess.move(san);
          }
          const key = normalizeFenKey(chess.fen());
          if (!map.has(key)) {
            map.set(key, name);
          }
        } catch {
        }
      }
    } catch {
    }
  }
  return map;
}

async function loadCache() {
  try {
    const raw = await fs.readFile(CACHE_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  await fs.mkdir(path.dirname(CACHE_PATH), { recursive: true });
  await fs.writeFile(CACHE_PATH, JSON.stringify(cache), 'utf8');
}

async function loadExistingCourse(courseId) {
  try {
    const raw = await fs.readFile(path.join(OUT_DIR, `${courseId}.json`), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function upsertIndexEntry(meta) {
  const indexPath = path.join(OUT_DIR, 'index.json');
  let existing = [];
  try {
    existing = JSON.parse(await fs.readFile(indexPath, 'utf8'));
    if (!Array.isArray(existing)) existing = [];
  } catch {
    existing = [];
  }
  const merged = new Map(existing.map((c) => [c.id, c]));
  merged.set(meta.id, meta);
  await fs.writeFile(indexPath, JSON.stringify(Array.from(merged.values()), null, 2), 'utf8');
}

async function fetchExplorer(fen, ratings, cache, delayMs, stats) {
  const key = `${ratings}|${fen}`;
  if (cache[key]) {
    stats.cacheHits += 1;
    return cache[key];
  }

  const params = new URLSearchParams({
    fen,
    variant: 'standard',
    speeds: 'blitz,rapid,classical',
    ratings,
    topGames: '0',
    recentGames: '0',
  });
  const url = `https://explorer.lichess.ovh/lichess?${params.toString()}`;
  const headers = { Accept: 'application/json' };
  if (LICHESS_TOKEN) {
    headers.Authorization = `Bearer ${LICHESS_TOKEN}`;
  }

  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(attempt === 0 ? delayMs : 1500 * attempt);
    let res;
    try {
      res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      lastError = err;
      continue;
    }

    if (res.status === 401 || res.status === 403) {
      throw new Error(
        'Lichess Explorer API requires LICHESS_TOKEN. Generate a free personal token at https://lichess.org/account/oauth/token and run with LICHESS_TOKEN=...'
      );
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = new Error(`Explorer API HTTP ${res.status}`);
      await sleep(4000 * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      throw new Error(`Explorer API error ${res.status} for FEN ${fen}`);
    }

    const data = await res.json();
    stats.apiCalls += 1;
    cache[key] = {
      white: data.white ?? 0,
      draws: data.draws ?? 0,
      black: data.black ?? 0,
      moves: (data.moves ?? []).map((m) => ({
        uci: m.uci,
        san: m.san,
        white: m.white ?? 0,
        draws: m.draws ?? 0,
        black: m.black ?? 0,
      })),
    };
    return cache[key];
  }

  throw lastError ?? new Error(`Explorer API failed for FEN ${fen}`);
}

function getMoveTotal(move) {
  return (move.white ?? 0) + (move.draws ?? 0) + (move.black ?? 0);
}

function getWinScore(move, side) {
  const total = getMoveTotal(move);
  if (total === 0) return 0;
  const wins = side === 'w' ? move.white : move.black;
  return (wins + 0.5 * move.draws) / total;
}

function choosePlayerMove(data, side) {
  const totalPos = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
  if (totalPos < 20 || !data.moves || data.moves.length === 0) return null;

  const candidates = data.moves
    .map((m) => ({
      ...m,
      total: getMoveTotal(m),
      share: getMoveTotal(m) / Math.max(1, totalPos),
      score: getWinScore(m, side),
    }))
    .filter((m) => m.total >= 25 && m.share >= 0.08)
    .slice(0, 3);

  if (candidates.length === 0) {
    const fallback = data.moves[0];
    return fallback ? { move: fallback, alts: [] } : null;
  }

  candidates.sort((a, b) => b.score * 0.7 + b.share * 0.3 - (a.score * 0.7 + a.share * 0.3));
  const best = candidates[0];
  const alts = candidates
    .slice(1)
    .filter((m) => m.share >= 0.25 && best.score - m.score <= 0.02)
    .map((m) => m.uci);

  return { move: best, alts };
}

function chooseOpponentMoves(data, depthIndex) {
  const totalPos = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
  if (totalPos < 30 || !data.moves || data.moves.length === 0) return [];

  const maxBranches = depthIndex <= 2 ? 4 : depthIndex <= 5 ? 3 : 2;
  const minShare = depthIndex <= 4 ? 0.05 : 0.1;

  return data.moves
    .map((m) => ({
      ...m,
      total: getMoveTotal(m),
      share: getMoveTotal(m) / Math.max(1, totalPos),
    }))
    .filter((m) => m.total >= 25 && m.share >= minShare)
    .slice(0, maxBranches);
}

function groupLinesIntoSections(lines) {
  if (lines.length === 0) return [];
  if (lines.length <= 4) {
    return [
      {
        id: 'main-lines',
        title: 'Main Lines',
        description: 'Most common responses you will face in real games.',
        lines,
      },
    ];
  }

  const mainCount = Math.min(8, Math.max(3, Math.round(lines.length * 0.32)));
  const mainLines = lines.slice(0, mainCount);
  const remaining = lines.slice(mainCount);
  const sideCount =
    remaining.length > 3 ? Math.min(10, Math.max(2, Math.round(lines.length * 0.36))) : remaining.length;
  const sidelines = remaining.slice(0, sideCount);
  const rare = remaining.slice(sideCount);

  const sections = [];
  if (mainLines.length > 0) {
    sections.push({
      id: 'main-lines',
      title: 'Main Lines',
      description: 'Most common responses you will face in real games.',
      lines: mainLines,
    });
  }
  if (sidelines.length > 0) {
    sections.push({
      id: 'sidelines',
      title: 'Popular Sidelines',
      description: 'Secondary systems and practical alternatives.',
      lines: sidelines,
    });
  }
  if (rare.length > 0) {
    sections.push({
      id: 'rare-and-traps',
      title: 'Uncommon & Traps',
      description: 'Less frequent lines and tricky responses to be ready for.',
      lines: rare,
    });
  }
  return sections;
}

async function buildCourse(seed, opts, cache, bookNames, stats) {
  const targetMaxLines = opts.maxLines ?? seed.maxLines ?? 18;
  const rootChess = new Chess();
  const prefixSteps = [];
  let lastMove;

  for (const uci of seed.rootMoves) {
    const turn = rootChess.turn();
    const mv = rootChess.move(parseUci(uci));
    lastMove = { from: mv.from, to: mv.to };
    prefixSteps.push({
      uci,
      san: mv.san,
      fenAfter: rootChess.fen(),
      actor: turn === seed.side ? 'player' : 'opponent',
    });
  }

  const previewFen = rootChess.fen();

  const existingCourse = opts.fresh ? null : await loadExistingCourse(seed.id);
  const existingBySig = new Map();
  if (existingCourse && Array.isArray(existingCourse.sections)) {
    for (const sec of existingCourse.sections) {
      for (const line of sec.lines ?? []) {
        const sig = getLineSignature(line.steps ?? []);
        if (sig && !existingBySig.has(sig)) {
          existingBySig.set(sig, line);
        }
      }
    }
  }

  const frontier = [{ fen: previewFen, steps: prefixSteps, relDepth: 0, freqRatio: 1, pathFens: [normalizeFenKey(previewFen)] }];
  const collected = [];
  const seenLeafFens = new Set();
  const expandedFens = new Set();
  const collectTarget = Math.max(targetMaxLines + 12, Math.ceil(targetMaxLines * 1.8));
  const minLineRelDepth = Math.min(4, opts.depth);

  while (frontier.length > 0 && collected.length < collectTarget) {
    frontier.sort((a, b) => b.freqRatio - a.freqRatio);
    const node = frontier.shift();
    if (!node) break;

    const chess = new Chess(node.fen);
    const fenKey = normalizeFenKey(node.fen);

    const isGameOver = chess.isGameOver();
    const isMaxDepth = node.relDepth >= opts.depth;

    if (isGameOver || isMaxDepth) {
      if (node.steps.length > prefixSteps.length && !seenLeafFens.has(fenKey)) {
        seenLeafFens.add(fenKey);
        collected.push({ steps: node.steps, freqRatio: node.freqRatio });
      }
      continue;
    }

    if (expandedFens.has(fenKey)) {
      continue;
    }

    expandedFens.add(fenKey);
    const turn = chess.turn();

    if (turn === seed.side) {
      const data = await fetchExplorer(node.fen, opts.playerRatings, cache, opts.delayMs, stats);
      const picked = choosePlayerMove(data, seed.side);
      if (!picked) {
        if (node.relDepth >= minLineRelDepth && !seenLeafFens.has(fenKey)) {
          seenLeafFens.add(fenKey);
          collected.push({ steps: node.steps, freqRatio: node.freqRatio });
        }
        continue;
      }

      const normUci = normalizeExplorerUci(chess, picked.move.uci);
      try {
        const mv = chess.move(parseUci(normUci));
        const nextFen = chess.fen();
        const nextFenKey = normalizeFenKey(nextFen);
        if (!node.pathFens.includes(nextFenKey)) {
          const altValidUcis = picked.alts.map((u) => normalizeExplorerUci(new Chess(node.fen), u));
          const nextStep = {
            uci: normUci,
            san: mv.san,
            fenAfter: nextFen,
            actor: 'player',
            ...(altValidUcis.length > 0 ? { altValidUcis } : {}),
          };
          frontier.push({
            fen: nextFen,
            steps: [...node.steps, nextStep],
            relDepth: node.relDepth + 1,
            freqRatio: node.freqRatio,
            pathFens: [...node.pathFens, nextFenKey],
          });
        } else if (node.steps.length > prefixSteps.length && !seenLeafFens.has(nextFenKey)) {
          seenLeafFens.add(nextFenKey);
          collected.push({ steps: [...node.steps, { uci: normUci, san: mv.san, fenAfter: nextFen, actor: 'player' }], freqRatio: node.freqRatio });
        }
      } catch {
      }
      continue;
    }

    const data = await fetchExplorer(node.fen, opts.opponentRatings, cache, opts.delayMs, stats);
    const replies = chooseOpponentMoves(data, node.relDepth);
    if (replies.length === 0) {
      if (node.relDepth >= minLineRelDepth && !seenLeafFens.has(fenKey)) {
        seenLeafFens.add(fenKey);
        collected.push({ steps: node.steps, freqRatio: node.freqRatio });
      }
      continue;
    }

    for (const rep of replies) {
      const branchChess = new Chess(node.fen);
      const normUci = normalizeExplorerUci(branchChess, rep.uci);
      try {
        const mv = branchChess.move(parseUci(normUci));
        const nextFen = branchChess.fen();
        const nextFenKey = normalizeFenKey(nextFen);
        if (!node.pathFens.includes(nextFenKey)) {
          const nextStep = {
            uci: normUci,
            san: mv.san,
            fenAfter: nextFen,
            actor: 'opponent',
          };
          frontier.push({
            fen: nextFen,
            steps: [...node.steps, nextStep],
            relDepth: node.relDepth + 1,
            freqRatio: node.freqRatio * rep.share,
            pathFens: [...node.pathFens, nextFenKey],
          });
        } else if (node.steps.length > prefixSteps.length && !seenLeafFens.has(nextFenKey)) {
          seenLeafFens.add(nextFenKey);
          collected.push({ steps: [...node.steps, { uci: normUci, san: mv.san, fenAfter: nextFen, actor: 'opponent' }], freqRatio: node.freqRatio * rep.share });
        }
      } catch {
      }
    }
  }

  collected.sort((a, b) => b.freqRatio - a.freqRatio);

  const mergedBySig = new Map(existingBySig);
  let addedCount = 0;

  for (const item of collected) {
    if (mergedBySig.size >= targetMaxLines) break;
    const sig = getLineSignature(item.steps);
    if (mergedBySig.has(sig)) continue;

    let matchedName = null;
    for (let i = item.steps.length - 1; i >= prefixSteps.length; i--) {
      const name = bookNames.get(normalizeFenKey(item.steps[i].fenAfter));
      if (name) {
        matchedName = name;
        break;
      }
    }

    const diverging = item.steps
      .slice(prefixSteps.length)
      .filter((s) => s.actor === 'opponent')
      .slice(0, 2)
      .map((s) => s.san)
      .join(' / ');

    const frequencyPct = Math.max(1, Math.round(item.freqRatio * 100));
    const title = matchedName
      ? matchedName
      : diverging
        ? `Line vs ${diverging}`
        : `Line ${mergedBySig.size + 1}`;

    mergedBySig.set(sig, {
      id: `${seed.id}-${hashMoves(sig)}`,
      title,
      frequencyPct,
      rawFreqRatio: item.freqRatio,
      steps: item.steps,
    });
    addedCount += 1;
  }

  const finalLines = Array.from(mergedBySig.values())
    .sort((a, b) => (b.rawFreqRatio ?? (b.frequencyPct ?? 0) / 100) - (a.rawFreqRatio ?? (a.frequencyPct ?? 0) / 100))
    .map(({ rawFreqRatio: _raw, ...rest }) => rest);
  stats.addedLines += addedCount;

  return {
    id: seed.id,
    title: seed.title,
    eco: seed.eco,
    side: seed.side,
    category: seed.category,
    description: seed.description,
    rootMoves: seed.rootMoves,
    previewFen,
    previewLastMove: lastMove,
    linesCount: finalLines.length,
    sections: groupLinesIntoSections(finalLines),
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const seedsRaw = await fs.readFile(SEED_PATH, 'utf8');
  const allSeeds = JSON.parse(seedsRaw);
  const seeds = opts.only ? allSeeds.filter((s) => opts.only.has(s.id)) : allSeeds;

  const bookNames = await loadBookNames();
  const cache = await loadCache();
  await fs.mkdir(OUT_DIR, { recursive: true });

  if (opts.fresh && !opts.only) {
    await fs.writeFile(path.join(OUT_DIR, 'index.json'), '[]', 'utf8');
  }

  let builtCount = 0;

  for (const seed of seeds) {
    const stats = { cacheHits: 0, apiCalls: 0, addedLines: 0 };
    process.stdout.write(`Building ${seed.id}... `);
    try {
      const course = await buildCourse(seed, opts, cache, bookNames, stats);
      await saveCache(cache);
      await fs.writeFile(
        path.join(OUT_DIR, `${course.id}.json`),
        JSON.stringify(course, null, 2),
        'utf8'
      );
      await upsertIndexEntry({
        id: course.id,
        title: course.title,
        eco: course.eco,
        side: course.side,
        category: course.category,
        description: course.description,
        previewFen: course.previewFen,
        previewLastMove: course.previewLastMove,
        linesCount: course.linesCount,
      });
      builtCount += 1;
      process.stdout.write(
        `${course.linesCount} lines (+${stats.addedLines} new, cache ${stats.cacheHits}, api ${stats.apiCalls})\n`
      );
    } catch (err) {
      await saveCache(cache);
      process.stdout.write(`failed (${err.message || err})\n`);
    }
  }

  process.stdout.write(`Done! Updated ${builtCount} opening courses in public/openings-db/\n`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
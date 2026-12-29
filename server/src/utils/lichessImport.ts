import { parseComment, parsePgn, type ChildNode, type Game, type PgnNodeData } from 'chessops/pgn';

export type StudyCategory = 'openings' | 'games' | 'endgames' | 'tactics';
export type StudyMode = 'study' | 'interactive';

export interface ExtractedStudyMeta {
  studyId: string;
  title: string;
  author: string | null;
  description: string;
  tags: string[];
  chaptersCount: number;
  rawPgn: string;
  detectedCategory: StudyCategory;
  detectedMode: StudyMode;
}

let lichessQueue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueLichess<T>(fn: () => Promise<T>): Promise<T> {
  const run = lichessQueue.then(async () => {
    const gap = Date.now() - lastRequestAt;
    if (gap < 1100) {
      await sleep(1100 - gap);
    }
    try {
      return await fn();
    } finally {
      lastRequestAt = Date.now();
    }
  });
  lichessQueue = run.catch(() => undefined);
  return run;
}

export function extractStudyId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/([A-Za-z0-9]{8})(?:\/[A-Za-z0-9]{8})?/i
  );
  if (urlMatch) return urlMatch[1];

  if (/^[A-Za-z0-9]{8}$/.test(trimmed)) return trimmed;
  return null;
}

const FETCH_TIMEOUT_MS = 8000;

interface FetchRetryOptions {
  timeoutMs?: number;
  retryOn429?: boolean;
}

async function fetchWithRetry(
  url: string,
  headers: Record<string, string> = {},
  options: FetchRetryOptions = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const requestHeaders = {
    'User-Agent': 'EvalMate-StudyServer/1.0',
    ...headers,
  };
  const res = await fetch(url, {
    headers: requestHeaders,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status === 429 && options.retryOn429 !== false) {
    const retryAfterSec = parseInt(res.headers.get('Retry-After') ?? '12', 10);
    await sleep((Number.isNaN(retryAfterSec) ? 12 : Math.min(retryAfterSec, 65)) * 1000);
    return fetch(url, {
      headers: requestHeaders,
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  return res;
}

export async function downloadStudyPgnFromLichess(studyId: string): Promise<string> {
  return enqueueLichess(async () => {
    const params = new URLSearchParams({
      clocks: 'false',
      comments: 'true',
      variations: 'true',
      orientation: 'true',
    });

    const url = `https://lichess.org/api/study/${encodeURIComponent(studyId)}.pgn?${params.toString()}`;
    const res = await fetchWithRetry(url);

    if (res.status === 404) {
      throw new Error(`Study "${studyId}" not found or private on Lichess.`);
    }
    if (!res.ok) {
      throw new Error(`Lichess API returned HTTP ${res.status} for "${studyId}".`);
    }

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    if (!text || text.startsWith('<')) {
      throw new Error(`Invalid PGN response from Lichess for "${studyId}".`);
    }
    return text;
  });
}

export async function listUserStudiesFromLichess(
  username: string
): Promise<Array<{ id: string; name: string }>> {
  const cleanUser = username.trim().replace(/^@/, '');
  if (!cleanUser) return [];

  return enqueueLichess(async () => {
    const url = `https://lichess.org/api/study/by/${encodeURIComponent(cleanUser)}`;
    const res = await fetchWithRetry(url, { Accept: 'application/x-ndjson' });

    if (res.status === 404) {
      throw new Error(`User "${cleanUser}" not found on Lichess.`);
    }
    if (!res.ok) {
      throw new Error(`Lichess API returned HTTP ${res.status} for user "${cleanUser}".`);
    }

    const text = await res.text();
    const out: Array<{ id: string; name: string }> = [];
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as { id?: string; name?: string };
        if (parsed.id && parsed.name) {
          out.push({ id: parsed.id, name: parsed.name });
        }
      } catch {
        continue;
      }
    }
    return out;
  });
}

function cleanHeader(v?: string): string | null {
  if (!v) return null;
  const trimmed = v.trim();
  if (!trimmed || trimmed === '?') return null;
  return trimmed;
}

function isPlaceholderPlayer(name: string | null): boolean {
  if (!name) return true;
  return /^(white|black|player|student|you|opponent|unknown|n\/a|stockfish|\?)$/i.test(name);
}

function countFenPieces(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}

function isStandardStartFen(fen: string): boolean {
  return fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR ');
}

function inspectMoveTree(root: Game<PgnNodeData>['moves']): {
  mainlinePlies: number;
  hasMistakeNag: boolean;
} {
  let mainlinePlies = 0;
  let cursor = root.children[0];
  while (cursor) {
    mainlinePlies += 1;
    cursor = cursor.children[0];
  }

  let hasMistakeNag = false;
  const stack: Array<ChildNode<PgnNodeData>> = [...root.children];
  let visited = 0;

  while (stack.length > 0 && visited < 400) {
    const node = stack.pop()!;
    visited += 1;
    if (node.data.nags?.some((n) => n === 2 || n === 4 || n === 6)) {
      hasMistakeNag = true;
      break;
    }
    for (const child of node.children) {
      stack.push(child);
    }
  }

  return { mainlinePlies, hasMistakeNag };
}

function detectStudyClassification(
  games: Array<Game<PgnNodeData>>,
  title: string,
  description: string,
  tags: string[]
): { category: StudyCategory; mode: StudyMode } {
  let namedPlayersCount = 0;
  let decidedResultCount = 0;
  let customFenCount = 0;
  let endgameFenCount = 0;
  let ecoOrOpeningCount = 0;
  let textOnlyCount = 0;
  let mistakeNagChapters = 0;
  let totalMainlinePlies = 0;
  const chapterNames: string[] = [];

  for (const game of games) {
    const chapterName = cleanHeader(game.headers.get('ChapterName'));
    if (chapterName) chapterNames.push(chapterName);

    const white = cleanHeader(game.headers.get('White'));
    const black = cleanHeader(game.headers.get('Black'));
    if (!isPlaceholderPlayer(white) && !isPlaceholderPlayer(black)) {
      namedPlayersCount += 1;
    }

    const result = cleanHeader(game.headers.get('Result'));
    if (result === '1-0' || result === '0-1' || result === '1/2-1/2') {
      decidedResultCount += 1;
    }

    if (cleanHeader(game.headers.get('ECO')) || cleanHeader(game.headers.get('Opening'))) {
      ecoOrOpeningCount += 1;
    }

    const fen = cleanHeader(game.headers.get('FEN'));
    if (fen && !isStandardStartFen(fen)) {
      customFenCount += 1;
      if (countFenPieces(fen) <= 10) {
        endgameFenCount += 1;
      }
    }

    if (game.moves.children.length === 0) {
      textOnlyCount += 1;
      continue;
    }

    const tree = inspectMoveTree(game.moves);
    totalMainlinePlies += tree.mainlinePlies;
    if (tree.hasMistakeNag) {
      mistakeNagChapters += 1;
    }
  }

  const total = games.length;
  const playableCount = Math.max(1, total - textOnlyCount);
  const avgPlies = totalMainlinePlies / playableCount;
  const customFenRatio = customFenCount / playableCount;
  const endgameFenRatio = endgameFenCount / playableCount;
  const namedPlayersRatio = namedPlayersCount / total;
  const decidedResultRatio = decidedResultCount / total;

  const text = `${title} ${description} ${chapterNames.join(' ')} ${tags.join(' ')}`.toLowerCase();

  const tacticKw =
    /\b(tactic|tactics|puzzle|puzzles|mate|checkmate|mate in \d|combination|combinations|sacrifice|sacrifices|fork|forks|pin|pins|skewer|deflection|attraction|zugzwang|trap|traps|blunder|blunders|smothered|back rank)\b/i;
  const endgameKw =
    /\b(endgame|endgames|ending|endings|lucena|philidor|opposition|triangulation|rook pawn|king and pawn|pawn ending|queen endgame|minor piece)\b/i;
  const gameKw =
    /\b(vs\.?|match|tournament|championship|candidates|olympiad|world cup|master games|annotated games|game review|round \d|grand prix|tata steel)\b/i;
  const openingKw =
    /\b(opening|openings|gambit|defense|defence|variation|variations|repertoire|system|attack|sicilian|french|caro-kann|italian|ruy lopez|london|king's indian|queen's gambit|catalan|english|scandinavian|pirc|alekhine|dutch|benoni|grunfeld|petrov|scotch|vienna|nimzo|slav)\b/i;

  const isFullGameStudy =
    (namedPlayersRatio >= 0.4 && (decidedResultRatio >= 0.3 || avgPlies >= 28)) ||
    (gameKw.test(text) && avgPlies >= 20);

  let category: StudyCategory;
  if (endgameKw.test(title)) {
    category = 'endgames';
  } else if (isFullGameStudy) {
    category = 'games';
  } else if (tacticKw.test(title) && !openingKw.test(title)) {
    category = 'tactics';
  } else if (openingKw.test(title)) {
    category = 'openings';
  } else if (endgameKw.test(text) || (customFenRatio >= 0.5 && endgameFenRatio >= 0.45)) {
    category = 'endgames';
  } else if (ecoOrOpeningCount > 0 || openingKw.test(text)) {
    category = 'openings';
  } else if (tacticKw.test(text) || (customFenRatio >= 0.6 && avgPlies <= 14 && namedPlayersRatio < 0.3)) {
    category = 'tactics';
  } else if (customFenRatio >= 0.5) {
    category = endgameFenRatio >= 0.3 ? 'endgames' : 'tactics';
  } else {
    category = 'openings';
  }

  const interactiveKw =
    /\b(interactive|quiz|test|drill|practice|exercise|exercises|find the|your move|guess|solve|puzzle|puzzles|mate in \d|repertoire|trainer|trap|traps)\b/i;
  const studyKw =
    /\b(overview|guide|annotated|game review|lecture|analysis|explained|introduction|pros and cons|master games|classics)\b/i;

  let mode: StudyMode;
  if (textOnlyCount === total) {
    mode = 'study';
  } else if (category === 'tactics') {
    mode = 'interactive';
  } else if (category === 'games') {
    mode = 'study';
  } else if (interactiveKw.test(text) && !studyKw.test(text)) {
    mode = 'interactive';
  } else if (category === 'endgames') {
    mode = customFenRatio >= 0.5 && avgPlies <= 24 ? 'interactive' : 'study';
  } else {
    mode = mistakeNagChapters > 0 && avgPlies <= 22 && !studyKw.test(text) ? 'interactive' : 'study';
  }

  return { category, mode };
}

export interface LichessChapterListItem {
  id: string;
  name: string;
}

function extractPageInitData(html: string): Record<string, any> | null {
  const match = html.match(
    /<script[^>]*id=["']page-init-data["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as Record<string, any>;
  } catch {
    return null;
  }
}

function detectModeFromChapterJson(chapterObj: any): StudyMode {
  if (!chapterObj || typeof chapterObj !== 'object') return 'study';
  if (Boolean(chapterObj.gamebook)) {
    return 'interactive';
  }
  return 'study';
}

async function requestStudyChapterPageInfo(
  studyId: string,
  chapterId?: string,
  fetchOptions: FetchRetryOptions = {}
): Promise<{
  chapters: LichessChapterListItem[];
  activeChapterId: string | null;
  activeMode: StudyMode;
}> {
  const path = chapterId
    ? `https://lichess.org/study/${encodeURIComponent(studyId)}/${encodeURIComponent(chapterId)}`
    : `https://lichess.org/study/${encodeURIComponent(studyId)}`;

  const res = await fetchWithRetry(
    path,
    {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (compatible; EvalMate-StudySync/1.0)',
    },
    fetchOptions
  );

  if (!res.ok) {
    throw new Error(`Lichess page HTTP ${res.status} for ${studyId}/${chapterId ?? ''}`);
  }

  const html = await res.text();
  if (html.includes('Just a moment...') || html.includes('cf-browser-verification')) {
    throw new Error('CLOUDFLARE_CHALLENGE');
  }

  const init = extractPageInitData(html);
  if (!init) {
    throw new Error(`Could not find page-init-data for ${studyId}/${chapterId ?? ''}`);
  }

  const studyObj = init?.data?.study ?? init?.data?.analysis?.study ?? init?.study;
  const rawChapters: any[] = Array.isArray(studyObj?.chapters) ? studyObj.chapters : [];
  const chapters: LichessChapterListItem[] = rawChapters
    .filter((c) => typeof c?.id === 'string')
    .map((c) => ({ id: c.id, name: String(c.name ?? '') }));

  const activeChapter = studyObj?.chapter ?? null;
  const activeChapterId =
    typeof activeChapter?.id === 'string' ? activeChapter.id : (chapterId ?? chapters[0]?.id ?? null);

  return {
    chapters,
    activeChapterId,
    activeMode: detectModeFromChapterJson(activeChapter),
  };
}

export async function fetchStudyChapterPageInfo(
  studyId: string,
  chapterId?: string
): Promise<{
  chapters: LichessChapterListItem[];
  activeChapterId: string | null;
  activeMode: StudyMode;
}> {
  return enqueueLichess(() => requestStudyChapterPageInfo(studyId, chapterId));
}

const CHAPTER_PAGE_CONCURRENCY = 4;
const CHAPTER_MODES_BUDGET_MS = 6000;
const CHAPTER_PAGE_TIMEOUT_MS = 4500;

export async function fetchAllChapterModesFromLichess(
  studyId: string,
  rawPgn: string
): Promise<{
  chapterModes: Record<string, StudyMode>;
  overallDefaultMode: StudyMode;
}> {
  const deadline = Date.now() + CHAPTER_MODES_BUDGET_MS;
  const first = await requestStudyChapterPageInfo(studyId, undefined, {
    timeoutMs: CHAPTER_PAGE_TIMEOUT_MS,
    retryOn429: false,
  });
  const chapterModes: Record<string, StudyMode> = {};

  if (first.activeChapterId) {
    chapterModes[first.activeChapterId] = first.activeMode;
  }

  const orderedIds = first.chapters.map((c) => c.id);
  if (orderedIds[0]) {
    chapterModes['0'] = chapterModes[orderedIds[0]] ?? first.activeMode;
  }

  const parsedGames = parsePgn(rawPgn);
  const pending: Array<{ chapterId: string; index: number }> = [];

  for (let i = 0; i < orderedIds.length; i++) {
    const chId = orderedIds[i];
    if (chapterModes[chId]) continue;

    const game = parsedGames[i];
    if (game && game.moves.children.length === 0) {
      chapterModes[chId] = 'study';
      chapterModes[String(i)] = 'study';
      continue;
    }

    pending.push({ chapterId: chId, index: i });
  }

  if (pending.length > 0) {
    let nextIndex = 0;
    const worker = async () => {
      while (nextIndex < pending.length) {
        const current = pending[nextIndex++];
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 500) return;
        try {
          const pageInfo = await requestStudyChapterPageInfo(studyId, current.chapterId, {
            timeoutMs: Math.min(CHAPTER_PAGE_TIMEOUT_MS, remainingMs),
            retryOn429: false,
          });
          chapterModes[current.chapterId] = pageInfo.activeMode;
          chapterModes[String(current.index)] = pageInfo.activeMode;
        } catch {
          // Timed-out or blocked chapter pages fall back to the active chapter mode below.
        }
      }
    };
    const concurrency = Math.min(CHAPTER_PAGE_CONCURRENCY, pending.length);
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  for (let i = 0; i < orderedIds.length; i++) {
    const chId = orderedIds[i];
    if (!chapterModes[chId]) {
      chapterModes[chId] = first.activeMode;
    }
    if (chapterModes[String(i)] === undefined) {
      chapterModes[String(i)] = chapterModes[chId];
    }
  }

  let playable = 0;
  let interactiveCount = 0;
  for (let i = 0; i < Math.max(orderedIds.length, parsedGames.length); i++) {
    const game = parsedGames[i];
    if (game && game.moves.children.length === 0) continue;
    playable += 1;
    const chId = orderedIds[i];
    const mode = (chId ? chapterModes[chId] : undefined) ?? chapterModes[String(i)];
    if (mode === 'interactive') interactiveCount += 1;
  }

  const overallDefaultMode: StudyMode =
    playable > 0 && interactiveCount / playable >= 0.4 ? 'interactive' : 'study';

  return { chapterModes, overallDefaultMode };
}

export function extractStudyMeta(studyId: string, rawPgn: string): ExtractedStudyMeta {
  const games = parsePgn(rawPgn);
  if (games.length === 0) {
    throw new Error(`Study "${studyId}" contains no PGN chapters.`);
  }

  let title: string | null = null;
  let author: string | null = null;
  let description = '';
  const tagSet = new Set<string>();

  for (const game of games) {
    if (!title) {
      title = cleanHeader(game.headers.get('StudyName'));
    }
    if (!author) {
      const rawAnnotator = cleanHeader(game.headers.get('Annotator'));
      if (rawAnnotator) {
        author = rawAnnotator.replace(/^https?:\/\/lichess\.org\/@\//, '@');
      }
    }

    const eco = cleanHeader(game.headers.get('ECO'));
    if (eco) tagSet.add(eco);

    const opening = cleanHeader(game.headers.get('Opening'));
    if (opening && tagSet.size < 5) {
      tagSet.add(opening.split(':')[0].trim());
    }

    if (!description && game.comments && game.comments.length > 0) {
      const cleanComment = game.comments
        .map((c) =>
          parseComment(c)
            .text.replace(/\[%[a-zA-Z0-9_]+(?:\s+(?:"(?:\\.|[^"])*"|[^\]"])*)?\]/g, '')
            .trim()
        )
        .filter(Boolean)
        .join(' ')
        .replace(/[#*`]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (cleanComment) {
        description =
          cleanComment.length > 180 ? `${cleanComment.slice(0, 177).trimEnd()}...` : cleanComment;
      }
    }
  }

  if (!title) {
    title = cleanHeader(games[0].headers.get('Event')) ?? `Lichess Study ${studyId}`;
  }
  if (!description) {
    description = `${games.length} ${games.length === 1 ? 'chapter' : 'chapters'} imported from Lichess.`;
  }

  tagSet.add(`${games.length} Chapters`);
  const tags = Array.from(tagSet).slice(0, 6);
  const detected = detectStudyClassification(games, title, description, tags);

  return {
    studyId,
    title,
    author,
    description,
    tags,
    chaptersCount: games.length,
    rawPgn,
    detectedCategory: detected.category,
    detectedMode: detected.mode,
  };
}

export function studyHasPlayableChapter(rawPgn: string): boolean {
  return parsePgn(rawPgn).some((game) => game.moves.children.length > 0);
}

const IGNORED_STUDY_IDS = new Set(['settings', 'tutorial', 'discover', 'all']);

export async function scrapeLichessCatalogPage(
  sort: 'popular' | 'hot' | 'newest',
  page: number
): Promise<{ ids: string[]; blockedByCloudflare: boolean }> {
  return enqueueLichess(async () => {
    const url = `https://lichess.org/study/all/${sort}?page=${page}`;
    const res = await fetchWithRetry(url, {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (compatible; EvalMate-Bot/1.0)',
    });

    const html = await res.text();
    if (
      res.status === 403 ||
      html.includes('Just a moment...') ||
      html.includes('cf-browser-verification')
    ) {
      return { ids: [], blockedByCloudflare: true };
    }

    if (!res.ok) {
      throw new Error(`Lichess catalog HTTP ${res.status}`);
    }

    const ids: string[] = [];
    const seen = new Set<string>();
    const re = /href="\/study\/([A-Za-z0-9]{8})"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const id = m[1];
      if (!IGNORED_STUDY_IDS.has(id.toLowerCase()) && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }

    return { ids, blockedByCloudflare: false };
  });
}
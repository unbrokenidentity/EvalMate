import {
  isMate,
  isPawns,
  parseComment,
  parsePgn,
  startingPosition,
  type ChildNode,
  type Game,
  type PgnNodeData,
} from 'chessops/pgn';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { makeSquare, makeUci } from 'chessops/util';
import type { BoardShape, EvalInfo } from '../types/chess';
import type { ParsedStudio, StudioChapter, StudyNode } from '../types/studio';
import type { StudioDefaultMode } from '../types/studio';
import { tr } from '../i18n/locales';

interface CommentExtracted {
  text: string;
  shapes: BoardShape[];
  evalInfo: EvalInfo | null;
}

const rawChapterGameMap = new WeakMap<StudioChapter, Game<PgnNodeData>>();
const hydratedChapters = new WeakSet<StudioChapter>();

function cleanCommentText(text: string): string {
  return text
    .replace(/\[%[a-zA-Z0-9_]+(?:\s+(?:"(?:\\.|[^"])*"|[^\]"])*)?\]/g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/\s{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractComments(rawList?: string[]): CommentExtracted {
  if (!rawList || rawList.length === 0) {
    return { text: '', shapes: [], evalInfo: null };
  }

  const textParts: string[] = [];
  const shapes: BoardShape[] = [];
  let evalInfo: EvalInfo | null = null;

  for (const raw of rawList) {
    const parsed = parseComment(raw);
    const cleaned = cleanCommentText(parsed.text);
    if (cleaned) {
      textParts.push(cleaned);
    }

    for (const shape of parsed.shapes) {
      const orig = makeSquare(shape.from);
      const dest = shape.to !== shape.from ? makeSquare(shape.to) : undefined;
      shapes.push({
        orig,
        dest,
        brush: shape.color,
      });
    }

    if (parsed.evaluation) {
      if (isMate(parsed.evaluation)) {
        evalInfo = { type: 'mate', value: parsed.evaluation.mate };
      } else if (isPawns(parsed.evaluation)) {
        evalInfo = { type: 'cp', value: Math.round(parsed.evaluation.pawns * 100) };
      }
    }
  }

  return {
    text: textParts.join('\n\n'),
    shapes,
    evalInfo,
  };
}

function cleanHeader(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '?') return null;
  return trimmed;
}

function extractChapterId(headers: Map<string, string>, fallbackIndex: number): string {
  const url = headers.get('ChapterURL') ?? headers.get('Site') ?? '';
  const match = url.match(/lichess\.org\/study\/[A-Za-z0-9]{8}\/([A-Za-z0-9]{8})/);
  if (match) return match[1];
  return `ch-${fallbackIndex + 1}`;
}

export function formatNagSymbol(nag: number): string | null {
  switch (nag) {
    case 1:
      return '!';
    case 2:
      return '?';
    case 3:
      return '!!';
    case 4:
      return '??';
    case 5:
      return '!?';
    case 6:
      return '?!';
    default:
      return null;
  }
}

const PUZZLE_CHAPTER_KW =
  /\b(puzzle|puzzles|tactic|tactics|mate|checkmate|mate in \d|quiz|test|exercise|exercises|find the|your move|solve|drill|trap|traps|challenge)\b/i;

const GAME_CHAPTER_KW = /\b(vs\.?|match|round \d|game \d|annotated)\b/i;

function getMainlinePlyCount(game: Game<PgnNodeData>): number {
  let count = 0;
  let cursor = game.moves.children[0];
  while (cursor) {
    count += 1;
    cursor = cursor.children[0];
  }
  return count;
}

function isPuzzleLikeChapter(
  game: Game<PgnNodeData>,
  chapterName: string,
  startFen: string,
  studyCategory?: string
): boolean {
  if (game.moves.children.length === 0) return false;
  if (studyCategory === 'tactics') return true;
  if (PUZZLE_CHAPTER_KW.test(chapterName)) return true;
  if (studyCategory === 'games') return false;

  const isStandardStart = startFen.startsWith(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR '
  );
  const plies = getMainlinePlyCount(game);
  const whiteName = cleanHeader(game.headers.get('White'));
  const blackName = cleanHeader(game.headers.get('Black'));
  const hasNamedPlayers =
    Boolean(whiteName) &&
    Boolean(blackName) &&
    !/^(white|black|player|student|you|opponent|unknown|stockfish|\?)$/i.test(whiteName ?? '');

  return !isStandardStart && !hasNamedPlayers && !GAME_CHAPTER_KW.test(chapterName) && plies >= 1 && plies <= 18;
}

export function isMistakeNag(nags: number[]): boolean {
  return nags.some((n) => n === 2 || n === 4 || n === 6);
}

export function hydrateStudioChapter(chapter: StudioChapter): StudioChapter {
  if (hydratedChapters.has(chapter)) return chapter;
  const game = rawChapterGameMap.get(chapter);
  if (!game) {
    hydratedChapters.add(chapter);
    return chapter;
  }

  let startPos;
  try {
    startPos = startingPosition(game.headers).unwrap();
  } catch {
    hydratedChapters.add(chapter);
    return chapter;
  }

  const buildChildren = (
    pgnChildren: ChildNode<PgnNodeData>[],
    parentPos: typeof startPos,
    parentNode: StudyNode
  ) => {
    for (let childIdx = 0; childIdx < pgnChildren.length; childIdx++) {
      const pgnChild = pgnChildren[childIdx];
      const move = parseSan(parentPos, pgnChild.data.san);
      if (!move) continue;

      const nextPos = parentPos.clone();
      nextPos.play(move);

      const uci = makeUci(move);
      const from = isNormal(move) ? makeSquare(move.from) : null;
      const to = isNormal(move) ? makeSquare(move.to) : null;

      const afterComment = extractComments(pgnChild.data.comments);
      const beforeComment = extractComments(pgnChild.data.startingComments);

      const childNode: StudyNode = {
        id: `${parentNode.id}.${childIdx}`,
        ply: parentNode.ply + 1,
        san: pgnChild.data.san,
        uci,
        from,
        to,
        fen: makeFen(nextPos.toSetup()),
        comment: afterComment.text,
        startingComment: beforeComment.text,
        shapes: afterComment.shapes,
        startingShapes: beforeComment.shapes,
        nags: pgnChild.data.nags ?? [],
        evalInfo: afterComment.evalInfo ?? beforeComment.evalInfo,
        children: [],
      };

      chapter.nodeMap[childNode.id] = childNode;
      parentNode.children.push(childNode);

      if (pgnChild.children.length > 0) {
        buildChildren(pgnChild.children, nextPos, childNode);
      }
    }
  };

  chapter.root.children = [];
  chapter.nodeMap = { [chapter.root.id]: chapter.root };
  buildChildren(game.moves.children, startPos, chapter.root);
  hydratedChapters.add(chapter);
  return chapter;
}

export function parseStudyPgn(
  studyId: string,
  rawPgn: string,
  fetchedAt = Date.now(),
  initialChapterIndex = 0,
  chapterModes?: Record<string, StudioDefaultMode>,
  fallbackDefaultMode?: StudioDefaultMode,
  studyCategory?: string
): ParsedStudio {
  const normalizedPgn = rawPgn.replace(/^\uFEFF/, '').trim();
  const games = parsePgn(normalizedPgn);
  const chapters: StudioChapter[] = [];

  for (let i = 0; i < games.length; i++) {
    const game = games[i];
    const headers = game.headers;

    let startPos;
    try {
      startPos = startingPosition(headers).unwrap();
    } catch {
      continue;
    }

    const startFen = makeFen(startPos.toSetup());
    const rootComment = extractComments(game.comments);
    const rootNode: StudyNode = {
      id: '0',
      ply: 0,
      san: null,
      uci: null,
      from: null,
      to: null,
      fen: startFen,
      comment: rootComment.text,
      startingComment: '',
      shapes: rootComment.shapes,
      startingShapes: [],
      nags: [],
      evalInfo: rootComment.evalInfo,
      children: [],
    };

    const orientationHeader = cleanHeader(headers.get('Orientation'))?.toLowerCase();
    const orientation: 'white' | 'black' =
      orientationHeader === 'black'
        ? 'black'
        : orientationHeader === 'white'
          ? 'white'
          : startPos.turn === 'black'
            ? 'black'
            : 'white';

    const chapterName =
      cleanHeader(headers.get('ChapterName')) ??
      cleanHeader(headers.get('Event')) ??
      tr('Chapter {n}', { n: i + 1 });

    const annotatorRaw = cleanHeader(headers.get('Annotator'));
    const annotator = annotatorRaw
      ? annotatorRaw.replace(/^https?:\/\/lichess\.org\/@\//, '@')
      : null;

    const chapterId = extractChapterId(headers, i);
    const rawChapterMode = chapterModes?.[chapterId] ?? chapterModes?.[String(i)];
    const chapterDefaultMode: StudioDefaultMode | undefined =
      rawChapterMode === 'interactive'
        ? 'interactive'
        : isPuzzleLikeChapter(game, chapterName, startFen, studyCategory)
          ? 'interactive'
          : (rawChapterMode ?? fallbackDefaultMode);

    const chapter: StudioChapter = {
      id: chapterId,
      index: i,
      name: chapterName,
      studyName: cleanHeader(headers.get('StudyName')),
      annotator,
      white: cleanHeader(headers.get('White')),
      black: cleanHeader(headers.get('Black')),
      whiteElo: cleanHeader(headers.get('WhiteElo')),
      blackElo: cleanHeader(headers.get('BlackElo')),
      result: cleanHeader(headers.get('Result')),
      eco: cleanHeader(headers.get('ECO')),
      opening: cleanHeader(headers.get('Opening')),
      date: cleanHeader(headers.get('Date')),
      orientation,
      startFen,
      isTextOnly: game.moves.children.length === 0,
      root: rootNode,
      nodeMap: { [rootNode.id]: rootNode },
      defaultMode: chapterDefaultMode,
    };

    rawChapterGameMap.set(chapter, game);
    chapters.push(chapter);
  }

  if (chapters[initialChapterIndex]) {
    hydrateStudioChapter(chapters[initialChapterIndex]);
  } else if (chapters[0]) {
    hydrateStudioChapter(chapters[0]);
  }

  const firstStudyName = chapters.find((c) => c.studyName)?.studyName ?? null;
  const firstAuthor = chapters.find((c) => c.annotator)?.annotator ?? null;

  return {
    id: studyId,
    title: firstStudyName ?? tr('Lichess Study {id}', { id: studyId }),
    author: firstAuthor,
    chapters,
    rawPgn: normalizedPgn,
    fetchedAt,
    chapterModes,
  };
}
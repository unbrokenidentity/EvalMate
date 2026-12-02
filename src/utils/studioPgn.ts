import {
  isMate,
  isPawns,
  parseComment,
  parsePgn,
  startingPosition,
  type ChildNode,
  type PgnNodeData,
} from 'chessops/pgn';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { makeSquare, makeUci } from 'chessops/util';
import type { BoardShape, EvalInfo } from '../types/chess';
import type { ParsedStudio, StudioChapter, StudyNode } from '../types/studio';

interface CommentExtracted {
  text: string;
  shapes: BoardShape[];
  evalInfo: EvalInfo | null;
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
    const cleaned = parsed.text.trim();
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

export function isMistakeNag(nags: number[]): boolean {
  return nags.some((n) => n === 2 || n === 4 || n === 6);
}

export function parseStudyPgn(studyId: string, rawPgn: string, fetchedAt = Date.now()): ParsedStudio {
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
    const nodeMap: Record<string, StudyNode> = {};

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
      nags: [],
      evalInfo: rootComment.evalInfo,
      children: [],
    };
    nodeMap[rootNode.id] = rootNode;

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
        const mergedShapes = [...beforeComment.shapes, ...afterComment.shapes];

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
          shapes: mergedShapes,
          nags: pgnChild.data.nags ?? [],
          evalInfo: afterComment.evalInfo ?? beforeComment.evalInfo,
          children: [],
        };

        nodeMap[childNode.id] = childNode;
        parentNode.children.push(childNode);

        if (pgnChild.children.length > 0) {
          buildChildren(pgnChild.children, nextPos, childNode);
        }
      }
    };

    buildChildren(game.moves.children, startPos, rootNode);

    const orientationHeader = cleanHeader(headers.get('Orientation'))?.toLowerCase();
    const orientation: 'white' | 'black' = orientationHeader === 'black' ? 'black' : 'white';

    const chapterName =
      cleanHeader(headers.get('ChapterName')) ??
      cleanHeader(headers.get('Event')) ??
      `Chapter ${i + 1}`;

    const annotatorRaw = cleanHeader(headers.get('Annotator'));
    const annotator = annotatorRaw
      ? annotatorRaw.replace(/^https?:\/\/lichess\.org\/@\//, '@')
      : null;

    chapters.push({
      id: extractChapterId(headers, i),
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
      isTextOnly: rootNode.children.length === 0,
      root: rootNode,
      nodeMap,
    });
  }

  const firstStudyName = chapters.find((c) => c.studyName)?.studyName ?? null;
  const firstAuthor = chapters.find((c) => c.annotator)?.annotator ?? null;

  return {
    id: studyId,
    title: firstStudyName ?? `Lichess Study ${studyId}`,
    author: firstAuthor,
    chapters,
    rawPgn: normalizedPgn,
    fetchedAt,
  };
}
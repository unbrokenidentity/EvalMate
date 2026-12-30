import { castlingSide } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parsePgn as parseChessopsPgn, startingPosition } from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { kingCastlesTo, makeSquare } from 'chessops/util';
import { VariantChess, STANDARD_START_FEN } from './chess960';
import type { EvalInfo, PositionSnapshot } from '../types/chess';
import type { GameVariant } from '../types/gameVariants';
import { tr } from '../i18n/locales';

export interface PgnOptions {
  includeTime: boolean;
  includeEval: boolean;
}

export interface PgnMeta {
  whiteName: string;
  blackName: string;
  whiteElo?: string;
  blackElo?: string;
  date: Date;
  resignedSide?: 'w' | 'b' | null;
  flaggedSide?: 'w' | 'b' | null;
  variant?: GameVariant;
}

export interface ParsedPgn {
  ok: boolean;
  error?: string;
  headers: Record<string, string>;
  movesSan: string[];
  snapshots: PositionSnapshot[];
  startFen: string;
  result: string;
  whiteName: string;
  blackName: string;
  whiteElo?: string;
  blackElo?: string;
  event?: string;
  date?: string;
}

function formatClock(ms: number): string {
  const totalTenths = Math.max(0, Math.round(ms / 100));
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const base = `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return tenths > 0 ? `${base}.${tenths}` : base;
}

function formatEval(info: EvalInfo): string {
  if (info.type === 'mate') return `#${info.value}`;
  return (info.value / 100).toFixed(2);
}

function getResult(
  snapshots: PositionSnapshot[],
  resignedSide?: 'w' | 'b' | null,
  flaggedSide?: 'w' | 'b' | null
): string {
  if (flaggedSide === 'w') return '0-1';
  if (flaggedSide === 'b') return '1-0';
  if (resignedSide === 'w') return '0-1';
  if (resignedSide === 'b') return '1-0';
  const chess = new VariantChess(snapshots[0]?.fen ?? STANDARD_START_FEN);
  for (let i = 1; i < snapshots.length; i++) {
    const snap = snapshots[i];
    if (!snap.from || !snap.to) continue;
    try {
      chess.move({
        from: snap.from,
        to: snap.to,
        promotion: snap.san?.includes('=') ? (snap.san.split('=')[1]?.[0]?.toLowerCase() as 'q' | 'r' | 'b' | 'n' | undefined) : undefined,
      });
    } catch {
      break;
    }
  }
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  if (chess.isDraw() || chess.isStalemate()) return '1/2-1/2';
  return '*';
}

function parseElo(label?: string): string | null {
  if (!label) return null;
  const value = parseInt(label, 10);
  return Number.isNaN(value) ? null : String(value);
}

export function buildPgn(
  snapshots: PositionSnapshot[],
  evalTimeline: EvalInfo[] | null,
  options: PgnOptions,
  meta: PgnMeta
): string {
  const result = getResult(snapshots, meta.resignedSide, meta.flaggedSide);
  const year = meta.date.getFullYear();
  const month = String(meta.date.getMonth() + 1).padStart(2, '0');
  const day = String(meta.date.getDate()).padStart(2, '0');

  const headers: Array<[string, string]> = [
    ['Event', 'EvalMate game'],
    ['Site', 'EvalMate'],
    ['Date', `${year}.${month}.${day}`],
    ['Round', '-'],
    ['White', meta.whiteName],
    ['Black', meta.blackName],
    ['Result', result],
  ];

  const whiteElo = parseElo(meta.whiteElo);
  const blackElo = parseElo(meta.blackElo);
  if (whiteElo) headers.push(['WhiteElo', whiteElo]);
  if (blackElo) headers.push(['BlackElo', blackElo]);

  const startFen = snapshots[0]?.fen ?? STANDARD_START_FEN;
  if (meta.variant === 'chess960') {
    headers.push(['Variant', 'Chess960']);
    headers.push(['SetUp', '1']);
    headers.push(['FEN', startFen]);
  } else if (startFen !== STANDARD_START_FEN) {
    // Custom position in standard chess: keep it standard, just record the start.
    headers.push(['SetUp', '1']);
    headers.push(['FEN', startFen]);
  }

  const tokens: string[] = [];
  let previousHadComment = false;

  for (let i = 1; i < snapshots.length; i++) {
    const snap = snapshots[i];
    if (!snap.san) continue;

    const isWhite = i % 2 === 1;
    const moveNumber = Math.ceil(i / 2);

    if (isWhite) {
      tokens.push(`${moveNumber}.`);
    } else if (previousHadComment) {
      tokens.push(`${moveNumber}...`);
    }

    tokens.push(snap.san);

    const parts: string[] = [];
    if (options.includeEval && evalTimeline && evalTimeline[i]) {
      parts.push(`[%eval ${formatEval(evalTimeline[i])}]`);
    }
    if (options.includeTime && typeof snap.timeMs === 'number') {
      parts.push(`[%emt ${formatClock(snap.timeMs)}]`);
    }

    if (parts.length > 0) {
      tokens.push(`{ ${parts.join(' ')} }`);
      previousHadComment = true;
    } else {
      previousHadComment = false;
    }
  }

  tokens.push(result);

  const lines: string[] = [];
  let line = '';
  for (const token of tokens) {
    if (line && line.length + token.length + 1 > 80) {
      lines.push(line);
      line = token;
    } else {
      line = line ? `${line} ${token}` : token;
    }
  }
  if (line) lines.push(line);

  const headerText = headers.map(([key, value]) => `[${key} "${value}"]`).join('\n');
  return `${headerText}\n\n${lines.join('\n')}\n`;
}

function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const re = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^\\"]|\\.)*)"\]/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    headers[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return headers;
}

export function parsePgn(input: string): ParsedPgn {
  const trimmed = input.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: tr('Paste a PGN to import.'),
      headers: {},
      movesSan: [],
      snapshots: [],
      startFen: STANDARD_START_FEN,
      result: '*',
      whiteName: 'White',
      blackName: 'Black',
    };
  }

  const headers = parseHeaders(trimmed);
  const whiteName = headers.White && headers.White !== '?' ? headers.White : 'White';
  const blackName = headers.Black && headers.Black !== '?' ? headers.Black : 'Black';
  const whiteElo =
    headers.WhiteElo && headers.WhiteElo !== '?' && parseInt(headers.WhiteElo, 10) > 0
      ? headers.WhiteElo
      : undefined;
  const blackElo =
    headers.BlackElo && headers.BlackElo !== '?' && parseInt(headers.BlackElo, 10) > 0
      ? headers.BlackElo
      : undefined;

  let game;
  try {
    game = parseChessopsPgn(trimmed)[0];
  } catch {
    game = undefined;
  }
  if (!game) {
    return {
      ok: false,
      error: tr('Could not parse PGN. Check the notation and try again.'),
      headers,
      movesSan: [],
      snapshots: [],
      startFen: STANDARD_START_FEN,
      result: headers.Result ?? '*',
      whiteName,
      blackName,
      whiteElo,
      blackElo,
      event: headers.Event,
      date: headers.Date,
    };
  }

  let pos;
  try {
    pos = startingPosition(game.headers).unwrap();
  } catch {
    return {
      ok: false,
      error: tr('Could not parse PGN. Check the notation and try again.'),
      headers,
      movesSan: [],
      snapshots: [],
      startFen: STANDARD_START_FEN,
      result: headers.Result ?? '*',
      whiteName,
      blackName,
      whiteElo,
      blackElo,
      event: headers.Event,
      date: headers.Date,
    };
  }

  const startFen = makeFen(pos.toSetup());
  const moveNodes = Array.from(game.moves.mainline());
  if (moveNodes.length === 0) {
    return {
      ok: false,
      error: tr('No moves found in PGN.'),
      headers,
      movesSan: [],
      snapshots: [],
      startFen,
      result: headers.Result ?? '*',
      whiteName,
      blackName,
      whiteElo,
      blackElo,
      event: headers.Event,
      date: headers.Date,
    };
  }

  const snapshots: PositionSnapshot[] = [{ fen: startFen, san: null, from: null, to: null }];
  const movesSan: string[] = [];

  for (const node of moveNodes) {
    try {
      const move = parseSan(pos, node.san);
      if (!move || !isNormal(move)) throw new Error(tr('Illegal move'));
      const mover = pos.turn;
      const castle = castlingSide(pos, move);
      const from = makeSquare(move.from);
      const to = makeSquare(castle ? kingCastlesTo(mover, castle) : move.to);
      const san = makeSanAndPlay(pos, move);
      movesSan.push(san);
      snapshots.push({ fen: makeFen(pos.toSetup()), san, from, to });
    } catch {
      return {
        ok: false,
        error: tr('PGN contains an illegal move sequence.'),
        headers,
        movesSan,
        snapshots,
        startFen,
        result: headers.Result ?? '*',
        whiteName,
        blackName,
        whiteElo,
        blackElo,
        event: headers.Event,
        date: headers.Date,
      };
    }
  }

  return {
    ok: true,
    headers,
    movesSan,
    snapshots,
    startFen,
    result: headers.Result ?? '*',
    whiteName,
    blackName,
    whiteElo,
    blackElo,
    event: headers.Event && headers.Event !== '?' ? headers.Event : undefined,
    date: headers.Date,
  };
}

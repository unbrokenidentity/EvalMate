import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Chess, type Square } from 'chess.js';
import { useI18n, type AppLanguage } from '../i18n/locales';
import type { BoardShape } from '../types/chess';
import { formatSan } from '../utils/notation';

interface ChessCommentTextProps {
  text: string;
  fen: string;
  onHighlight?: (shapes: BoardShape[]) => void;
  onClearHighlight?: () => void;
  onPlayVariant?: (moves: string[], baseFen: string) => void;
  figurineNotation?: boolean;
  turnColor?: 'w' | 'b';
  className?: string;
  instanceId?: string;
}

interface ParsedToken {
  type: 'text' | 'move' | 'sequence' | 'chain';
  content: string;
  prefix?: string;
  annotation?: string;
  moves?: string[];
  san?: string;
  uci?: string;
  destSquare?: string;
  squares?: string[];
  moveColor?: 'w' | 'b';
  isLegal?: boolean;
  isSquareOnly?: boolean;
}

interface ActiveSelection {
  fen: string;
  text: string;
  tokenId: string | null;
  sequenceId: string | null;
}

const SAN_CORE =
  '(?:O-O-O|O-O|(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])(?:=[QRBN])?[+#]?)';
const MOVE_WITH_PREFIX = `(?:(?:\\d+\\.{1,3}|\\.{3})\\s*)?${SAN_CORE}[!?]{0,2}`;
const SEQUENCE_REGEX = new RegExp(
  `${MOVE_WITH_PREFIX}(?:\\s+${MOVE_WITH_PREFIX})+`,
  'g'
);
const SINGLE_MOVE_REGEX = new RegExp(
  `((?:\\d+\\.{1,3}|\\.{3})\\s*)?(${SAN_CORE})([!?]{0,2})`,
  'g'
);
const CHAIN_REGEX =
  /(?:(\.{3})\s*)?([KQRBN][a-h]?[1-8]?)?([a-h][1-8](?:[-–][a-h][1-8])+)/g;

const START_BOUNDARY_RE = /[\s(["'«„—,;:+/]/;
const END_BOUNDARY_RE = /[\s.,;:!?)\]"'»”—]/;

const PIECE_NAMES: Record<string, Record<AppLanguage, string>> = {
  K: { en: 'King', ru: 'Король', es: 'Rey' },
  Q: { en: 'Queen', ru: 'Ферзь', es: 'Dama' },
  R: { en: 'Rook', ru: 'Ладья', es: 'Torre' },
  B: { en: 'Bishop', ru: 'Слон', es: 'Alfil' },
  N: { en: 'Knight', ru: 'Конь', es: 'Caballo' },
  P: { en: 'Pawn', ru: 'Пешка', es: 'Peón' },
};

function hasValidBoundaries(str: string, start: number, end: number): boolean {
  const beforeOk = start === 0 || START_BOUNDARY_RE.test(str[start - 1]);
  const afterOk = end === str.length || END_BOUNDARY_RE.test(str[end]);
  return beforeOk && afterOk;
}

function safeChess(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function getPieceName(piece: string, lang: AppLanguage): string {
  return PIECE_NAMES[piece]?.[lang] ?? piece;
}

function inferPrefixColor(prefix?: string): 'w' | 'b' | undefined {
  if (!prefix) return undefined;
  if (prefix.includes('...')) return 'b';
  if (prefix.includes('.')) return 'w';
  return undefined;
}

function extractDestSquare(san: string, color?: 'w' | 'b'): string | undefined {
  if (san.startsWith('O-O-O')) return color === 'b' ? 'c8' : 'c1';
  if (san.startsWith('O-O')) return color === 'b' ? 'g8' : 'g1';
  const match = san.match(/([a-h][1-8])(?:=[QRBN])?[+#]?$/);
  return match?.[1];
}

function parseSingleMoves(
  segment: string,
  chess: Chess | null,
  fallbackTurn: 'w' | 'b'
): ParsedToken[] {
  const out: ParsedToken[] = [];
  const matches: Array<{
    start: number;
    end: number;
    prefix: string;
    san: string;
    annotation: string;
    full: string;
  }> = [];

  SINGLE_MOVE_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SINGLE_MOVE_REGEX.exec(segment)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (!hasValidBoundaries(segment, start, end)) continue;
    matches.push({
      start,
      end,
      prefix: m[1] ?? '',
      san: m[2],
      annotation: m[3] ?? '',
      full: m[0],
    });
  }

  let cursor = 0;
  for (const item of matches) {
    if (item.start > cursor) {
      out.push({ type: 'text', content: segment.slice(cursor, item.start) });
    }

    let uci: string | undefined;
    let isLegal = false;
    let isSquareOnly = false;
    let resolvedSan = item.san;
    let moveColor = inferPrefixColor(item.prefix);
    const isPureSquare = /^[a-h][1-8]$/.test(item.san);

    if (chess) {
      if (isPureSquare && !item.prefix) {
        const pieceOnSq = chess.get(item.san as Square);
        if (pieceOnSq) {
          isSquareOnly = true;
        } else {
          const legalMatch = chess
            .moves({ verbose: true })
            .find((mv) => mv.to === (item.san as Square));
          if (legalMatch) {
            uci = `${legalMatch.from}${legalMatch.to}${legalMatch.promotion ?? ''}`;
            resolvedSan = legalMatch.san;
            moveColor = legalMatch.color;
            isLegal = true;
          } else {
            isSquareOnly = true;
          }
        }
      } else {
        try {
          const mv = chess.move(item.san);
          if (mv) {
            uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
            resolvedSan = mv.san;
            moveColor = mv.color;
            isLegal = true;
            chess.undo();
          }
        } catch {
          if (isPureSquare && !item.prefix) {
            isSquareOnly = true;
          }
        }
      }
    } else if (isPureSquare && !item.prefix) {
      isSquareOnly = true;
    }

    out.push({
      type: 'move',
      content: item.full,
      prefix: item.prefix,
      annotation: item.annotation,
      san: resolvedSan,
      uci,
      destSquare: extractDestSquare(resolvedSan, moveColor ?? fallbackTurn),
      moveColor,
      isLegal,
      isSquareOnly,
    });
    cursor = item.end;
  }

  if (cursor < segment.length) {
    out.push({ type: 'text', content: segment.slice(cursor) });
  }
  return out.length > 0 ? out : [{ type: 'text', content: segment }];
}

function tryPlaySequence(fen: string, rawMoves: string[]): string[] | null {
  const sim = safeChess(fen);
  if (!sim) return null;
  const played: string[] = [];
  for (const san of rawMoves) {
    try {
      const mv = sim.move(san);
      if (!mv) return null;
      played.push(mv.san);
    } catch {
      return null;
    }
  }
  return played.length >= 2 ? played : null;
}

function parseText(
  text: string,
  fen: string,
  turnColor: 'w' | 'b',
  allowVariantPlayback: boolean
): ParsedToken[] {
  if (!text) return [];
  const chess = safeChess(fen);

  const spans: Array<
    | { kind: 'chain'; start: number; end: number; prefix: string; piece: string; squares: string[] }
    | { kind: 'sequence'; start: number; end: number; moves: string[] }
  > = [];

  CHAIN_REGEX.lastIndex = 0;
  let cm: RegExpExecArray | null;
  while ((cm = CHAIN_REGEX.exec(text)) !== null) {
    const start = cm.index;
    const end = start + cm[0].length;
    if (!hasValidBoundaries(text, start, end)) continue;
    const squares = cm[3].split(/[-–]/).filter((s) => /^[a-h][1-8]$/.test(s));
    if (squares.length >= 2) {
      spans.push({
        kind: 'chain',
        start,
        end,
        prefix: cm[1] ?? '',
        piece: cm[2] ?? '',
        squares,
      });
    }
  }

  if (allowVariantPlayback) {
    SEQUENCE_REGEX.lastIndex = 0;
    let sm: RegExpExecArray | null;
    while ((sm = SEQUENCE_REGEX.exec(text)) !== null) {
      const start = sm.index;
      const end = start + sm[0].length;
      if (!hasValidBoundaries(text, start, end)) continue;
      const rawMoves: string[] = [];
      SINGLE_MOVE_REGEX.lastIndex = 0;
      let mm: RegExpExecArray | null;
      while ((mm = SINGLE_MOVE_REGEX.exec(sm[0])) !== null) {
        rawMoves.push(mm[2]);
      }
      if (rawMoves.length >= 2) {
        const playable = tryPlaySequence(fen, rawMoves);
        if (playable) {
          spans.push({ kind: 'sequence', start, end, moves: playable });
        }
      }
    }
  }

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping: typeof spans = [];
  for (const span of spans) {
    const prev = nonOverlapping[nonOverlapping.length - 1];
    if (!prev || span.start >= prev.end) {
      nonOverlapping.push(span);
    }
  }

  const result: ParsedToken[] = [];
  let cursor = 0;
  for (const span of nonOverlapping) {
    if (span.start > cursor) {
      result.push(...parseSingleMoves(text.slice(cursor, span.start), chess, turnColor));
    }
    if (span.kind === 'chain') {
      result.push({
        type: 'chain',
        content: text.slice(span.start, span.end),
        prefix: span.prefix,
        san: `${span.piece}${span.squares.join('-')}`,
        squares: span.squares,
      });
    } else {
      result.push({
        type: 'sequence',
        content: text.slice(span.start, span.end),
        moves: span.moves,
      });
    }
    cursor = span.end;
  }

  if (cursor < text.length) {
    result.push(...parseSingleMoves(text.slice(cursor), chess, turnColor));
  }

  return result;
}

function getMoveTooltip(
  token: ParsedToken,
  lang: AppLanguage
): string {
  const san = token.san ?? token.content;
  if (token.isSquareOnly && token.destSquare) {
    if (lang === 'ru') return `Поле ${token.destSquare}`;
    if (lang === 'es') return `Casilla ${token.destSquare}`;
    return `Square ${token.destSquare}`;
  }
  if (san.startsWith('O-O-O')) {
    if (lang === 'ru') return 'Длинная рокировка';
    if (lang === 'es') return 'Enroque largo';
    return 'Queenside castling';
  }
  if (san.startsWith('O-O')) {
    if (lang === 'ru') return 'Короткая рокировка';
    if (lang === 'es') return 'Enroque corto';
    return 'Kingside castling';
  }
  const pieceMatch = san.match(/^([KQRBN])/);
  const piece = pieceMatch?.[1] ?? 'P';
  const pieceName = getPieceName(piece, lang);
  const dest = token.destSquare ?? san;
  const isCapture = san.includes('x');
  if (lang === 'ru') {
    return isCapture ? `${pieceName} бьёт ${dest}` : `${pieceName} → ${dest}`;
  }
  if (lang === 'es') {
    return isCapture ? `${pieceName} captura en ${dest}` : `${pieceName} → ${dest}`;
  }
  return isCapture ? `${pieceName} captures ${dest}` : `${pieceName} → ${dest}`;
}

function getShapesForToken(token: ParsedToken): BoardShape[] {
  if (token.type === 'chain' && token.squares && token.squares.length >= 2) {
    const shapes: BoardShape[] = [];
    for (let i = 0; i < token.squares.length - 1; i++) {
      shapes.push({ orig: token.squares[i], dest: token.squares[i + 1], brush: 'blue' });
    }
    return shapes;
  }
  if (token.uci) {
    return [{ orig: token.uci.slice(0, 2), dest: token.uci.slice(2, 4), brush: 'blue' }];
  }
  if (token.destSquare) {
    return [{ orig: token.destSquare, brush: 'yellow' }];
  }
  return [];
}

export function ChessCommentText({
  text,
  fen,
  onHighlight,
  onClearHighlight,
  onPlayVariant,
  figurineNotation = false,
  turnColor = 'w',
  className = '',
  instanceId = 'default',
}: ChessCommentTextProps) {
  const { t, lang } = useI18n();
  const [selection, setSelection] = useState<ActiveSelection>({
    fen,
    text,
    tokenId: null,
    sequenceId: null,
  });
  const clearTimerRef = useRef<number | null>(null);

  const activeTokenId =
    selection.fen === fen && selection.text === text ? selection.tokenId : null;
  const activeSequenceId =
    selection.fen === fen && selection.text === text ? selection.sequenceId : null;

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const cancelScheduledClear = useCallback(() => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
  }, []);

  const tokens = useMemo(
    () => parseText(text, fen, turnColor, Boolean(onPlayVariant)),
    [text, fen, turnColor, onPlayVariant]
  );

  const activateToken = useCallback(
    (token: ParsedToken, tokenId: string) => {
      cancelScheduledClear();
      setSelection({ fen, text, tokenId, sequenceId: null });
      const shapes = getShapesForToken(token);
      if (shapes.length > 0) {
        onHighlight?.(shapes);
      }
    },
    [cancelScheduledClear, fen, onHighlight, text]
  );

  const clearSelection = useCallback(
    (delayMs = 0) => {
      cancelScheduledClear();
      setSelection({ fen, text, tokenId: null, sequenceId: null });
      if (delayMs > 0) {
        clearTimerRef.current = window.setTimeout(() => {
          clearTimerRef.current = null;
          onClearHighlight?.();
        }, delayMs);
      } else {
        onClearHighlight?.();
      }
    },
    [cancelScheduledClear, fen, onClearHighlight, text]
  );

  const handleTokenPointerEnter = useCallback(
    (e: PointerEvent<HTMLSpanElement>, token: ParsedToken, tokenId: string) => {
      if (e.pointerType !== 'mouse') return;
      activateToken(token, tokenId);
    },
    [activateToken]
  );

  const handleTokenPointerLeave = useCallback(
    (e: PointerEvent<HTMLSpanElement>) => {
      if (e.pointerType !== 'mouse') return;
      clearSelection(40);
    },
    [clearSelection]
  );

  const handleTokenClick = useCallback(
    (token: ParsedToken, tokenId: string) => {
      if (activeTokenId === tokenId) {
        clearSelection(0);
      } else {
        activateToken(token, tokenId);
      }
    },
    [activateToken, activeTokenId, clearSelection]
  );

  const handleSequencePointerEnter = useCallback(
    (e: PointerEvent<HTMLSpanElement>, token: ParsedToken, seqId: string) => {
      if (e.pointerType !== 'mouse' || !token.moves?.length) return;
      cancelScheduledClear();
      setSelection({ fen, text, tokenId: null, sequenceId: seqId });
      const chess = safeChess(fen);
      if (!chess) return;
      try {
        const mv = chess.move(token.moves[0]);
        if (mv) {
          onHighlight?.([{ orig: mv.from, dest: mv.to, brush: 'blue' }]);
        }
      } catch {
        return;
      }
    },
    [cancelScheduledClear, fen, onHighlight, text]
  );

  const handleSequencePointerLeave = useCallback(
    (e: PointerEvent<HTMLSpanElement>) => {
      if (e.pointerType !== 'mouse') return;
      clearSelection(40);
    },
    [clearSelection]
  );

  const handleSequenceClick = useCallback(
    (token: ParsedToken) => {
      if (token.type !== 'sequence' || !token.moves || token.moves.length < 2) return;
      onPlayVariant?.(token.moves, fen);
    },
    [fen, onPlayVariant]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLSpanElement>, token: ParsedToken, tokenId: string) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (token.type === 'sequence') {
          handleSequenceClick(token);
        } else {
          handleTokenClick(token, tokenId);
        }
      } else if (e.key === 'Escape') {
        clearSelection(0);
      }
    },
    [clearSelection, handleSequenceClick, handleTokenClick]
  );

  return (
    <span className={`lm-chess-comment-text ${className}`.trim()} data-instance-id={instanceId}>
      {tokens.map((token, idx) => {
        const tokenId = `${instanceId}-${idx}`;

        if (token.type === 'text') {
          return <span key={tokenId}>{token.content}</span>;
        }

        if (token.type === 'sequence') {
          const isActive = activeSequenceId === tokenId;
          const displaySeq = figurineNotation ? formatSan(token.content, true) : token.content;
          return (
            <span
              key={tokenId}
              className={`lm-chess-sequence ${isActive ? 'active' : ''}`}
              onPointerEnter={(e) => handleSequencePointerEnter(e, token, tokenId)}
              onPointerLeave={handleSequencePointerLeave}
              onClick={() => handleSequenceClick(token)}
              onKeyDown={(e) => handleKeyDown(e, token, tokenId)}
              tabIndex={0}
              role="button"
              aria-label={t('Play variation: {moves}', { moves: token.moves?.join(' ') ?? '' })}
            >
              <span>{displaySeq}</span>
              <span className="lm-chess-sequence-play" aria-hidden="true">
                ▶
              </span>
            </span>
          );
        }

        const isActive = activeTokenId === tokenId;
        const rawLabel = token.san ?? token.content;
        const displayText = figurineNotation ? formatSan(rawLabel, true) : rawLabel;
        const tooltip =
          token.type === 'chain'
            ? token.squares?.join(' → ')
            : getMoveTooltip(token, lang);

        return (
          <span key={tokenId} className="lm-chess-token-wrap">
            {token.prefix && <span className="lm-chess-move-prefix">{token.prefix}</span>}
            <span
              className={`lm-chess-move-chip ${isActive ? 'active' : ''} ${
                token.isLegal ? 'legal' : 'future'
              } ${token.isSquareOnly ? 'square-only' : ''}`}
              onPointerEnter={(e) => handleTokenPointerEnter(e, token, tokenId)}
              onPointerLeave={handleTokenPointerLeave}
              onClick={() => handleTokenClick(token, tokenId)}
              onKeyDown={(e) => handleKeyDown(e, token, tokenId)}
              tabIndex={0}
              role="button"
              aria-label={tooltip}
              title={tooltip}
            >
              {displayText}
            </span>
            {token.annotation && <span className="lm-chess-move-ann">{token.annotation}</span>}
          </span>
        );
      })}
    </span>
  );
}
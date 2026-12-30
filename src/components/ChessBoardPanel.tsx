import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key } from '@lichess-org/chessground/types';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import type { BoardShape, BoardTheme, HintState, MoveClassification } from '../types/chess';
import type { GameVariant } from '../types/gameVariants';
import { MoveBadge } from './MoveBadge';
import { applyPremovesToFen, toPremoveDests, type PendingPremove } from '../utils/premove';
import { playSound } from '../utils/sound';
import { useI18n } from '../i18n/locales';
import { getVariantPositionInfo, isVariantPromotionMove } from '../utils/chess960';
import { safeChess } from '../utils/safeChess';

interface ChessBoardPanelProps {
  fen: string;
  playerColor: 'w' | 'b';
  boardOrientation: 'white' | 'black';
  flippedPiecesSide?: 'w' | 'b' | null;
  disabled: boolean;
  lastMove: { from: string; to: string } | null;
  lastMoveClassification?: MoveClassification | null;
  hint?: HintState | null;
  boardShapes?: BoardShape[];
  onMove: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean;
  boardTheme: BoardTheme;
  premovesEnabled: boolean;
  pendingPremoves?: PendingPremove[];
  onCancelPremoves?: () => void;
  analysisMode?: boolean;
  showCoordinates?: boolean;
  pieceAnimation?: boolean;
  highlightLastMove?: boolean;
  autoQueen?: boolean;
  soundEnabled?: boolean;
  variant?: GameVariant;
}

interface PendingPromotion {
  fen: string;
  from: string;
  to: string;
  premove: boolean;
}

const PROMOTION_PIECES: Array<{
  type: 'q' | 'r' | 'b' | 'n';
  label: string;
  role: 'queen' | 'rook' | 'bishop' | 'knight';
}> = [
  { type: 'q', label: 'Queen', role: 'queen' },
  { type: 'r', label: 'Rook', role: 'rook' },
  { type: 'b', label: 'Bishop', role: 'bishop' },
  { type: 'n', label: 'Knight', role: 'knight' },
];

const EMPTY_SHAPES: BoardShape[] = [];
const EMPTY_PREMOVES: PendingPremove[] = [];
const SQUARE_RE = /^[a-h][1-8]$/;

function sanitizeAutoShapes(
  boardShapes: BoardShape[],
  hint: HintState | null,
  displayFen: string
): DrawShape[] {
  const shapes: DrawShape[] = [];
  for (const shape of boardShapes) {
    if (!SQUARE_RE.test(shape.orig)) continue;
    const validDest = shape.dest && SQUARE_RE.test(shape.dest) ? shape.dest : undefined;
    shapes.push({
      orig: shape.orig as Key,
      dest: validDest && validDest !== shape.orig ? (validDest as Key) : undefined,
      brush: shape.brush,
    });
  }
  if (hint && hint.fen === displayFen && SQUARE_RE.test(hint.from)) {
    const validTo =
      hint.stage !== 1 && SQUARE_RE.test(hint.to) && hint.to !== hint.from
        ? (hint.to as Key)
        : undefined;
    shapes.push({ orig: hint.from as Key, dest: validTo, brush: 'blue' });
  }
  return shapes;
}

function getSquareOverlayPosition(square: string, orientation: 'white' | 'black'): CSSProperties {
  const fileIdx = 'abcdefgh'.indexOf(square[0]);
  const rankIdx = parseInt(square[1], 10) - 1;
  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx;
  return {
    left: `${col * 12.5}%`,
    top: `${row * 12.5}%`,
  };
}

function toDests(chess: Chess): Dests {
  const dests: Dests = new Map();
  for (const move of chess.moves({ verbose: true })) {
    const from = move.from as Key;
    const to = move.to as Key;
    const list = dests.get(from);
    if (!list) {
      dests.set(from, [to]);
    } else if (!list.includes(to)) {
      list.push(to);
    }
  }
  return dests;
}

function isPromotionMove(displayFen: string, from: string, to: string, variant: GameVariant): boolean {
  if (variant === 'chess960') return isVariantPromotionMove(displayFen, from, to);
  try {
    const chess = new Chess(displayFen);
    const piece = chess.get(from as Square);
    if (!piece || piece.type !== 'p') return false;
    return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
  } catch {
    return false;
  }
}

export const ChessBoardPanel = memo(function ChessBoardPanel({
  fen,
  playerColor,
  boardOrientation,
  flippedPiecesSide = null,
  disabled,
  lastMove,
  lastMoveClassification = null,
  hint = null,
  boardShapes = EMPTY_SHAPES,
  onMove,
  boardTheme,
  premovesEnabled,
  pendingPremoves = EMPTY_PREMOVES,
  onCancelPremoves,
  analysisMode = false,
  showCoordinates = true,
  pieceAnimation = true,
  highlightLastMove = true,
  autoQueen = false,
  soundEnabled = true,
  variant = 'standard',
}: ChessBoardPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);
  const suppressUnsetCountRef = useRef(0);
  const prevFenRef = useRef(fen);
  const prevPremovesRef = useRef(pendingPremoves);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const moveAttemptedRef = useRef(false);

  const clearBoardBounds = useCallback(() => {
    cgRef.current?.state.dom.bounds.clear();
  }, []);

  const variantInfo = useMemo(
    () => (variant === 'chess960' ? getVariantPositionInfo(fen) : null),
    [fen, variant]
  );

  let chess: Chess | null = null;
  let turn: 'w' | 'b' = 'w';
  let inCheck = false;
  let isGameOver = false;
  let boardDests: Dests = new Map();
  if (variant === 'chess960') {
    const info = variantInfo;
    turn = info?.turn ?? 'w';
    inCheck = info?.inCheck ?? false;
    isGameOver = info?.isGameOver ?? false;
    boardDests = (info?.dests ?? new Map()) as Dests;
  } else {
    chess = safeChess(fen);
    turn = chess.turn();
    inCheck = chess.inCheck();
    isGameOver = chess.isGameOver();
    boardDests = toDests(chess);
  }

  const turnColor = turn === 'w' ? 'white' : 'black';
  const movableColor: 'w' | 'b' = analysisMode ? turn : playerColor;
  const movableColorName = movableColor === 'w' ? 'white' : 'black';
  const isPlayerTurn = (analysisMode || turn === playerColor) && !isGameOver;
  const effectivePremoves = premovesEnabled && variant !== 'chess960';
  const canInteract =
    !disabled && !isGameOver && (isPlayerTurn || (effectivePremoves && !analysisMode));

  const displayFen = useMemo(
    () =>
      variant === 'chess960'
        ? fen
        : pendingPremoves.length > 0
          ? applyPremovesToFen(fen, pendingPremoves, playerColor)
          : fen,
    [fen, variant, pendingPremoves, playerColor]
  );
  const displayChess = variant === 'chess960' ? null : chess;

  const syncShapes = useCallback(() => {
    const cg = cgRef.current;
    const el = containerRef.current;
    if (!cg || !el) return;
    if (el.clientWidth === 0 || el.clientHeight === 0) {
      cg.setAutoShapes([]);
      return;
    }
    cg.state.dom.bounds.clear();
    cg.setAutoShapes(sanitizeAutoShapes(boardShapes, hint, displayFen));
  }, [boardShapes, hint, displayFen]);
  const syncShapesRef = useRef(syncShapes);
  syncShapesRef.current = syncShapes;

  const activePromotion =
    pendingPromotion && pendingPromotion.fen === displayFen ? pendingPromotion : null;

  const { t } = useI18n();

  const latestRef = useRef({
    fen,
    displayFen,
    chess,
    displayChess,
    onMove,
    onCancelPremoves,
    autoQueen,
    canInteract,
    movableColorName,
    soundEnabled,
    pendingPremoves,
    variant,
  });

  useLayoutEffect(() => {
    latestRef.current = {
      fen,
      displayFen,
      chess,
      displayChess,
      onMove,
      onCancelPremoves,
      autoQueen,
      canInteract,
      movableColorName,
      soundEnabled,
      pendingPremoves,
      variant,
    };
  }, [fen, displayFen, chess, displayChess, onMove, onCancelPremoves, autoQueen, canInteract, movableColorName, soundEnabled, pendingPremoves, variant]);

  const cancelPremoveSilently = useCallback(() => {
    const cg = cgRef.current;
    if (!cg || !cg.state.premovable.current) return;
    suppressUnsetCountRef.current += 1;
    cg.cancelPremove();
  }, []);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const cg = Chessground(element, {
      fen: latestRef.current.displayFen,
      coordinates: showCoordinates,
      animation: { enabled: pieceAnimation, duration: 150 },
      highlight: { lastMove: highlightLastMove, check: true },
      draggable: { enabled: true, distance: 4, showGhost: true },
      selectable: { enabled: true },
      drawable: {
        enabled: true,
        visible: true,
        eraseOnMovablePieceClick: true,
        brushes: {
          green: { key: 'g', color: '#15781B', opacity: 1, lineWidth: 10 },
          red: { key: 'r', color: '#882020', opacity: 1, lineWidth: 10 },
          blue: { key: 'b', color: '#003088', opacity: 1, lineWidth: 10 },
          yellow: { key: 'y', color: '#e68f00', opacity: 1, lineWidth: 10 },
          'best-arrow': { key: 'ba', color: '#22c55e', opacity: 0.5, lineWidth: 9 },
          'refutation-arrow': { key: 'ra', color: '#ef4444', opacity: 0.45, lineWidth: 8 },
          'second-arrow': { key: 'sa', color: '#3b82f6', opacity: 0.32, lineWidth: 8 },
        },
      },
      movable: {
        free: false,
        showDests: true,
        events: {
          after: (from, to) => {
            const s = latestRef.current;
            moveAttemptedRef.current = true;
            if (isPromotionMove(s.displayFen, from, to, s.variant)) {
              if (s.autoQueen) {
                if (!s.onMove(from, to, 'q')) {
                  cgRef.current?.set({ fen: s.displayFen });
                }
                return;
              }
              setPendingPromotion({ fen: s.displayFen, from, to, premove: false });
              return;
            }
            if (!s.onMove(from, to)) {
              playSound('illegal', s.soundEnabled);
              cgRef.current?.set({ fen: s.displayFen });
            }
          },
        },
      },
      premovable: {
        enabled: true,
        showDests: true,
        castle: true,
        events: {
          set: (from, to) => {
            const s = latestRef.current;
            moveAttemptedRef.current = true;
            if (isPromotionMove(s.displayFen, from, to, s.variant)) {
              if (s.autoQueen) {
                if (!s.onMove(from, to, 'q')) {
                  cancelPremoveSilently();
                }
                return;
              }
              setPendingPromotion({ fen: s.displayFen, from, to, premove: true });
              return;
            }
            if (!s.onMove(from, to)) {
              playSound('illegal', s.soundEnabled);
              cancelPremoveSilently();
            }
          },
          unset: () => {
            if (suppressUnsetCountRef.current > 0) {
              suppressUnsetCountRef.current -= 1;
              return;
            }
            latestRef.current.onCancelPremoves?.();
          },
        },
      },
    });

    cgRef.current = cg;
    cg.setAutoShapes([]);
    syncShapesRef.current();

    return () => {
      cg.destroy();
      cgRef.current = null;
    };
  }, [cancelPremoveSilently]);

  useLayoutEffect(() => {
    cancelPremoveSilently();
  }, [displayFen, pendingPremoves.length, cancelPremoveSilently]);

  useLayoutEffect(() => {
    const cg = cgRef.current;
    if (!cg) return;

    const isPremoveOnlyChange =
      prevFenRef.current === fen &&
      prevPremovesRef.current !== pendingPremoves &&
      (prevPremovesRef.current.length > 0 || pendingPremoves.length > 0);
    prevFenRef.current = fen;
    prevPremovesRef.current = pendingPremoves;

    const customHighlights = new Map<Key, string>();
    for (const pm of pendingPremoves) {
      customHighlights.set(pm.from as Key, 'premove-sq');
      customHighlights.set(pm.to as Key, 'premove-sq');
    }

    cg.setAutoShapes([]);
    cg.set({
      fen: displayFen,
      orientation: boardOrientation,
      coordinates: showCoordinates,
      turnColor,
      check: inCheck ? turnColor : false,
      animation: {
        enabled: isPremoveOnlyChange ? false : pieceAnimation,
        duration: 150,
      },
      highlight: {
        lastMove: highlightLastMove,
        check: true,
        custom: customHighlights,
      },
      lastMove: highlightLastMove && lastMove ? [lastMove.from as Key, lastMove.to as Key] : undefined,
      movable: {
        color: canInteract ? movableColorName : undefined,
        dests: canInteract && isPlayerTurn ? boardDests : new Map(),
      },
      premovable: {
        enabled: canInteract && effectivePremoves && !analysisMode && !isPlayerTurn,
        customDests:
          canInteract && effectivePremoves && !analysisMode && !isPlayerTurn
            ? toPremoveDests(safeChess(displayFen), playerColor)
            : new Map(),
      },
    });

    cg.state.dom.bounds.clear();
    syncShapesRef.current();
  }, [
    fen,
    chess,
    displayFen,
    displayChess,
    pendingPremoves,
    boardOrientation,
    showCoordinates,
    turnColor,
    highlightLastMove,
    pieceAnimation,
    lastMove,
    canInteract,
    isPlayerTurn,
    movableColorName,
    premovesEnabled,
    analysisMode,
    playerColor,
    variant,
  ]);

  useEffect(() => {
    const el = containerRef.current;
    const viewEl = el?.closest('.lm-view');
    const onAnimEnd = () => clearBoardBounds();

    viewEl?.addEventListener('animationend', onAnimEnd);
    const timer = window.setTimeout(clearBoardBounds, 280);

    return () => {
      viewEl?.removeEventListener('animationend', onAnimEnd);
      window.clearTimeout(timer);
    };
  }, [clearBoardBounds]);

  useEffect(() => {
    syncShapes();
  }, [syncShapes]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      syncShapesRef.current();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const choosePromotion = (type: 'q' | 'r' | 'b' | 'n') => {
    const promotion = activePromotion;
    if (!promotion) return;
    setPendingPromotion(null);
    if (!onMove(promotion.from, promotion.to, type)) {
      if (promotion.premove) {
        cancelPremoveSilently();
      } else {
        cgRef.current?.set({ fen: latestRef.current.displayFen });
      }
    }
  };

  const cancelPromotion = () => {
    const promotion = activePromotion;
    setPendingPromotion(null);
    if (promotion?.premove) {
      cancelPremoveSilently();
    } else {
      cgRef.current?.set({ fen: latestRef.current.displayFen });
    }
  };

  const frameStyle = {
    '--board-light': boardTheme.light,
    '--board-dark': boardTheme.dark,
    '--board-last-move': boardTheme.lastMove ?? 'rgba(155, 199, 0, 0.41)',
    '--board-selected': boardTheme.selected ?? 'rgba(20, 85, 30, 0.45)',
  } as CSSProperties;

  const boardFlipClass =
    flippedPiecesSide === 'w'
      ? 'lm-board-tabletop--white'
      : flippedPiecesSide === 'b'
        ? 'lm-board-tabletop--black'
        : '';

  const isFlippedPromotion = Boolean(flippedPiecesSide && movableColor === flippedPiecesSide);

  return (
    <div
      className={`lm-board-frame ${boardFlipClass}`.trim()}
      style={frameStyle}
      onPointerDownCapture={clearBoardBounds}
      onTouchStartCapture={clearBoardBounds}
      onMouseDownCapture={clearBoardBounds}
    >
      <div ref={containerRef} className="lm-cg" />

      {lastMove && lastMoveClassification && (
        <div
          key={`${lastMove.to}-${lastMoveClassification}`}
          className="absolute h-[12.5%] w-[12.5%] pointer-events-none z-10"
          style={getSquareOverlayPosition(lastMove.to, boardOrientation)}
        >
          <div className="lm-board-badge">
            <MoveBadge classification={lastMoveClassification} size="md" boxed />
          </div>
        </div>
      )}

      {activePromotion && (
        <div
          className={`lm-promo-overlay ${
            isFlippedPromotion ? 'lm-promo-overlay--flipped' : ''
          }`.trim()}
        >
          <div className="lm-promo">
            <span className="lm-promo-title">{t('Promote to')}</span>
            <div className="lm-promo-pieces">
              {PROMOTION_PIECES.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => choosePromotion(item.type)}
                  title={t(item.label)}
                  className="lm-promo-piece"
                >
                  <span className="cg-wrap lm-promo-cg">
                    <span
                      dangerouslySetInnerHTML={{
                        __html: `<piece class="${item.role} ${
                          movableColor === 'w' ? 'white' : 'black'
                        }"></piece>`,
                      }}
                    />
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={cancelPromotion} className="lm-link-btn">
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
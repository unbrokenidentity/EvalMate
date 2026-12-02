import {
  createElement,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import type { BoardShape, BoardTheme, HintState, MoveClassification } from '../types/chess';
import { MoveBadge } from './MoveBadge';

export interface PendingPremove {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

interface ChessBoardPanelProps {
  fen: string;
  playerColor: 'w' | 'b';
  boardOrientation: 'white' | 'black';
  disabled: boolean;
  lastMove: { from: string; to: string } | null;
  lastMoveClassification?: MoveClassification | null;
  hint?: HintState | null;
  boardShapes?: BoardShape[];
  onMove: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean;
  boardTheme: BoardTheme;
  premovesEnabled: boolean;
  pendingPremove?: PendingPremove | null;
  onCancelPremove?: () => void;
  analysisMode?: boolean;
  showCoordinates?: boolean;
  pieceAnimation?: boolean;
  highlightLastMove?: boolean;
  autoQueen?: boolean;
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

function toDests(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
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

function isPromotionMove(chess: Chess, from: string, to: string): boolean {
  const piece = chess.get(from as Square);
  if (!piece || piece.type !== 'p') return false;
  return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
}

export const ChessBoardPanel = memo(function ChessBoardPanel({
  fen,
  playerColor,
  boardOrientation,
  disabled,
  lastMove,
  lastMoveClassification = null,
  hint = null,
  boardShapes = EMPTY_SHAPES,
  onMove,
  boardTheme,
  premovesEnabled,
  pendingPremove = null,
  onCancelPremove,
  analysisMode = false,
  showCoordinates = true,
  pieceAnimation = true,
  highlightLastMove = true,
  autoQueen = false,
}: ChessBoardPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);
  const suppressUnsetRef = useRef(false);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const turn = chess.turn();
  const turnColor = turn === 'w' ? 'white' : 'black';
  const movableColor: 'w' | 'b' = analysisMode ? turn : playerColor;
  const movableColorName = movableColor === 'w' ? 'white' : 'black';
  const isPlayerTurn = (analysisMode || turn === playerColor) && !chess.isGameOver();
  const canInteract =
    !disabled && !chess.isGameOver() && (isPlayerTurn || (premovesEnabled && !analysisMode));

  const activePromotion =
    pendingPromotion && pendingPromotion.fen === fen ? pendingPromotion : null;

  const latestRef = useRef({ fen, chess, onMove, onCancelPremove, autoQueen });

  useEffect(() => {
    latestRef.current = { fen, chess, onMove, onCancelPremove, autoQueen };
  }, [fen, chess, onMove, onCancelPremove, autoQueen]);

  const cancelPremoveSilently = useCallback(() => {
    const cg = cgRef.current;
    if (!cg || !cg.state.premovable.current) return;
    suppressUnsetRef.current = true;
    cg.cancelPremove();
    suppressUnsetRef.current = false;
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const cg = Chessground(element, {
      fen: latestRef.current.fen,
      coordinates: showCoordinates,
      animation: { enabled: pieceAnimation, duration: 150 },
      highlight: { lastMove: highlightLastMove, check: true },
      draggable: { enabled: true, distance: 4, showGhost: true },
      selectable: { enabled: true },
      drawable: { enabled: true, visible: true, eraseOnMovablePieceClick: true },
      movable: {
        free: false,
        showDests: true,
        events: {
          after: (from, to) => {
            const s = latestRef.current;
            if (isPromotionMove(s.chess, from, to)) {
              if (s.autoQueen) {
                if (!s.onMove(from, to, 'q')) {
                  cgRef.current?.set({ fen: s.fen });
                }
                return;
              }
              setPendingPromotion({ fen: s.fen, from, to, premove: false });
              return;
            }
            if (!s.onMove(from, to)) {
              cgRef.current?.set({ fen: s.fen });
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
            if (isPromotionMove(s.chess, from, to)) {
              if (s.autoQueen) {
                if (!s.onMove(from, to, 'q')) {
                  suppressUnsetRef.current = true;
                  cgRef.current?.cancelPremove();
                  suppressUnsetRef.current = false;
                }
                return;
              }
              setPendingPromotion({ fen: s.fen, from, to, premove: true });
              return;
            }
            if (!s.onMove(from, to)) {
              suppressUnsetRef.current = true;
              cgRef.current?.cancelPremove();
              suppressUnsetRef.current = false;
            }
          },
          unset: () => {
            if (suppressUnsetRef.current) return;
            latestRef.current.onCancelPremove?.();
          },
        },
      },
    });

    cgRef.current = cg;

    return () => {
      cg.destroy();
      cgRef.current = null;
    };
  }, []);

  useEffect(() => {
    cancelPremoveSilently();
  }, [fen, cancelPremoveSilently]);

  useEffect(() => {
    if (pendingPremove) return;
    cancelPremoveSilently();
  }, [pendingPremove, cancelPremoveSilently]);

  useEffect(() => {
    const cg = cgRef.current;
    if (!cg) return;

    cg.set({
      fen,
      orientation: boardOrientation,
      coordinates: showCoordinates,
      turnColor,
      check: chess.inCheck() ? turnColor : false,
      animation: { enabled: pieceAnimation, duration: 150 },
      highlight: { lastMove: highlightLastMove, check: true },
      lastMove: highlightLastMove && lastMove ? [lastMove.from as Key, lastMove.to as Key] : undefined,
      movable: {
        color: canInteract ? movableColorName : undefined,
        dests: canInteract && isPlayerTurn ? toDests(chess) : new Map(),
      },
      premovable: { enabled: canInteract && premovesEnabled && !analysisMode },
    });
  }, [
    fen,
    chess,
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
  ]);

  useEffect(() => {
    const cg = cgRef.current;
    if (!cg) return;

    const shapes: DrawShape[] = boardShapes.map((shape) => ({
      orig: shape.orig as Key,
      dest: shape.dest as Key | undefined,
      brush: shape.brush,
    }));

    if (hint && hint.fen === fen) {
      if (hint.stage === 1) {
        shapes.push({ orig: hint.from as Key, brush: 'blue' });
      } else {
        shapes.push({ orig: hint.from as Key, dest: hint.to as Key, brush: 'blue' });
      }
    }
    cg.setAutoShapes(shapes);
  }, [boardShapes, hint, fen]);

  const choosePromotion = (type: 'q' | 'r' | 'b' | 'n') => {
    const promotion = activePromotion;
    if (!promotion) return;
    setPendingPromotion(null);
    if (!onMove(promotion.from, promotion.to, type)) {
      if (promotion.premove) {
        cancelPremoveSilently();
      } else {
        cgRef.current?.set({ fen });
      }
    }
  };

  const cancelPromotion = () => {
    const promotion = activePromotion;
    setPendingPromotion(null);
    if (promotion?.premove) {
      cancelPremoveSilently();
    } else {
      cgRef.current?.set({ fen });
    }
  };

  const frameStyle = {
    '--board-light': boardTheme.light,
    '--board-dark': boardTheme.dark,
    '--board-last-move': boardTheme.lastMove ?? 'rgba(155, 199, 0, 0.41)',
    '--board-selected': boardTheme.selected ?? 'rgba(20, 85, 30, 0.45)',
  } as CSSProperties;

  return (
    <div className="lm-board-frame" style={frameStyle}>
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
        <div className="lm-promo-overlay">
          <div className="lm-promo">
            <span className="lm-promo-title">Promote to</span>
            <div className="lm-promo-pieces">
              {PROMOTION_PIECES.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => choosePromotion(item.type)}
                  title={item.label}
                  className="lm-promo-piece"
                >
                  <span className="cg-wrap lm-promo-cg">
                    {createElement('piece', {
                      className: `${item.role} ${movableColor === 'w' ? 'white' : 'black'}`,
                    })}
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={cancelPromotion} className="lm-link-btn">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Color, Key, Piece, Role } from '@lichess-org/chessground/types';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import type { BoardTheme } from '../types/chess';

export type EditorTool =
  | { kind: 'move' }
  | { kind: 'trash' }
  | { kind: 'piece'; color: Color; role: Role };

interface BoardEditorBoardProps {
  placement: string;
  boardOrientation: 'white' | 'black';
  boardTheme: BoardTheme;
  showCoordinates: boolean;
  tool: EditorTool;
  onChangePlacement: (nextPlacement: string) => void;
  onApiReady?: (api: Api | null) => void;
}

export function BoardEditorBoard({
  placement,
  boardOrientation,
  boardTheme,
  showCoordinates,
  tool,
  onChangePlacement,
  onApiReady,
}: BoardEditorBoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);
  const latestRef = useRef({ tool, onChangePlacement });

  useLayoutEffect(() => {
    latestRef.current = { tool, onChangePlacement };
  }, [onChangePlacement, tool]);

  const clearBoardBounds = useCallback(() => {
    cgRef.current?.state.dom.bounds.clear();
  }, []);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const cg = Chessground(el, {
      fen: placement,
      orientation: boardOrientation,
      coordinates: showCoordinates,
      animation: { enabled: false },
      highlight: { lastMove: false, check: false },
      draggable: { enabled: true, deleteOnDropOff: true, showGhost: true },
      selectable: { enabled: false },
      drawable: { enabled: false },
      movable: {
        free: tool.kind === 'move',
        color: tool.kind === 'move' ? 'both' : undefined,
        showDests: false,
      },
      events: {
        change: () => {
          const next = cgRef.current?.getFen();
          if (next) latestRef.current.onChangePlacement(next);
        },
      },
    });

    cgRef.current = cg;
    onApiReady?.(cg);

    return () => {
      onApiReady?.(null);
      cg.destroy();
      cgRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const cg = cgRef.current;
    if (!cg) return;

    const currentPlacement = cg.getFen();
    cg.set({
      ...(currentPlacement !== placement ? { fen: placement } : {}),
      orientation: boardOrientation,
      coordinates: showCoordinates,
      movable: {
        free: tool.kind === 'move',
        color: tool.kind === 'move' ? 'both' : undefined,
        showDests: false,
      },
    });
    cg.state.dom.bounds.clear();
  }, [boardOrientation, placement, showCoordinates, tool.kind]);

  useEffect(() => {
    const timer = window.setTimeout(clearBoardBounds, 260);
    return () => window.clearTimeout(timer);
  }, [clearBoardBounds]);

  const handlePointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    clearBoardBounds();
    const activeTool = latestRef.current.tool;
    if (activeTool.kind === 'move') return;

    const cg = cgRef.current;
    if (!cg) return;
    const key = cg.getKeyAtDomPos([e.clientX, e.clientY]);
    if (!key) return;

    e.preventDefault();
    e.stopPropagation();

    const existing = cg.state.pieces.get(key);
    const diff = new Map<Key, Piece | undefined>();

    if (activeTool.kind === 'trash') {
      if (!existing) return;
      diff.set(key, undefined);
    } else {
      if (existing && existing.color === activeTool.color && existing.role === activeTool.role) {
        diff.set(key, undefined);
      } else {
        diff.set(key, { color: activeTool.color, role: activeTool.role });
      }
    }

    cg.setPieces(diff);
    latestRef.current.onChangePlacement(cg.getFen());
  };

  const frameStyle = {
    '--board-light': boardTheme.light,
    '--board-dark': boardTheme.dark,
    '--board-last-move': boardTheme.lastMove ?? 'rgba(155, 199, 0, 0.41)',
    '--board-selected': boardTheme.selected ?? 'rgba(20, 85, 30, 0.45)',
  } as CSSProperties;

  return (
    <div
      className={`lm-board-frame ${tool.kind !== 'move' ? 'lm-ed-board--brush' : ''}`}
      style={frameStyle}
      onPointerDownCapture={handlePointerDownCapture}
    >
      <div ref={containerRef} className="lm-cg" />
    </div>
  );
}
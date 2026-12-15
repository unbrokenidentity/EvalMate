import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  ListTree,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useStockfish } from '../hooks/useStockfish';
import { useI18n } from '../i18n/locales';
import {
  BOARD_THEMES,
  type BoardShape,
  type EnginePvLine,
  type EvalInfo,
} from '../types/chess';
import { formatSan } from '../utils/notation';
import { lookupOpening } from '../utils/openingBook';
import { parsePgn } from '../utils/pgn';
import { playChessMoveSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { Modal } from './Modal';

type Engine = ReturnType<typeof useStockfish>;
type SideTab = 'moves' | 'engine';

interface AnalysisNode {
  id: string;
  parentId: string | null;
  ply: number;
  san: string | null;
  uci: string | null;
  from: string | null;
  to: string | null;
  fen: string;
  childrenIds: string[];
}

interface TreeState {
  nodes: Record<string, AnalysisNode>;
  activeId: string;
  counter: number;
}

interface FormattedPvLine {
  multipv: number;
  evalText: string;
  evalNum: number;
  firstUci: string;
  firstMove: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null;
  moves: Array<{ label: string; uci: string }>;
}

interface AnalysisWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
}

function createInitialTree(startFen = new Chess().fen()): TreeState {
  return {
    nodes: {
      '0': {
        id: '0',
        parentId: null,
        ply: 0,
        san: null,
        uci: null,
        from: null,
        to: null,
        fen: startFen,
        childrenIds: [],
      },
    },
    activeId: '0',
    counter: 1,
  };
}

function evalToNumeric(ev: EvalInfo): number {
  if (ev.type === 'mate') {
    return ev.value > 0 ? 10000 - ev.value * 10 : -10000 - ev.value * 10;
  }
  return ev.value;
}

function formatEvalBadge(ev: EvalInfo): string {
  if (ev.type === 'mate') {
    return ev.value > 0 ? `M${ev.value}` : `-M${Math.abs(ev.value)}`;
  }
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

function convertPvLine(
  fen: string,
  line: EnginePvLine,
  figurine: boolean
): FormattedPvLine {
  const chess = new Chess(fen);
  const moves: Array<{ label: string; uci: string }> = [];
  let firstMove: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null = null;

  for (let i = 0; i < line.pv.length; i++) {
    const uci = line.pv[i];
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
    const moveNum = chess.moveNumber();
    const isWhite = chess.turn() === 'w';

    try {
      const mv = chess.move({ from, to, promotion });
      if (i === 0) {
        firstMove = { from, to, promotion };
      }
      const sanText = formatSan(mv.san, figurine);
      const prefix = isWhite ? `${moveNum}.` : i === 0 ? `${moveNum}...` : '';
      moves.push({ label: `${prefix}${sanText}`, uci });
    } catch {
      break;
    }
  }

  return {
    multipv: line.multipv,
    evalText: formatEvalBadge(line.evalInfo),
    evalNum: evalToNumeric(line.evalInfo),
    firstUci: line.pv[0] ?? '',
    firstMove,
    moves,
  };
}

function VariationBranch({
  startId,
  nodes,
  activeId,
  figurine,
  onSelect,
}: {
  startId: string;
  nodes: Record<string, AnalysisNode>;
  activeId: string;
  figurine: boolean;
  onSelect: (id: string) => void;
}) {
  const chain: AnalysisNode[] = [];
  let cursor: AnalysisNode | undefined = nodes[startId];
  while (cursor) {
    chain.push(cursor);
    const nextId: string | undefined = cursor.childrenIds[0];
    cursor = nextId ? nodes[nextId] : undefined;
  }

  return (
    <div className="lm-variation lm-studio-var">
      {chain.map((node, idx) => {
        const isWhite = node.ply % 2 === 1;
        const moveNum = Math.ceil(node.ply / 2);
        const prevHadSub = idx > 0 && chain[idx - 1].childrenIds.length > 1;
        const showNum = isWhite || idx === 0 || prevHadSub;
        const subIds = node.childrenIds.slice(1);

        return (
          <Fragment key={node.id}>
            <span className="lm-var-item">
              {showNum && (
                <span className="lm-var-num">
                  {moveNum}
                  {isWhite ? '.' : '…'}
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                className={`lm-var-move ${node.id === activeId ? 'active' : ''}`}
              >
                {node.san ? formatSan(node.san, figurine) : ''}
              </button>
            </span>
            {subIds.length > 0 && (
              <div className="lm-studio-subvars">
                {subIds.map((subId) => (
                  <VariationBranch
                    key={subId}
                    startId={subId}
                    nodes={nodes}
                    activeId={activeId}
                    figurine={figurine}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

export function AnalysisWorkspace({
  settings,
  engine,
  isEngineReady,
}: AnalysisWorkspaceProps) {
  const { t } = useI18n();
  const {
    evalInfo,
    analysisLines,
    analysisDepth,
    analyzeBoardMultiPv,
    stopBoardMultiPv,
  } = engine;

  const [tree, setTree] = useState<TreeState>(() => createInitialTree());
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [showArrows, setShowArrows] = useState(true);
  const [activeTab, setActiveTab] = useState<SideTab>('moves');

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMobileRef = useRef<HTMLButtonElement | null>(null);

  const activeNode = tree.nodes[tree.activeId] ?? tree.nodes['0'];
  const displayedFen = activeNode.fen;
  const displayedChess = useMemo(() => new Chess(displayedFen), [displayedFen]);
  const legalMovesCount = useMemo(() => displayedChess.moves().length, [displayedChess]);

  useEffect(() => {
    const container = mobileScrollRef.current;
    const active = activeMobileRef.current;
    if (!container || !active) return;
    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [tree.activeId]);

  useEffect(() => {
    if (!isEngineReady) return;
    if (!engineEnabled || displayedChess.isGameOver()) {
      stopBoardMultiPv();
      return;
    }
    const pvCount = Math.min(5, Math.max(1, legalMovesCount));
    analyzeBoardMultiPv(displayedFen, pvCount, 18);
  }, [
    analyzeBoardMultiPv,
    displayedChess,
    displayedFen,
    engineEnabled,
    isEngineReady,
    legalMovesCount,
    stopBoardMultiPv,
  ]);

  useEffect(() => {
    return () => {
      stopBoardMultiPv();
    };
  }, [stopBoardMultiPv]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!engineEnabled) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return analysisLines[0]?.evalInfo ?? evalInfo;
  }, [analysisLines, displayedChess, engineEnabled, evalInfo]);

  const formattedLines = useMemo(() => {
    if (!engineEnabled || displayedChess.isGameOver()) return [];
    return analysisLines
      .slice(0, 5)
      .map((l) => convertPvLine(displayedFen, l, settings.figurineNotation));
  }, [analysisLines, displayedChess, displayedFen, engineEnabled, settings.figurineNotation]);

  const topSummaryLines = useMemo(() => {
    if (formattedLines.length === 0) return [];
    if (formattedLines.length === 1 || legalMovesCount <= 1) {
      return formattedLines.slice(0, 1);
    }
    const turn = displayedChess.turn();
    const best = formattedLines[0].evalNum;
    const second = formattedLines[1].evalNum;
    const diff = turn === 'w' ? best - second : second - best;
    const isForcedOnlyMove =
      (best >= 9000 && second < 9000) || (Math.abs(best) < 9000 && diff >= 350);
    return isForcedOnlyMove ? formattedLines.slice(0, 1) : formattedLines.slice(0, 2);
  }, [displayedChess, formattedLines, legalMovesCount]);

  const boardShapes = useMemo<BoardShape[]>(() => {
    if (!engineEnabled || !showArrows || topSummaryLines.length === 0) return [];
    const shapes: BoardShape[] = [];
    if (topSummaryLines[0]?.firstMove) {
      shapes.push({
        orig: topSummaryLines[0].firstMove.from,
        dest: topSummaryLines[0].firstMove.to,
        brush: 'green',
      });
    }
    if (topSummaryLines[1]?.firstMove) {
      shapes.push({
        orig: topSummaryLines[1].firstMove.from,
        dest: topSummaryLines[1].firstMove.to,
        brush: 'blue',
      });
    }
    return shapes;
  }, [engineEnabled, showArrows, topSummaryLines]);

  const playMoveFromNode = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      const parent = tree.nodes[tree.activeId] ?? tree.nodes['0'];
      const chess = new Chess(parent.fen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      playChessMoveSound(chess, mv, settings.soundEnabled, false);

      setTree((prev) => {
        const cur = prev.nodes[prev.activeId] ?? prev.nodes['0'];
        const existingId = cur.childrenIds.find((cid) => prev.nodes[cid]?.uci === uci);
        if (existingId) {
          return { ...prev, activeId: existingId };
        }
        const nextId = String(prev.counter);
        const nextNode: AnalysisNode = {
          id: nextId,
          parentId: cur.id,
          ply: cur.ply + 1,
          san: mv.san,
          uci,
          from: mv.from,
          to: mv.to,
          fen: chess.fen(),
          childrenIds: [],
        };
        return {
          nodes: {
            ...prev.nodes,
            [cur.id]: { ...cur, childrenIds: [...cur.childrenIds, nextId] },
            [nextId]: nextNode,
          },
          activeId: nextId,
          counter: prev.counter + 1,
        };
      });

      return true;
    },
    [settings.soundEnabled, tree.activeId, tree.nodes]
  );

  const playUciMove = useCallback(
    (uci: string) => {
      if (uci.length < 4) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : 'q';
      playMoveFromNode(from, to, promo);
    },
    [playMoveFromNode]
  );

  const stepBack = useCallback(() => {
    setTree((prev) => {
      const cur = prev.nodes[prev.activeId];
      if (!cur || !cur.parentId) return prev;
      return { ...prev, activeId: cur.parentId };
    });
  }, []);

  const stepForward = useCallback(() => {
    setTree((prev) => {
      const cur = prev.nodes[prev.activeId];
      const nextId = cur?.childrenIds[0];
      if (!nextId) return prev;
      return { ...prev, activeId: nextId };
    });
  }, []);

  const goToStart = useCallback(() => {
    setTree((prev) => ({ ...prev, activeId: '0' }));
  }, []);

  const goToEnd = useCallback(() => {
    setTree((prev) => {
      let id = prev.activeId;
      while (prev.nodes[id]?.childrenIds[0]) {
        id = prev.nodes[id].childrenIds[0];
      }
      return { ...prev, activeId: id };
    });
  }, []);

  useEffect(() => {
    if (isImportOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        stepBack();
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        stepForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isImportOpen, stepBack, stepForward]);

  const handleImportSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = importText.trim();
    if (!raw) return;

    try {
      const fenChess = new Chess(raw);
      setTree(createInitialTree(fenChess.fen()));
      setIsImportOpen(false);
      setImportText('');
      setImportError(null);
      return;
    } catch {
      const pgn = parsePgn(raw);
      if (!pgn.ok) {
        setImportError(pgn.error ?? t('Invalid FEN or PGN'));
        return;
      }
      const next = createInitialTree(pgn.startFen);
      let parentId = '0';
      for (let i = 1; i < pgn.snapshots.length; i++) {
        const snap = pgn.snapshots[i];
        const id = String(next.counter++);
        next.nodes[id] = {
          id,
          parentId,
          ply: i,
          san: snap.san,
          uci: snap.from && snap.to ? `${snap.from}${snap.to}` : null,
          from: snap.from,
          to: snap.to,
          fen: snap.fen,
          childrenIds: [],
        };
        next.nodes[parentId].childrenIds.push(id);
        parentId = id;
      }
      next.activeId = parentId;
      setTree(next);
      setIsImportOpen(false);
      setImportText('');
      setImportError(null);
    }
  };

  const mainline = useMemo(() => {
    const list: AnalysisNode[] = [];
    let cursor = tree.nodes['0']?.childrenIds[0]
      ? tree.nodes[tree.nodes['0'].childrenIds[0]]
      : undefined;
    while (cursor) {
      list.push(cursor);
      const nextId: string | undefined = cursor.childrenIds[0];
      cursor = nextId ? tree.nodes[nextId] : undefined;
    }
    return list;
  }, [tree.nodes]);

  const rows = useMemo(() => {
    const out: Array<{ moveNum: number; white?: AnalysisNode; black?: AnalysisNode }> = [];
    let i = 0;
    while (i < mainline.length) {
      const node = mainline[i];
      const moveNum = Math.ceil(node.ply / 2);
      if (node.ply % 2 === 1) {
        const next = mainline[i + 1];
        if (next && next.ply === node.ply + 1) {
          out.push({ moveNum, white: node, black: next });
          i += 2;
        } else {
          out.push({ moveNum, white: node });
          i += 1;
        }
      } else {
        out.push({ moveNum, black: node });
        i += 1;
      }
    }
    return out;
  }, [mainline]);

  const activePath = useMemo(() => {
    const path: AnalysisNode[] = [];
    let cur: AnalysisNode | undefined = activeNode;
    while (cur && cur.id !== '0') {
      path.unshift(cur);
      cur = cur.parentId ? tree.nodes[cur.parentId] : undefined;
    }
    return path;
  }, [activeNode, tree.nodes]);

  const openingLabel = useMemo(() => lookupOpening(displayedFen), [displayedFen]);

  const boardTheme = BOARD_THEMES.find((b) => b.id === settings.boardThemeId) ?? BOARD_THEMES[0];
  const canStepBack = Boolean(activeNode.parentId);
  const canStepForward = activeNode.childrenIds.length > 0;
  const lastMove =
    activeNode.from && activeNode.to
      ? { from: activeNode.from, to: activeNode.to }
      : null;

  const renderEngineLinesTab = () => (
    <div className="lm-an-lines-list">
      {!engineEnabled ? (
        <div className="lm-empty">{t('Engine is off')}</div>
      ) : displayedChess.isGameOver() ? (
        <div className="lm-empty">{t('Game over')}</div>
      ) : formattedLines.length === 0 ? (
        <div className="lm-empty gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{t('Calculating…')}</span>
        </div>
      ) : (
        formattedLines.map((line) => (
          <div key={line.multipv} className="lm-an-pv-row">
            <span className="lm-an-pv-eval">{line.evalText}</span>
            <div className="lm-an-pv-moves">
              {line.moves.map((mv, idx) => (
                <button
                  key={`${line.multipv}-${idx}`}
                  type="button"
                  onClick={() => idx === 0 && playUciMove(mv.uci)}
                  className={`lm-an-pv-move ${idx === 0 ? 'lm-an-pv-move--lead' : ''}`}
                >
                  {mv.label}
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );

  const renderMoveTreeTab = () => (
    <div className="lm-move-list">
      {rows.length === 0 ? (
        <div className="lm-empty">{t('Make any move on the board')}</div>
      ) : (
        <>
          {tree.nodes['0'].childrenIds.slice(1).map((altId) => (
            <VariationBranch
              key={altId}
              startId={altId}
              nodes={tree.nodes}
              activeId={tree.activeId}
              figurine={settings.figurineNotation}
              onSelect={(id) => setTree((prev) => ({ ...prev, activeId: id }))}
            />
          ))}

          {rows.map((row, rowIdx) => {
            const wAlts =
              rowIdx > 0 && rows[rowIdx - 1]?.black
                ? rows[rowIdx - 1].black!.childrenIds.slice(1)
                : [];
            const bAlts = row.white ? row.white.childrenIds.slice(1) : [];
            const splitRow = wAlts.length > 0 && Boolean(row.white) && Boolean(row.black);

            return (
              <Fragment key={`${row.moveNum}-${rowIdx}`}>
                <div className="lm-move-row">
                  <span className="lm-move-num">{row.moveNum}.</span>
                  {row.white ? (
                    <button
                      type="button"
                      onClick={() =>
                        setTree((prev) => ({ ...prev, activeId: row.white!.id }))
                      }
                      className={`lm-move ${row.white.id === tree.activeId ? 'active' : ''}`}
                    >
                      <span className="lm-move-san">
                        {row.white.san ? formatSan(row.white.san, settings.figurineNotation) : ''}
                      </span>
                    </button>
                  ) : (
                    <span className="lm-move lm-faint">…</span>
                  )}

                  {splitRow ? (
                    <span className="lm-move lm-faint">…</span>
                  ) : row.black ? (
                    <button
                      type="button"
                      onClick={() =>
                        setTree((prev) => ({ ...prev, activeId: row.black!.id }))
                      }
                      className={`lm-move ${row.black.id === tree.activeId ? 'active' : ''}`}
                    >
                      <span className="lm-move-san">
                        {row.black.san ? formatSan(row.black.san, settings.figurineNotation) : ''}
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                </div>

                {wAlts.map((altId) => (
                  <VariationBranch
                    key={altId}
                    startId={altId}
                    nodes={tree.nodes}
                    activeId={tree.activeId}
                    figurine={settings.figurineNotation}
                    onSelect={(id) => setTree((prev) => ({ ...prev, activeId: id }))}
                  />
                ))}

                {splitRow && row.black && (
                  <div className="lm-move-row">
                    <span className="lm-move-num">{row.moveNum}.</span>
                    <span className="lm-move lm-faint">…</span>
                    <button
                      type="button"
                      onClick={() =>
                        setTree((prev) => ({ ...prev, activeId: row.black!.id }))
                      }
                      className={`lm-move ${row.black.id === tree.activeId ? 'active' : ''}`}
                    >
                      <span className="lm-move-san">
                        {row.black.san ? formatSan(row.black.san, settings.figurineNotation) : ''}
                      </span>
                    </button>
                  </div>
                )}

                {bAlts.map((altId) => (
                  <VariationBranch
                    key={altId}
                    startId={altId}
                    nodes={tree.nodes}
                    activeId={tree.activeId}
                    figurine={settings.figurineNotation}
                    onSelect={(id) => setTree((prev) => ({ ...prev, activeId: id }))}
                  />
                ))}
              </Fragment>
            );
          })}
        </>
      )}
    </div>
  );

  return (
    <>
      <div className={`lm-game ${engineEnabled && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <div className="lm-panel lm-an-topstrip">
            <div className="lm-an-topstrip-left">
              <button
                type="button"
                onClick={() => setEngineEnabled((p) => !p)}
                className={`lm-icon-btn ${engineEnabled ? 'lm-icon-btn--active' : ''}`}
                title="Stockfish"
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
              <span className="lm-mono text-xs font-bold">
                {effectiveEvalInfo ? formatEvalBadge(effectiveEvalInfo) : '—'}
              </span>
              {engineEnabled && analysisDepth > 0 && (
                <span className="lm-rating">d{analysisDepth}</span>
              )}
            </div>

            <div className="lm-an-topstrip-lines">
              {topSummaryLines.map((line) => (
                <button
                  key={line.multipv}
                  type="button"
                  onClick={() => line.firstUci && playUciMove(line.firstUci)}
                  className={`lm-an-chip ${line.multipv === 1 ? 'lm-an-chip--top' : ''}`}
                >
                  <span className="lm-mono">{line.evalText}</span>
                  <span>{line.moves[0]?.label ?? ''}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lm-panel lm-learn-mobile-moves">
            <div ref={mobileScrollRef} className="lm-mobile-moves-scroll">
              {activePath.length === 0 ? (
                <span className="lm-mobile-moves-empty">
                  {openingLabel || t('Make any move on the board')}
                </span>
              ) : (
                activePath.map((node) => {
                  const isWhite = node.ply % 2 === 1;
                  const moveNum = Math.ceil(node.ply / 2);
                  return (
                    <span key={node.id} className="lm-mobile-move-wrap">
                      {isWhite && <span className="lm-var-num">{moveNum}.</span>}
                      <button
                        ref={node.id === tree.activeId ? activeMobileRef : null}
                        type="button"
                        onClick={() => setTree((prev) => ({ ...prev, activeId: node.id }))}
                        className={`lm-var-move ${node.id === tree.activeId ? 'active' : ''}`}
                      >
                        {node.san ? formatSan(node.san, settings.figurineNotation) : ''}
                      </button>
                    </span>
                  );
                })
              )}
            </div>
            <div className="lm-learn-mobile-nav">
              <button
                type="button"
                onClick={stepBack}
                disabled={!canStepBack}
                className="lm-icon-btn"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={stepForward}
                disabled={!canStepForward}
                className="lm-icon-btn"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-board-row">
            {engineEnabled && settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={displayedFen}
                playerColor="w"
                boardOrientation={boardOrientation}
                disabled={false}
                lastMove={lastMove}
                boardShapes={boardShapes}
                onMove={playMoveFromNode}
                boardTheme={boardTheme}
                premovesEnabled={false}
                analysisMode
                showCoordinates={settings.showCoordinates}
                pieceAnimation={settings.pieceAnimation}
                highlightLastMove={settings.highlightLastMove}
                autoQueen={settings.autoQueen}
                soundEnabled={settings.soundEnabled}
              />
            </div>
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--game">
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="lm-btn lm-btn-sm"
                title={t('Import FEN / PGN')}
              >
                <Upload className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowArrows((p) => !p)}
                className={`lm-btn lm-btn-sm ${showArrows ? 'lm-btn-hint-active' : ''}`}
                title={t('Engine arrows')}
              >
                <Cpu className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setTree(createInitialTree())}
                className="lm-btn lm-btn-sm"
                title={t('Reset')}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="lm-btn lm-btn-sm"
                title={t('Flip board')}
              >
                <ArrowUpDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={stepBack}
                disabled={!canStepBack}
                className="lm-btn lm-btn-sm"
                title={t('Previous move')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={stepForward}
                disabled={!canStepForward}
                className="lm-btn lm-btn-sm"
                title={t('Next move')}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <aside className="lm-game-side lm-an-side">
          <section className="lm-panel lm-an-panel">
            <div className="lm-panel-header !px-2">
              <div className="lm-tabs lm-tabs--flat">
                <button
                  type="button"
                  onClick={() => setActiveTab('moves')}
                  className={`lm-tab ${activeTab === 'moves' ? 'active' : ''}`}
                >
                  <ListTree className="h-3.5 w-3.5" />
                  <span>{t('Moves')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('engine')}
                  className={`lm-tab ${activeTab === 'engine' ? 'active' : ''}`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{t('Lines')}</span>
                </button>
              </div>
            </div>

            <div className="lm-an-body">
              {activeTab === 'moves' && renderMoveTreeTab()}
              {activeTab === 'engine' && renderEngineLinesTab()}
            </div>

            <div className="lm-move-footer">
              <div className="lm-move-nav">
                <button
                  type="button"
                  onClick={goToStart}
                  disabled={!canStepBack}
                  className="lm-icon-btn"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={stepBack}
                  disabled={!canStepBack}
                  className="lm-icon-btn"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={stepForward}
                  disabled={!canStepForward}
                  className="lm-icon-btn"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={goToEnd}
                  disabled={!canStepForward}
                  className="lm-icon-btn"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>
              <span className="lm-kbd">← / →</span>
            </div>
          </section>
        </aside>
      </div>

      <Modal open={isImportOpen} onClose={() => setIsImportOpen(false)} label={t('Import FEN / PGN')}>
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">FEN / PGN</h2>
          <button type="button" onClick={() => setIsImportOpen(false)} className="lm-icon-btn">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleImportSubmit}>
          <div className="lm-dialog-body">
            <textarea
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder="FEN / PGN"
              className="lm-import-textarea"
              spellCheck={false}
            />
            {importError && (
              <div className="lm-puzzle-banner lm-puzzle-banner--error mt-3">
                <span>{importError}</span>
              </div>
            )}
          </div>
          <div className="lm-dialog-footer">
            <button type="button" onClick={() => setIsImportOpen(false)} className="lm-btn">
              {t('Cancel')}
            </button>
            <button type="submit" className="lm-btn lm-btn-primary">
              {t('Open')}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

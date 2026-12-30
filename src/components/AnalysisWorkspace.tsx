import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpDown,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Eraser,
  Grid,
  ListTree,
  Loader2,
  Menu,
  Scale,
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
import { parsePgn, type ParsedPgn } from '../utils/pgn';
import { playSanMoveSound } from '../utils/sound';
import { lookupCloudEvalMulti } from '../engine/cloudEval';
import { countFenPieces } from '../utils/safeChess';
import {
  isChess960Fen,
  safeVariantChess,
  STANDARD_START_FEN,
  VariantChess,
  type VariantMoveResult,
} from '../utils/chess960';
import { fetchTablebaseData, tablebaseToPvLines } from '../utils/tablebaseApi';
import { BoardTopBar } from './BoardTopBar';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { Modal } from './Modal';
import { OpeningExplorerPanel } from './OpeningExplorerPanel';
import { TablebasePanel } from './TablebasePanel';

type Engine = ReturnType<typeof useStockfish>;
type SideTab = 'moves' | 'engine' | 'explorer' | 'tablebase';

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
  initialSeed?: { id: number; fen?: string; pgn?: string } | null;
  defaultPlayerName?: string;
  onOpenEditor?: (fen: string) => void;
  onBack?: () => void;
}

function createInitialTree(startFen = STANDARD_START_FEN): TreeState {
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
  const chess = safeVariantChess(fen);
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
        firstMove = { from: mv.from, to: mv.to, promotion: mv.promotion };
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
  initialSeed,
  defaultPlayerName,
  onOpenEditor,
  onBack,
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

  const [cloudLines, setCloudLines] = useState<EnginePvLine[]>([]);
  const [cloudDepth, setCloudDepth] = useState(0);
  const [cloudReady, setCloudReady] = useState(false);

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMobileRef = useRef<HTMLButtonElement | null>(null);

  const activeNode = tree.nodes[tree.activeId] ?? tree.nodes['0'];
  const displayedFen = activeNode.fen;
  const displayedChess = useMemo(() => safeVariantChess(displayedFen), [displayedFen]);
  const displayedIsChess960 = useMemo(() => isChess960Fen(displayedFen), [displayedFen]);
  const legalMovesCount = useMemo(() => displayedChess.legalMoveCount(), [displayedChess]);
  const displayedPieceCount = useMemo(() => countFenPieces(displayedFen), [displayedFen]);

  useEffect(() => {
    const container = mobileScrollRef.current;
    const active = activeMobileRef.current;
    if (!container || !active) return;
    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [tree.activeId]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!engineEnabled || displayedChess.isGameOver()) {
        stopBoardMultiPv();
        setCloudLines([]);
        setCloudDepth(0);
        setCloudReady(false);
        return;
      }

      setCloudReady(false);
      const pvCount = Math.min(5, Math.max(1, legalMovesCount));

      const [cloudResult, tbResult] = await Promise.all([
        lookupCloudEvalMulti(displayedFen, pvCount),
        displayedPieceCount <= 7 ? fetchTablebaseData(displayedFen) : null,
      ]);

      if (cancelled) return;

      if (tbResult) {
        const tbLines = tablebaseToPvLines(displayedFen, tbResult);
        if (tbLines.length > 0) {
          setCloudLines(tbLines);
          setCloudDepth(99);
          setCloudReady(true);
          stopBoardMultiPv();
          return;
        }
      }

      if (cloudResult && cloudResult.length >= pvCount) {
        const maxDepth = Math.max(...cloudResult.map((l) => l.depth ?? 0));
        if (maxDepth >= 22) {
          const lines: EnginePvLine[] = cloudResult.map((l) => ({
            multipv: l.multipv,
            depth: l.depth ?? 0,
            evalInfo: l.evalInfo ?? { type: 'cp', value: 0 },
            pv: l.pv,
          }));
          setCloudLines(lines);
          setCloudDepth(maxDepth);
          setCloudReady(true);
          stopBoardMultiPv();
          return;
        }
      }

      setCloudLines([]);
      setCloudDepth(0);
      setCloudReady(false);

      // Local Stockfish refinement only makes sense once the engine is ready;
      // Cloud Eval / Tablebase above do not depend on it.
      if (!isEngineReady) return;
      analyzeBoardMultiPv(displayedFen, pvCount, 18, displayedIsChess960);
    }

    void run();

    return () => {
      cancelled = true;
      stopBoardMultiPv();
    };
  }, [
    analyzeBoardMultiPv,
    displayedChess,
    displayedFen,
    displayedIsChess960,
    displayedPieceCount,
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
    if (cloudReady && cloudLines.length > 0) {
      return cloudLines[0].evalInfo;
    }
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    return analysisLines[0]?.evalInfo ?? evalInfo;
  }, [analysisLines, cloudLines, cloudReady, displayedChess, engineEnabled, evalInfo]);

    const sourceLines = cloudReady && cloudLines.length > 0 ? cloudLines : analysisLines;

  const formattedLines = useMemo(() => {
    if (!engineEnabled || displayedChess.isGameOver()) return [];
    return sourceLines
      .slice(0, 5)
      .map((_l) => convertPvLine(displayedFen, _l, settings.figurineNotation));
  }, [sourceLines, displayedChess, displayedFen, engineEnabled, settings.figurineNotation]);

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

  const effectiveDepth = cloudReady ? cloudDepth : analysisDepth;
  const isDeepEnough = effectiveDepth >= 8;

  const boardShapes = useMemo<BoardShape[]>(() => {
    if (!engineEnabled || !showArrows || topSummaryLines.length === 0 || !isDeepEnough) return [];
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
        brush: 'second-arrow',
      });
    }
    return shapes;
  }, [engineEnabled, showArrows, topSummaryLines, isDeepEnough]);

  const playMoveFromNode = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      const parent = tree.nodes[tree.activeId] ?? tree.nodes['0'];
      const chess = safeVariantChess(parent.fen);
      let mv: VariantMoveResult;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const uci = `${mv.from}${mv.rawTo}${mv.promotion ?? ''}`;
      playSanMoveSound(mv.san, settings.soundEnabled, false);

      setTree((prev) => {
        const cur = prev.nodes[prev.activeId] ?? prev.nodes['0'];
        const existingId = cur.childrenIds.find((cid) => {
          const node = prev.nodes[cid];
          if (!node) return false;
          return node.uci === uci || (node.san === mv.san && node.fen === chess.fen());
        });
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

  const playExplorerMove = useCallback(
    (uci: string) => {
      playUciMove(uci);
    },
    [playUciMove]
  );

  const selectNodeId = useCallback(
    (nextId: string) => {
      setTree((prev) => {
        const nextNode = prev.nodes[nextId];
        if (!nextNode || nextId === prev.activeId) return prev;
        playSanMoveSound(nextNode.san ?? null, settings.soundEnabled);
        return { ...prev, activeId: nextId };
      });
    },
    [settings.soundEnabled]
  );

  const stepBack = useCallback(() => {
    setTree((prev) => {
      const cur = prev.nodes[prev.activeId];
      if (!cur || !cur.parentId) return prev;
      playSanMoveSound(prev.nodes[cur.parentId]?.san ?? null, settings.soundEnabled);
      return { ...prev, activeId: cur.parentId };
    });
  }, [settings.soundEnabled]);

  const stepForward = useCallback(() => {
    setTree((prev) => {
      const cur = prev.nodes[prev.activeId];
      const nextId = cur?.childrenIds[0];
      if (!nextId) return prev;
      playSanMoveSound(prev.nodes[nextId]?.san ?? null, settings.soundEnabled);
      return { ...prev, activeId: nextId };
    });
  }, [settings.soundEnabled]);

  const goToStart = useCallback(() => {
    setTree((prev) => {
      const root = prev.nodes['0'];
      if (prev.activeId === '0') return prev;
      playSanMoveSound(root.san ?? null, settings.soundEnabled);
      return { ...prev, activeId: '0' };
    });
  }, [settings.soundEnabled]);

  const goToEnd = useCallback(() => {
    setTree((prev) => {
      let id = prev.activeId;
      let nextId = id;
      while (prev.nodes[id]?.childrenIds[0]) {
        id = prev.nodes[id].childrenIds[0];
        nextId = id;
      }
      if (nextId === prev.activeId) return prev;
      playSanMoveSound(prev.nodes[nextId]?.san ?? null, settings.soundEnabled);
      return { ...prev, activeId: nextId };
    });
  }, [settings.soundEnabled]);

  useEffect(() => {
    if (isImportOpen || isActionsOpen) return;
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
  }, [isActionsOpen, isImportOpen, stepBack, stepForward]);

  const applyPgnToTree = useCallback((pgn: ParsedPgn) => {
    const next = createInitialTree(pgn.startFen);
    let parentId = '0';
    for (let i = 1; i < pgn.snapshots.length; i++) {
      const snap = pgn.snapshots[i];
      const id = String(next.counter++);
      const promotion = snap.san?.includes('=')
        ? (snap.san.split('=')[1]?.[0]?.toLowerCase() ?? '')
        : '';
      next.nodes[id] = {
        id,
        parentId,
        ply: i,
        san: snap.san,
        uci: snap.from && snap.to ? `${snap.from}${snap.to}${promotion}` : null,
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
  }, []);

  const loadPgnIntoTree = useCallback(
    (rawPgn: string): boolean => {
      const pgn = parsePgn(rawPgn);
      if (!pgn.ok) return false;
      applyPgnToTree(pgn);
      return true;
    },
    [applyPgnToTree]
  );

  useEffect(() => {
    if (!initialSeed) return;
    if (initialSeed.fen) {
      setTree(createInitialTree(initialSeed.fen));
    } else if (initialSeed.pgn) {
      const pgn = parsePgn(initialSeed.pgn);
      if (pgn.ok) applyPgnToTree(pgn);
    }
  }, [initialSeed, applyPgnToTree]);

  const handleImportSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = importText.trim();
    if (!raw) return;

    try {
      const fenChess = new VariantChess(raw);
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
      applyPgnToTree(pgn);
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
              onSelect={selectNodeId}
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
onClick={() => selectNodeId(row.white!.id)}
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
onClick={() => selectNodeId(row.black!.id)}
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
                    onSelect={selectNodeId}
                  />
                ))}

                {splitRow && row.black && (
                  <div className="lm-move-row">
                    <span className="lm-move-num">{row.moveNum}.</span>
                    <span className="lm-move lm-faint">…</span>
                    <button
                      type="button"
onClick={() => selectNodeId(row.black!.id)}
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
                    onSelect={selectNodeId}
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
      <div className={`lm-game lm-game--sheet ${engineEnabled && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <BoardTopBar
            className="lm-mobile-only"
            title={t('Analysis board')}
            subtitle={openingLabel || (engineEnabled && effectiveDepth > 0 ? t('d{depth}', { depth: effectiveDepth }) : undefined)}
            onBack={() => onBack?.()}
            right={
              <>
                <span className="lm-mono text-xs font-bold mr-1">
                  {effectiveEvalInfo ? formatEvalBadge(effectiveEvalInfo) : '—'}
                </span>
                <button
                  type="button"
                  onClick={() => setEngineEnabled((p) => !p)}
                  className={`lm-icon-btn ${engineEnabled ? 'lm-icon-btn--active' : ''}`}
                  title={t('Stockfish')}
                  aria-label={t('Stockfish')}
                >
                  <Cpu className="h-4 w-4" />
                </button>
              </>
            }
          />

          <div
            className={`lm-panel lm-an-topstrip ${
              topSummaryLines.length === 0 ? 'lm-desktop-only' : ''
            }`.trim()}
          >
            <div className="lm-an-topstrip-left lm-desktop-only">
              <button
                type="button"
                onClick={() => setEngineEnabled((p) => !p)}
                className={`lm-icon-btn ${engineEnabled ? 'lm-icon-btn--active' : ''}`}
                title={t('Stockfish')}
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
              <span className="lm-mono text-xs font-bold">
                {effectiveEvalInfo ? formatEvalBadge(effectiveEvalInfo) : '—'}
              </span>
              {engineEnabled && effectiveDepth > 0 && (
                <span className="lm-rating">
                  {t('d{depth}', { depth: effectiveDepth })}
                  {cloudReady ? ` · ${t('Cloud')}` : ''}
                </span>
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
                        onClick={() => selectNodeId(node.id)}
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
                variant={displayedIsChess960 ? 'chess960' : 'standard'}
              />
            </div>
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--analysis lm-toolbar-actions--labeled">
              <button
                type="button"
                onClick={() => setIsActionsOpen(true)}
                className="lm-btn lm-btn-sm"
                title={t('Game actions')}
              >
                <Menu className="h-4 w-4" />
                <span>{t('More')}</span>
              </button>
              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="lm-btn lm-btn-sm"
                title={t('Flip board')}
              >
                <ArrowUpDown className="h-4 w-4" />
                <span>{t('Flip')}</span>
              </button>
              <button
                type="button"
                onClick={stepBack}
                disabled={!canStepBack}
                className="lm-btn lm-btn-sm"
                title={t('Previous move')}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>{t('Prev')}</span>
              </button>
              <button
                type="button"
                onClick={stepForward}
                disabled={!canStepForward}
                className="lm-btn lm-btn-sm"
                title={t('Next move')}
              >
                <ChevronRight className="h-4 w-4" />
                <span>{t('Next')}</span>
              </button>
              {onOpenEditor ? (
                <button
                  type="button"
                  onClick={() => onOpenEditor(displayedFen)}
                  className="lm-btn lm-btn-sm"
                  title={t('Board editor')}
                >
                  <Grid className="h-4 w-4" />
                  <span>{t('Editor')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsImportOpen(true)}
                  className="lm-btn lm-btn-sm"
                  title={t('Import FEN / PGN')}
                >
                  <Upload className="h-4 w-4" />
                  <span>{t('Import')}</span>
                </button>
              )}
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
                <button
                  type="button"
                  onClick={() => setActiveTab('explorer')}
                  className={`lm-tab ${activeTab === 'explorer' ? 'active' : ''}`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>{t('Explorer')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('tablebase')}
                  className={`lm-tab ${activeTab === 'tablebase' ? 'active' : ''}`}
                >
                  <Scale className="h-3.5 w-3.5" />
                  <span>{t('Tablebase')}</span>
                  {displayedPieceCount <= 7 && <span className="lm-dot" />}
                </button>
              </div>
            </div>

            <div className="lm-an-body">
              {activeTab === 'moves' && renderMoveTreeTab()}
              {activeTab === 'engine' && renderEngineLinesTab()}
              {activeTab === 'explorer' && (
                <OpeningExplorerPanel
                  fen={displayedFen}
                  figurineNotation={settings.figurineNotation}
                  defaultPlayerName={defaultPlayerName}
                  onPlayMove={playExplorerMove}
                  onLoadPgn={loadPgnIntoTree}
                />
              )}
              {activeTab === 'tablebase' && (
                <TablebasePanel
                  fen={displayedFen}
                  pieceCount={displayedPieceCount}
                  figurineNotation={settings.figurineNotation}
                  onPlayMove={playUciMove}
                />
              )}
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
          <h2 className="lm-dialog-title">{t('FEN / PGN')}</h2>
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
              placeholder={t('FEN / PGN')}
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

      <Modal
        open={isActionsOpen}
        onClose={() => setIsActionsOpen(false)}
        label={t('Game actions')}
        variant="sheet"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Game actions')}</h2>
          <button
            type="button"
            onClick={() => setIsActionsOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-opening-menu-list">
          <button
            type="button"
            onClick={() => {
              setIsActionsOpen(false);
              setIsImportOpen(true);
            }}
            className="lm-opening-menu-item"
          >
            <Upload className="h-4 w-4" />
            <span>{t('Import FEN / PGN')}</span>
          </button>

          {onOpenEditor && (
            <button
              type="button"
              onClick={() => {
                setIsActionsOpen(false);
                onOpenEditor(displayedFen);
              }}
              className="lm-opening-menu-item"
            >
              <Grid className="h-4 w-4" />
              <span>{t('Board editor')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setIsActionsOpen(false);
              setShowArrows((p) => !p);
            }}
            className="lm-opening-menu-item"
          >
            {showArrows ? <Check className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
            <span>{t('Engine arrows')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsActionsOpen(false);
              setTree(createInitialTree());
            }}
            className="lm-opening-menu-item"
          >
            <Eraser className="h-4 w-4" />
            <span>{t('Reset')}</span>
          </button>
        </div>
      </Modal>
    </>
  );
}

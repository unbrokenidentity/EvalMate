import { Chess } from 'chess.js';
import type { BoardShape } from '../types/chess';
import type { OpeningCourse, OpeningLine, OpeningSide } from '../types/openings';

export interface OpeningTreeEdge {
  uci: string;
  san: string;
  fenAfter: string;
  actor: 'player' | 'opponent';
  note?: string;
  mistakeNotes?: Record<string, string>;
  shapes?: BoardShape[];
  altValidUcis?: string[];
  weight: number;
  lineTitles: string[];
  nextNodeId: string;
}

export interface OpeningTreeNode {
  id: string;
  fen: string;
  fenKey: string;
  turn: 'w' | 'b';
  edges: OpeningTreeEdge[];
}

export interface OpeningTree {
  rootId: string;
  side: OpeningSide;
  nodes: Record<string, OpeningTreeNode>;
  totalBranches: number;
}

export function normalizeFenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

function parseUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: (uci.length > 4 ? uci[4] : undefined) as 'q' | 'r' | 'b' | 'n' | undefined,
  };
}

export function getEssentialLines(course: OpeningCourse): OpeningLine[] {
  const firstSection = course.sections[0]?.lines ?? [];
  const allLines = course.sections.flatMap((s) => s.lines);
  if (allLines.length === 0) return [];

  const targetCount = Math.min(5, allLines.length);
  if (firstSection.length >= Math.min(4, allLines.length)) {
    return firstSection.slice(0, targetCount);
  }
  return allLines.slice(0, targetCount);
}

export function collectCourseFenSet(course: OpeningCourse): Set<string> {
  const fens = new Set<string>();
  for (const section of course.sections) {
    for (const line of section.lines) {
      const chess = new Chess();
      fens.add(normalizeFenKey(chess.fen()));
      for (const uci of line.setupMoves ?? []) {
        try {
          chess.move(parseUci(uci));
          fens.add(normalizeFenKey(chess.fen()));
        } catch {
          break;
        }
      }
      for (const step of line.steps) {
        fens.add(normalizeFenKey(step.fenAfter));
      }
    }
  }
  return fens;
}

export function buildOpeningTree(course: OpeningCourse, lines: OpeningLine[]): OpeningTree {
  const startChess = new Chess();
  const rootFen = startChess.fen();
  const rootKey = normalizeFenKey(rootFen);

  const nodes: Record<string, OpeningTreeNode> = {
    [rootKey]: {
      id: rootKey,
      fen: rootFen,
      fenKey: rootKey,
      turn: startChess.turn(),
      edges: [],
    },
  };

  const ensureNode = (fen: string): OpeningTreeNode => {
    const key = normalizeFenKey(fen);
    if (!nodes[key]) {
      const ch = new Chess(fen);
      nodes[key] = {
        id: key,
        fen,
        fenKey: key,
        turn: ch.turn(),
        edges: [],
      };
    }
    return nodes[key];
  };

  for (const line of lines) {
    const chess = new Chess();
    const weight = Math.max(1, line.frequencyPct ?? 10);

    const combinedSteps: Array<{
      uci: string;
      note?: string;
      mistakeNotes?: Record<string, string>;
      shapes?: BoardShape[];
      altValidUcis?: string[];
    }> = [
      ...(line.setupMoves ?? []).map((uci, idx) => ({
        uci,
        note: line.setupNotes?.[idx],
      })),
      ...line.steps.map((s) => ({
        uci: s.uci,
        note: s.note,
        mistakeNotes: s.mistakeNotes,
        shapes: s.shapes,
        altValidUcis: s.altValidUcis,
      })),
    ];

    for (const step of combinedSteps) {
      const fromFen = chess.fen();
      const fromNode = ensureNode(fromFen);
      const turn = chess.turn();
      const actor: 'player' | 'opponent' = turn === course.side ? 'player' : 'opponent';

      let mv;
      try {
        mv = chess.move(parseUci(step.uci));
      } catch {
        break;
      }

      const toFen = chess.fen();
      const toNode = ensureNode(toFen);

      const existing = fromNode.edges.find((e) => e.uci === step.uci);
      if (existing) {
        existing.weight += weight;
        if (!existing.note && step.note) {
          existing.note = step.note;
        }
        if (step.mistakeNotes) {
          existing.mistakeNotes = { ...(existing.mistakeNotes ?? {}), ...step.mistakeNotes };
        }
        if (!existing.shapes && step.shapes) {
          existing.shapes = step.shapes;
        }
        if (step.altValidUcis && step.altValidUcis.length > 0) {
          const mergedAlts = new Set([...(existing.altValidUcis ?? []), ...step.altValidUcis]);
          existing.altValidUcis = Array.from(mergedAlts);
        }
        if (!existing.lineTitles.includes(line.title)) {
          existing.lineTitles.push(line.title);
        }
      } else {
        fromNode.edges.push({
          uci: step.uci,
          san: mv.san,
          fenAfter: toFen,
          actor,
          note: step.note,
          mistakeNotes: step.mistakeNotes ? { ...step.mistakeNotes } : undefined,
          shapes: step.shapes,
          altValidUcis: step.altValidUcis ? [...step.altValidUcis] : undefined,
          weight,
          lineTitles: [line.title],
          nextNodeId: toNode.id,
        });
      }
    }
  }

  for (const node of Object.values(nodes)) {
    node.edges.sort((a, b) => b.weight - a.weight);
  }

  return {
    rootId: rootKey,
    side: course.side,
    nodes,
    totalBranches: lines.length,
  };
}

export function pickWeightedOpponentEdge(
  node: OpeningTreeNode,
  visitedEdges: Set<string>,
  lastPickedEdgeKey: string | null
): OpeningTreeEdge | null {
  if (node.edges.length === 0) return null;
  if (node.edges.length === 1) return node.edges[0];

  const unseen = node.edges.filter((e) => !visitedEdges.has(`${node.id}->${e.uci}`));
  let pool = unseen.length > 0 ? unseen : node.edges;

  if (unseen.length === 0 && lastPickedEdgeKey && pool.length > 1) {
    const withoutLast = pool.filter((e) => `${node.id}->${e.uci}` !== lastPickedEdgeKey);
    if (withoutLast.length > 0) {
      pool = withoutLast;
    }
  }

  const totalWeight = pool.reduce((acc, e) => acc + Math.max(1, e.weight), 0);
  let roll = Math.random() * totalWeight;
  for (const edge of pool) {
    roll -= Math.max(1, edge.weight);
    if (roll <= 0) return edge;
  }
  return pool[0];
}
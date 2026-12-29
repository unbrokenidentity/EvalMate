import { VariantChess, type VariantMoveResult } from '../utils/chess960';
import type {
  BoardShape,
  GameReviewReport,
  MoveClassification,
  MoveEvaluationResult,
  PositionSnapshot,
} from '../types/chess';

const ERROR_CLASSIFICATIONS: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

const REFUTATION_CLASSIFICATIONS: ReadonlySet<MoveClassification> = new Set([
  'mistake',
  'miss',
  'blunder',
]);

export function buildReviewShapes(
  snapshot: PositionSnapshot | null | undefined,
  showBestArrow: boolean
): BoardShape[] {
  if (!snapshot?.classification) return [];
  const shapes: BoardShape[] = [];

  if (showBestArrow && ERROR_CLASSIFICATIONS.has(snapshot.classification) && snapshot.bestMove) {
    const best = snapshot.bestMove;
    if (best.from !== snapshot.from || best.to !== snapshot.to) {
      shapes.push({ orig: best.from, dest: best.to, brush: 'best-arrow' });
    }
  }

  if (REFUTATION_CLASSIFICATIONS.has(snapshot.classification) && snapshot.refutationPv?.length) {
    const match = snapshot.refutationPv[0].match(/^([a-h][1-8])([a-h][1-8])/);
    if (match) {
      shapes.push({ orig: match[1], dest: match[2], brush: 'refutation-arrow' });
    }
  }

  return shapes;
}

export function withMoveEvaluation(
  snapshot: PositionSnapshot,
  result: MoveEvaluationResult
): PositionSnapshot {
  return {
    ...snapshot,
    classification: result.classification,
    classificationReason: result.reason,
    bestMoveSan: result.bestMoveSan,
    bestMove: result.bestMove ?? null,
    refutationPv: result.refutationPv ?? [],
    evalAfter: result.evalAfter ?? null,
    openingName: result.openingName,
  };
}

export function applyReviewReportToSnapshots(
  snapshots: PositionSnapshot[],
  report: GameReviewReport
): PositionSnapshot[] {
  return snapshots.map((snap, idx) => ({
    ...snap,
    classification: report.classifications[idx] ?? snap.classification,
    classificationReason: report.reasons[idx] ?? snap.classificationReason,
    bestMoveSan: report.bestMovesSan[idx] ?? snap.bestMoveSan,
    bestMove: report.bestMoves[idx] ?? snap.bestMove ?? null,
    refutationPv: report.refutationPvs[idx] ?? snap.refutationPv,
    evalAfter: report.evalTimeline[idx] ?? snap.evalAfter ?? null,
  }));
}

export function snapshotsFromUci(fen: string, uciMoves: string[]): PositionSnapshot[] {
  const results: PositionSnapshot[] = [];
  if (uciMoves.length === 0) return results;

  try {
    const chess = new VariantChess(fen);
    for (const uci of uciMoves) {
      const match = uci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?/);
      if (!match) break;
      let mv: VariantMoveResult;
      try {
        mv = chess.move({
          from: match[1],
          to: match[2],
          promotion: (match[3] as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
        });
      } catch {
        break;
      }
      results.push({
        fen: chess.fen(),
        san: mv.san,
        from: mv.from,
        to: mv.to,
        classification: null,
        classificationReason: null,
        bestMoveSan: null,
        openingName: null,
        timeMs: null,
      });
    }
  } catch {
    return [];
  }

  return results;
}

export function snapshotsFromBestMove(
  fenBefore: string,
  bestMove: { from: string; to: string; promotion?: string }
): PositionSnapshot | null {
  try {
    const chess = new VariantChess(fenBefore);
    const mv = chess.move({
      from: bestMove.from,
      to: bestMove.to,
      promotion: (bestMove.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
    });
    return {
      fen: chess.fen(),
      san: mv.san,
      from: mv.from,
      to: mv.to,
      classification: null,
      classificationReason: null,
      bestMoveSan: null,
      openingName: null,
      timeMs: null,
    };
  } catch {
    return null;
  }
}

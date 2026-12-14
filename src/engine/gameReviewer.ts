import { Chess } from 'chess.js';
import { tr } from '../i18n/locales';
import type {
  ClassificationCounts,
  GameReviewReport,
  MoveClassification,
  PositionSnapshot,
} from '../types/chess';
import {
  calcMoveAccuracy,
  calcSideAccuracy,
  evalToWinPct,
  evaluateMove,
  type AccuracyEntry,
} from '../utils/moveEvaluation';
import { loadOpeningBook, lookupOpening } from '../utils/openingBook';
import { getTerminalEval, type CachedEval } from './evalCache';

interface BuildGameReviewParams {
  snapshots: PositionSnapshot[];
  resignedSide: 'w' | 'b' | null;
  evaluateFen: (fen: string) => Promise<CachedEval>;
  isFenCached: (fen: string) => boolean;
  isCancelled: () => boolean;
  onProgress: (percent: number, currentPly: number, totalPlies: number) => void;
}

function createEmptyCounts(): ClassificationCounts {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

function resolveResultSummary(
  snapshots: PositionSnapshot[],
  totalPlies: number,
  resignedSide: 'w' | 'b' | null
): { resultTitle: string; resultSubtitle: string } {
  const chess = new Chess(snapshots[0]?.fen);
  for (let i = 1; i < snapshots.length; i++) {
    const snap = snapshots[i];
    if (!snap.from || !snap.to) continue;
    try {
      const promoMatch = snap.san?.match(/=([QRBN])/i);
      chess.move({
        from: snap.from,
        to: snap.to,
        promotion: (promoMatch ? promoMatch[1].toLowerCase() : undefined) as
          | 'q'
          | 'r'
          | 'b'
          | 'n'
          | undefined,
      });
    } catch {
      try {
        chess.load(snapshots[snapshots.length - 1].fen);
      } catch {
        // fallback if snapshot history cannot be replayed from start
      }
      break;
    }
  }

  if (resignedSide) {
    const winner = resignedSide === 'w' ? tr('Black') : tr('White');
    return {
      resultTitle: tr('{winner} Won', { winner }),
      resultSubtitle: tr('By resignation'),
    };
  }
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? tr('Black') : tr('White');
    return {
      resultTitle: tr('{winner} Won', { winner }),
      resultSubtitle: tr('By checkmate'),
    };
  }
  if (chess.isStalemate()) {
    return { resultTitle: tr('Draw'), resultSubtitle: tr('By stalemate') };
  }
  if (chess.isThreefoldRepetition()) {
    return { resultTitle: tr('Draw'), resultSubtitle: tr('By threefold repetition') };
  }
  if (chess.isInsufficientMaterial()) {
    return { resultTitle: tr('Draw'), resultSubtitle: tr('By insufficient material') };
  }
  if (chess.isDraw()) {
    return { resultTitle: tr('Draw'), resultSubtitle: tr('By 50-move rule') };
  }

  return {
    resultTitle: tr('Game Complete'),
    resultSubtitle: tr('{count} half-moves analyzed', { count: totalPlies }),
  };
}

export async function buildGameReviewReport({
  snapshots,
  resignedSide,
  evaluateFen,
  isFenCached,
  isCancelled,
  onProgress,
}: BuildGameReviewParams): Promise<GameReviewReport | null> {
  await loadOpeningBook();
  if (isCancelled()) return null;

  const totalPositions = snapshots.length;
  const totalPlies = Math.max(0, totalPositions - 1);
  const evals: CachedEval[] = [];

  onProgress(0, 0, totalPlies);

  for (let i = 0; i < totalPositions; i++) {
    if (isCancelled()) return null;

    const fen = snapshots[i].fen;
    const wasCached = isFenCached(fen);
    const res = await evaluateFen(fen);

    if (isCancelled()) return null;

    evals.push(res);
    const pct = Math.round(((i + 1) / totalPositions) * 100);
    onProgress(pct, Math.min(i, totalPlies), totalPlies);

    if (wasCached) {
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
  }

  if (isCancelled()) return null;

  const whiteCounts = createEmptyCounts();
  const blackCounts = createEmptyCounts();
  const whiteAccuracies: AccuracyEntry[] = [];
  const blackAccuracies: AccuracyEntry[] = [];
  const classifications: Array<MoveClassification | null> = [null];
  const reasons: Array<string | null> = [null];
  const bestMovesSan: Array<string | null> = [null];
  let lastOpeningName: string | null = null;
  let whiteHasAnyMove = false;
  let blackHasAnyMove = false;

  for (let i = 1; i < snapshots.length; i++) {
    const snap = snapshots[i];
    const prev = snapshots[i - 1];
    const moverColor: 'w' | 'b' = prev.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const promoMatch = snap.san?.match(/=([QRBN])/i);
    const promo = promoMatch ? promoMatch[1].toLowerCase() : undefined;

    const terminalAfter = getTerminalEval(snap.fen);
    const openingName = terminalAfter ? null : lookupOpening(snap.fen);
    if (openingName) {
      lastOpeningName = openingName;
    }

    const before = evals[i - 1];
    const after = evals[i];

    const result = evaluateMove({
      fenBefore: prev.fen,
      fenAfter: snap.fen,
      playedFrom: snap.from ?? '',
      playedTo: snap.to ?? '',
      playedPromotion: promo,
      playedSan: snap.san ?? '',
      playerColor: moverColor,
      before,
      after,
      openingName,
    });

    classifications.push(result.classification);
    reasons.push(result.reason);
    bestMovesSan.push(result.bestMoveSan);

    const playedUci = `${snap.from ?? ''}${snap.to ?? ''}${promo ?? ''}`;
    const bestUci = before.bestMove
      ? `${before.bestMove.from}${before.bestMove.to}${before.bestMove.promotion ?? ''}`
      : '';
    const isTopMove = Boolean(
      before.bestMove && (playedUci === bestUci || playedUci.slice(0, 4) === bestUci.slice(0, 4))
    );

    const winBefore = evalToWinPct(before.evalInfo, moverColor);
    const winAfter = evalToWinPct(after.evalInfo, moverColor);
    const acc = calcMoveAccuracy(before.evalInfo, after.evalInfo, moverColor, isTopMove);

    if (moverColor === 'w') {
      whiteHasAnyMove = true;
      whiteCounts[result.classification] += 1;
      if (result.classification !== 'book') {
        whiteAccuracies.push({ accuracy: acc, winBefore, winAfter });
      }
    } else {
      blackHasAnyMove = true;
      blackCounts[result.classification] += 1;
      if (result.classification !== 'book') {
        blackAccuracies.push({ accuracy: acc, winBefore, winAfter });
      }
    }
  }

  const { resultTitle, resultSubtitle } = resolveResultSummary(snapshots, totalPlies, resignedSide);

  return {
    white: {
      accuracy: calcSideAccuracy(whiteAccuracies, whiteHasAnyMove),
      counts: whiteCounts,
      totalMoves: whiteHasAnyMove ? Math.max(whiteAccuracies.length, whiteCounts.book) : 0,
    },
    black: {
      accuracy: calcSideAccuracy(blackAccuracies, blackHasAnyMove),
      counts: blackCounts,
      totalMoves: blackHasAnyMove ? Math.max(blackAccuracies.length, blackCounts.book) : 0,
    },
    evalTimeline: evals.map((e) => e.evalInfo),
    classifications,
    reasons,
    bestMovesSan,
    openingName: lastOpeningName,
    resultTitle,
    resultSubtitle,
  };
}
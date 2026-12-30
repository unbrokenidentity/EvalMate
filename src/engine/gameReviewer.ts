import { tr } from '../i18n/locales';
import { VariantChess, getVariantPositionInfo } from '../utils/chess960';
import type {
  BestMove,
  ClassificationCounts,
  GameReviewReport,
  MoveClassification,
  PositionSnapshot,
  SidePhaseBreakdown,
} from '../types/chess';
import {
  calcAccuracyFromLoss,
  calcSideAccuracy,
  estimateGameRating,
  evalToExpectedPoints,
  evalToSignedCp,
  evaluateMove,
  getGamePhase,
  isGenuineSacrifice,
  type AccuracyEntry,
  type GamePhase,
} from '../utils/moveEvaluation';
import { isBookMove, loadOpeningBook, lookupOpening } from '../utils/openingBook';

import { getTerminalEval, type CachedEval } from './evalCache';

export interface PartialMoveUpdate {
  ply: number;
  totalPlies: number;
  evalAfter: CachedEval;
  result: ReturnType<typeof evaluateMove>;
}

export interface ReviewFenEvalOptions {
  multiPv: 1 | 2;
  depth?: number;
  isCancelled: () => boolean;
  onProgress: (completed: number, total: number) => void;
  onFenEvaluated?: (index: number, result: CachedEval | null) => void;
}

export interface BuildGameReviewParams {
  snapshots: PositionSnapshot[];
  resignedSide: 'w' | 'b' | null;
  flaggedSide?: 'w' | 'b' | null;
  chess960?: boolean;
  baseDepth?: number;
  evaluateFens?: (
    fens: string[],
    options: ReviewFenEvalOptions
  ) => Promise<Array<CachedEval | null>>;
  evaluateFen?: (fen: string) => Promise<CachedEval>;
  isCancelled: () => boolean;
  onProgress: (percent: number, currentPly: number, totalPlies: number) => void;
  onPartial?: (updates: PartialMoveUpdate[], currentPly: number, totalPlies: number) => void;
}

type PhaseEntries = Record<GamePhase, AccuracyEntry[]>;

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

function createEmptyEval(): CachedEval {
  return {
    evalInfo: { type: 'cp', value: 0 },
    bestMove: null,
    secondBestEval: null,
    pv: [],
    depth: 0,
    hasMultiPv: false,
  };
}

function createPhaseEntries(): PhaseEntries {
  return { opening: [], middlegame: [], endgame: [] };
}

function buildPhaseBreakdown(entries: PhaseEntries): SidePhaseBreakdown {
  const make = (list: AccuracyEntry[]) => ({
    accuracy: calcSideAccuracy(list, list.length > 0),
    moves: list.length,
  });
  return {
    opening: make(entries.opening),
    middlegame: make(entries.middlegame),
    endgame: make(entries.endgame),
  };
}

function resolveResultSummary(
  snapshots: PositionSnapshot[],
  totalPlies: number,
  resignedSide: 'w' | 'b' | null,
  flaggedSide?: 'w' | 'b' | null
): { resultTitle: string; resultSubtitle: string } {
  const chess = new VariantChess(snapshots[0]?.fen);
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
      break;
    }
  }

  if (flaggedSide) {
    const winner = flaggedSide === 'w' ? tr('Black') : tr('White');
    return {
      resultTitle: tr('{winner} Won', { winner }),
      resultSubtitle: tr('By flag'),
    };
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
  flaggedSide,
  chess960 = false,
  baseDepth = 14,
  evaluateFens,
  evaluateFen,
  isCancelled,
  onProgress,
  onPartial,
}: BuildGameReviewParams): Promise<GameReviewReport | null> {
  const evaluateBatch = async (
    batchFens: string[],
    options: ReviewFenEvalOptions
  ): Promise<Array<CachedEval | null>> => {
    if (evaluateFens) return evaluateFens(batchFens, options);
    if (!evaluateFen) {
      throw new TypeError('buildGameReviewReport requires evaluateFens or evaluateFen');
    }
    const results: Array<CachedEval | null> = [];
    for (let i = 0; i < batchFens.length; i++) {
      if (options.isCancelled()) break;
      const result = await evaluateFen(batchFens[i]);
      if (options.isCancelled()) break;
      results.push(result);
      options.onFenEvaluated?.(i, result);
      options.onProgress(i + 1, batchFens.length);
    }
    while (results.length < batchFens.length) results.push(null);
    return results;
  };

  await loadOpeningBook();
  if (isCancelled()) return null;

  const totalPositions = snapshots.length;
  const totalPlies = Math.max(0, totalPositions - 1);
  onProgress(0, 0, totalPlies);

  const pass1Results: Array<CachedEval | null> = new Array(snapshots.length).fill(null);
  let nextPartialPly = 1;
  const partialUpdates: PartialMoveUpdate[] = [];
  const flushPartialMoves = () => {
    while (
      nextPartialPly <= totalPlies &&
      pass1Results[nextPartialPly - 1] &&
      pass1Results[nextPartialPly]
    ) {
      const i = nextPartialPly;
      const snap = snapshots[i];
      const prev = snapshots[i - 1];
      const before = pass1Results[i - 1]!;
      const after = pass1Results[i]!;
      const moverColor: 'w' | 'b' = prev.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const terminalAfter = getTerminalEval(snap.fen);
      const openingAtPly = terminalAfter ? null : lookupOpening(snap.fen);
      const promo = snap.san?.match(/=([QRBN])/i)?.[1].toLowerCase();
      const playedUci = `${snap.from ?? ''}${snap.to ?? ''}${promo ?? ''}`;
      const bestUci = before.bestMove
        ? `${before.bestMove.from}${before.bestMove.to}${before.bestMove.promotion ?? ''}`
        : '';
      const isTopMove = Boolean(before.bestMove && snap.from && snap.to && playedUci === bestUci);
      const epBefore = evalToExpectedPoints(before.evalInfo, moverColor);
      const epAfter = evalToExpectedPoints(after.evalInfo, moverColor);
      const epLoss = isTopMove ? 0 : Math.max(0, epBefore - epAfter);
      const signedAfterCp = evalToSignedCp(after.evalInfo, moverColor);
      const lowBookLoss =
        epLoss <= 0.035 &&
        signedAfterCp > -110 &&
        !(after.evalInfo.type === 'mate' && signedAfterCp < 0);
      const inPolyglotBook = isBookMove(prev.fen, playedUci);
      const hasTheoryMatch = inPolyglotBook || Boolean(openingAtPly);
      const bookApplies = Boolean(i <= 24 && lowBookLoss && hasTheoryMatch);
      const openingName = bookApplies ? (openingAtPly ?? tr('Opening theory')) : null;
      const result = evaluateMove({
        fenBefore: prev.fen,
        fenAfter: snap.fen,
        playedFrom: snap.from ?? '',
        playedTo: snap.to ?? '',
        playedPromotion: promo,
        playedSan: snap.san ?? '',
        playerColor: moverColor,
        chess960,
        before,
        after,
        openingName,
        prevMoveTo: prev.to ?? null,
      });
      partialUpdates.push({ ply: i, totalPlies, evalAfter: after, result });
      nextPartialPly += 1;
    }
    if (partialUpdates.length) {
      onPartial?.(partialUpdates.splice(0), nextPartialPly - 1, totalPlies);
    }
  };

  const fens = snapshots.map((snap) => snap.fen);
  const pass1 = await evaluateBatch(fens, {
    multiPv: 1,
    isCancelled,
    onFenEvaluated: (index, result) => {
      if (isCancelled()) return;
      pass1Results[index] = result ?? createEmptyEval();
      if (onPartial) flushPartialMoves();
    },
    onProgress: (completed, total) => {
      const pct = total > 0 ? Math.round((completed / total) * 85) : 85;
      onProgress(pct, Math.min(completed, totalPlies), totalPlies);
    },
  });
  if (isCancelled()) return null;
  for (let i = 0; i < totalPositions; i++) {
    if (!pass1Results[i]) pass1Results[i] = pass1[i] ?? createEmptyEval();
  }
  flushPartialMoves();
  const evals: CachedEval[] = pass1.map((res) => res ?? createEmptyEval());

  const bookOpeningNames: Array<string | null> = new Array<string | null>(
    snapshots.length
  ).fill(null);
  const pass2FenToSnapshotIndices = new Map<string, number[]>();
  let lastOpeningName: string | null = null;

  for (let i = 1; i < snapshots.length; i++) {
    const snap = snapshots[i];
    const prev = snapshots[i - 1];
    const moverColor: 'w' | 'b' = prev.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const before = evals[i - 1];
    const after = evals[i];

    const terminalAfter = getTerminalEval(snap.fen);
    const openingAtPly = terminalAfter ? null : lookupOpening(snap.fen);

    const promoMatch = snap.san?.match(/=([QRBN])/i);
    const promo = promoMatch ? promoMatch[1].toLowerCase() : undefined;
    const playedUci = `${snap.from ?? ''}${snap.to ?? ''}${promo ?? ''}`;
    const bestUci = before.bestMove
      ? `${before.bestMove.from}${before.bestMove.to}${before.bestMove.promotion ?? ''}`
      : '';
    const isTopMove = Boolean(before.bestMove && snap.from && snap.to && playedUci === bestUci);

    const epBeforeRaw = evalToExpectedPoints(before.evalInfo, moverColor);
    const epAfterRaw = evalToExpectedPoints(after.evalInfo, moverColor);
    const epLossRaw = isTopMove ? 0 : Math.max(0, epBeforeRaw - epAfterRaw);
    const signedAfterCp = evalToSignedCp(after.evalInfo, moverColor);
    const lowBookLoss =
      epLossRaw <= 0.035 &&
      signedAfterCp > -110 &&
      !(after.evalInfo.type === 'mate' && signedAfterCp < 0);
    const inPolyglotBook = isBookMove(prev.fen, playedUci);
    const hasTheoryMatch = inPolyglotBook || Boolean(openingAtPly);
    const bookApplies = Boolean(i <= 24 && lowBookLoss && hasTheoryMatch);
    if (bookApplies) {
      if (openingAtPly) lastOpeningName = openingAtPly;
      bookOpeningNames[i] = openingAtPly ?? lastOpeningName ?? tr('Opening theory');
    }

    const isCandidateSacrifice =
      !bookApplies &&
      epAfterRaw >= 0.38 &&
      epLossRaw <= 0.04 &&
      Boolean(snap.from && snap.to) &&
      isGenuineSacrifice(prev.fen, snap.fen, snap.from!, snap.to!, moverColor, chess960);
    const isTrivialRecap = Boolean(prev.to && snap.to && prev.to === snap.to);
    const criticalEvalBand = epBeforeRaw >= 0.18 && epBeforeRaw <= 0.88 && epAfterRaw >= 0.40;
    const needsPass2 =
      isCandidateSacrifice ||
      (!bookApplies && !isTrivialRecap && (isTopMove || epLossRaw <= 0.008) && criticalEvalBand);
    if (needsPass2) {
      let legalCount = 0;
      const posInfo = getVariantPositionInfo(prev.fen);
      if (posInfo) {
        for (const targets of posInfo.dests.values()) legalCount += targets.length;
      }
      if (legalCount >= 4 || isCandidateSacrifice) {
        const snapshotIndex = i - 1;
        const existing = pass2FenToSnapshotIndices.get(prev.fen);
        if (existing) {
          if (!existing.includes(snapshotIndex)) existing.push(snapshotIndex);
        } else {
          pass2FenToSnapshotIndices.set(prev.fen, [snapshotIndex]);
        }
        if (isCandidateSacrifice && !terminalAfter) {
          const afterExisting = pass2FenToSnapshotIndices.get(snap.fen);
          if (afterExisting) {
            if (!afterExisting.includes(i)) afterExisting.push(i);
          } else {
            pass2FenToSnapshotIndices.set(snap.fen, [i]);
          }
        }
      }
    }
  }

  if (pass2FenToSnapshotIndices.size > 0) {
    const pass2Fens = Array.from(pass2FenToSnapshotIndices.keys());
    const pass2Results = await evaluateBatch(pass2Fens, {
      multiPv: 2,
      depth: Math.max(15, baseDepth + 1),
      isCancelled,
      onProgress: (completed, total) => {
        const pct = total > 0 ? 85 + Math.round((completed / total) * 15) : 100;
        onProgress(Math.min(100, pct), totalPlies, totalPlies);
      },
    });
    if (isCancelled()) return null;
    for (let idx = 0; idx < pass2Fens.length; idx++) {
      const result = pass2Results[idx];
      if (!result) continue;
      const snapshotIndices = pass2FenToSnapshotIndices.get(pass2Fens[idx]);
      if (!snapshotIndices) continue;
      for (const snapshotIndex of snapshotIndices) {
        evals[snapshotIndex] = result;
      }
    }
  }

  onProgress(100, totalPlies, totalPlies);
  if (isCancelled()) return null;

  const whiteCounts = createEmptyCounts();
  const blackCounts = createEmptyCounts();
  const whiteAccuracies: AccuracyEntry[] = [];
  const blackAccuracies: AccuracyEntry[] = [];
  const whitePhaseEntries = createPhaseEntries();
  const blackPhaseEntries = createPhaseEntries();
  const classifications: Array<MoveClassification | null> = [null];
  const reasons: Array<string | null> = [null];
  const bestMovesSan: Array<string | null> = [null];
  const bestMoves: Array<BestMove | null> = [null];
  const refutationPvs: string[][] = [[]];
  let whiteHasAnyMove = false;
  let blackHasAnyMove = false;
  const driftTracker = { w: 0, b: 0 };

  for (let i = 1; i < snapshots.length; i++) {
    if (isCancelled()) return null;

    const snap = snapshots[i];
    const prev = snapshots[i - 1];
    const moverColor: 'w' | 'b' = prev.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const promoMatch = snap.san?.match(/=([QRBN])/i);
    const promo = promoMatch ? promoMatch[1].toLowerCase() : undefined;

    const before = evals[i - 1];
    const after = evals[i];

    const playedUci = `${snap.from ?? ''}${snap.to ?? ''}${promo ?? ''}`;
    const bestUci = before.bestMove
      ? `${before.bestMove.from}${before.bestMove.to}${before.bestMove.promotion ?? ''}`
      : '';
    const isTopMove = Boolean(before.bestMove && snap.from && snap.to && playedUci === bestUci);

    const epBeforeRaw = evalToExpectedPoints(before.evalInfo, moverColor);
    const epAfterRaw = evalToExpectedPoints(after.evalInfo, moverColor);

    let forceInaccuracyDrift = false;
    const rawEpLossForDrift = isTopMove ? 0 : Math.max(0, epBeforeRaw - epAfterRaw);
    if (bookOpeningNames[i] || rawEpLossForDrift >= 0.05) {
      driftTracker[moverColor] = 0;
    } else if (rawEpLossForDrift >= 0.015) {
      driftTracker[moverColor] += rawEpLossForDrift;
      if (driftTracker[moverColor] >= 0.07) {
        forceInaccuracyDrift = true;
        driftTracker[moverColor] = 0;
      }
    } else if (epAfterRaw >= epBeforeRaw) {
      driftTracker[moverColor] = Math.max(0, driftTracker[moverColor] - 0.02);
    }

    const result = evaluateMove({
      fenBefore: prev.fen,
      fenAfter: snap.fen,
      playedFrom: snap.from ?? '',
      playedTo: snap.to ?? '',
      playedPromotion: promo,
      playedSan: snap.san ?? '',
      playerColor: moverColor,
      chess960,
      before,
      after,
      openingName: bookOpeningNames[i],
      prevMoveTo: prev.to ?? null,
      forceInaccuracyDrift,
    });

    classifications.push(result.classification);
    reasons.push(result.reason);
    bestMovesSan.push(result.bestMoveSan);
    bestMoves.push(before.bestMove ?? null);
    refutationPvs.push(result.refutationPv ?? after.pv.slice(0, 8));

    const epLoss = Math.max(0, result.epLoss ?? (isTopMove ? 0 : epBeforeRaw - epAfterRaw));
    const epBefore = result.epBefore ?? epBeforeRaw;
    const epAfter = result.epAfter ?? epAfterRaw;
    const accuracy = isTopMove ? 100 : calcAccuracyFromLoss(epLoss);
    const phase = getGamePhase(i, prev.fen);

    if (moverColor === 'w') {
      whiteHasAnyMove = true;
      whiteCounts[result.classification] += 1;
      if (result.classification !== 'book') {
        const entry: AccuracyEntry = { accuracy, epBefore, epAfter };
        whiteAccuracies.push(entry);
        whitePhaseEntries[phase].push(entry);
      }
    } else {
      blackHasAnyMove = true;
      blackCounts[result.classification] += 1;
      if (result.classification !== 'book') {
        const entry: AccuracyEntry = { accuracy, epBefore, epAfter };
        blackAccuracies.push(entry);
        blackPhaseEntries[phase].push(entry);
      }
    }
  }

  if (isCancelled()) return null;

  const whiteAccuracy = calcSideAccuracy(whiteAccuracies, whiteHasAnyMove);
  const blackAccuracy = calcSideAccuracy(blackAccuracies, blackHasAnyMove);
  const { resultTitle, resultSubtitle } = resolveResultSummary(snapshots, totalPlies, resignedSide, flaggedSide);

  return {
    white: {
      accuracy: whiteAccuracy,
      counts: whiteCounts,
      totalMoves: whiteHasAnyMove ? Math.max(whiteAccuracies.length, whiteCounts.book) : 0,
      gameRating: estimateGameRating(whiteAccuracy),
    },
    black: {
      accuracy: blackAccuracy,
      counts: blackCounts,
      totalMoves: blackHasAnyMove ? Math.max(blackAccuracies.length, blackCounts.book) : 0,
      gameRating: estimateGameRating(blackAccuracy),
    },
    evalTimeline: evals.map((e) => e.evalInfo),
    classifications,
    reasons,
    bestMovesSan,
    bestMoves,
    refutationPvs,
    phases: {
      white: buildPhaseBreakdown(whitePhaseEntries),
      black: buildPhaseBreakdown(blackPhaseEntries),
    },
    openingName: lastOpeningName,
    resultTitle,
    resultSubtitle,
    reviewVersion: 5,
  };
}

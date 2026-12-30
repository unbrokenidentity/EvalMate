import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BestMove,
  BotPreset,
  EnginePvLine,
  EvalInfo,
  GameReviewReport,
  MoveEvaluationResult,
  PositionSnapshot,
  ReviewDepth,
} from '../types/chess';
import { selectPersonalityMove, type CandidateMove } from '../utils/botPersonality';
import { evalToExpectedPoints, evaluateMove } from '../utils/moveEvaluation';
import { isBookMove, lookupOpening } from '../utils/openingBook';
import { safeVariantChess } from '../utils/chess960';
import { EvalCache, getTerminalEval, type CachedEval } from '../engine/evalCache';
import { buildGameReviewReport, type PartialMoveUpdate, type ReviewFenEvalOptions } from '../engine/gameReviewer';
import { getCachedCloudEval, lookupCloudEval } from '../engine/cloudEval';
import { tr } from '../i18n/locales';
import { ReviewWorkerPool } from '../engine/reviewPool';
import {
  createUciWorker,
  normalizeScoreToWhite,
  parseInfoLine,
  getRecommendedThreads,
  parseUciMove,
  type UciWorker,
} from '../engine/uci';

const LIVE_EVAL_DEPTH = 11;

interface BotRequest {
  fen: string;
  preset: BotPreset;
  onMove: (from: string, to: string, promotion?: string) => void;
  minDelayMs?: number;
  chess960?: boolean;
}

interface ActiveBotRequest extends BotRequest {
  reqId: number;
  startedAt: number;
  candidates: Map<number, CandidateMove>;
}

interface HintRequest {
  fen: string;
  onHint: (move: BestMove | null) => void;
}

interface AnalysisTask {
  fenBefore: string;
  fenAfter: string;
  playedFrom: string;
  playedTo: string;
  playedPromotion?: string;
  playedSan: string;
  playerColor: 'w' | 'b';
  chess960?: boolean;
  onComplete: (result: MoveEvaluationResult) => void;
}

interface ActiveAnalysisStep {
  task: AnalysisTask | null;
  step: 'before' | 'after' | 'single';
  fen: string;
  targetDepth: number;
  latestScore: EvalInfo | null;
  latestPvMove: BestMove | null;
  latestPv: string[];
  latestDepth: number;
  latestSecondScore: EvalInfo | null;
  latestSecondDepth: number;
  evalBefore: CachedEval | null;
  cancelled?: boolean;
  onSingleComplete?: (res: CachedEval) => void;
}

function getBotThinkDelay(fen: string): number {
  const chess = safeVariantChess(fen);
  if (chess.legalMoveCount() <= 1) return 500;
  const inOpening = chess.moveNumber() <= 4;
  const base = inOpening ? 900 : 1500;
  const spread = inOpening ? 900 : 1500;
  return base + Math.random() * spread;
}

function countFenPieces(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}

function resolveReviewDepth(fen: string, baseDepth: number): number {
  return baseDepth + (countFenPieces(fen) <= 8 ? 2 : 0);
}

function terminalCachedEval(evalInfo: EvalInfo): CachedEval {
  return {
    evalInfo,
    bestMove: null,
    secondBestEval: null,
    pv: [],
    depth: 99,
    hasMultiPv: true,
  };
}

export function useStockfish(reviewDepth: ReviewDepth = 14) {
  const reviewDepthRef = useRef<ReviewDepth>(reviewDepth);
  reviewDepthRef.current = reviewDepth;
  const [evalReady, setEvalReady] = useState(false);
  const [engineProgress, setEngineProgress] = useState(0);
  const [evalInfo, setEvalInfo] = useState<EvalInfo | null>({ type: 'cp', value: 20 });
  const [analysisLines, setAnalysisLines] = useState<EnginePvLine[]>([]);
  const [analysisDepth, setAnalysisDepth] = useState(0);

  const engineMilestonesRef = useRef({
    evalUci: false,
    evalReady: false,
    botUci: false,
    botReady: false,
    analysisUci: false,
    analysisReady: false,
  });

  const markEngineMilestone = useCallback(
    (key: keyof typeof engineMilestonesRef.current) => {
      if (engineMilestonesRef.current[key]) return;
      engineMilestonesRef.current[key] = true;
      const m = engineMilestonesRef.current;
      const pct =
        (m.evalUci ? 15 : 0) +
        (m.evalReady ? 18 : 0) +
        (m.botUci ? 15 : 0) +
        (m.botReady ? 18 : 0) +
        (m.analysisUci ? 17 : 0) +
        (m.analysisReady ? 17 : 0);
      setEngineProgress(pct);
    },
    []
  );

  const evalCacheRef = useRef(new EvalCache(512));

  const currentEvalFenRef = useRef('');
  const pendingEvalFenRef = useRef<string | null>(null);
  const pendingEvalChess960Ref = useRef(false);
  const evalChess960Ref = useRef(false);
  const botChess960Ref = useRef(false);
  const latestEvalScoreRef = useRef<EvalInfo | null>(null);
  const latestEvalBestRef = useRef<BestMove | null>(null);
  const latestEvalPvRef = useRef<string[]>([]);
  const latestEvalDepthRef = useRef(0);
  const lastEvalUiUpdateRef = useRef(0);
  const lastSetEvalRef = useRef<EvalInfo | null>({ type: 'cp', value: 20 });
  const evalDebounceTimerRef = useRef<number | null>(null);
  const pendingHintReqRef = useRef<HintRequest | null>(null);
  const evalMultiPvRef = useRef(1);
  const desiredEvalMultiPvRef = useRef(1);
  const evalTargetDepthRef = useRef(LIVE_EVAL_DEPTH);
  const evalLinesMapRef = useRef<Map<number, EnginePvLine>>(new Map());
  const lastLinesUiUpdateRef = useRef(0);

  const ensureBotWorkerRef = useRef<() => void>(() => {});
  const ensureAnalysisWorkerRef = useRef<() => void>(() => {});
  const analysisReadyWaitersRef = useRef<Array<() => void>>([]);

  const botWorkerRef = useRef<UciWorker | null>(null);
  const botSearchingRef = useRef(false);
  const botStopSentRef = useRef(false);
  const activeBotReqRef = useRef<ActiveBotRequest | null>(null);
  const pendingBotReqRef = useRef<BotRequest | null>(null);
  const botRequestIdRef = useRef(0);

  const evalWorkerRef = useRef<UciWorker | null>(null);
  const evalSearchingRef = useRef(false);
  const evalStopSentRef = useRef(false);

  const analysisWorkerRef = useRef<UciWorker | null>(null);
  const analysisMultiPvRef = useRef<1 | 2>(2);
  const analysisChess960Ref = useRef(false);
  const analysisBusyRef = useRef(false);
  const analysisStopSentRef = useRef(false);
  const analysisQueueRef = useRef<AnalysisTask[]>([]);
  const activeAnalysisStepRef = useRef<ActiveAnalysisStep | null>(null);
  const analysisIdleWaiterRef = useRef<(() => void) | null>(null);
  const reviewSessionRef = useRef(0);
  const reviewPoolRef = useRef<ReviewWorkerPool | null>(null);
  const reviewActiveRef = useRef(false);

  const commitEvalUi = useCallback((nextEval: EvalInfo, force = false) => {
    const prev = lastSetEvalRef.current;
    if (prev && prev.type === nextEval.type && prev.value === nextEval.value) return;
    const now = performance.now();
    if (!force && now - lastEvalUiUpdateRef.current < 250) return;
    lastEvalUiUpdateRef.current = now;
    lastSetEvalRef.current = nextEval;
    setEvalInfo(nextEval);
  }, []);

  const commitLinesUi = useCallback((force = false) => {
    const now = performance.now();
    if (!force && now - lastLinesUiUpdateRef.current < 160) return;
    lastLinesUiUpdateRef.current = now;
    const sorted = Array.from(evalLinesMapRef.current.values()).sort(
      (a, b) => a.multipv - b.multipv
    );
    setAnalysisLines(sorted);
  }, []);

  const startEvalSearch = useCallback((fen: string, chess960 = false) => {
    const worker = evalWorkerRef.current;
    if (!worker) return;
    if (evalChess960Ref.current !== chess960) {
      evalChess960Ref.current = chess960;
      worker.post(`setoption name UCI_Chess960 value ${chess960 ? 'true' : 'false'}`);
    }
    if (reviewActiveRef.current) {
      pendingEvalFenRef.current = fen;
      pendingEvalChess960Ref.current = chess960;
      return;
    }

    currentEvalFenRef.current = fen;
    latestEvalScoreRef.current = null;
    latestEvalBestRef.current = null;
    latestEvalPvRef.current = [];
    latestEvalDepthRef.current = 0;
    lastEvalUiUpdateRef.current = 0;
    lastLinesUiUpdateRef.current = 0;
    evalLinesMapRef.current = new Map();
    setAnalysisLines([]);
    setAnalysisDepth(0);

    if (desiredEvalMultiPvRef.current !== evalMultiPvRef.current) {
      evalMultiPvRef.current = desiredEvalMultiPvRef.current;
      worker.post(`setoption name MultiPV value ${evalMultiPvRef.current}`);
    }

    evalSearchingRef.current = true;
    evalStopSentRef.current = false;
    worker.post(`position fen ${fen}`);
    worker.post(`go depth ${evalTargetDepthRef.current}`);
  }, []);

  const startBotSearch = useCallback((req: BotRequest) => {
    const worker = botWorkerRef.current;
    if (!worker) return;

    const reqId = ++botRequestIdRef.current;
    activeBotReqRef.current = {
      ...req,
      reqId,
      startedAt: performance.now(),
      candidates: new Map(),
    };
    botSearchingRef.current = true;
    botStopSentRef.current = false;
    if (botChess960Ref.current !== Boolean(req.chess960)) {
      botChess960Ref.current = Boolean(req.chess960);
      worker.post(`setoption name UCI_Chess960 value ${botChess960Ref.current ? 'true' : 'false'}`);
    }
    worker.post(`setoption name MultiPV value ${req.preset.multiPv}`);
    worker.post(`position fen ${req.fen}`);
    worker.post(`go depth ${req.preset.depth}`);
  }, []);

  const processNextAnalysisRef = useRef<() => void>(() => {});

  const runAnalysisStep = useCallback(
    (
      task: AnalysisTask,
      step: 'before' | 'after',
      fen: string,
      evalBefore: CachedEval | null
    ) => {
      const worker = analysisWorkerRef.current;
      if (!worker || !worker.isReady()) return;

      analysisBusyRef.current = true;
      analysisStopSentRef.current = false;
      const wantChess960 = Boolean(task.chess960);
      if (analysisChess960Ref.current !== wantChess960) {
        analysisChess960Ref.current = wantChess960;
        worker.post(`setoption name UCI_Chess960 value ${wantChess960 ? 'true' : 'false'}`);
      }
      const targetDepth = resolveReviewDepth(fen, LIVE_EVAL_DEPTH);
      const neededMultiPv: 1 | 2 = step === 'before' ? 2 : 1;
      if (analysisMultiPvRef.current !== neededMultiPv) {
        analysisMultiPvRef.current = neededMultiPv;
        worker.post(`setoption name MultiPV value ${neededMultiPv}`);
      }
      activeAnalysisStepRef.current = {
        task,
        step,
        fen,
        targetDepth,
        latestScore: null,
        latestPvMove: null,
        latestPv: [],
        latestDepth: 0,
        latestSecondScore: null,
        latestSecondDepth: 0,
        evalBefore,
      };
      worker.post(`position fen ${fen}`);
      worker.post(`go depth ${targetDepth}`);
    },
    []
  );

  const finalizeAnalysisTask = useCallback(
    (task: AnalysisTask, before: CachedEval, after: CachedEval, openingName: string | null) => {
      let resolvedOpening = openingName;
      if (!resolvedOpening) {
        const moveNum = Number(task.fenBefore.split(' ')[5] ?? '99');
        if (moveNum <= 20) {
          const playedUci = `${task.playedFrom}${task.playedTo}${task.playedPromotion ?? ''}`;
          const inPolyglotBook = isBookMove(task.fenBefore, playedUci);
          const openingAfter = lookupOpening(task.fenAfter);
          if (inPolyglotBook || openingAfter) {
            const epBefore = evalToExpectedPoints(before.evalInfo, task.playerColor);
            const epAfter = evalToExpectedPoints(after.evalInfo, task.playerColor);
            const epLoss = Math.max(0, epBefore - epAfter);
            const afterSigned =
              after.evalInfo.type === 'mate'
                ? after.evalInfo.value > 0
                  ? 100000
                  : -100000
                : after.evalInfo.value;
            const signedAfter = task.playerColor === 'w' ? afterSigned : -afterSigned;
            const notBlunder =
              epLoss <= 0.16 &&
              signedAfter > -220 &&
              !(after.evalInfo.type === 'mate' && signedAfter < 0);
            if (notBlunder) {
              resolvedOpening = openingAfter ?? tr('Opening theory');
            }
          }
        }
      }
      task.onComplete(
        evaluateMove({
          fenBefore: task.fenBefore,
          fenAfter: task.fenAfter,
          playedFrom: task.playedFrom,
          playedTo: task.playedTo,
          playedPromotion: task.playedPromotion,
          playedSan: task.playedSan,
          playerColor: task.playerColor,
          chess960: task.chess960,
          before,
          after,
          openingName: resolvedOpening,
        })
      );
    },
    []
  );

  const processNextAnalysis = useCallback(() => {
    if (analysisBusyRef.current) return;
    if (analysisQueueRef.current.length === 0) return;
    if (!analysisWorkerRef.current?.isReady()) {
      ensureAnalysisWorkerRef.current();
      return;
    }

    const nextTask = analysisQueueRef.current.shift();
    if (!nextTask) return;

    const terminalAfter = getTerminalEval(nextTask.fenAfter);
    const beforeDepth = resolveReviewDepth(nextTask.fenBefore, LIVE_EVAL_DEPTH);
    const afterDepth = resolveReviewDepth(nextTask.fenAfter, LIVE_EVAL_DEPTH);

    const cachedBefore =
      evalCacheRef.current.get(nextTask.fenBefore) ??
      getCachedCloudEval(nextTask.fenBefore) ??
      undefined;
    const cachedAfter =
      evalCacheRef.current.get(nextTask.fenAfter) ??
      getCachedCloudEval(nextTask.fenAfter) ??
      undefined;
    const validBefore =
      cachedBefore && cachedBefore.hasMultiPv && cachedBefore.depth >= beforeDepth
        ? cachedBefore
        : undefined;
    const validAfter =
      cachedAfter && cachedAfter.depth >= afterDepth ? cachedAfter : undefined;

    if (validBefore && (validAfter || terminalAfter)) {
      const afterEval: CachedEval = terminalAfter
        ? {
            evalInfo: terminalAfter,
            bestMove: null,
            secondBestEval: null,
            pv: [],
            depth: 99,
            hasMultiPv: true,
          }
        : validAfter!;
      finalizeAnalysisTask(nextTask, validBefore, afterEval, null);
      processNextAnalysisRef.current();
      return;
    }

    if (validBefore) {
      runAnalysisStep(nextTask, 'after', nextTask.fenAfter, validBefore);
      return;
    }

    runAnalysisStep(nextTask, 'before', nextTask.fenBefore, null);
  }, [finalizeAnalysisTask, runAnalysisStep]);

  useEffect(() => {
    processNextAnalysisRef.current = processNextAnalysis;
  }, [processNextAnalysis]);

  useEffect(() => {
    const evalWorker = createUciWorker({
      threads: getRecommendedThreads(),
      multiPv: 1,
      onUciOk: () => markEngineMilestone('evalUci'),
      onReady: () => {
        setEvalReady(true);
        markEngineMilestone('evalReady');
        if (pendingEvalFenRef.current) {
          const fen = pendingEvalFenRef.current;
          pendingEvalFenRef.current = null;
          startEvalSearch(fen, pendingEvalChess960Ref.current);
        }
      },
      onLine: (line) => {
        const info = parseInfoLine(line);
        if (info) {
          if (pendingEvalFenRef.current !== null) return;

          const nextEval = normalizeScoreToWhite(
            info.wdl ? { ...info.rawEval, wdl: info.wdl } : info.rawEval,
            currentEvalFenRef.current
          );

          if (info.pvMoves.length > 0) {
            const existing = evalLinesMapRef.current.get(info.pvIdx);
            if (!existing || info.depth >= existing.depth) {
              evalLinesMapRef.current.set(info.pvIdx, {
                multipv: info.pvIdx,
                depth: info.depth,
                evalInfo: nextEval,
                pv: info.pvMoves,
              });
              if (evalMultiPvRef.current > 1 && info.depth >= 4) {
                setAnalysisDepth((prev) => Math.max(prev, info.depth));
                commitLinesUi(false);
              }
            }
          }

          if (info.pvIdx !== 1) return;

          latestEvalScoreRef.current = nextEval;
          latestEvalDepthRef.current = Math.max(latestEvalDepthRef.current, info.depth);
          if (info.depth >= 5) {
            commitEvalUi(nextEval, false);
          }

          if (info.pvMoves.length > 0) {
            latestEvalPvRef.current = info.pvMoves;
            latestEvalBestRef.current = parseUciMove(info.pvMoves[0]);
          }

          if (
            pendingHintReqRef.current &&
            pendingHintReqRef.current.fen === currentEvalFenRef.current &&
            info.depth >= 8 &&
            latestEvalBestRef.current
          ) {
            const req = pendingHintReqRef.current;
            pendingHintReqRef.current = null;
            req.onHint(latestEvalBestRef.current);
          }
          return;
        }

        if (line.startsWith('bestmove')) {
          evalSearchingRef.current = false;
          const moveStr = line.split(' ')[1] || '';
          const bestMove = parseUciMove(moveStr) ?? latestEvalBestRef.current;

          const canCache =
            Boolean(currentEvalFenRef.current) &&
            Boolean(latestEvalScoreRef.current) &&
            (pendingEvalFenRef.current === null || latestEvalDepthRef.current >= 8);

          if (canCache && latestEvalScoreRef.current) {
            const existing = evalCacheRef.current.get(currentEvalFenRef.current);
            if (
              !existing ||
              !existing.hasMultiPv ||
              latestEvalDepthRef.current >= existing.depth
            ) {
              evalCacheRef.current.set(currentEvalFenRef.current, {
                evalInfo: latestEvalScoreRef.current,
                bestMove,
                secondBestEval: evalLinesMapRef.current.get(2)?.evalInfo ?? null,
                pv: latestEvalPvRef.current,
                depth: latestEvalDepthRef.current,
                hasMultiPv: evalMultiPvRef.current >= 2,
              });
            }
          }

          if (pendingEvalFenRef.current === null) {
            if (latestEvalScoreRef.current) {
              commitEvalUi(latestEvalScoreRef.current, true);
            }
            if (evalMultiPvRef.current > 1) {
              setAnalysisDepth(latestEvalDepthRef.current);
              commitLinesUi(true);
            }
          }

          if (
            pendingHintReqRef.current &&
            pendingHintReqRef.current.fen === currentEvalFenRef.current
          ) {
            const req = pendingHintReqRef.current;
            pendingHintReqRef.current = null;
            req.onHint(bestMove);
          }

          if (pendingEvalFenRef.current && !reviewActiveRef.current) {
            const fen = pendingEvalFenRef.current;
            pendingEvalFenRef.current = null;
            startEvalSearch(fen, pendingEvalChess960Ref.current);
          }
        }
      },
    });
    evalWorkerRef.current = evalWorker;

    const ensureBotWorker = () => {
      if (botWorkerRef.current) return;
      const botWorker = createUciWorker({
      threads: getRecommendedThreads(),
      onUciOk: () => markEngineMilestone('botUci'),
      onReady: () => {
        markEngineMilestone('botReady');
        if (pendingBotReqRef.current) {
          const req = pendingBotReqRef.current;
          pendingBotReqRef.current = null;
          startBotSearch(req);
        }
      },
      onLine: (line) => {
        const info = parseInfoLine(line);
        if (info) {
          const activeReq = activeBotReqRef.current;
          if (!activeReq || pendingBotReqRef.current !== null || info.pvMoves.length === 0) return;

          const move = parseUciMove(info.pvMoves[0]);
          if (!move) return;

          const depth = Math.max(1, info.depth);
          const existing = activeReq.candidates.get(info.pvIdx);
          if (!existing || depth >= existing.depth) {
            activeReq.candidates.set(info.pvIdx, {
              depth,
              evalInfo: info.rawEval,
              move,
            });
          }
          return;
        }

        if (line.startsWith('bestmove')) {
          botSearchingRef.current = false;

          if (pendingBotReqRef.current) {
            const req = pendingBotReqRef.current;
            pendingBotReqRef.current = null;
            startBotSearch(req);
            return;
          }

          const activeReq = activeBotReqRef.current;
          activeBotReqRef.current = null;
          if (!activeReq) return;

          const fallbackMove = parseUciMove(line.split(' ')[1] || '');
          const allCandidates = Array.from(activeReq.candidates.values());
          const maxDepth = allCandidates.reduce((max, c) => Math.max(max, c.depth), 0);
          const exactMaxCandidates =
            maxDepth > 0 ? allCandidates.filter((c) => c.depth === maxDepth) : allCandidates;
          const deepestCandidates =
            exactMaxCandidates.length >= Math.min(allCandidates.length, 3)
              ? exactMaxCandidates
              : allCandidates;

          const chosen = selectPersonalityMove(
            activeReq.fen,
            deepestCandidates,
            activeReq.preset,
            fallbackMove,
            Boolean(activeReq.chess960)
          );
          if (!chosen) return;

          const elapsed = performance.now() - activeReq.startedAt;
          const targetDelay =
            activeReq.minDelayMs !== undefined ? activeReq.minDelayMs : getBotThinkDelay(activeReq.fen);
          const delay = Math.max(0, targetDelay - elapsed);
          const { reqId, onMove } = activeReq;

          const dispatchMove = () => {
            if (botRequestIdRef.current !== reqId) return;
            onMove(chosen.from, chosen.to, chosen.promotion);
          };

          if (delay > 16) {
            setTimeout(dispatchMove, delay);
          } else {
            dispatchMove();
          }
        }
      },
    });
      botWorkerRef.current = botWorker;
    };
    ensureBotWorkerRef.current = ensureBotWorker;

    const ensureAnalysisWorker = () => {
      if (analysisWorkerRef.current) return;
      const analysisWorker = createUciWorker({
      threads: getRecommendedThreads(),
      multiPv: 2,
      hashMb: 64,
      onUciOk: () => markEngineMilestone('analysisUci'),
      onReady: () => {
        markEngineMilestone('analysisReady');
        for (const resolve of analysisReadyWaitersRef.current.splice(0)) resolve();
        processNextAnalysisRef.current();
      },
      onLine: (line) => {
        const active = activeAnalysisStepRef.current;
        if (!active) return;

        const info = parseInfoLine(line);
        if (info) {
          const nextEval = normalizeScoreToWhite(
            info.wdl ? { ...info.rawEval, wdl: info.wdl } : info.rawEval,
            active.fen
          );

          if (info.pvIdx === 2) {
            if (info.depth >= active.latestSecondDepth) {
              active.latestSecondDepth = info.depth;
              active.latestSecondScore = nextEval;
            }
            return;
          }

          if (info.pvIdx !== 1) return;

          active.latestScore = nextEval;
          active.latestDepth = Math.max(active.latestDepth, info.depth);
          if (info.pvMoves.length > 0) {
            active.latestPv = info.pvMoves;
            active.latestPvMove = parseUciMove(info.pvMoves[0]);
          }
          return;
        }

        if (line.startsWith('bestmove')) {
          if (active.cancelled) {
            activeAnalysisStepRef.current = null;
            analysisBusyRef.current = false;
            active.onSingleComplete?.({
              evalInfo: { type: 'cp', value: 0 },
              bestMove: null,
              secondBestEval: null,
              pv: [],
              depth: 0,
              hasMultiPv: false,
            });
            const waiter = analysisIdleWaiterRef.current;
            analysisIdleWaiterRef.current = null;
            waiter?.();
            processNextAnalysisRef.current();
            return;
          }

          const moveStr = line.split(' ')[1] || '';
          const bestMove = parseUciMove(moveStr) ?? active.latestPvMove;
          const score: EvalInfo = active.latestScore ?? { type: 'cp', value: 0 };
          const result: CachedEval = {
            evalInfo: score,
            bestMove,
            secondBestEval: active.latestSecondScore,
            pv: active.latestPv,
            depth: active.latestDepth || active.targetDepth,
            hasMultiPv: analysisMultiPvRef.current >= 2,
          };

          const existing = evalCacheRef.current.get(active.fen);
          if (!existing || !existing.hasMultiPv || result.depth >= existing.depth) {
            evalCacheRef.current.set(active.fen, result);
          }

          if (active.step === 'single') {
            activeAnalysisStepRef.current = null;
            analysisBusyRef.current = false;
            active.onSingleComplete?.(result);
            const waiter = analysisIdleWaiterRef.current;
            analysisIdleWaiterRef.current = null;
            waiter?.();
            return;
          }

          if (!active.task) {
            activeAnalysisStepRef.current = null;
            analysisBusyRef.current = false;
            return;
          }

          if (active.step === 'before') {
            const terminalAfter = getTerminalEval(active.task.fenAfter);
            const cachedAfter =
              evalCacheRef.current.get(active.task.fenAfter) ??
              getCachedCloudEval(active.task.fenAfter) ??
              undefined;
            const afterDepth = resolveReviewDepth(active.task.fenAfter, LIVE_EVAL_DEPTH);
            const validAfter =
              cachedAfter && cachedAfter.depth >= afterDepth ? cachedAfter : undefined;

            if (terminalAfter || validAfter) {
              const evalAfter: CachedEval = terminalAfter
                ? {
                    evalInfo: terminalAfter,
                    bestMove: null,
                    secondBestEval: null,
                    pv: [],
                    depth: 99,
                    hasMultiPv: true,
                  }
                : validAfter!;
              const completedTask = active.task;
              activeAnalysisStepRef.current = null;
              analysisBusyRef.current = false;
              finalizeAnalysisTask(completedTask, result, evalAfter, null);
              processNextAnalysisRef.current();
            } else {
              runAnalysisStep(active.task, 'after', active.task.fenAfter, result);
            }
            return;
          }

          const evalBefore: CachedEval = active.evalBefore ?? {
            evalInfo: { type: 'cp', value: 0 },
            bestMove: null,
            secondBestEval: null,
            pv: [],
            depth: resolveReviewDepth(active.task.fenBefore, LIVE_EVAL_DEPTH),
            hasMultiPv: true,
          };
          const completedTask = active.task;
          activeAnalysisStepRef.current = null;
          analysisBusyRef.current = false;
          finalizeAnalysisTask(completedTask, evalBefore, result, null);
          processNextAnalysisRef.current();
        }
      },
    });
      analysisWorkerRef.current = analysisWorker;
    };
    ensureAnalysisWorkerRef.current = ensureAnalysisWorker;

    return () => {
      reviewSessionRef.current += 1;
      reviewPoolRef.current?.dispose();
      reviewPoolRef.current = null;
      reviewActiveRef.current = false;
      if (evalDebounceTimerRef.current !== null) {
        window.clearTimeout(evalDebounceTimerRef.current);
      }
      ensureBotWorkerRef.current = () => {};
      ensureAnalysisWorkerRef.current = () => {};
      evalWorkerRef.current?.terminate();
      botWorkerRef.current?.terminate();
      analysisWorkerRef.current?.terminate();
      evalWorkerRef.current = null;
      botWorkerRef.current = null;
      analysisWorkerRef.current = null;
      for (const resolve of analysisReadyWaitersRef.current.splice(0)) resolve();
    };
  }, [commitEvalUi, commitLinesUi, finalizeAnalysisTask, markEngineMilestone, runAnalysisStep, startBotSearch, startEvalSearch]);

  const evaluatePosition = useCallback(
    (fen: string, immediate = false, chess960 = false) => {
      if (evalDebounceTimerRef.current !== null) {
        window.clearTimeout(evalDebounceTimerRef.current);
        evalDebounceTimerRef.current = null;
      }

      desiredEvalMultiPvRef.current = 1;
      evalTargetDepthRef.current = LIVE_EVAL_DEPTH;

      const cached = evalCacheRef.current.get(fen);
      if (cached) {
        commitEvalUi(cached.evalInfo, true);
        if (cached.depth >= LIVE_EVAL_DEPTH) return;
      }

      const triggerSearch = () => {
        if (!evalWorkerRef.current?.isReady() || evalSearchingRef.current) {
          pendingEvalFenRef.current = fen;
          pendingEvalChess960Ref.current = chess960;
          if (evalSearchingRef.current && !evalStopSentRef.current) {
            evalStopSentRef.current = true;
            evalWorkerRef.current?.stop();
          }
          return;
        }
        startEvalSearch(fen, chess960);
      };

      if (immediate) {
        triggerSearch();
        return;
      }

      evalDebounceTimerRef.current = window.setTimeout(() => {
        evalDebounceTimerRef.current = null;
        triggerSearch();
      }, 200);
    },
    [commitEvalUi, startEvalSearch]
  );

  const analyzeBoardMultiPv = useCallback(
    (fen: string, multiPv = 5, targetDepth = 18, chess960 = false) => {
      if (evalDebounceTimerRef.current !== null) {
        window.clearTimeout(evalDebounceTimerRef.current);
        evalDebounceTimerRef.current = null;
      }

      desiredEvalMultiPvRef.current = multiPv;
      evalTargetDepthRef.current = targetDepth;

      if (!evalWorkerRef.current?.isReady() || evalSearchingRef.current) {
        pendingEvalFenRef.current = fen;
        pendingEvalChess960Ref.current = chess960;
        if (evalSearchingRef.current && !evalStopSentRef.current) {
          evalStopSentRef.current = true;
          evalWorkerRef.current?.stop();
        }
        return;
      }
      startEvalSearch(fen, chess960);
    },
    [startEvalSearch]
  );

  const stopBoardMultiPv = useCallback(() => {
    pendingEvalFenRef.current = null;
    desiredEvalMultiPvRef.current = 1;
    evalTargetDepthRef.current = LIVE_EVAL_DEPTH;
    if (evalSearchingRef.current && !evalStopSentRef.current) {
      evalStopSentRef.current = true;
      evalWorkerRef.current?.stop();
    }
  }, []);

  const requestHint = useCallback(
    (fen: string, onHint: (move: BestMove | null) => void, chess960 = false) => {
      const cached = evalCacheRef.current.get(fen);
      if (cached?.bestMove) {
        onHint(cached.bestMove);
        return;
      }

      if (
        evalSearchingRef.current &&
        currentEvalFenRef.current === fen &&
        pendingEvalFenRef.current === null &&
        latestEvalBestRef.current
      ) {
        onHint(latestEvalBestRef.current);
        return;
      }

      pendingHintReqRef.current = { fen, onHint };
      if (currentEvalFenRef.current !== fen || !evalSearchingRef.current) {
        evaluatePosition(fen, true, chess960);
      }
    },
    [evaluatePosition]
  );

  const analyzePlayerMove = useCallback(
    (
      fenBefore: string,
      fenAfter: string,
      playedFrom: string,
      playedTo: string,
      playedPromotion: string | undefined,
      playedSan: string,
      playerColor: 'w' | 'b',
      onComplete: (result: MoveEvaluationResult) => void,
      chess960 = false
    ) => {
      analysisQueueRef.current.push({
        fenBefore,
        fenAfter,
        playedFrom,
        playedTo,
        playedPromotion,
        playedSan,
        playerColor,
        chess960,
        onComplete,
      });
      processNextAnalysis();
    },
    [processNextAnalysis]
  );

  const clearAnalysisQueue = useCallback(() => {
    analysisQueueRef.current = [];
  }, []);

  const waitForAnalysisWorker = useCallback(async (): Promise<UciWorker | null> => {
    ensureAnalysisWorkerRef.current();
    const existing = analysisWorkerRef.current;
    if (existing?.isReady()) return existing;
    if (!analysisWorkerRef.current) return null;

    await new Promise<void>((resolve) => {
      analysisReadyWaitersRef.current.push(resolve);
    });
    const worker = analysisWorkerRef.current;
    return worker?.isReady() ? worker : null;
  }, []);

  const analyzeSingleFenForReview = useCallback(
    async (fen: string, targetDepth = resolveReviewDepth(fen, reviewDepthRef.current)): Promise<CachedEval> => {
      const terminal = getTerminalEval(fen);
      if (terminal) {
        return {
          evalInfo: terminal,
          bestMove: null,
          secondBestEval: null,
          pv: [],
          depth: 99,
          hasMultiPv: true,
        };
      }

      const cached = evalCacheRef.current.get(fen);
      if (cached && cached.hasMultiPv && cached.depth >= targetDepth) {
        return cached;
      }

      const cloud = await lookupCloudEval(fen);
      if (cloud && cloud.depth >= targetDepth) {
        evalCacheRef.current.set(fen, cloud);
        return cloud;
      }

      const worker = await waitForAnalysisWorker();
      if (!worker) {
        return {
          evalInfo: { type: 'cp', value: 0 },
          bestMove: null,
          secondBestEval: null,
          pv: [],
          depth: 0,
          hasMultiPv: true,
        };
      }

      return new Promise((resolve) => {
        analysisBusyRef.current = true;
        analysisStopSentRef.current = false;
        if (analysisMultiPvRef.current !== 2) {
          analysisMultiPvRef.current = 2;
          worker.post('setoption name MultiPV value 2');
        }
        activeAnalysisStepRef.current = {
          task: null,
          step: 'single',
          fen,
          targetDepth,
          latestScore: null,
          latestPvMove: null,
          latestPv: [],
          latestDepth: 0,
          latestSecondScore: null,
          latestSecondDepth: 0,
          evalBefore: null,
          onSingleComplete: resolve,
        };
        worker.post(`position fen ${fen}`);
        worker.post(`go depth ${targetDepth}`);
      });
    },
    [waitForAnalysisWorker]
  );

  const cancelReview = useCallback(() => {
    reviewSessionRef.current += 1;
    reviewPoolRef.current?.cancel();
    if (activeAnalysisStepRef.current && activeAnalysisStepRef.current.step === 'single') {
      activeAnalysisStepRef.current.cancelled = true;
      if (!analysisStopSentRef.current) {
        analysisStopSentRef.current = true;
        analysisWorkerRef.current?.stop();
      }
    }
  }, []);

  const evaluateFenOnce = useCallback(
    async (fen: string): Promise<CachedEval | null> => {
      const terminal = getTerminalEval(fen);
      if (terminal) {
        return {
          evalInfo: terminal,
          bestMove: null,
          secondBestEval: null,
          pv: [],
          depth: 99,
          hasMultiPv: true,
        };
      }

      const targetDepth = resolveReviewDepth(fen, reviewDepthRef.current);
      const cached = evalCacheRef.current.get(fen);
      if (cached && cached.hasMultiPv && cached.depth >= targetDepth) {
        return cached;
      }

      if (analysisBusyRef.current && activeAnalysisStepRef.current) {
        activeAnalysisStepRef.current.cancelled = true;
        if (!analysisStopSentRef.current) {
          analysisStopSentRef.current = true;
          analysisWorkerRef.current?.stop();
        }
        await new Promise<void>((resolve) => {
          analysisIdleWaiterRef.current = resolve;
        });
      }

      const res = await analyzeSingleFenForReview(fen, targetDepth);
      return res.depth > 0 ? res : null;
    },
    [analyzeSingleFenForReview]
  );

  const reviewGame = useCallback(
    async (
      snapshots: PositionSnapshot[],
      onProgress: (percent: number, currentPly: number, totalPlies: number) => void,
      resignedSide: 'w' | 'b' | null = null,
      options?: {
        depth?: ReviewDepth;
        chess960?: boolean;
        flaggedSide?: 'w' | 'b' | null;
        onPartial?: (updates: PartialMoveUpdate[], currentPly: number, totalPlies: number) => void;
      }
    ): Promise<GameReviewReport | null> => {
      const sessionId = ++reviewSessionRef.current;
      const baseDepth = options?.depth ?? reviewDepthRef.current;
      analysisQueueRef.current = [];

      if (reviewPoolRef.current) {
        reviewPoolRef.current.dispose();
        reviewPoolRef.current = null;
      }

      reviewActiveRef.current = true;
      if (evalSearchingRef.current && !evalStopSentRef.current) {
        evalStopSentRef.current = true;
        evalWorkerRef.current?.stop();
      }

      if (analysisBusyRef.current && activeAnalysisStepRef.current) {
        activeAnalysisStepRef.current.cancelled = true;
        if (!analysisStopSentRef.current) {
          analysisStopSentRef.current = true;
          analysisWorkerRef.current?.stop();
        }
        await new Promise<void>((resolve) => {
          const done = () => {
            if (analysisIdleWaiterRef.current === done) {
              analysisIdleWaiterRef.current = null;
            }
            resolve();
          };
          analysisIdleWaiterRef.current = done;
          window.setTimeout(() => {
            if (analysisIdleWaiterRef.current === done) {
              analysisIdleWaiterRef.current = null;
              analysisBusyRef.current = false;
              activeAnalysisStepRef.current = null;
              resolve();
            }
          }, 1200);
        });
      }

      const pool = new ReviewWorkerPool();
      reviewPoolRef.current = pool;
      const isCancelled = () => reviewSessionRef.current !== sessionId;

      const evaluateFens = async (
        fens: string[],
        evalOptions: ReviewFenEvalOptions
      ): Promise<Array<CachedEval | null>> => {
        const total = fens.length;
        const results: Array<CachedEval | null> = new Array<CachedEval | null>(total).fill(
          null
        );
        let completed = 0;
        const report = () => evalOptions.onProgress(completed, total);
        report();

        const pendingByFen = new Map<string, number[]>();

        for (let i = 0; i < total; i++) {
          if (evalOptions.isCancelled()) return results;
          const fen = fens[i];
          const targetDepth = resolveReviewDepth(fen, evalOptions.depth ?? baseDepth);

          const terminal = getTerminalEval(fen);
          if (terminal) {
            results[i] = terminalCachedEval(terminal);
            evalOptions.onFenEvaluated?.(i, results[i]);
            completed += 1;
            report();
            continue;
          }

          const cached = evalCacheRef.current.get(fen);
          if (
            cached &&
            cached.depth >= targetDepth &&
            (evalOptions.multiPv === 1 || cached.hasMultiPv)
          ) {
            results[i] = cached;
            evalOptions.onFenEvaluated?.(i, cached);
            completed += 1;
            report();
            continue;
          }

          const cloud = getCachedCloudEval(fen);
          if (evalOptions.isCancelled()) return results;
          if (
            cloud &&
            cloud.depth >= targetDepth &&
            (evalOptions.multiPv === 1 || cloud.hasMultiPv)
          ) {
            evalCacheRef.current.set(fen, cloud);
            results[i] = cloud;
            evalOptions.onFenEvaluated?.(i, cloud);
            completed += 1;
            report();
            continue;
          }

          const indices = pendingByFen.get(fen);
          if (indices) {
            indices.push(i);
          } else {
            pendingByFen.set(fen, [i]);
          }
        }

        if (pendingByFen.size === 0) return results;

        const jobs = Array.from(pendingByFen.entries()).map(([fen, indices]) => ({
          fen,
          depth: resolveReviewDepth(fen, evalOptions.depth ?? baseDepth),
          indices,
          chess960: Boolean(options?.chess960),
        }));

        const finished = await pool.runBatch(
          jobs.map((job) => ({ fen: job.fen, depth: job.depth, chess960: job.chess960 })),
          evalOptions.multiPv,
          (index, result) => {
            const job = jobs[index];
            const stored: CachedEval = {
              ...result,
              secondBestEval: evalOptions.multiPv >= 2 ? result.secondBestEval : null,
              hasMultiPv: evalOptions.multiPv >= 2,
            };
            const existing = evalCacheRef.current.get(job.fen);
            if (
              !existing ||
              (evalOptions.multiPv >= 2 && !existing.hasMultiPv) ||
              stored.depth >= existing.depth
            ) {
              evalCacheRef.current.set(job.fen, stored);
            }
            for (const idx of job.indices) {
              results[idx] = stored;
              evalOptions.onFenEvaluated?.(idx, stored);
              completed += 1;
            }
            report();
          },
          evalOptions.isCancelled
        );

        if (!finished) return results;
        return results;
      };

      try {
        return await buildGameReviewReport({
          snapshots,
          resignedSide,
          chess960: Boolean(options?.chess960),
          baseDepth,
          flaggedSide: options?.flaggedSide ?? null,
          evaluateFens,
          isCancelled,
          onProgress,
          onPartial: options?.onPartial,
        });
      } finally {
        if (reviewPoolRef.current === pool) {
          reviewPoolRef.current = null;
          reviewActiveRef.current = false;
          const pendingFen = pendingEvalFenRef.current;
          const pendingChess960 = pendingEvalChess960Ref.current;
          pendingEvalFenRef.current = null;
          pendingEvalChess960Ref.current = false;
          if (pendingFen) {
            if (evalWorkerRef.current?.isReady() && !evalSearchingRef.current) {
              startEvalSearch(pendingFen, pendingChess960);
            } else {
              pendingEvalFenRef.current = pendingFen;
              pendingEvalChess960Ref.current = pendingChess960;
            }
          }
        }
        pool.dispose();
      }
    },
    [startEvalSearch]
  );

  const requestBotMove = useCallback(
    (
      fen: string,
      preset: BotPreset,
      onMove: (from: string, to: string, promotion?: string) => void,
      options?: { minDelayMs?: number; chess960?: boolean }
    ) => {
      const req: BotRequest = {
        fen,
        preset,
        onMove,
        minDelayMs: options?.minDelayMs,
        chess960: options?.chess960,
      };

      if (!botWorkerRef.current?.isReady() || botSearchingRef.current) {
        pendingBotReqRef.current = req;
        if (botSearchingRef.current && !botStopSentRef.current) {
          botStopSentRef.current = true;
          botWorkerRef.current?.stop();
        }
        ensureBotWorkerRef.current();
        return;
      }
      startBotSearch(req);
    },
    [startBotSearch]
  );

  const cancelBotMove = useCallback(() => {
    botRequestIdRef.current += 1;
    activeBotReqRef.current = null;
    pendingBotReqRef.current = null;
    if (botSearchingRef.current && !botStopSentRef.current) {
      botStopSentRef.current = true;
      botWorkerRef.current?.stop();
    }
  }, []);

  return {
    isEngineReady: evalReady,
    isAllEnginesReady: evalReady,
    engineProgress,
    evalInfo,
    analysisLines,
    analysisDepth,
    evaluatePosition,
    evaluateFenOnce,
    requestHint,
    analyzePlayerMove,
    clearAnalysisQueue,
    reviewGame,
    cancelReview,
    requestBotMove,
    cancelBotMove,
    analyzeBoardMultiPv,
    stopBoardMultiPv,
  };
}
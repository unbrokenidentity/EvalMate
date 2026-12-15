import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type {
  BestMove,
  BotPreset,
  EnginePvLine,
  EvalInfo,
  GameReviewReport,
  MoveEvaluationResult,
  PositionSnapshot,
} from '../types/chess';
import { selectPersonalityMove, type CandidateMove } from '../utils/botPersonality';
import { evaluateMove } from '../utils/moveEvaluation';
import { lookupOpening } from '../utils/openingBook';
import { EvalCache, getTerminalEval, type CachedEval } from '../engine/evalCache';
import { buildGameReviewReport } from '../engine/gameReviewer';
import {
  createUciWorker,
  normalizeScoreToWhite,
  parseInfoLine,
  parseUciMove,
  type UciWorker,
} from '../engine/uci';
import { tr } from '../i18n/locales';

interface BotRequest {
  fen: string;
  preset: BotPreset;
  onMove: (from: string, to: string, promotion?: string) => void;
  minDelayMs?: number;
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
  const chess = new Chess(fen);
  if (chess.moves().length <= 1) return 500;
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

export function useStockfish() {
  const [evalReady, setEvalReady] = useState(false);
  const [botReady, setBotReady] = useState(false);
  const [analysisReady, setAnalysisReady] = useState(false);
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
  const evalTargetDepthRef = useRef(12);
  const evalLinesMapRef = useRef<Map<number, EnginePvLine>>(new Map());
  const lastLinesUiUpdateRef = useRef(0);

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
  const analysisBusyRef = useRef(false);
  const analysisStopSentRef = useRef(false);
  const analysisQueueRef = useRef<AnalysisTask[]>([]);
  const activeAnalysisStepRef = useRef<ActiveAnalysisStep | null>(null);
  const analysisIdleWaiterRef = useRef<(() => void) | null>(null);
  const reviewSessionRef = useRef(0);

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

  const startEvalSearch = useCallback((fen: string) => {
    const worker = evalWorkerRef.current;
    if (!worker) return;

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
      activeAnalysisStepRef.current = {
        task,
        step,
        fen,
        targetDepth: 10,
        latestScore: null,
        latestPvMove: null,
        latestPv: [],
        latestDepth: 0,
        latestSecondScore: null,
        latestSecondDepth: 0,
        evalBefore,
      };
      worker.post(`position fen ${fen}`);
      worker.post('go depth 10');
    },
    []
  );

  const finalizeAnalysisTask = useCallback(
    (task: AnalysisTask, before: CachedEval, after: CachedEval, openingName: string | null) => {
      task.onComplete(
        evaluateMove({
          fenBefore: task.fenBefore,
          fenAfter: task.fenAfter,
          playedFrom: task.playedFrom,
          playedTo: task.playedTo,
          playedPromotion: task.playedPromotion,
          playedSan: task.playedSan,
          playerColor: task.playerColor,
          before,
          after,
          openingName,
        })
      );
    },
    []
  );

  const processNextAnalysis = useCallback(() => {
    if (!analysisWorkerRef.current?.isReady() || analysisBusyRef.current) return;

    const nextTask = analysisQueueRef.current.shift();
    if (!nextTask) return;

    const terminalAfter = getTerminalEval(nextTask.fenAfter);
    const openingName = terminalAfter ? null : lookupOpening(nextTask.fenAfter);

    if (openingName) {
      nextTask.onComplete({
        classification: 'book',
        reason: tr('Opening theory · {name}', { name: openingName }),
        bestMoveSan: null,
        openingName,
      });
      processNextAnalysisRef.current();
      return;
    }

    const cachedBefore = evalCacheRef.current.get(nextTask.fenBefore);
    const cachedAfter = evalCacheRef.current.get(nextTask.fenAfter);
    const validBefore =
      cachedBefore && cachedBefore.hasMultiPv && cachedBefore.depth >= 10 ? cachedBefore : undefined;
    const validAfter = cachedAfter && cachedAfter.depth >= 10 ? cachedAfter : undefined;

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
      multiPv: 1,
      onUciOk: () => markEngineMilestone('evalUci'),
      onReady: () => {
        setEvalReady(true);
        markEngineMilestone('evalReady');
        if (pendingEvalFenRef.current) {
          const fen = pendingEvalFenRef.current;
          pendingEvalFenRef.current = null;
          startEvalSearch(fen);
        }
      },
      onLine: (line) => {
        const info = parseInfoLine(line);
        if (info) {
          if (pendingEvalFenRef.current !== null) return;

          const nextEval = normalizeScoreToWhite(info.rawEval, currentEvalFenRef.current);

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
            if (!existing || (!existing.hasMultiPv && latestEvalDepthRef.current >= existing.depth)) {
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

          if (pendingEvalFenRef.current) {
            const fen = pendingEvalFenRef.current;
            pendingEvalFenRef.current = null;
            startEvalSearch(fen);
          }
        }
      },
    });
    evalWorkerRef.current = evalWorker;

    const botWorker = createUciWorker({
      onUciOk: () => markEngineMilestone('botUci'),
      onReady: () => {
        setBotReady(true);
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
            fallbackMove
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

    const analysisWorker = createUciWorker({
      multiPv: 2,
      onUciOk: () => markEngineMilestone('analysisUci'),
      onReady: () => {
        setAnalysisReady(true);
        markEngineMilestone('analysisReady');
        processNextAnalysisRef.current();
      },
      onLine: (line) => {
        const active = activeAnalysisStepRef.current;
        if (!active) return;

        const info = parseInfoLine(line);
        if (info) {
          const nextEval = normalizeScoreToWhite(info.rawEval, active.fen);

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
            hasMultiPv: true,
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
            const cachedAfter = evalCacheRef.current.get(active.task.fenAfter);
            const validAfter = cachedAfter && cachedAfter.depth >= 10 ? cachedAfter : undefined;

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
            depth: 10,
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

    return () => {
      reviewSessionRef.current += 1;
      if (evalDebounceTimerRef.current !== null) {
        window.clearTimeout(evalDebounceTimerRef.current);
      }
      evalWorker.terminate();
      botWorker.terminate();
      analysisWorker.terminate();
    };
  }, [commitEvalUi, commitLinesUi, finalizeAnalysisTask, markEngineMilestone, runAnalysisStep, startBotSearch, startEvalSearch]);

  const evaluatePosition = useCallback(
    (fen: string, immediate = false) => {
      if (evalDebounceTimerRef.current !== null) {
        window.clearTimeout(evalDebounceTimerRef.current);
        evalDebounceTimerRef.current = null;
      }

      desiredEvalMultiPvRef.current = 1;
      evalTargetDepthRef.current = 12;

      const cached = evalCacheRef.current.get(fen);
      if (cached) {
        commitEvalUi(cached.evalInfo, true);
        if (cached.depth >= 12) return;
      }

      const triggerSearch = () => {
        if (!evalWorkerRef.current?.isReady() || evalSearchingRef.current) {
          pendingEvalFenRef.current = fen;
          if (evalSearchingRef.current && !evalStopSentRef.current) {
            evalStopSentRef.current = true;
            evalWorkerRef.current?.stop();
          }
          return;
        }
        startEvalSearch(fen);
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
    (fen: string, multiPv = 5, targetDepth = 18) => {
      if (evalDebounceTimerRef.current !== null) {
        window.clearTimeout(evalDebounceTimerRef.current);
        evalDebounceTimerRef.current = null;
      }

      desiredEvalMultiPvRef.current = multiPv;
      evalTargetDepthRef.current = targetDepth;

      if (!evalWorkerRef.current?.isReady() || evalSearchingRef.current) {
        pendingEvalFenRef.current = fen;
        if (evalSearchingRef.current && !evalStopSentRef.current) {
          evalStopSentRef.current = true;
          evalWorkerRef.current?.stop();
        }
        return;
      }
      startEvalSearch(fen);
    },
    [startEvalSearch]
  );

  const stopBoardMultiPv = useCallback(() => {
    pendingEvalFenRef.current = null;
    desiredEvalMultiPvRef.current = 1;
    evalTargetDepthRef.current = 12;
    if (evalSearchingRef.current && !evalStopSentRef.current) {
      evalStopSentRef.current = true;
      evalWorkerRef.current?.stop();
    }
  }, []);

  const requestHint = useCallback(
    (fen: string, onHint: (move: BestMove | null) => void) => {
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
        evaluatePosition(fen, true);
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
      onComplete: (result: MoveEvaluationResult) => void
    ) => {
      analysisQueueRef.current.push({
        fenBefore,
        fenAfter,
        playedFrom,
        playedTo,
        playedPromotion,
        playedSan,
        playerColor,
        onComplete,
      });
      processNextAnalysis();
    },
    [processNextAnalysis]
  );

  const clearAnalysisQueue = useCallback(() => {
    analysisQueueRef.current = [];
  }, []);

  const analyzeSingleFenForReview = useCallback((fen: string, targetDepth = 10): Promise<CachedEval> => {
    const terminal = getTerminalEval(fen);
    if (terminal) {
      return Promise.resolve({
        evalInfo: terminal,
        bestMove: null,
        secondBestEval: null,
        pv: [],
        depth: 99,
        hasMultiPv: true,
      });
    }

    const cached = evalCacheRef.current.get(fen);
    if (cached && cached.hasMultiPv && cached.depth >= targetDepth) {
      return Promise.resolve(cached);
    }

    return new Promise((resolve) => {
      const worker = analysisWorkerRef.current;
      if (!worker || !worker.isReady()) {
        resolve({
          evalInfo: { type: 'cp', value: 0 },
          bestMove: null,
          secondBestEval: null,
          pv: [],
          depth: 0,
          hasMultiPv: true,
        });
        return;
      }

      analysisBusyRef.current = true;
      analysisStopSentRef.current = false;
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
  }, []);

  const cancelReview = useCallback(() => {
    reviewSessionRef.current += 1;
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

      const targetDepth = countFenPieces(fen) <= 6 ? 14 : 10;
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
      resignedSide: 'w' | 'b' | null = null
    ): Promise<GameReviewReport | null> => {
      const sessionId = ++reviewSessionRef.current;
      analysisQueueRef.current = [];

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

      return buildGameReviewReport({
        snapshots,
        resignedSide,
        evaluateFen: (fen) => analyzeSingleFenForReview(fen, 10),
        isFenCached: (fen) => {
          const existing = evalCacheRef.current.get(fen);
          return Boolean(getTerminalEval(fen)) || Boolean(existing?.hasMultiPv && existing.depth >= 10);
        },
        isCancelled: () => reviewSessionRef.current !== sessionId,
        onProgress,
      });
    },
    [analyzeSingleFenForReview]
  );

  const requestBotMove = useCallback(
    (
      fen: string,
      preset: BotPreset,
      onMove: (from: string, to: string, promotion?: string) => void,
      options?: { minDelayMs?: number }
    ) => {
      const req: BotRequest = { fen, preset, onMove, minDelayMs: options?.minDelayMs };

      if (!botWorkerRef.current?.isReady() || botSearchingRef.current) {
        pendingBotReqRef.current = req;
        if (botSearchingRef.current && !botStopSentRef.current) {
          botStopSentRef.current = true;
          botWorkerRef.current?.stop();
        }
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
    isEngineReady: evalReady && botReady && analysisReady,
    isAllEnginesReady: evalReady && botReady && analysisReady,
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
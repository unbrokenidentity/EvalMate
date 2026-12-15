import type { BestMove, EvalInfo } from '../types/chess';

const STOCKFISH_PATH = '/stockfish/stockfish-19-lite-single.js';

export interface ParsedInfoLine {
  depth: number;
  pvIdx: number;
  rawEval: EvalInfo;
  pvMoves: string[];
}

export interface UciWorker {
  post: (command: string) => void;
  stop: () => void;
  terminate: () => void;
  isReady: () => boolean;
}

interface CreateUciWorkerOptions {
  multiPv?: number;
  onUciOk?: () => void;
  onReady?: () => void;
  onLine: (line: string) => void;
}

export function parseUciMove(uci: string): BestMove | null {
  const match = uci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?/);
  if (!match) return null;
  return { from: match[1], to: match[2], promotion: match[3] };
}

export function parsePvMoves(line: string, maxMoves = 8): string[] {
  const pvMatch = line.match(/\bpv\s+(.+)$/);
  if (!pvMatch) return [];
  return pvMatch[1]
    .trim()
    .split(/\s+/)
    .filter((token) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(token))
    .slice(0, maxMoves);
}

export function parseInfoLine(line: string): ParsedInfoLine | null {
  if (!line.startsWith('info depth ') || !line.includes('score ') || line.includes('bound')) {
    return null;
  }

  const scoreMatch = line.match(/score (cp|mate) (-?\d+)/);
  if (!scoreMatch) return null;

  const depthMatch = line.match(/\bdepth (\d+)/);
  const pvIdxMatch = line.match(/\bmultipv (\d+)/);

  return {
    depth: depthMatch ? parseInt(depthMatch[1], 10) : 0,
    pvIdx: pvIdxMatch ? parseInt(pvIdxMatch[1], 10) : 1,
    rawEval: {
      type: scoreMatch[1] as 'cp' | 'mate',
      value: parseInt(scoreMatch[2], 10),
    },
    pvMoves: parsePvMoves(line),
  };
}

// stockfish reports scores from the stm perspective
export function normalizeScoreToWhite(evalInfo: EvalInfo, fen: string): EvalInfo {
  const turn = fen.split(' ')[1] || 'w';
  return {
    type: evalInfo.type,
    value: turn === 'b' ? -evalInfo.value : evalInfo.value,
  };
}

export function createUciWorker(options: CreateUciWorkerOptions): UciWorker {
  const worker = new Worker(STOCKFISH_PATH);
  let ready = false;

  worker.onmessage = (event: MessageEvent<string>) => {
    const line = typeof event.data === 'string' ? event.data : String(event.data);

    if (line === 'uciok') {
      options.onUciOk?.();
      worker.postMessage('setoption name Skill Level value 20');
      if (options.multiPv !== undefined) {
        worker.postMessage(`setoption name MultiPV value ${options.multiPv}`);
      }
      worker.postMessage('isready');
      return;
    }

    if (line === 'readyok') {
      ready = true;
      options.onReady?.();
      return;
    }

    options.onLine(line);
  };

  worker.postMessage('uci');

  return {
    post: (command: string) => worker.postMessage(command),
    stop: () => worker.postMessage('stop'),
    terminate: () => worker.terminate(),
    isReady: () => ready,
  };
}
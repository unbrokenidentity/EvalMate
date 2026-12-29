import type { Chess, Move } from 'chess.js';

export type SoundKind =
  | 'move-self'
  | 'move-opponent'
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'premove'
  | 'illegal'
  | 'game-end'
  | 'game-start'
  | 'win'
  | 'loss'
  | 'draw'
  | 'solved'
  | 'wrong';

const SOUND_FILES: Record<SoundKind, string> = {
  'move-self': '/sounds/move-self.mp3',
  'move-opponent': '/sounds/move-opponent.mp3',
  move: '/sounds/move-self.mp3',
  capture: '/sounds/capture.mp3',
  check: '/sounds/check.mp3',
  castle: '/sounds/castle.mp3',
  promote: '/sounds/promote.mp3',
  premove: '/sounds/premove.mp3',
  illegal: '/sounds/illegal.mp3',
  'game-end': '/sounds/game-end.mp3',
  'game-start': '/sounds/game-start.mp3',
  win: '/sounds/win.mp3',
  loss: '/sounds/loss.mp3',
  draw: '/sounds/draw.mp3',
  solved: '/sounds/solved.mp3',
  wrong: '/sounds/wrong.mp3',
};

let audioCtx: AudioContext | null = null;
const bufferCache = new Map<SoundKind, AudioBuffer>();
const loadingCache = new Map<SoundKind, Promise<AudioBuffer | null>>();
const arrayBufferCache = new Map<SoundKind, ArrayBuffer>();
const arrayLoadingCache = new Map<SoundKind, Promise<ArrayBuffer | null>>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  return audioCtx;
}

async function loadArrayBuffer(kind: SoundKind): Promise<ArrayBuffer | null> {
  const cached = arrayBufferCache.get(kind);
  if (cached) return cached;
  const inflight = arrayLoadingCache.get(kind);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const res = await fetch(SOUND_FILES[kind]);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      arrayBufferCache.set(kind, buf.slice(0));
      return buf;
    } catch {
      return null;
    } finally {
      arrayLoadingCache.delete(kind);
    }
  })();

  arrayLoadingCache.set(kind, promise);
  return promise;
}

async function loadSound(kind: SoundKind): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(kind);
  if (cached) return cached;
  const inflight = loadingCache.get(kind);
  if (inflight) return inflight;

  const ctx = getAudioContext();
  if (!ctx) return null;

  const promise = (async () => {
    try {
      const arrayBuf = await loadArrayBuffer(kind);
      if (!arrayBuf) return null;
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      bufferCache.set(kind, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      loadingCache.delete(kind);
    }
  })();

  loadingCache.set(kind, promise);
  return promise;
}

export function preloadSounds(): Promise<void> {
  return Promise.allSettled(
    (Object.keys(SOUND_FILES) as SoundKind[]).map((kind) => loadArrayBuffer(kind))
  ).then(() => undefined);
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state !== 'running') {
    void ctx.resume();
  }
}

export function isAudioRunning(): boolean {
  return audioCtx?.state === 'running';
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer, volume: number): void {
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(gain);
  gain.connect(ctx.destination);
  source.start();
}

export function playSound(kind: SoundKind, enabled = true, volume = 0.7): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const playWhenReady = () => {
    if (ctx.state !== 'running') return;
    const cached = bufferCache.get(kind);
    if (cached) {
      playBuffer(ctx, cached, volume);
      return;
    }
    void loadSound(kind).then((buf) => {
      if (buf && ctx.state === 'running') playBuffer(ctx, buf, volume);
    });
  };

  if (ctx.state !== 'running') {
    const requestedAt = performance.now();
    void ctx.resume().then(() => {
      if (performance.now() - requestedAt < 250) {
        playWhenReady();
      }
    });
    return;
  }

  playWhenReady();
}

export function getMoveSoundKind(
  chessAfterMove: Chess,
  move: Move,
  isOpponent = false
): SoundKind {
  if (chessAfterMove.inCheck()) return 'check';
  if (move.promotion) return 'promote';
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'castle';
  if (move.captured) return 'capture';
  return isOpponent ? 'move-opponent' : 'move-self';
}

export function playChessMoveSound(
  chessAfterMove: Chess,
  move: Move,
  enabled = true,
  isOpponent = false
): void {
  playSound(getMoveSoundKind(chessAfterMove, move, isOpponent), enabled);
}

export function getSanSoundKind(
  san: string | null | undefined,
  isOpponent = false
): SoundKind {
  if (!san) return 'move-self';
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O') || san.startsWith('0-0')) return 'castle';
  if (san.includes('x')) return 'capture';
  return isOpponent ? 'move-opponent' : 'move-self';
}

export function playSanMoveSound(
  san: string | null | undefined,
  enabled = true,
  isOpponent = false
): void {
  playSound(getSanSoundKind(san, isOpponent), enabled);
}
import type { ChessPlatform, GameResult, PlayerOutcome, TimeClass } from '../types/profile';

export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;

export function makeAccountKey(platform: ChessPlatform, username: string): string {
  return `${platform}:${username.toLowerCase()}`;
}

export function normalizeUsername(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const lichessUrl = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/@?([A-Za-z0-9_-]+)\/?$/i
  );
  if (lichessUrl) return lichessUrl[1];

  const chessComUrl = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?chess\.com\/member\/([A-Za-z0-9_-]+)\/?$/i
  );
  if (chessComUrl) return chessComUrl[1];

  return trimmed.replace(/^@/, '');
}

export function isValidUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username);
}

export function resolvePlayerOutcome(result: GameResult, side: 'w' | 'b'): PlayerOutcome {
  if (result === '1/2-1/2' || result === '*') return 'draw';
  if (result === '1-0') return side === 'w' ? 'win' : 'loss';
  return side === 'b' ? 'win' : 'loss';
}

export function normalizePgnResult(value?: string | null): GameResult | null {
  const v = value?.trim();
  if (v === '1-0' || v === '0-1' || v === '1/2-1/2') return v;
  if (v === '½-½' || v === '1/2') return '1/2-1/2';
  return null;
}

export function extractPgnHeader(pgn: string, key: string): string | undefined {
  const match = pgn.match(new RegExp(`^\\[${key}\\s+"([^"]*)"\\]`, 'm'));
  const value = match?.[1]?.trim();
  return value || undefined;
}

export function extractPgnResult(pgn: string): GameResult | null {
  const header = normalizePgnResult(extractPgnHeader(pgn, 'Result'));
  if (header) return header;
  const tail = pgn.match(/(1-0|0-1|1\/2-1\/2|\*)\s*$/);
  return normalizePgnResult(tail?.[1]);
}

export function countPlyFromPgn(pgn: string): number {
  const movetext = pgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/;[^\n]*/g, ' ');
  let count = 0;
  for (const rawToken of movetext.split(/\s+/)) {
    if (!rawToken) continue;
    if (/^\$\d+$/.test(rawToken)) continue;
    if (/^(?:1-0|0-1|1\/2-1\/2|\*|½-½)$/.test(rawToken)) continue;
    const token = rawToken.replace(/^\d+\.+/, '');
    if (token && /^[a-hKQRBNOo][a-h1-8x=+#-]*$/.test(token)) {
      count += 1;
    }
  }
  return count;
}

export function normalizeTimeClass(raw?: string | null): TimeClass {
  const value = raw?.trim().toLowerCase();
  if (!value) return 'other';
  if (value === 'ultrabullet' || value === 'ultra_bullet') return 'bullet';
  if (value === 'bullet') return 'bullet';
  if (value === 'blitz') return 'blitz';
  if (value === 'rapid') return 'rapid';
  if (value === 'classical') return 'classical';
  if (value === 'daily' || value === 'correspondence') return 'daily';
  return 'other';
}

export function formatClockLabel(initialSeconds: number, incrementSeconds: number): string {
  const minutes = initialSeconds / 60;
  const base = Number.isInteger(minutes)
    ? String(minutes)
    : `${Number(initialSeconds.toFixed(1))}s`;
  return incrementSeconds > 0 ? `${base}+${incrementSeconds}` : base;
}

export function formatChessComTimeControl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const daily = trimmed.match(/^(\d+)\/(\d+)$/);
  if (daily) {
    const seconds = Number(daily[2]);
    const days = seconds / 86400;
    if (Number.isFinite(days) && days >= 1) {
      return Number.isInteger(days) ? `${days}d` : `${days.toFixed(1)}d`;
    }
    return `${daily[1]}/${daily[2]}`;
  }
  const parts = trimmed.split('+');
  const initial = Number(parts[0]);
  if (!Number.isFinite(initial) || parts[0] === '') return trimmed;
  const increment = parts[1] !== undefined ? Number(parts[1]) : 0;
  if (increment > 0) return `${initial}+${increment}`;
  return formatClockLabel(initial, 0);
}

export function previousUtcMonth(ms: number): { year: number; month: number } {
  const date = new Date(ms);
  let year = date.getUTCFullYear();
  let month = date.getUTCMonth() + 1;
  month -= 1;
  if (month === 0) {
    month = 12;
    year -= 1;
  }
  return { year, month };
}

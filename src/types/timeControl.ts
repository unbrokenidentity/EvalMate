export type TimeControlId = '1+0' | '3+2' | '5+0' | '10+0' | 'none';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  { id: '1+0', label: '1+0', initialMs: 60_000, incrementMs: 0 },
  { id: '3+2', label: '3+2', initialMs: 180_000, incrementMs: 2_000 },
  { id: '5+0', label: '5+0', initialMs: 300_000, incrementMs: 0 },
  { id: '10+0', label: '10+0', initialMs: 600_000, incrementMs: 0 },
  { id: 'none', label: 'No timer', initialMs: 0, incrementMs: 0 },
];

export interface PersistedClockState {
  timeControlId: TimeControlId;
  whiteMs: number;
  blackMs: number;
  active: 'w' | 'b' | null;
  savedAt: number;
  flaggedSide: 'w' | 'b' | null;
}

export function isTimeControlId(value: unknown): value is TimeControlId {
  return value === '1+0' || value === '3+2' || value === '5+0' || value === '10+0' || value === 'none';
}

export function getTimeControl(id: TimeControlId): TimeControlPreset {
  return TIME_CONTROL_PRESETS.find((preset) => preset.id === id) ?? TIME_CONTROL_PRESETS[2];
}

export function formatClock(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  if (ms < 10_000) {
    const tenths = Math.floor(ms / 100);
    return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

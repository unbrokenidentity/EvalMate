export type GameVariant = 'standard' | 'chess960';

export function isGameVariant(value: unknown): value is GameVariant {
  return value === 'standard' || value === 'chess960';
}

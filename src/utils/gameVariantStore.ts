import { useCallback, useSyncExternalStore } from 'react';
import { isGameVariant, type GameVariant } from '../types/gameVariants';
import { createLocalStorageStore } from './localStorageStore';

const DEFAULT_VARIANT: GameVariant = 'standard';
const STORAGE_KEY = 'evalmate-variant-v1';

const variantStore = createLocalStorageStore<GameVariant>(
  STORAGE_KEY,
  DEFAULT_VARIANT,
  (raw) => {
    try {
      const parsed = JSON.parse(raw);
      return isGameVariant(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
);

export function useVariantSetting() {
  const variant = useSyncExternalStore(
    variantStore.subscribe,
    variantStore.getSnapshot,
    () => DEFAULT_VARIANT
  );
  const setVariant = useCallback((next: GameVariant) => {
    variantStore.set(next);
  }, []);
  return { variant, setVariant };
}

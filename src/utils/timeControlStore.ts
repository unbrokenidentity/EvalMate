import { useCallback, useSyncExternalStore } from 'react';
import { isTimeControlId, type TimeControlId } from '../types/timeControl';
import { createLocalStorageStore } from './localStorageStore';

const DEFAULT_TIME_CONTROL: TimeControlId = '5+0';
const STORAGE_KEY = 'evalmate-time-control-v1';

const timeControlStore = createLocalStorageStore<TimeControlId>(
  STORAGE_KEY,
  DEFAULT_TIME_CONTROL,
  (raw) => {
    try {
      const parsed = JSON.parse(raw);
      return isTimeControlId(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
);

export function useTimeControlSetting() {
  const timeControlId = useSyncExternalStore(
    timeControlStore.subscribe,
    timeControlStore.getSnapshot,
    () => DEFAULT_TIME_CONTROL
  );
  const setTimeControlId = useCallback((next: TimeControlId) => {
    timeControlStore.set(next);
  }, []);
  return { timeControlId, setTimeControlId };
}

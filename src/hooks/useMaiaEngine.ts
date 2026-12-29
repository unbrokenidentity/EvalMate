import { useCallback, useSyncExternalStore } from 'react';
import {
  ensureMaiaLoaded,
  getMaiaStatus,
  predictMaiaBotMove,
  subscribeMaiaStatus,
} from '../engine/maiaEngine';

export function useMaiaEngine() {
  const state = useSyncExternalStore(subscribeMaiaStatus, getMaiaStatus, getMaiaStatus);

  const preload = useCallback(() => {
    void ensureMaiaLoaded(true);
  }, []);

  return {
    status: state.status,
    progress: state.progress,
    error: state.error,
    isReady: state.status === 'ready',
    preload,
    predictMove: predictMaiaBotMove,
  };
}
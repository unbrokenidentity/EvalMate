import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadOpeningBook } from '../utils/openingBook';
import { isAudioRunning, preloadSounds, unlockAudio } from '../utils/sound';

interface UseBootSplashParams {
  isAllEnginesReady: boolean;
  engineProgress: number;
}

export function useBootSplash({ isAllEnginesReady, engineProgress }: UseBootSplashParams) {
  const [bookReady, setBookReady] = useState(false);
  const [soundsReady, setSoundsReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashClosing, setSplashClosing] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [splashProgress, setSplashProgress] = useState<number>(() => {
    if (typeof window === 'undefined') return 15;
    const boot = (window as unknown as { __lmBootProgress?: number }).__lmBootProgress ?? 0;
    return Math.max(15, boot);
  });

  const bootStartRef = useRef<number>(
    typeof window !== 'undefined'
      ? ((window as unknown as { __lmBootStart?: number }).__lmBootStart ?? performance.now())
      : 0
  );

  useEffect(() => {
    let active = true;
    void loadOpeningBook().finally(() => {
      if (active) setBookReady(true);
    });
    void preloadSounds().finally(() => {
      if (active) setSoundsReady(true);
    });

    const safetyTimer = window.setTimeout(() => {
      if (active) setBootTimedOut(true);
    }, 12000);

    const onFirstGesture = () => {
      unlockAudio();
      if (isAudioRunning()) {
        window.removeEventListener('pointerdown', onFirstGesture);
        window.removeEventListener('touchend', onFirstGesture);
        window.removeEventListener('keydown', onFirstGesture);
      }
    };

    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('touchend', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture);

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchend', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  // remove static prereact boot splash once react has mounted
  useLayoutEffect(() => {
    const win = window as unknown as {
      __lmBootTimer?: number;
      Capacitor?: { Plugins?: { SplashScreen?: { hide?: () => Promise<void> } } };
    };
    if (win.__lmBootTimer) {
      window.clearInterval(win.__lmBootTimer);
      win.__lmBootTimer = undefined;
    }
    document.getElementById('boot-splash')?.remove();
    void win.Capacitor?.Plugins?.SplashScreen?.hide?.();
  }, []);

  const allResourcesReady = bootTimedOut || (bookReady && soundsReady && isAllEnginesReady);
  const targetSplashProgress = bootTimedOut
    ? 100
    : 15 + (soundsReady ? 15 : 0) + (bookReady ? 20 : 0) + Math.round(engineProgress * 0.5);

  useEffect(() => {
    if (!showSplash) return;

    let rafId = 0;
    let finishTimer = 0;
    let closeTimer = 0;
    let completed = false;
    const minDurationMs = 2000;

    const tick = () => {
      const elapsed = performance.now() - bootStartRef.current;
      const minElapsed = elapsed >= minDurationMs;
      const timeCap = minElapsed ? 100 : Math.min(95, (elapsed / minDurationMs) * 95);
      const ceiling = allResourcesReady && minElapsed ? 100 : Math.min(targetSplashProgress, timeCap);

      setSplashProgress((prev) => {
        const diff = ceiling - prev;
        if (diff <= 0.25) return ceiling;
        return prev + Math.max(0.4, diff * 0.14);
      });

      if (allResourcesReady && minElapsed && !completed) {
        completed = true;
        setSplashProgress(100);
        finishTimer = window.setTimeout(() => {
          setSplashClosing(true);
          closeTimer = window.setTimeout(() => {
            setShowSplash(false);
          }, 260);
        }, 160);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(finishTimer);
      window.clearTimeout(closeTimer);
    };
  }, [allResourcesReady, showSplash, targetSplashProgress]);

  return {
    showSplash,
    splashClosing,
    splashProgress,
  };
}
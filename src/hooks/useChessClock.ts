import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getTimeControl,
  isTimeControlId,
  type PersistedClockState,
  type TimeControlId,
} from '../types/timeControl';

export interface ClockDisplay {
  enabled: boolean;
  timeControlId: TimeControlId;
  whiteMs: number;
  blackMs: number;
  active: 'w' | 'b' | null;
  flaggedSide: 'w' | 'b' | null;
}

interface InternalClock {
  timeControlId: TimeControlId;
  incrementMs: number;
  whiteMs: number;
  blackMs: number;
  active: 'w' | 'b' | null;
  lastTickAt: number | null;
  flaggedSide: 'w' | 'b' | null;
}

const IDLE_DISPLAY: ClockDisplay = {
  enabled: false,
  timeControlId: 'none',
  whiteMs: 0,
  blackMs: 0,
  active: null,
  flaggedSide: null,
};

function idleClock(timeControlId: TimeControlId = 'none'): InternalClock {
  const preset = getTimeControl(timeControlId);
  return {
    timeControlId,
    incrementMs: preset.incrementMs,
    whiteMs: Math.max(0, preset.initialMs),
    blackMs: Math.max(0, preset.initialMs),
    active: null,
    lastTickAt: null,
    flaggedSide: null,
  };
}

function remainingFor(clock: InternalClock, now: number): { whiteMs: number; blackMs: number } {
  const whiteMs = Math.max(0, clock.whiteMs);
  const blackMs = Math.max(0, clock.blackMs);
  if (!clock.active || clock.lastTickAt === null) {
    return { whiteMs, blackMs };
  }
  const elapsed = Math.max(0, now - clock.lastTickAt);
  if (clock.active === 'w') {
    return { whiteMs: Math.max(0, whiteMs - elapsed), blackMs };
  }
  return { whiteMs, blackMs: Math.max(0, blackMs - elapsed) };
}

function toDisplay(clock: InternalClock, now: number): ClockDisplay {
  const remaining = remainingFor(clock, now);
  return {
    enabled: clock.timeControlId !== 'none',
    timeControlId: clock.timeControlId,
    whiteMs: remaining.whiteMs,
    blackMs: remaining.blackMs,
    active: clock.active,
    flaggedSide: clock.flaggedSide,
  };
}

export function useChessClock(onFlag: (side: 'w' | 'b') => void) {
  const onFlagRef = useRef(onFlag);
  onFlagRef.current = onFlag;

  const clockRef = useRef<InternalClock>(idleClock());
  const [display, setDisplay] = useState<ClockDisplay>(IDLE_DISPLAY);

  const syncDisplay = useCallback((now = Date.now()) => {
    setDisplay(toDisplay(clockRef.current, now));
  }, []);

  const triggerFlag = useCallback(
    (side: 'w' | 'b') => {
      const clock = clockRef.current;
      if (clock.timeControlId === 'none' || clock.flaggedSide !== null) return;
      const now = Date.now();
      const remaining = remainingFor(clock, now);
      clock.whiteMs = side === 'w' ? 0 : remaining.whiteMs;
      clock.blackMs = side === 'b' ? 0 : remaining.blackMs;
      clock.flaggedSide = side;
      clock.active = null;
      clock.lastTickAt = null;
      syncDisplay(now);
      onFlagRef.current(side);
    },
    [syncDisplay]
  );

  const start = useCallback(
    (timeControlId: TimeControlId, firstSide: 'w' | 'b', runClock = true) => {
      const now = Date.now();
      if (timeControlId === 'none') {
        clockRef.current = idleClock('none');
        setDisplay(IDLE_DISPLAY);
        return;
      }
      const preset = getTimeControl(timeControlId);
      clockRef.current = {
        timeControlId,
        incrementMs: preset.incrementMs,
        whiteMs: preset.initialMs,
        blackMs: preset.initialMs,
        active: runClock ? firstSide : null,
        lastTickAt: runClock ? now : null,
        flaggedSide: null,
      };
      syncDisplay(now);
    },
    [syncDisplay]
  );

  const stop = useCallback(() => {
    const clock = clockRef.current;
    if (clock.active && clock.lastTickAt !== null) {
      const remaining = remainingFor(clock, Date.now());
      clock.whiteMs = remaining.whiteMs;
      clock.blackMs = remaining.blackMs;
    }
    clock.active = null;
    clock.lastTickAt = null;
    syncDisplay();
  }, [syncDisplay]);

  const press = useCallback(
    (mover: 'w' | 'b') => {
      const clock = clockRef.current;
      if (clock.timeControlId === 'none' || clock.flaggedSide !== null) return;
      const now = Date.now();
      const nextSide: 'w' | 'b' = mover === 'w' ? 'b' : 'w';
      if (clock.active !== mover || clock.lastTickAt === null) {
        clock.active = nextSide;
        clock.lastTickAt = now;
        syncDisplay(now);
        return;
      }
      const remaining = remainingFor(clock, now);
      clock.whiteMs = remaining.whiteMs;
      clock.blackMs = remaining.blackMs;
      if ((mover === 'w' ? clock.whiteMs : clock.blackMs) <= 0) {
        triggerFlag(mover);
        return;
      }
      if (mover === 'w') clock.whiteMs += clock.incrementMs;
      else clock.blackMs += clock.incrementMs;
      clock.active = nextSide;
      clock.lastTickAt = now;
      syncDisplay(now);
    },
    [syncDisplay, triggerFlag]
  );

  const undo = useCallback(
    (nextSide: 'w' | 'b') => {
      const clock = clockRef.current;
      if (clock.timeControlId === 'none' || clock.flaggedSide !== null) return;
      const now = Date.now();
      const remaining = remainingFor(clock, now);
      clock.whiteMs = remaining.whiteMs;
      clock.blackMs = remaining.blackMs;
      clock.active = nextSide;
      clock.lastTickAt = now;
      syncDisplay(now);
    },
    [syncDisplay]
  );

  const restore = useCallback(
    (state: PersistedClockState) => {
      if (!isTimeControlId(state.timeControlId) || state.timeControlId === 'none') {
        clockRef.current = idleClock('none');
        setDisplay(IDLE_DISPLAY);
        return;
      }
      const preset = getTimeControl(state.timeControlId);
      const whiteMs = Number.isFinite(state.whiteMs)
        ? Math.max(0, state.whiteMs)
        : preset.initialMs;
      const blackMs = Number.isFinite(state.blackMs)
        ? Math.max(0, state.blackMs)
        : preset.initialMs;
      const flagged = state.flaggedSide === 'w' || state.flaggedSide === 'b' ? state.flaggedSide : null;
      const active = !flagged && (state.active === 'w' || state.active === 'b') ? state.active : null;
      const now = Date.now();
      clockRef.current = {
        timeControlId: state.timeControlId,
        incrementMs: preset.incrementMs,
        whiteMs,
        blackMs,
        active,
        lastTickAt: active ? now : null,
        flaggedSide: flagged,
      };
      syncDisplay(now);
    },
    [syncDisplay]
  );

  const reset = useCallback(() => {
    clockRef.current = idleClock('none');
    setDisplay(IDLE_DISPLAY);
  }, []);

  const getPersisted = useCallback((): PersistedClockState => {
    const clock = clockRef.current;
    const now = Date.now();
    const remaining = remainingFor(clock, now);
    return {
      timeControlId: clock.timeControlId,
      whiteMs: Math.round(remaining.whiteMs),
      blackMs: Math.round(remaining.blackMs),
      active: clock.active,
      savedAt: now,
      flaggedSide: clock.flaggedSide,
    };
  }, []);

  const flagIfExpired = useCallback((): 'w' | 'b' | null => {
    const clock = clockRef.current;
    if (!clock.active || clock.lastTickAt === null || clock.flaggedSide !== null) return null;
    const remaining = remainingFor(clock, Date.now());
    const activeMs = clock.active === 'w' ? remaining.whiteMs : remaining.blackMs;
    if (activeMs > 0) return null;
    const side = clock.active;
    triggerFlag(side);
    return side;
  }, [triggerFlag]);

  useEffect(() => {
    if (!display.enabled || !display.active || display.flaggedSide) return;
    const tick = () => {
      const clock = clockRef.current;
      if (!clock.active || clock.lastTickAt === null || clock.flaggedSide !== null) return;
      const now = Date.now();
      const remaining = remainingFor(clock, now);
      const activeMs = clock.active === 'w' ? remaining.whiteMs : remaining.blackMs;
      if (activeMs <= 0) {
        triggerFlag(clock.active);
        return;
      }
      setDisplay((prev) =>
        prev.whiteMs === remaining.whiteMs &&
        prev.blackMs === remaining.blackMs &&
        prev.active === clock.active
          ? prev
          : { ...prev, whiteMs: remaining.whiteMs, blackMs: remaining.blackMs, active: clock.active }
      );
    };
    const timer = window.setInterval(tick, 100);
    tick();
    return () => window.clearInterval(timer);
  }, [display.active, display.enabled, display.flaggedSide, triggerFlag]);

  return {
    ...display,
    start,
    stop,
    press,
    undo,
    restore,
    reset,
    getPersisted,
    flagIfExpired,
  };
}

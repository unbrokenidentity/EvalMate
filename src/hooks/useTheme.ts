import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'black';

const STORAGE_KEY = 'evalmate-theme';
const ACCENT_STORAGE_KEY = 'evalmate-accent';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'light' || stored === 'dark' || stored === 'black') {
    return stored;
  }
  return 'dark';
}

function getInitialAccent(): string | null {
  if (typeof window === 'undefined') return null;
  const stored = window.localStorage.getItem(ACCENT_STORAGE_KEY);
  return stored && HEX_COLOR_RE.test(stored) ? stored.toLowerCase() : null;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function mixHex(hexA: string, hexB: string, ratio: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const mix = (c1: number, c2: number) =>
    Math.round(c1 + (c2 - c1) * ratio)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(a.r, b.r)}${mix(a.g, b.g)}${mix(a.b, b.b)}`;
}

function getRelativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function applyAccentCssVars(accentColor: string | null, isDark: boolean): void {
  const root = document.documentElement;
  const vars = [
    '--accent',
    '--accent-hover',
    '--accent-contrast',
    '--accent-soft',
    '--green',
    '--green-hover',
    '--green-soft',
  ];

  if (!accentColor || !HEX_COLOR_RE.test(accentColor)) {
    for (const key of vars) {
      root.style.removeProperty(key);
    }
    return;
  }

  const { r, g, b } = hexToRgb(accentColor);
  const luminance = getRelativeLuminance(r, g, b);
  const contrast = luminance > 0.42 ? '#09090b' : '#ffffff';
  const hover = isDark
    ? mixHex(accentColor, '#ffffff', 0.18)
    : mixHex(accentColor, '#000000', 0.14);
  const soft = `rgba(${r}, ${g}, ${b}, ${isDark ? 0.16 : 0.12})`;

  root.style.setProperty('--accent', accentColor);
  root.style.setProperty('--accent-hover', hover);
  root.style.setProperty('--accent-contrast', contrast);
  root.style.setProperty('--accent-soft', soft);
  root.style.setProperty('--green', accentColor);
  root.style.setProperty('--green-hover', hover);
  root.style.setProperty('--green-soft', soft);
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);
  const [accentColor, setAccentColorState] = useState<string | null>(getInitialAccent);

  useEffect(() => {
    const root = document.documentElement;
    const isDark = theme === 'dark' || theme === 'black';
    const isBlack = theme === 'black';

    root.classList.toggle('dark', isDark);
    root.classList.toggle('black', isBlack);
    window.localStorage.setItem(STORAGE_KEY, theme);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        'content',
        isBlack ? '#000000' : isDark ? '#141519' : '#eef0f4'
      );
    }

    applyAccentCssVars(accentColor, isDark);
  }, [accentColor, theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
  }, []);

  const setAccentColor = useCallback((next: string | null) => {
    if (!next || !HEX_COLOR_RE.test(next)) {
      setAccentColorState(null);
      window.localStorage.removeItem(ACCENT_STORAGE_KEY);
      return;
    }
    const normalized = next.toLowerCase();
    setAccentColorState(normalized);
    window.localStorage.setItem(ACCENT_STORAGE_KEY, normalized);
  }, []);

  return { theme, setTheme, accentColor, setAccentColor };
}
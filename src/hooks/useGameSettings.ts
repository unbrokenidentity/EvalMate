import { useCallback, useEffect, useState } from 'react';
import {
  BOARD_THEMES,
  PIECE_SETS,
  type BoardThemeId,
  type PieceSetId,
  type ReviewDepth,
} from '../types/chess';

export interface GameSettings {
  boardThemeId: BoardThemeId;
  pieceSetId: PieceSetId;
  premovesEnabled: boolean;
  moveAnalysisEnabled: boolean;
  showEvalBar: boolean;
  showCoordinates: boolean;
  pieceAnimation: boolean;
  highlightLastMove: boolean;
  autoQueen: boolean;
  soundEnabled: boolean;
  figurineNotation: boolean;
  reviewDepth: ReviewDepth;
  showBestMoveArrow: boolean;
}

const STORAGE_KEY = 'evalmate-settings';

const DEFAULT_SETTINGS: GameSettings = {
  boardThemeId: 'slate',
  pieceSetId: 'cburnett',
  premovesEnabled: true,
  moveAnalysisEnabled: false,
  showEvalBar: true,
  showCoordinates: true,
  pieceAnimation: true,
  highlightLastMove: true,
  autoQueen: false,
  soundEnabled: true,
  figurineNotation: false,
  reviewDepth: 14,
  showBestMoveArrow: true,
};

function getInitialSettings(): GameSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const themeValid = BOARD_THEMES.some((t) => t.id === parsed.boardThemeId);
    const pieceSetValid = PIECE_SETS.some((p) => p.id === parsed.pieceSetId);
    return {
      boardThemeId: themeValid ? (parsed.boardThemeId as BoardThemeId) : DEFAULT_SETTINGS.boardThemeId,
      pieceSetId: pieceSetValid ? (parsed.pieceSetId as PieceSetId) : DEFAULT_SETTINGS.pieceSetId,
      premovesEnabled:
        typeof parsed.premovesEnabled === 'boolean'
          ? parsed.premovesEnabled
          : DEFAULT_SETTINGS.premovesEnabled,
      moveAnalysisEnabled:
        typeof parsed.moveAnalysisEnabled === 'boolean'
          ? parsed.moveAnalysisEnabled
          : DEFAULT_SETTINGS.moveAnalysisEnabled,
      showEvalBar:
        typeof parsed.showEvalBar === 'boolean' ? parsed.showEvalBar : DEFAULT_SETTINGS.showEvalBar,
      showCoordinates:
        typeof parsed.showCoordinates === 'boolean'
          ? parsed.showCoordinates
          : DEFAULT_SETTINGS.showCoordinates,
      pieceAnimation:
        typeof parsed.pieceAnimation === 'boolean'
          ? parsed.pieceAnimation
          : DEFAULT_SETTINGS.pieceAnimation,
      highlightLastMove:
        typeof parsed.highlightLastMove === 'boolean'
          ? parsed.highlightLastMove
          : DEFAULT_SETTINGS.highlightLastMove,
      autoQueen:
        typeof parsed.autoQueen === 'boolean' ? parsed.autoQueen : DEFAULT_SETTINGS.autoQueen,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      figurineNotation:
        typeof parsed.figurineNotation === 'boolean'
          ? parsed.figurineNotation
          : DEFAULT_SETTINGS.figurineNotation,
      reviewDepth:
        parsed.reviewDepth === 12 || parsed.reviewDepth === 14 || parsed.reviewDepth === 16
          ? parsed.reviewDepth
          : DEFAULT_SETTINGS.reviewDepth,
      showBestMoveArrow:
        typeof parsed.showBestMoveArrow === 'boolean'
          ? parsed.showBestMoveArrow
          : DEFAULT_SETTINGS.showBestMoveArrow,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useGameSettings() {
  const [settings, setSettings] = useState<GameSettings>(getInitialSettings);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const setBoardThemeId = useCallback((boardThemeId: BoardThemeId) => {
    setSettings((prev) => ({ ...prev, boardThemeId }));
  }, []);

  const setPieceSetId = useCallback((pieceSetId: PieceSetId) => {
    setSettings((prev) => ({ ...prev, pieceSetId }));
  }, []);

  const updateSetting = useCallback(
    <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  return {
    settings,
    setBoardThemeId,
    setPieceSetId,
    updateSetting,
  };
}
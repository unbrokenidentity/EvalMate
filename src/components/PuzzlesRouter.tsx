import type { GameSettings } from '../hooks/useGameSettings';
import type { EvalInfo } from '../types/chess';
import type { PuzzleMode } from '../types/puzzles';
import { PuzzleLobby } from './PuzzleLobby';
import { PuzzleStormWorkspace } from './PuzzleStormWorkspace';
import { PuzzleStreakWorkspace } from './PuzzleStreakWorkspace';
import { PuzzleWorkspace } from './PuzzleWorkspace';

interface PuzzlesRouterProps {
  mode: PuzzleMode | null;
  settings: GameSettings;
  isEngineReady: boolean;
  evalInfo: EvalInfo | null;
  evaluatePosition: (fen: string, immediate?: boolean) => void;
  onSelectMode: (mode: PuzzleMode | null) => void;
  onOpenInAnalysis?: (fen: string) => void;
}

export function PuzzlesRouter({
  mode,
  settings,
  isEngineReady,
  evalInfo,
  evaluatePosition,
  onSelectMode,
  onOpenInAnalysis,
}: PuzzlesRouterProps) {
  if (mode === 'storm') {
    return (
      <PuzzleStormWorkspace
        settings={settings}
        onBackToLobby={() => onSelectMode(null)}
        onOpenInAnalysis={onOpenInAnalysis}
      />
    );
  }

  if (mode === 'streak') {
    return (
      <PuzzleStreakWorkspace
        settings={settings}
        isEngineReady={isEngineReady}
        evalInfo={evalInfo}
        evaluatePosition={evaluatePosition}
        onBackToLobby={() => onSelectMode(null)}
      />
    );
  }

  if (mode === 'classic' || mode === 'daily') {
    return (
      <PuzzleWorkspace
        mode={mode}
        settings={settings}
        isEngineReady={isEngineReady}
        evalInfo={evalInfo}
        evaluatePosition={evaluatePosition}
        onBackToLobby={() => onSelectMode(null)}
      />
    );
  }

  return <PuzzleLobby onSelectMode={(next) => onSelectMode(next)} />;
}
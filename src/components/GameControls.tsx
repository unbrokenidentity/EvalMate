import {
  ArrowUpDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Flag,
  Lightbulb,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { EvaluationNote, type EvaluatedMoveSummary } from './EvaluationNote';

export type { EvaluatedMoveSummary } from './EvaluationNote';

interface GameControlsProps {
  isGameOver: boolean;
  onReviewGame: () => void;
  onResign: () => void;
  onUndo: () => void;
  onFlipBoard: () => void;
  onHint: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  canResign: boolean;
  canUndo: boolean;
  canHint: boolean;
  canStepBack: boolean;
  canStepForward: boolean;
  hintStage: 0 | 1 | 2;
  isHintLoading: boolean;
  evaluation: EvaluatedMoveSummary | null;
}

export function GameControls({
  isGameOver,
  onReviewGame,
  onResign,
  onUndo,
  onFlipBoard,
  onHint,
  onStepBack,
  onStepForward,
  canResign,
  canUndo,
  canHint,
  canStepBack,
  canStepForward,
  hintStage,
  isHintLoading,
  evaluation,
}: GameControlsProps) {
  const hintTitle = isHintLoading
    ? 'Calculating hint…'
    : hintStage === 1
      ? 'Show move arrow'
      : hintStage === 2
        ? 'Hint shown'
        : 'Hint (1st tap: piece, 2nd tap: arrow)';

  return (
    <div className="lm-panel lm-toolbar">
      <div className="lm-toolbar-actions lm-toolbar-actions--game">
        {isGameOver ? (
          <button
            type="button"
            onClick={onReviewGame}
            title="Review game"
            aria-label="Review game"
            className="lm-btn lm-btn-primary lm-btn-sm"
          >
            <BarChart3 className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onResign}
            disabled={!canResign}
            title="Resign game"
            aria-label="Resign game"
            className="lm-btn lm-btn-sm lm-btn-resign"
          >
            <Flag className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onHint}
          disabled={!canHint || isHintLoading}
          title={hintTitle}
          aria-label={hintTitle}
          className={`lm-btn lm-btn-sm ${hintStage > 0 ? 'lm-btn-hint-active' : ''}`}
        >
          {isHintLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Lightbulb className="h-4 w-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Take back move"
          aria-label="Take back move"
          className="lm-btn lm-btn-sm"
        >
          <RotateCcw className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onFlipBoard}
          title="Flip board"
          aria-label="Flip board"
          className="lm-btn lm-btn-sm"
        >
          <ArrowUpDown className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onStepBack}
          disabled={!canStepBack}
          title="Previous move"
          aria-label="Previous move"
          className="lm-btn lm-btn-sm"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onStepForward}
          disabled={!canStepForward}
          title="Next move"
          aria-label="Next move"
          className="lm-btn lm-btn-sm"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {evaluation && <EvaluationNote evaluation={evaluation} className="lm-eval-note--toolbar" />}
    </div>
  );
}

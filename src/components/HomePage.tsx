import { ChevronRight, CirclePlay, Compass, GraduationCap, Layers, Play, Puzzle, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { BotPreset } from '../types/chess';

interface HomePageProps {
  hasActiveGame: boolean;
  currentBot: BotPreset;
  isEngineReady: boolean;
  onPlayBots: () => void;
  onResumeGame: () => void;
  onOpenPuzzles: () => void;
  onOpenLearn: () => void;
  onOpenOpenings: () => void;
  onOpenStudio: () => void;
  onOpenMore: () => void;
}

export function HomePage({
  hasActiveGame,
  currentBot,
  isEngineReady,
  onPlayBots,
  onResumeGame,
  onOpenPuzzles,
  onOpenLearn,
  onOpenOpenings,
  onOpenStudio,
  onOpenMore,
}: HomePageProps) {
  const { t } = useI18n();

  return (
    <div className="lm-home">
      <section className="lm-panel lm-home-hero">
        {!isEngineReady && (
          <div className="lm-home-hero-top">
            <span className="lm-home-badge">
              <span className="lm-home-dot" />
              {t('Loading engine…')}
            </span>
          </div>
        )}

        <h1 className="lm-home-title">{t('Play Chess')}</h1>
        <p className="lm-home-sub">
          {t('Challenge computer opponents with distinct playstyles or sharpen your tactics with puzzles.')}
        </p>

        <div className="lm-home-cta">
          <button
            type="button"
            onClick={onPlayBots}
            className="lm-btn lm-btn-primary lm-home-play-btn"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{t('Play vs Computer')}</span>
          </button>

          {hasActiveGame && (
            <button
              type="button"
              onClick={onResumeGame}
              className="lm-btn lm-home-play-btn opacity-70"
            >
              <CirclePlay className="h-4 w-4" />
              <span>{t('Resume vs {name}', { name: currentBot.name })}</span>
            </button>
          )}
        </div>
      </section>

      <div className="lm-home-grid">
        <button type="button" onClick={onOpenPuzzles} className="lm-panel lm-home-card">
          <div className="lm-home-card-icon lm-home-card-icon--green">
            <Puzzle className="h-5 w-5" />
          </div>
          <div className="lm-home-card-body">
            <div className="lm-home-card-title">{t('Puzzles')}</div>
            <div className="lm-home-card-sub">{t('Adaptive tactics and motifs')}</div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
        </button>

        <button type="button" onClick={onOpenLearn} className="lm-panel lm-home-card">
          <div className="lm-home-card-icon lm-home-card-icon--green">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="lm-home-card-body">
            <div className="lm-home-card-title">{t('Learn')}</div>
            <div className="lm-home-card-sub">{t('Endgame basics & guided lessons')}</div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
        </button>

        <button type="button" onClick={onOpenOpenings} className="lm-panel lm-home-card">
          <div className="lm-home-card-icon lm-home-card-icon--green">
            <Compass className="h-5 w-5" />
          </div>
          <div className="lm-home-card-body">
            <div className="lm-home-card-title">{t('Openings')}</div>
            <div className="lm-home-card-sub">{t('Guided lines for White & Black')}</div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
        </button>

        <button type="button" onClick={onOpenStudio} className="lm-panel lm-home-card">
          <div className="lm-home-card-icon lm-home-card-icon--green">
            <Layers className="h-5 w-5" />
          </div>
          <div className="lm-home-card-body">
            <div className="lm-home-card-title">{t('Studio')}</div>
            <div className="lm-home-card-sub">{t('Lichess studies & game reviews')}</div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
        </button>

        <button type="button" onClick={onOpenMore} className="lm-panel lm-home-card">
          <div className="lm-home-card-icon">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="lm-home-card-body">
            <div className="lm-home-card-title">{t('Tools & Settings')}</div>
            <div className="lm-home-card-sub">{t('Board appearance, PGN tools & more')}</div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
        </button>
      </div>
    </div>
  );
}
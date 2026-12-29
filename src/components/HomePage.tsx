import { useMemo } from 'react';
import {
  Archive,
  BarChart3,
  ChevronRight,
  CirclePlay,
  Compass,
  Flame,
  GraduationCap,
  Grid,
  Layers,
  Link2,
  Play,
  Puzzle,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useLearnProgress } from '../hooks/useLearnProgress';
import { useOpeningProgress } from '../hooks/useOpeningProgress';
import { usePuzzleProgress } from '../hooks/usePuzzleProgress';
import { useStudioProgress } from '../hooks/useStudioProgress';
import { getLocalizedLessons } from '../i18n/lessons';
import { useI18n } from '../i18n/locales';
import type { BotLevelId, BotPreset } from '../types/chess';
import { BotIcon } from './BotIcon';
import { BrandMark } from './BrandMark';

interface HomePageProps {
  hasActiveGame: boolean;
  currentBot: BotPreset;
  isEngineReady: boolean;
  hasLinkedAccounts: boolean;
  isBannerDismissed: boolean;
  onPlayBots: () => void;
  onResumeGame: () => void;
  onOpenPuzzles: () => void;
  onOpenLearn: () => void;
  onOpenOpenings: () => void;
  onOpenStudio: () => void;
  onOpenArchive: () => void;
  onOpenMore: () => void;
  onOpenProfile: () => void;
  onOpenAnalysis?: () => void;
  onOpenImport?: () => void;
  onOpenEditor?: () => void;
  onOpenPlayers?: () => void;
  onOpenPassAndPlay?: () => void;
  hasActiveLocalGame?: boolean;
  onResumeLocalGame?: () => void;
  onDismissBanner: () => void;
}

const SHOWCASE_BOTS: BotLevelId[] = ['leo', 'oliver', 'aria', 'titan'];

export function HomePage({
  hasActiveGame,
  currentBot,
  isEngineReady,
  hasLinkedAccounts,
  isBannerDismissed,
  onPlayBots,
  onResumeGame,
  onOpenPuzzles,
  onOpenLearn,
  onOpenOpenings,
  onOpenStudio,
  onOpenArchive,
  onOpenMore,
  onOpenProfile,
  onOpenAnalysis,
  onOpenImport,
  onOpenEditor,
  onOpenPlayers,
  onOpenPassAndPlay,
  hasActiveLocalGame,
  onResumeLocalGame,
  onDismissBanner,
}: HomePageProps) {
  const { lang, t } = useI18n();
  const { progress: puzzle } = usePuzzleProgress();
  const { progress: learn } = useLearnProgress();
  const { progress: openings } = useOpeningProgress();
  const { completedChapters, recentStudies } = useStudioProgress();

  const lessons = useMemo(() => getLocalizedLessons(lang), [lang]);
  const totalLearnLevels = useMemo(
    () => lessons.reduce((sum, lesson) => sum + lesson.levels.length, 0),
    [lessons]
  );
  const completedLearnLevels = learn.completedIds.length;
  const learnPct =
    totalLearnLevels > 0 ? Math.min(100, Math.round((completedLearnLevels / totalLearnLevels) * 100)) : 0;

  const openingEntries = useMemo(() => Object.values(openings.lines), [openings.lines]);
  const studiedOpenings = openingEntries.length;
  const masteredOpenings = openingEntries.filter((e) => e.status === 'mastered').length;
  const dueOpenings = openingEntries.filter((e) => e.nextReviewAt <= Date.now()).length;
  const latestStudy = recentStudies[0] ?? null;

  return (
    <div className="lm-home lm-home--v2">
      {!hasLinkedAccounts && !isBannerDismissed && (
        <section className="lm-panel lm-home-banner">
          <div className="lm-home-banner-icon">
            <Link2 className="h-5 w-5" />
          </div>
          <div className="lm-home-banner-body">
            <div className="lm-home-banner-title">{t('Link a chess account')}</div>
            <div className="lm-home-banner-sub">
              {t('Connect Chess.com or Lichess to import your games and review them with Stockfish 19.')}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenProfile}
            className="lm-btn lm-btn-sm lm-btn-primary lm-home-banner-cta"
          >
            <span>{t('Open profile')}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDismissBanner}
            className="lm-icon-btn lm-home-banner-close"
            title={t('Dismiss')}
            aria-label={t('Dismiss')}
          >
            <X className="h-4 w-4" />
          </button>
        </section>
      )}

      <section className="lm-panel lm-home-hero lm-home-hero--v2">
        <div className="lm-home-hero-head">
          <div className="lm-home-hero-mark">
            <BrandMark size={30} />
          </div>
          <div className="lm-home-hero-status">
            <span className={`lm-home-badge ${isEngineReady ? 'lm-home-badge--ready' : ''}`}>
              <span className={`lm-home-dot ${isEngineReady ? 'lm-home-dot--ready' : ''}`} />
              {isEngineReady ? 'Stockfish 19' : t('Loading engine…')}
            </span>
          </div>
        </div>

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
              className="lm-btn lm-home-play-btn lm-home-resume-btn"
            >
              <BotIcon botId={currentBot.id} className="h-5 w-5 rounded-md" />
              <span>{t('Resume vs {name}', { name: currentBot.name })}</span>
              <CirclePlay className="h-4 w-4 opacity-75" />
            </button>
          )}

          {hasActiveLocalGame && onResumeLocalGame && (
            <button
              type="button"
              onClick={onResumeLocalGame}
              className="lm-btn lm-home-play-btn lm-home-resume-btn"
            >
              <Users className="h-5 w-5 rounded-md" />
              <span>{t('Resume Pass & Play')}</span>
              <CirclePlay className="h-4 w-4 opacity-75" />
            </button>
          )}
        </div>

        {(onOpenAnalysis || onOpenImport || onOpenEditor) && (
          <div className="lm-home-quick-chips">
            {onOpenAnalysis && (
              <button type="button" onClick={onOpenAnalysis} className="lm-home-chip">
                <BarChart3 className="h-3.5 w-3.5" />
                <span>{t('Analysis board')}</span>
              </button>
            )}
            {onOpenEditor && (
              <button type="button" onClick={onOpenEditor} className="lm-home-chip">
                <Grid className="h-3.5 w-3.5" />
                <span>{t('Board editor')}</span>
              </button>
            )}
            {onOpenImport && (
              <button type="button" onClick={onOpenImport} className="lm-home-chip">
                <Upload className="h-3.5 w-3.5" />
                <span>{t('Import PGN')}</span>
              </button>
            )}
            {onOpenPlayers && (
              <button type="button" onClick={onOpenPlayers} className="lm-home-chip">
                <Users className="h-3.5 w-3.5" />
                <span>{t('Players')}</span>
              </button>
            )}
            {onOpenPassAndPlay && (
              <button type="button" onClick={onOpenPassAndPlay} className="lm-home-chip">
                <Users className="h-3.5 w-3.5" />
                <span>{t('Pass & Play')}</span>
              </button>
            )}
          </div>
        )}
      </section>

      <section className="lm-home-section">
        <div className="lm-home-section-head">
          <h2 className="lm-home-section-title">{t('Training & Play')}</h2>
        </div>

        <div className="lm-home-bento">
          <button type="button" onClick={onPlayBots} className="lm-panel lm-home-tile lm-home-tile--bots">
            <div className="lm-home-tile-top">
              <div className="lm-home-bots-strip" aria-hidden="true">
                {SHOWCASE_BOTS.map((id) => (
                  <BotIcon key={id} botId={id} className="lm-home-bot-mini" />
                ))}
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
            </div>
            <div className="lm-home-tile-title">{t('Play vs Computer')}</div>
            <div className="lm-home-tile-sub">{t('Choose from 9 AI personalities')}</div>
          </button>

          <button type="button" onClick={onOpenPuzzles} className="lm-panel lm-home-tile">
            <div className="lm-home-tile-top">
              <span className="lm-home-card-icon lm-home-card-icon--green">
                <Puzzle className="h-5 w-5" />
              </span>
              <div className="lm-home-tile-badges">
                <span className="lm-rating">{puzzle.rating}</span>
                {puzzle.streak > 0 && (
                  <span className="lm-home-streak">
                    <Flame className="h-3 w-3 text-[var(--amber)]" />
                    {puzzle.streak}
                  </span>
                )}
              </div>
            </div>
            <div className="lm-home-tile-title">{t('Puzzles')}</div>
            <div className="lm-home-tile-sub">{t('Adaptive tactics and motifs')}</div>
          </button>

          <button type="button" onClick={onOpenOpenings} className="lm-panel lm-home-tile">
            <div className="lm-home-tile-top">
              <span className="lm-home-card-icon lm-home-card-icon--green">
                <Compass className="h-5 w-5" />
              </span>
              {dueOpenings > 0 ? (
                <span className="lm-learn-done-pill">{t('{count} due', { count: dueOpenings })}</span>
              ) : studiedOpenings > 0 ? (
                <span className="lm-rating">{t('{count} mastered', { count: masteredOpenings })}</span>
              ) : null}
            </div>
            <div className="lm-home-tile-title">{t('Openings')}</div>
            <div className="lm-home-tile-sub">
              {studiedOpenings > 0
                ? t('{mastered} mastered · {due} to review', {
                    mastered: masteredOpenings,
                    due: dueOpenings,
                  })
                : t('Guided lines for White & Black')}
            </div>
          </button>

          <button type="button" onClick={onOpenLearn} className="lm-panel lm-home-tile">
            <div className="lm-home-tile-top">
              <span className="lm-home-card-icon lm-home-card-icon--green">
                <GraduationCap className="h-5 w-5" />
              </span>
              <span className="lm-rating">
                {completedLearnLevels}/{totalLearnLevels}
              </span>
            </div>
            <div className="lm-home-tile-title">{t('Learn')}</div>
            <div className="lm-home-tile-sub">{t('Endgame basics & guided lessons')}</div>
            <div className="lm-progress lm-home-tile-prog" aria-hidden="true">
              <div className="lm-progress-bar" style={{ width: `${learnPct}%` }} />
            </div>
          </button>
        </div>
      </section>

      <section className="lm-home-section">
        <div className="lm-home-section-head">
          <h2 className="lm-home-section-title">{t('Explore & Library')}</h2>
        </div>

        <div className="lm-home-grid">
          <button type="button" onClick={onOpenStudio} className="lm-panel lm-home-card">
            <div className="lm-home-card-icon lm-home-card-icon--green">
              <Layers className="h-5 w-5" />
            </div>
            <div className="lm-home-card-body">
              <div className="lm-home-card-title">{t('Studio')}</div>
              <div className="lm-home-card-sub">
                {latestStudy
                  ? t('Continue: {title}', { title: latestStudy.title })
                  : completedChapters.length > 0
                    ? `${t('Chapters completed')}: ${completedChapters.length}`
                    : t('Lichess studies & game reviews')}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
          </button>

          <button type="button" onClick={onOpenArchive} className="lm-panel lm-home-card">
            <div className="lm-home-card-icon lm-home-card-icon--green">
              <Archive className="h-5 w-5" />
            </div>
            <div className="lm-home-card-body">
              <div className="lm-home-card-title">{t('Games Archive')}</div>
              <div className="lm-home-card-sub">{t('250+ grandmasters & world champions')}</div>
            </div>
            <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
          </button>

          {onOpenPlayers && (
            <button type="button" onClick={onOpenPlayers} className="lm-panel lm-home-card">
              <div className="lm-home-card-icon">
                <Users className="h-5 w-5" />
              </div>
              <div className="lm-home-card-body">
                <div className="lm-home-card-title">{t('Players')}</div>
                <div className="lm-home-card-sub">{t('Search Chess.com & Lichess profiles')}</div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
            </button>
          )}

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
      </section>
    </div>
  );
}
import { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  GraduationCap,
  Layers,
  Loader2,
  Puzzle,
  RefreshCw,
  Sun,
  Timer,
  Zap,
} from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import { getLocalizedLessons } from '../../i18n/lessons';
import { useLearnProgress } from '../../hooks/useLearnProgress';
import { useOpeningProgress } from '../../hooks/useOpeningProgress';
import { usePuzzleProgress } from '../../hooks/usePuzzleProgress';
import { useStudioProgress } from '../../hooks/useStudioProgress';
import type {
  AccountRatings,
  ChessPlatform,
  LinkedAccount,
  TimeClass,
} from '../../types/profile';
import { platformName, timeClassLabel } from '../../utils/profileFormat';
import { PlatformBadge, PlatformIcon } from './PlatformBadge';

interface ProfileProgressCardsProps {
  accounts: LinkedAccount[];
  syncing: Partial<Record<ChessPlatform, boolean>>;
  onConnect: (platform: ChessPlatform) => void;
  onRefresh: (platform: ChessPlatform) => void;
}

const RATING_FIELDS: Array<{
  key: keyof AccountRatings;
  timeClass: TimeClass;
  Icon: typeof Zap;
}> = [
  { key: 'bullet', timeClass: 'bullet', Icon: Zap },
  { key: 'blitz', timeClass: 'blitz', Icon: Flame },
  { key: 'rapid', timeClass: 'rapid', Icon: Timer },
  { key: 'classical', timeClass: 'classical', Icon: Clock },
  { key: 'daily', timeClass: 'daily', Icon: Sun },
];

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function PlatformStatsSlide({
  platform,
  account,
  isSyncing,
  onConnect,
  onRefresh,
}: {
  platform: ChessPlatform;
  account: LinkedAccount | null;
  isSyncing: boolean;
  onConnect: (platform: ChessPlatform) => void;
  onRefresh: (platform: ChessPlatform) => void;
}) {
  const { t } = useI18n();

  if (!account) {
    return (
      <div className="lm-profile-slide-empty">
        <PlatformIcon platform={platform} />
        <div>{t('Nothing connected yet. Connect your account.')}</div>
        <button
          type="button"
          onClick={() => onConnect(platform)}
          className="lm-btn lm-btn-sm lm-btn-primary"
        >
          {t('Connect {platform}', { platform: platformName(platform) })}
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="lm-profile-slide-head">
        <div className="lm-profile-slide-account">
          <PlatformBadge platform={platform} />
          <span className="lm-profile-account-username">@{account.username}</span>
        </div>
        <button
          type="button"
          onClick={() => onRefresh(platform)}
          disabled={isSyncing}
          className="lm-icon-btn"
          title={t('Refresh')}
          aria-label={t('Refresh')}
        >
          {isSyncing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
      <div className="lm-profile-slide-ratings">
        {RATING_FIELDS.map(({ key, timeClass, Icon }) => {
          const value = account.ratings[key];
          return (
            <div key={key} className="lm-profile-rating">
              <div className="lm-profile-rating-top">
                <Icon className="h-3.5 w-3.5" />
                <span className="lm-profile-rating-label">{timeClassLabel(timeClass)}</span>
              </div>
              <span className="lm-profile-rating-value">
                {typeof value === 'number' && value > 0 ? value : '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProfileProgressCards({
  accounts,
  syncing,
  onConnect,
  onRefresh,
}: ProfileProgressCardsProps) {
  const { lang, t } = useI18n();
  const { progress: puzzle } = usePuzzleProgress();
  const { progress: learn } = useLearnProgress();
  const { progress: openingProgress } = useOpeningProgress();
  const { completedChapters } = useStudioProgress();
  const [activeSlide, setActiveSlide] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const lessons = useMemo(() => getLocalizedLessons(lang), [lang]);
  const totalLearnLevels = useMemo(
    () => lessons.reduce((sum, lesson) => sum + lesson.levels.length, 0),
    [lessons]
  );
  const completedLearnLevels = learn.completedIds.length;

  const lineEntries = Object.values(openingProgress.lines);
  const studiedLines = lineEntries.length;
  const masteredLines = lineEntries.filter((entry) => entry.status === 'mastered').length;
  const now = Date.now();
  const dueLines = lineEntries.filter((entry) => entry.nextReviewAt <= now).length;

  const puzzlePct = clampPercent(((puzzle.rating - 800) / 1600) * 100);
  const learnPct = totalLearnLevels > 0 ? (completedLearnLevels / totalLearnLevels) * 100 : 0;
  const openingPct = studiedLines > 0 ? (masteredLines / studiedLines) * 100 : 0;
  const studioPct = completedChapters.length * 10;

  const slides: Array<{ id: 'evalmate' | ChessPlatform; label: string; platform?: ChessPlatform }> = [
    { id: 'evalmate', label: 'EvalMate' },
    { id: 'chesscom', label: platformName('chesscom'), platform: 'chesscom' },
    { id: 'lichess', label: platformName('lichess'), platform: 'lichess' },
  ];

  const scrollToSlide = (index: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
  };

  const handleScroll = () => {
    const el = trackRef.current;
    if (!el) return;
    const idx = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    setActiveSlide(Math.max(0, Math.min(slides.length - 1, idx)));
  };

  return (
    <div className="lm-profile-carousel">
      <div className="lm-profile-carousel-nav">
        <div className="lm-profile-carousel-pills">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => scrollToSlide(index)}
              className={`lm-profile-carousel-pill ${activeSlide === index ? 'active' : ''}`}
            >
              {slide.platform ? <PlatformIcon platform={slide.platform} /> : null}
              <span>{slide.label}</span>
            </button>
          ))}
        </div>
        <div className="lm-profile-carousel-arrows">
          <button
            type="button"
            onClick={() => scrollToSlide(Math.max(0, activeSlide - 1))}
            className="lm-icon-btn"
            aria-label={t('Previous')}
            disabled={activeSlide === 0}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollToSlide(Math.min(slides.length - 1, activeSlide + 1))}
            className="lm-icon-btn"
            aria-label={t('Next')}
            disabled={activeSlide === slides.length - 1}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="lm-profile-carousel-track" ref={trackRef} onScroll={handleScroll}>
        <div className="lm-profile-carousel-slide">
          <div className="lm-profile-progress-tiles">
            <div className="lm-profile-progress-tile">
              <div className="lm-profile-progress-tile-top">
                <span className="lm-profile-progress-tile-icon lm-profile-progress-tile-icon--green">
                  <Puzzle className="h-3.5 w-3.5" />
                </span>
                <span>{t('Puzzles')}</span>
              </div>
              <div className="lm-profile-progress-tile-value">{puzzle.rating}</div>
              <div className="lm-profile-progress-tile-bar" aria-hidden="true">
                <span style={{ width: `${puzzlePct}%` }} />
              </div>
              <div className="lm-profile-progress-tile-sub">
                {t('Solved')} {puzzle.solved} · {t('Streak')} {puzzle.streak}
              </div>
            </div>

            <div className="lm-profile-progress-tile">
              <div className="lm-profile-progress-tile-top">
                <span className="lm-profile-progress-tile-icon lm-profile-progress-tile-icon--green">
                  <GraduationCap className="h-3.5 w-3.5" />
                </span>
                <span>{t('Learn')}</span>
              </div>
              <div className="lm-profile-progress-tile-value">
                {completedLearnLevels}
                <small>/ {totalLearnLevels}</small>
              </div>
              <div className="lm-profile-progress-tile-bar" aria-hidden="true">
                <span style={{ width: `${clampPercent(learnPct)}%` }} />
              </div>
              <div className="lm-profile-progress-tile-sub">{t('Lesson levels completed')}</div>
            </div>

            <div className="lm-profile-progress-tile">
              <div className="lm-profile-progress-tile-top">
                <span className="lm-profile-progress-tile-icon">
                  <Compass className="h-3.5 w-3.5" />
                </span>
                <span>{t('Openings')}</span>
              </div>
              <div className="lm-profile-progress-tile-value">{studiedLines}</div>
              <div className="lm-profile-progress-tile-bar" aria-hidden="true">
                <span style={{ width: `${clampPercent(openingPct)}%` }} />
              </div>
              <div className="lm-profile-progress-tile-sub">
                {t('{mastered} mastered · {due} to review', {
                  mastered: masteredLines,
                  due: dueLines,
                })}
              </div>
            </div>

            <div className="lm-profile-progress-tile">
              <div className="lm-profile-progress-tile-top">
                <span className="lm-profile-progress-tile-icon">
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <span>{t('Studio')}</span>
              </div>
              <div className="lm-profile-progress-tile-value">{completedChapters.length}</div>
              <div className="lm-profile-progress-tile-bar" aria-hidden="true">
                <span style={{ width: `${clampPercent(studioPct)}%` }} />
              </div>
              <div className="lm-profile-progress-tile-sub">{t('Chapters completed')}</div>
            </div>
          </div>
        </div>

        <div className="lm-profile-carousel-slide">
          <PlatformStatsSlide
            platform="chesscom"
            account={accounts.find((a) => a.platform === 'chesscom') ?? null}
            isSyncing={Boolean(syncing.chesscom)}
            onConnect={onConnect}
            onRefresh={onRefresh}
          />
        </div>

        <div className="lm-profile-carousel-slide">
          <PlatformStatsSlide
            platform="lichess"
            account={accounts.find((a) => a.platform === 'lichess') ?? null}
            isSyncing={Boolean(syncing.lichess)}
            onConnect={onConnect}
            onRefresh={onRefresh}
          />
        </div>
      </div>
    </div>
  );
}

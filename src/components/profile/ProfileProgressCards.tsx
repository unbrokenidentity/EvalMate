import { useMemo } from 'react';
import { Compass, GraduationCap, Layers, Puzzle } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import { getLocalizedLessons } from '../../i18n/lessons';
import { useLearnProgress } from '../../hooks/useLearnProgress';
import { useOpeningProgress } from '../../hooks/useOpeningProgress';
import { usePuzzleProgress } from '../../hooks/usePuzzleProgress';
import { useStudioProgress } from '../../hooks/useStudioProgress';

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function ProfileProgressCards() {
  const { lang, t } = useI18n();
  const { progress: puzzle } = usePuzzleProgress();
  const { progress: learn } = useLearnProgress();
  const { progress: openingProgress } = useOpeningProgress();
  const { completedChapters } = useStudioProgress();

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

  return (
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
          {completedLearnLevels} / {totalLearnLevels}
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
          {t('Lines studied')} ·{' '}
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
  );
}

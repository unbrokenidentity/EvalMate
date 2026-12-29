import { Calendar, ChevronRight, Flame, Puzzle, ShieldCheck, Timer, Trophy } from 'lucide-react';
import { usePuzzleProgress } from '../hooks/usePuzzleProgress';
import { useI18n } from '../i18n/locales';
import type { PuzzleMode } from '../types/puzzles';
import { getTodayUtcKey } from '../utils/dailyPuzzle';

interface PuzzleLobbyProps {
  onSelectMode: (mode: PuzzleMode) => void;
}

export function PuzzleLobby({ onSelectMode }: PuzzleLobbyProps) {
  const { t } = useI18n();
  const { progress } = usePuzzleProgress();
  const todayKey = getTodayUtcKey();
  const isDailyDone = progress.dailySolvedDates?.includes(todayKey) ?? false;

  const modes: Array<{
    id: PuzzleMode;
    title: string;
    subtitle: string;
    badge?: string;
    done?: boolean;
    icon: typeof Puzzle;
    accent?: boolean;
  }> = [
    {
      id: 'classic',
      title: 'Rated Puzzles',
      subtitle: 'Adaptive tactics matched to your ELO, or filter by theme and difficulty.',
      badge: `${progress.rating}`,
      icon: Puzzle,
      accent: true,
    },
    {
      id: 'daily',
      title: 'Daily Puzzle',
      subtitle: "Solve today's featured tactical puzzle from Lichess.",
      badge: isDailyDone ? t('Solved today') : t('New'),
      done: isDailyDone,
      icon: Calendar,
      accent: true,
    },
    {
      id: 'storm',
      title: 'Puzzle Storm',
      subtitle: '3-minute tactical sprint. Build combos for bonus time and beat your record.',
      badge:
        progress.stormBestScore && progress.stormBestScore > 0
          ? t('Best: {score}', { score: progress.stormBestScore })
          : '3:00',
      icon: Timer,
      accent: true,
    },
    {
      id: 'streak',
      title: 'Puzzle Streak',
      subtitle: 'Solve increasingly harder tactics without a single mistake. One error ends the run.',
      badge:
        progress.survivalBestStreak && progress.survivalBestStreak > 0
          ? t('Best: {score}', { score: progress.survivalBestStreak })
          : t('1 life'),
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="lm-learn lm-tab-enter">
      <section className="lm-panel">
        <div className="lm-panel-header">
          <span>{t('Puzzles')}</span>
          <div className="lm-panel-header-actions">
            <span className="lm-rating">{t('Rating: {rating}', { rating: progress.rating })}</span>
            {progress.streak > 0 && (
              <span className="lm-home-streak">
                <Flame className="h-3 w-3 text-[var(--amber)]" />
                {progress.streak}
              </span>
            )}
          </div>
        </div>

        <div className="lm-lobby-top">
          <div className="min-w-0 flex-1">
            <h1 className="lm-lobby-title">{t('Tactical Training')}</h1>
            <p className="lm-lobby-sub">
              {t('Pick a training mode: climb the adaptive rating ladder, race the clock in Storm, survive in Streak, or solve the Daily Puzzle.')}
            </p>
          </div>
        </div>

        <div className="lm-puzzle-lobby-stats">
          <div className="lm-puzzle-stat">
            <span className="lm-puzzle-stat-label">{t('Rating')}</span>
            <span className="lm-puzzle-stat-val">{progress.rating}</span>
          </div>
          <div className="lm-puzzle-stat">
            <span className="lm-puzzle-stat-label">{t('Solved')}</span>
            <span className="lm-puzzle-stat-val text-[var(--success)]">{progress.solved}</span>
          </div>
          <div className="lm-puzzle-stat">
            <span className="lm-puzzle-stat-label">{t('Storm best')}</span>
            <span className="lm-puzzle-stat-val">
              <Timer className="h-3.5 w-3.5 text-[var(--amber)]" />
              {progress.stormBestScore ?? 0}
            </span>
          </div>
          <div className="lm-puzzle-stat">
            <span className="lm-puzzle-stat-label">{t('Streak best')}</span>
            <span className="lm-puzzle-stat-val">
              <Trophy className="h-3.5 w-3.5 text-[var(--success)]" />
              {progress.survivalBestStreak ?? 0}
            </span>
          </div>
        </div>
      </section>

      <section className="lm-panel">
        <div className="lm-panel-header">
          <span>{t('Choose mode')}</span>
          <span className="lm-muted normal-case tracking-normal">
            {t('{count} modes', { count: modes.length })}
          </span>
        </div>

        <ul className="lm-bot-list">
          {modes.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectMode(item.id)}
                  className="lm-bot-row lm-learn-cat-row"
                >
                  <div
                    className={`lm-learn-icon ${
                      item.done || item.accent ? 'lm-learn-icon--done' : ''
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>{t(item.title)}</span>
                      {item.badge && (
                        <span className={item.done ? 'lm-learn-done-pill' : 'lm-rating'}>
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <div className="lm-bot-desc">{t(item.subtitle)}</div>
                  </div>

                  <div className="lm-bot-meta">
                    <ChevronRight className="h-4 w-4 text-[var(--text-faint)]" />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
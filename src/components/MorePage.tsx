import {
  Archive,
  BarChart3,
  ChevronRight,
  Compass,
  Grid,
  Layers,
  Link2,
  Moon,
  Settings,
  Sun,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react';
import { LANGUAGES, useI18n } from '../i18n/locales';
import type { Theme } from '../hooks/useTheme';
import type { LinkedAccount } from '../types/profile';
import { platformName } from '../utils/profileFormat';
import { PlatformBadge, ProfileAvatar } from './profile/PlatformBadge';

interface MorePageProps {
  onOpenSettings: () => void;
  onOpenImport: () => void;
  onOpenOpenings: () => void;
  onOpenStudio?: () => void;
  onOpenAnalysis: () => void;
  onOpenEditor: () => void;
  onOpenArchive: () => void;
  onOpenPlayers: () => void;
  onOpenProfile: () => void;
  onOpenPassAndPlay?: () => void;
  accounts?: LinkedAccount[];
  theme?: Theme;
  onSetTheme?: (theme: Theme) => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  dueOpeningsCount?: number;
}

interface HubTile {
  id: string;
  label: string;
  sub: string;
  icon: LucideIcon;
  accent?: boolean;
  badge?: string;
  action: () => void;
}

export function MorePage({
  onOpenSettings,
  onOpenImport,
  onOpenOpenings,
  onOpenStudio,
  onOpenAnalysis,
  onOpenEditor,
  onOpenArchive,
  onOpenPlayers,
  onOpenProfile,
  onOpenPassAndPlay,
  accounts = [],
  theme,
  onSetTheme,
  soundEnabled,
  onToggleSound,
  dueOpeningsCount = 0,
}: MorePageProps) {
  const { lang, setLang, t } = useI18n();
  const primaryAccount = accounts[0] ?? null;

  const featureTiles: HubTile[] = [
    {
      id: 'analysis-board',
      label: 'Analysis board',
      sub: 'Stockfish 19 · MultiPV',
      icon: BarChart3,
      accent: true,
      action: onOpenAnalysis,
    },
    {
      id: 'board-editor',
      label: 'Board editor',
      sub: 'Set up any position',
      icon: Grid,
      accent: true,
      action: onOpenEditor,
    },
    {
      id: 'import-pgn',
      label: 'Import PGN',
      sub: 'Stockfish 19 review',
      icon: Upload,
      accent: true,
      action: onOpenImport,
    },
    {
      id: 'openings',
      label: 'Openings',
      sub: 'Guided lines for White & Black',
      icon: Compass,
      accent: true,
      badge: dueOpeningsCount > 0 ? t('{count} due', { count: dueOpeningsCount }) : undefined,
      action: onOpenOpenings,
    },
    ...(onOpenStudio
      ? [
          {
            id: 'studio',
            label: 'Studio',
            sub: 'Lichess studies & game reviews',
            icon: Layers,
            accent: true,
            action: onOpenStudio,
          },
        ]
      : []),
    {
      id: 'archive',
      label: 'Games Archive',
      sub: '250+ grandmasters & world champions',
      icon: Archive,
      accent: true,
      action: onOpenArchive,
    },
    {
      id: 'players',
      label: 'Players',
      sub: 'Chess.com & Lichess',
      icon: Users,
      accent: true,
      action: onOpenPlayers,
    },
    ...(onOpenPassAndPlay
      ? [
          {
            id: 'pass-and-play',
            label: 'Pass & Play',
            sub: 'Switch turns on one screen',
            icon: Users,
            accent: true,
            action: onOpenPassAndPlay,
          },
        ]
      : []),
  ];

  return (
    <div className="lm-more-hub">
      <button
        type="button"
        onClick={onOpenProfile}
        className="lm-panel lm-more-profile-card"
      >
        {primaryAccount ? (
          <ProfileAvatar
            platform={primaryAccount.platform}
            name={primaryAccount.displayName}
            username={primaryAccount.username}
            avatarUrl={primaryAccount.avatarUrl}
            size="md"
          />
        ) : (
          <span className="lm-more-profile-fallback">
            <Link2 className="h-5 w-5" />
          </span>
        )}

        <div className="lm-more-profile-body">
          <div className="lm-more-profile-title">
            {primaryAccount ? primaryAccount.displayName : t('Link a chess account')}
          </div>
          {accounts.length > 0 ? (
            <div className="lm-more-profile-badges">
              {accounts.map((acc) => (
                <span key={acc.platform} className="lm-more-profile-acc">
                  <PlatformBadge platform={acc.platform} />
                  <span>@{acc.username}</span>
                </span>
              ))}
            </div>
          ) : (
            <div className="lm-more-profile-sub">
              {t('Connect Chess.com or Lichess to import your games and review them with Stockfish 19.')}
            </div>
          )}
        </div>

        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-faint)]" />
      </button>

      {(onSetTheme || onToggleSound) && (
        <section className="lm-panel lm-more-quickbar">
          {theme && onSetTheme && (
            <div className="lm-more-quick-group">
              <div className="lm-seg lm-more-quick-seg">
                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={theme === 'light' ? 'active' : ''}
                  aria-label={t('Light')}
                >
                  <Sun className="h-3.5 w-3.5" />
                  <span>{t('Light')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetTheme('dark')}
                  className={theme !== 'light' ? 'active' : ''}
                  aria-label={t('Dark')}
                >
                  <Moon className="h-3.5 w-3.5" />
                  <span>{t('Dark')}</span>
                </button>
              </div>
            </div>
          )}

          <div className="lm-more-quick-right">
            <div className="lm-seg lm-more-quick-seg" aria-label={t('Language')}>
              {LANGUAGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLang(item.id)}
                  className={lang === item.id ? 'active' : ''}
                >
                  {item.id.toUpperCase()}
                </button>
              ))}
            </div>

            {onToggleSound && (
              <button
                type="button"
                onClick={onToggleSound}
                className={`lm-icon-btn lm-more-sound-btn ${soundEnabled ? 'lm-icon-btn--active' : ''}`}
                title={t('Move sounds')}
                aria-label={t('Move sounds')}
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              className="lm-icon-btn lm-more-sound-btn"
              title={t('Settings')}
              aria-label={t('Settings')}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      <section className="lm-more-group">
        <div className="lm-more-section-head">
          <h2 className="lm-more-title">{t('Tools')}</h2>
        </div>

        <div className="lm-more-grid">
          {featureTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={tile.action}
                className="lm-panel lm-more-tile"
              >
                <div className="lm-more-tile-top">
                  <span
                    className={`lm-home-card-icon ${tile.accent ? 'lm-home-card-icon--green' : ''}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  {tile.badge && <span className="lm-learn-done-pill">{tile.badge}</span>}
                </div>
                <div className="lm-more-tile-title">{t(tile.label)}</div>
                <div className="lm-more-tile-sub">{t(tile.sub)}</div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="lm-more-group">
        <h2 className="lm-more-title">{t('Account')}</h2>
        <div className="lm-panel lm-more-card">
          <button type="button" onClick={onOpenProfile} className="lm-more-row">
            <User className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
            <span className="lm-more-row-label">{t('Profile')}</span>
            <span className="lm-more-row-meta">
              {accounts.length > 0
                ? accounts.map((a) => platformName(a.platform)).join(' · ')
                : t('Connect')}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-faint)]" />
          </button>

          <button type="button" onClick={onOpenSettings} className="lm-more-row">
            <Settings className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
            <span className="lm-more-row-label">{t('Settings')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-faint)]" />
          </button>
        </div>
      </section>
    </div>
  );
}
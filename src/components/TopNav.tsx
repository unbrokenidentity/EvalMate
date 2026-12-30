import {
  ArrowLeft,
  Gamepad2,
  GraduationCap,
  Home,
  Menu,
  Puzzle,
  Settings,
  User,
} from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { LinkedAccount } from '../types/profile';
import { BrandMark } from './BrandMark';
import { ProfileAvatar } from './profile/PlatformBadge';

export type AppView =
  | 'home'
  | 'bots'
  | 'local'
  | 'game'
  | 'puzzles'
  | 'learn'
  | 'openings'
  | 'studio'
  | 'archive'
  | 'players'
  | 'import'
  | 'more'
  | 'settings'
  | 'analysis'
  | 'editor'
  | 'profile';

interface TopNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  hasActiveGame: boolean;
  hasActiveLocalGame?: boolean;
  isEngineReady: boolean;
  currentBotName: string;
  hideBottomNav?: boolean;
  hideMobileHeader?: boolean;
  onBack?: () => void;
  profileAccount?: LinkedAccount | null;
}

export function TopNav({
  activeView,
  onSelectView,
  hasActiveGame,
  hasActiveLocalGame = false,
  isEngineReady,
  currentBotName,
  hideBottomNav = false,
  hideMobileHeader = false,
  onBack,
  profileAccount = null,
}: TopNavProps) {
  const { t } = useI18n();
  const isHomeTab = activeView === 'home';
  const isPlayTab = activeView === 'bots' || activeView === 'game' || activeView === 'local';
  const isPuzzlesTab = activeView === 'puzzles';
  const isLearnTab =
    activeView === 'learn' || activeView === 'openings' || activeView === 'studio';
  const isMoreTab =
    activeView === 'more' ||
    activeView === 'settings' ||
    activeView === 'import' ||
    activeView === 'analysis' ||
    activeView === 'editor' ||
    activeView === 'archive' ||
    activeView === 'players' ||
    activeView === 'profile';

  return (
    <>
      <header
        className={`lm-header ${hideMobileHeader ? 'lm-header--mobile-hidden' : ''} ${
          hideBottomNav ? 'lm-header--board' : ''
        }`.trim()}
      >
        <div className="lm-header-inner">
          <div className="flex min-w-0 items-center">
            {hideBottomNav && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="lm-header-back"
                aria-label={t('Back')}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectView('home')}
              className={`lm-logo ${hideBottomNav ? 'lm-logo--board' : ''}`}
              aria-label={t('EvalMate home')}
            >
              <BrandMark size={22} className="lm-brand-nav" />
              <span>eval</span>
              <span className="lm-logo-mate">mate</span>
            </button>

            <nav className="lm-nav" aria-label={t('Main navigation')}>
              <button
                type="button"
                onClick={() => onSelectView('home')}
                className={`lm-nav-link ${activeView === 'home' ? 'active' : ''}`}
              >
                {t('Home')}
              </button>
              <button
                type="button"
                onClick={() => onSelectView('bots')}
                className={`lm-nav-link ${activeView === 'bots' ? 'active' : ''}`}
              >
                {t('Play')}
              </button>
              <button
                type="button"
                onClick={() => onSelectView('puzzles')}
                className={`lm-nav-link ${activeView === 'puzzles' ? 'active' : ''}`}
              >
                {t('Puzzles')}
              </button>
              <button
                type="button"
                onClick={() => onSelectView('learn')}
                className={`lm-nav-link ${activeView === 'learn' ? 'active' : ''}`}
              >
                {t('Learn')}
              </button>
              <button
                type="button"
                onClick={() => onSelectView('openings')}
                className={`lm-nav-link ${activeView === 'openings' ? 'active' : ''}`}
              >
                {t('Openings')}
              </button>
              <button
                type="button"
                onClick={() => onSelectView('studio')}
                className={`lm-nav-link ${activeView === 'studio' ? 'active' : ''}`}
              >
                {t('Studio')}
              </button>
              {hasActiveGame && (
                <button
                  type="button"
                  onClick={() => onSelectView('game')}
                  className={`lm-nav-link lm-nav-game ${activeView === 'game' ? 'active' : ''}`}
                >
                  {t('vs {name}', { name: currentBotName })}
                </button>
              )}

              {hasActiveLocalGame && (
                <button
                  type="button"
                  onClick={() => onSelectView('local')}
                  className={`lm-nav-link lm-nav-game ${activeView === 'local' ? 'active' : ''}`}
                >
                  {t('Pass & Play')}
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectView('more')}
                className={`lm-nav-link ${isMoreTab ? 'active' : ''}`}
                aria-current={isMoreTab ? 'page' : undefined}
              >
                {t('More')}
              </button>
            </nav>
          </div>

          <div className="lm-header-actions">
            {!isEngineReady && (
              <span className="lm-engine-status" title={t('Loading Stockfish')}>
                <span className="lm-engine-dot" />
                <span>{t('Loading engine…')}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => onSelectView('settings')}
              title={t('Settings')}
              aria-label={t('Open settings')}
              className={`lm-header-btn lm-header-settings ${
                activeView === 'settings' ? 'active' : ''
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onSelectView('profile')}
              title={profileAccount ? `@${profileAccount.username}` : t('Profile')}
              aria-label={t('Profile')}
              className={`lm-profile-btn ${activeView === 'profile' ? 'active' : ''}`}
            >
              {profileAccount ? (
                <ProfileAvatar
                  platform={profileAccount.platform}
                  name={profileAccount.displayName}
                  username={profileAccount.username}
                  avatarUrl={profileAccount.avatarUrl}
                  className="lm-profile-btn-avatar"
                />
              ) : (
                <User className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {!hideBottomNav && (
        <nav className="lm-bottom-nav" aria-label={t('Bottom navigation')}>
          <button
            type="button"
            onClick={() => onSelectView('home')}
            className={`lm-bottom-link ${isHomeTab ? 'active' : ''}`}
            aria-current={isHomeTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <Home className="h-5 w-5" />
            </span>
            <span>{t('Home')}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('bots')}
            className={`lm-bottom-link ${isPlayTab ? 'active' : ''}`}
            aria-current={isPlayTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <Gamepad2 className="h-5 w-5" />
            </span>
            <span>{t('Play')}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('puzzles')}
            className={`lm-bottom-link ${isPuzzlesTab ? 'active' : ''}`}
            aria-current={isPuzzlesTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <Puzzle className="h-5 w-5" />
            </span>
            <span>{t('Puzzles')}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('learn')}
            className={`lm-bottom-link ${isLearnTab ? 'active' : ''}`}
            aria-current={isLearnTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span>{t('Learn')}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('more')}
            className={`lm-bottom-link ${isMoreTab ? 'active' : ''}`}
            aria-current={isMoreTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <Menu className="h-5 w-5" />
            </span>
            <span>{t('More')}</span>
          </button>
        </nav>
      )}
    </>
  );
}
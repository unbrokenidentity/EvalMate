import { ArrowLeft, GraduationCap, Home, Layers, Menu, Puzzle, Settings, User } from 'lucide-react';

export type AppView =
  | 'home'
  | 'bots'
  | 'game'
  | 'puzzles'
  | 'learn'
  | 'openings'
  | 'studio'
  | 'import'
  | 'more'
  | 'settings';

interface TopNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  hasActiveGame: boolean;
  isEngineReady: boolean;
  currentBotName: string;
  hideBottomNav?: boolean;
  onBack?: () => void;
}

export function TopNav({
  activeView,
  onSelectView,
  hasActiveGame,
  isEngineReady,
  currentBotName,
  hideBottomNav = false,
  onBack,
}: TopNavProps) {
  const isHomeTab = activeView === 'home' || activeView === 'bots' || activeView === 'game';
  const isPuzzlesTab = activeView === 'puzzles';
  const isLearnTab = activeView === 'learn' || activeView === 'openings';
  const isStudioTab = activeView === 'studio';
  const isMoreTab = activeView === 'more' || activeView === 'settings' || activeView === 'import';

  return (
    <>
      <header className="lm-header">
        <div className="lm-header-inner">
          <div className="flex min-w-0 items-center">
            {hideBottomNav && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="lm-header-back"
                aria-label="Back"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectView('home')}
              className="lm-logo"
              aria-label="EvalMate home"
            >
              <span className="lm-logo-mark" aria-hidden="true" />
              <span>eval</span>
              <span className="lm-logo-mate">mate</span>
            </button>

            <nav className="lm-nav" aria-label="Main navigation">
              <button
                type="button"
                onClick={() => onSelectView('home')}
                className={`lm-nav-link ${activeView === 'home' ? 'active' : ''}`}
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => onSelectView('bots')}
                className={`lm-nav-link ${activeView === 'bots' ? 'active' : ''}`}
              >
                Play
              </button>
              <button
                type="button"
                onClick={() => onSelectView('puzzles')}
                className={`lm-nav-link ${activeView === 'puzzles' ? 'active' : ''}`}
              >
                Puzzles
              </button>
              <button
                type="button"
                onClick={() => onSelectView('learn')}
                className={`lm-nav-link ${activeView === 'learn' ? 'active' : ''}`}
              >
                Learn
              </button>
              <button
                type="button"
                onClick={() => onSelectView('openings')}
                className={`lm-nav-link ${activeView === 'openings' ? 'active' : ''}`}
              >
                Openings
              </button>
              <button
                type="button"
                onClick={() => onSelectView('studio')}
                className={`lm-nav-link ${activeView === 'studio' ? 'active' : ''}`}
              >
                Studio
              </button>
              <button
                type="button"
                onClick={() => onSelectView('import')}
                className={`lm-nav-link ${activeView === 'import' ? 'active' : ''}`}
              >
                Import
              </button>

              {hasActiveGame && (
                <button
                  type="button"
                  onClick={() => onSelectView('game')}
                  className={`lm-nav-link lm-nav-game ${activeView === 'game' ? 'active' : ''}`}
                >
                  vs {currentBotName}
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectView('more')}
                className={`lm-nav-link ${activeView === 'more' ? 'active' : ''}`}
              >
                More
              </button>
            </nav>
          </div>

          <div className="lm-header-actions">
            {!isEngineReady && (
              <span className="lm-engine-status" title="Loading Stockfish">
                <span className="lm-engine-dot" />
                <span>Loading engine…</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => onSelectView('settings')}
              title="Settings"
              aria-label="Open settings"
              className={`lm-header-btn lm-header-settings ${
                activeView === 'settings' ? 'active' : ''
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onSelectView('more')}
              title="Profile & menu"
              aria-label="Profile"
              className={`lm-profile-btn ${activeView === 'more' ? 'active' : ''}`}
            >
              <User className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {!hideBottomNav && (
        <nav className="lm-bottom-nav" aria-label="Bottom navigation">
          <button
            type="button"
            onClick={() => onSelectView('home')}
            className={`lm-bottom-link ${isHomeTab ? 'active' : ''}`}
            aria-current={isHomeTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <Home className="h-5 w-5" />
            </span>
            <span>Home</span>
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
            <span>Puzzles</span>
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
            <span>Learn</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('studio')}
            className={`lm-bottom-link ${isStudioTab ? 'active' : ''}`}
            aria-current={isStudioTab ? 'page' : undefined}
          >
            <span className="lm-bottom-pill">
              <Layers className="h-5 w-5" />
            </span>
            <span>Studio</span>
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
            <span>More</span>
          </button>
        </nav>
      )}
    </>
  );
}

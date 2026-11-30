import { useCallback, useEffect, useState } from 'react';
import type { AppView } from '../components/TopNav';

const VIEW_ORDER: Record<AppView, number> = {
  home: 0,
  bots: 1,
  game: 2,
  puzzles: 3,
  more: 4,
  settings: 5,
};

function parseHash(hash: string, hasActiveGame: boolean, fallbackForGame: AppView): AppView {
  const value = hash.replace(/^#\/?/, '');
  if (value === 'settings') return 'settings';
  if (value === 'puzzles') return 'puzzles';
  if (value === 'bots') return 'bots';
  if (value === 'more') return 'more';
  if (value === 'game') return hasActiveGame ? 'game' : fallbackForGame;
  return 'home';
}

export function useHashRoute(hasActiveGame: boolean) {
  const [navState, setNavState] = useState<{
    view: AppView;
    dir: 'none' | 'forward' | 'back';
  }>(() => {
    if (typeof window === 'undefined') return { view: 'home', dir: 'none' };
    return {
      view: parseHash(window.location.hash, false, 'home'),
      dir: 'none',
    };
  });

  const navigateTo = useCallback((view: AppView) => {
    setNavState((prev) => {
      if (prev.view === view) return prev;
      return {
        view,
        dir: VIEW_ORDER[view] >= VIEW_ORDER[prev.view] ? 'forward' : 'back',
      };
    });

    if (typeof window === 'undefined') return;
    const nextHash = view === 'home' ? '#/' : `#/${view}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const nextView = parseHash(window.location.hash, hasActiveGame, 'bots');
      setNavState((prev) => {
        if (prev.view === nextView) return prev;
        return {
          view: nextView,
          dir: VIEW_ORDER[nextView] >= VIEW_ORDER[prev.view] ? 'forward' : 'back',
        };
      });
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [hasActiveGame]);

  return {
    activeView: navState.view,
    navDir: navState.dir,
    navigateTo,
  };
}
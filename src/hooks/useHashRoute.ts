import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppView } from '../components/TopNav';

export interface AppRoute {
  view: AppView;
  rawPath: string;
  studioId: string | null;
  learnCategoryId: string | null;
  learnLessonId: string | null;
  learnLevelId: string | null;
  openingCourseId: string | null;
  openingSectionId: string | null;
}

const VIEW_ORDER: Record<AppView, number> = {
  home: 0,
  bots: 1,
  game: 2,
  puzzles: 3,
  learn: 4,
  openings: 5,
  studio: 6,
  import: 7,
  analysis: 8,
  more: 9,
  settings: 10,
};

function buildRouteFromRaw(
  raw: string,
  hasActiveGame: boolean,
  fallbackForGame: AppView,
  allowGame = false
): AppRoute {
  const clean = raw.replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '');
  const segments = clean ? clean.split('/').map((s) => decodeURIComponent(s)) : [];
  const head = segments[0] ?? '';

  if (head === 'studio') {
    const studioId = segments[1] || null;
    return {
      view: 'studio',
      rawPath: studioId ? `studio/${encodeURIComponent(studioId)}` : 'studio',
      studioId,
      learnCategoryId: null,
      learnLessonId: null,
      learnLevelId: null,
      openingCourseId: null,
      openingSectionId: null,
    };
  }

  if (head === 'learn') {
    const learnCategoryId = segments[1] || null;
    const learnLessonId = learnCategoryId ? segments[2] || null : null;
    const learnLevelId = learnLessonId ? segments[3] || null : null;
    const parts = ['learn'];
    if (learnCategoryId) parts.push(encodeURIComponent(learnCategoryId));
    if (learnLessonId) parts.push(encodeURIComponent(learnLessonId));
    if (learnLevelId) parts.push(encodeURIComponent(learnLevelId));
    return {
      view: 'learn',
      rawPath: parts.join('/'),
      studioId: null,
      learnCategoryId,
      learnLessonId,
      learnLevelId,
      openingCourseId: null,
      openingSectionId: null,
    };
  }

  if (head === 'openings') {
    const openingCourseId = segments[1] || null;
    const openingSectionId = openingCourseId ? segments[2] || null : null;
    const parts = ['openings'];
    if (openingCourseId) parts.push(encodeURIComponent(openingCourseId));
    if (openingSectionId) parts.push(encodeURIComponent(openingSectionId));
    return {
      view: 'openings',
      rawPath: parts.join('/'),
      studioId: null,
      learnCategoryId: null,
      learnLessonId: null,
      learnLevelId: null,
      openingCourseId,
      openingSectionId,
    };
  }

  let view: AppView = 'home';
  if (head === 'settings') view = 'settings';
  else if (head === 'puzzles') view = 'puzzles';
  else if (head === 'bots') view = 'bots';
  else if (head === 'more') view = 'more';
  else if (head === 'import') view = 'import';
  else if (head === 'analysis') view = 'analysis';
  else if (head === 'game') view = allowGame || hasActiveGame ? 'game' : fallbackForGame;

  return {
    view,
    rawPath: view === 'home' ? '' : view,
    studioId: null,
    learnCategoryId: null,
    learnLessonId: null,
    learnLevelId: null,
    openingCourseId: null,
    openingSectionId: null,
  };
}

function parseLocation(
  hash: string,
  pathname: string,
  hasActiveGame: boolean,
  fallbackForGame: AppView
): AppRoute {
  const hashValue = hash.replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '');
  const pathValue = pathname.replace(/^\/+|\/+$/g, '');
  return buildRouteFromRaw(hashValue || pathValue, hasActiveGame, fallbackForGame, false);
}

function getDirection(prev: AppRoute, next: AppRoute): 'forward' | 'back' {
  if (prev.view !== next.view) {
    return VIEW_ORDER[next.view] >= VIEW_ORDER[prev.view] ? 'forward' : 'back';
  }
  return next.rawPath.length >= prev.rawPath.length ? 'forward' : 'back';
}

export function useHashRoute(hasActiveGame: boolean) {
  const [navState, setNavState] = useState<{
    route: AppRoute;
    dir: 'none' | 'forward' | 'back';
  }>(() => {
    if (typeof window === 'undefined') {
      return {
        route: buildRouteFromRaw('', false, 'home', false),
        dir: 'none',
      };
    }
    return {
      route: parseLocation(window.location.hash, window.location.pathname, false, 'home'),
      dir: 'none',
    };
  });

  const routeStackRef = useRef<string[]>([navState.route.rawPath]);

  const navigateToPath = useCallback(
    (path: string) => {
      const nextRoute = buildRouteFromRaw(path, hasActiveGame, 'bots', true);

      setNavState((prev) => {
        if (prev.route.rawPath === nextRoute.rawPath) return prev;
        return {
          route: nextRoute,
          dir: getDirection(prev.route, nextRoute),
        };
      });

      const stack = routeStackRef.current;
      if (stack[stack.length - 1] !== nextRoute.rawPath) {
        stack.push(nextRoute.rawPath);
      }

      if (typeof window === 'undefined') return;
      const nextHash = nextRoute.rawPath ? `#/${nextRoute.rawPath}` : '#/';
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', nextHash);
      }
    },
    [hasActiveGame]
  );

  const navigateTo = useCallback(
    (view: AppView) => {
      navigateToPath(view === 'home' ? '' : view);
    },
    [navigateToPath]
  );

  const goBack = useCallback(
    (fallbackPath = '') => {
      const stack = routeStackRef.current;
      if (typeof window !== 'undefined' && stack.length > 1) {
        window.history.back();
        return;
      }
      navigateToPath(fallbackPath);
    },
    [navigateToPath]
  );

  useEffect(() => {
    const syncFromBrowser = () => {
      const nextRoute = parseLocation(
        window.location.hash,
        window.location.pathname,
        hasActiveGame,
        'bots'
      );

      const stack = routeStackRef.current;
      let popped = false;
      if (stack.length > 1 && stack[stack.length - 2] === nextRoute.rawPath) {
        stack.pop();
        popped = true;
      } else if (stack[stack.length - 1] !== nextRoute.rawPath) {
        stack.push(nextRoute.rawPath);
      }

      setNavState((prev) => {
        if (prev.route.rawPath === nextRoute.rawPath) return prev;
        return {
          route: nextRoute,
          dir: popped ? 'back' : getDirection(prev.route, nextRoute),
        };
      });
    };

    window.addEventListener('popstate', syncFromBrowser);
    window.addEventListener('hashchange', syncFromBrowser);
    return () => {
      window.removeEventListener('popstate', syncFromBrowser);
      window.removeEventListener('hashchange', syncFromBrowser);
    };
  }, [hasActiveGame]);

  return {
    activeView: navState.route.view,
    route: navState.route,
    navDir: navState.dir,
    navigateTo,
    navigateToPath,
    goBack,
  };
}
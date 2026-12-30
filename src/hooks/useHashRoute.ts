import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppView } from '../components/TopNav';
import type { PuzzleMode } from '../types/puzzles';

export interface AppRoute {
  view: AppView;
  rawPath: string;
  botsMode: 'masters' | 'maia' | 'pass' | null;
  studioId: string | null;
  learnCategoryId: string | null;
  learnLessonId: string | null;
  learnLevelId: string | null;
  openingCourseId: string | null;
  openingSectionId: string | null;
  archiveTournamentId: string | null;
  archivePlayerId: string | null;
  archiveGameId: string | null;
  profileGameUid: string | null;
  playerPlatform: string | null;
  playerUsername: string | null;
  playerGameId: string | null;
  puzzleMode: PuzzleMode | null;
}

const VIEW_ORDER: Record<AppView, number> = {
  home: 0,
  bots: 1,
  local: 2,
  game: 3,
  puzzles: 4,
  learn: 5,
  openings: 6,
  studio: 7,
  archive: 8,
  players: 9,
  import: 10,
  editor: 11,
  analysis: 12,
  profile: 13,
  more: 14,
  settings: 15,
};

function buildRouteFromRaw(
  raw: string,
  hasActiveGame: boolean,
  fallbackForGame: AppView,
  allowGame = false,
  hasActiveLocalGame = false
): AppRoute {
  const clean = raw.replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '');
  const segments = clean ? clean.split('/').map((s) => decodeURIComponent(s)) : [];
  const head = segments[0] ?? '';

  if (head === 'admin') {
    return {
      view: 'studio',
      rawPath: 'admin',
      botsMode: null,
      puzzleMode: null,
      studioId: null,
      learnCategoryId: null,
      learnLessonId: null,
      learnLevelId: null,
      openingCourseId: null,
      openingSectionId: null,
      archiveTournamentId: null,
      archivePlayerId: null,
      archiveGameId: null,
      profileGameUid: null,
      playerPlatform: null,
      playerUsername: null,
      playerGameId: null,
    };
  }

  if (head === 'studio') {
    const studioId = segments[1] || null;
      return {
        view: 'studio',
        rawPath: studioId ? `studio/${encodeURIComponent(studioId)}` : 'studio',
        botsMode: null,
        puzzleMode: null,
        studioId,
        learnCategoryId: null,
        learnLessonId: null,
        learnLevelId: null,
        openingCourseId: null,
        openingSectionId: null,
        archiveTournamentId: null,
        archivePlayerId: null,
        archiveGameId: null,
        profileGameUid: null,
        playerPlatform: null,
        playerUsername: null,
        playerGameId: null,
      };
  }

  if (head === 'archive') {
    let archiveTournamentId: string | null = null;
    let archivePlayerId: string | null = null;
    let archiveGameId: string | null = null;

    if (segments[1] === 'tournament') {
      archiveTournamentId = segments[2] || null;
      archivePlayerId = archiveTournamentId ? segments[3] || null : null;
      archiveGameId = archivePlayerId ? segments[4] || null : null;
    } else {
      archivePlayerId = segments[1] || null;
      archiveGameId = archivePlayerId ? segments[2] || null : null;
    }

    const parts = ['archive'];
    if (archiveTournamentId) {
      parts.push('tournament', encodeURIComponent(archiveTournamentId));
      if (archivePlayerId) parts.push(encodeURIComponent(archivePlayerId));
      if (archiveGameId) parts.push(encodeURIComponent(archiveGameId));
    } else {
      if (archivePlayerId) parts.push(encodeURIComponent(archivePlayerId));
      if (archiveGameId) parts.push(encodeURIComponent(archiveGameId));
    }

    return {
      view: 'archive',
      rawPath: parts.join('/'),
      botsMode: null,
      puzzleMode: null,
      studioId: null,
      learnCategoryId: null,
      learnLessonId: null,
      learnLevelId: null,
      openingCourseId: null,
      openingSectionId: null,
      archiveTournamentId,
      archivePlayerId,
      archiveGameId,
      profileGameUid: null,
      playerPlatform: null,
      playerUsername: null,
      playerGameId: null,
    };
  }

  if (head === 'players') {
    const playerPlatform = segments[1] || null;
    const playerUsername = playerPlatform ? segments[2] || null : null;
    const playerGameId = playerUsername ? segments[3] || null : null;
    const parts = ['players'];
    if (playerPlatform) parts.push(encodeURIComponent(playerPlatform));
    if (playerUsername) parts.push(encodeURIComponent(playerUsername));
    if (playerGameId) parts.push(encodeURIComponent(playerGameId));
    return {
      view: 'players',
      rawPath: parts.join('/'),
      botsMode: null,
      puzzleMode: null,
      studioId: null,
      learnCategoryId: null,
      learnLessonId: null,
      learnLevelId: null,
      openingCourseId: null,
      openingSectionId: null,
      archiveTournamentId: null,
      archivePlayerId: null,
      archiveGameId: null,
      profileGameUid: null,
      playerPlatform,
      playerUsername,
      playerGameId,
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
        botsMode: null,
        puzzleMode: null,
        studioId: null,
        learnCategoryId,
        learnLessonId,
        learnLevelId,
        openingCourseId: null,
        openingSectionId: null,
        archiveTournamentId: null,
        archivePlayerId: null,
        archiveGameId: null,
        profileGameUid: null,
        playerPlatform: null,
        playerUsername: null,
        playerGameId: null,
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
        botsMode: null,
        puzzleMode: null,
        studioId: null,
        learnCategoryId: null,
        learnLessonId: null,
        learnLevelId: null,
        openingCourseId,
        openingSectionId,
        archiveTournamentId: null,
        archivePlayerId: null,
        archiveGameId: null,
        profileGameUid: null,
        playerPlatform: null,
        playerUsername: null,
        playerGameId: null,
      };
  }

  if (head === 'profile') {
    const profileGameUid = segments[1] || null;
      return {
        view: 'profile',
        rawPath: profileGameUid ? `profile/${encodeURIComponent(profileGameUid)}` : 'profile',
        botsMode: null,
        puzzleMode: null,
        studioId: null,
        learnCategoryId: null,
        learnLessonId: null,
        learnLevelId: null,
        openingCourseId: null,
        openingSectionId: null,
        archiveTournamentId: null,
        archivePlayerId: null,
        archiveGameId: null,
        profileGameUid,
        playerPlatform: null,
        playerUsername: null,
        playerGameId: null,
      };
  }

  if (head === 'puzzles') {
    const seg = segments[1];
    const puzzleMode: PuzzleMode | null =
      seg === 'classic' || seg === 'daily' || seg === 'storm' || seg === 'streak'
        ? seg
        : null;
    return {
      view: 'puzzles',
      rawPath: puzzleMode ? `puzzles/${puzzleMode}` : 'puzzles',
      puzzleMode,
      botsMode: null,
      studioId: null,
      learnCategoryId: null,
      learnLessonId: null,
      learnLevelId: null,
      openingCourseId: null,
      openingSectionId: null,
      archiveTournamentId: null,
      archivePlayerId: null,
      archiveGameId: null,
      profileGameUid: null,
      playerPlatform: null,
      playerUsername: null,
      playerGameId: null,
    };
  }

  let view: AppView = 'home';
  let botsMode: 'masters' | 'maia' | 'pass' | null = null;
  let computedRawPath: string | null = null;
  if (head === 'settings') view = 'settings';
  else if (head === 'bots') {
    view = 'bots';
    botsMode =
      segments[1] === 'pass' ? 'pass' : segments[1] === 'maia' ? 'maia' : 'masters';
    computedRawPath =
      botsMode === 'pass' ? 'bots/pass' : botsMode === 'maia' ? 'bots/maia' : 'bots';
  }
  else if (head === 'local') view = allowGame || hasActiveLocalGame ? 'local' : fallbackForGame;
  else if (head === 'more') view = 'more';
  else if (head === 'import') view = 'import';
  else if (head === 'editor') view = 'editor';
  else if (head === 'analysis') view = 'analysis';
  else if (head === 'game') view = allowGame || hasActiveGame ? 'game' : fallbackForGame;

  const rawPath = computedRawPath ?? (view === 'home' ? '' : view);

  return {
    view,
    rawPath,
    botsMode,
    puzzleMode: null,
    studioId: null,
    learnCategoryId: null,
    learnLessonId: null,
    learnLevelId: null,
    openingCourseId: null,
    openingSectionId: null,
    archiveTournamentId: null,
    archivePlayerId: null,
    archiveGameId: null,
    profileGameUid: null,
    playerPlatform: null,
    playerUsername: null,
    playerGameId: null,
  };
}

function parseLocation(
  hash: string,
  pathname: string,
  hasActiveGame: boolean,
  fallbackForGame: AppView,
  allowGame = false,
  hasActiveLocalGame = false
): AppRoute {
  const hashValue = hash.replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '');
  const pathValue = pathname.replace(/^\/+|\/+$/g, '');
  return buildRouteFromRaw(
    hashValue || pathValue,
    hasActiveGame,
    fallbackForGame,
    allowGame,
    hasActiveLocalGame
  );
}

function getDirection(prev: AppRoute, next: AppRoute): 'forward' | 'back' {
  if (prev.view !== next.view) {
    return VIEW_ORDER[next.view] >= VIEW_ORDER[prev.view] ? 'forward' : 'back';
  }
  return next.rawPath.length >= prev.rawPath.length ? 'forward' : 'back';
}

export function useHashRoute(hasActiveGame: boolean, hasActiveLocalGame = false) {
  const [navState, setNavState] = useState<{
    route: AppRoute;
    dir: 'none' | 'forward' | 'back';
  }>(() => {
    if (typeof window === 'undefined') {
      return {
        route: buildRouteFromRaw('', false, 'home', false, hasActiveLocalGame),
        dir: 'none',
      };
    }
    return {
      route: parseLocation(
        window.location.hash,
        window.location.pathname,
        hasActiveGame,
        'home',
        hasActiveGame,
        hasActiveLocalGame
      ),
      dir: 'none',
    };
  });

  const routeStackRef = useRef<string[]>([navState.route.rawPath]);

  const navigateToPath = useCallback(
    (path: string) => {
      const nextRoute = buildRouteFromRaw(path, hasActiveGame, 'bots', true, hasActiveLocalGame);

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
    [hasActiveGame, hasActiveLocalGame]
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
        'bots',
        hasActiveGame,
        hasActiveLocalGame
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
  }, [hasActiveGame, hasActiveLocalGame]);

  return {
    activeView: navState.route.view,
    route: navState.route,
    navDir: navState.dir,
    navigateTo,
    navigateToPath,
    goBack,
  };
}
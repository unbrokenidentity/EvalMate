import { useCallback, useEffect, useRef, useState } from 'react';
import { tr } from '../i18n/locales';
import type {
  AccountRatings,
  ChessPlatform,
  LinkedAccount,
  ProfileState,
  StoredProfileGame,
  UserGameEntry,
} from '../types/profile';
import { fetchChessComGamesPage, fetchChessComProfile } from '../utils/chessComApi';
import { fetchLichessUserGames, fetchLichessUserProfile } from '../utils/lichessApi';
import { loadCachedGames, removeCachedGames, saveCachedGames } from '../utils/profileDb';
import {
  isValidUsername,
  makeAccountKey,
  normalizeUsername,
  previousUtcMonth,
} from '../utils/profileNormalize';

const STORAGE_KEY = 'evalmate-profile';
const PAGE_SIZE = 15;
const AUTO_REFRESH_MS = 60 * 1000;
const BACKGROUND_REFRESH_MS = 5 * 60 * 1000;
const PLATFORMS: ChessPlatform[] = ['lichess', 'chesscom'];

interface StoredProfile {
  accounts: LinkedAccount[];
  bannerDismissed: boolean;
}

function normalizeRatings(value: unknown): AccountRatings {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const ratings: AccountRatings = {};
  for (const key of ['bullet', 'blitz', 'rapid', 'classical', 'daily'] as const) {
    const rating = raw[key];
    if (typeof rating === 'number' && Number.isFinite(rating) && rating > 0) {
      ratings[key] = Math.round(rating);
    }
  }
  return ratings;
}

function normalizeStoredAccount(value: unknown): LinkedAccount | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<LinkedAccount>;
  if (raw.platform !== 'lichess' && raw.platform !== 'chesscom') return null;
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  if (!username) return null;
  const platform = raw.platform;
  const displayName =
    typeof raw.displayName === 'string' && raw.displayName.trim()
      ? raw.displayName.trim()
      : username;
  return {
    platform,
    username,
    displayName,
    avatarUrl: typeof raw.avatarUrl === 'string' && raw.avatarUrl ? raw.avatarUrl : undefined,
    title: typeof raw.title === 'string' && raw.title ? raw.title : undefined,
    bio: typeof raw.bio === 'string' && raw.bio ? raw.bio : undefined,
    profileUrl:
      typeof raw.profileUrl === 'string' && raw.profileUrl
        ? raw.profileUrl
        : platform === 'lichess'
          ? `https://lichess.org/@/${encodeURIComponent(username)}`
          : `https://www.chess.com/member/${encodeURIComponent(username)}`,
    ratings: normalizeRatings(raw.ratings),
    totalGames:
      typeof raw.totalGames === 'number' && Number.isFinite(raw.totalGames) && raw.totalGames >= 0
        ? Math.round(raw.totalGames)
        : undefined,
    linkedAt: typeof raw.linkedAt === 'number' ? raw.linkedAt : Date.now(),
    lastSyncedAt: typeof raw.lastSyncedAt === 'number' ? raw.lastSyncedAt : 0,
  };
}

function loadStoredProfile(): StoredProfile {
  const empty: StoredProfile = { accounts: [], bannerDismissed: false };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ProfileState>;
    const seen = new Set<ChessPlatform>();
    const accounts: LinkedAccount[] = [];
    if (Array.isArray(parsed.accounts)) {
      for (const item of parsed.accounts) {
        const account = normalizeStoredAccount(item);
        if (!account || seen.has(account.platform)) continue;
        seen.add(account.platform);
        accounts.push(account);
      }
    }
    return { accounts, bannerDismissed: Boolean(parsed.bannerDismissed) };
  } catch {
    return empty;
  }
}

function mergeGameLists(
  primary: StoredProfileGame[],
  secondary: StoredProfileGame[]
): StoredProfileGame[] {
  const map = new Map<string, StoredProfileGame>();
  for (const game of secondary) map.set(game.uid, game);
  for (const game of primary) map.set(game.uid, game);
  return Array.from(map.values()).sort((a, b) => b.playedAt - a.playedAt);
}

async function fetchPlatformBundle(
  platform: ChessPlatform,
  username: string,
  forceRefresh = false,
  since?: number
): Promise<{
  account: LinkedAccount;
  fetchedGames: UserGameEntry[];
  nextHasMore: boolean;
  nextArchive: { year: number; month: number } | null;
  nextOffset: number;
}> {
  if (platform === 'lichess') {
    const [account, fetchedGames] = await Promise.all([
      fetchLichessUserProfile(username),
      fetchLichessUserGames(username, { max: PAGE_SIZE, since }),
    ]);
    return {
      account,
      fetchedGames,
      nextHasMore: fetchedGames.length >= PAGE_SIZE,
      nextArchive: null,
      nextOffset: 0,
    };
  }

  const [account, page] = await Promise.all([
    fetchChessComProfile(username, undefined, forceRefresh),
    fetchChessComGamesPage(username, { limit: PAGE_SIZE, forceRefresh }),
  ]);
  return {
    account,
    fetchedGames: page.games,
    nextHasMore: Boolean(page.nextArchive),
    nextArchive: page.nextArchive ?? null,
    nextOffset: page.nextOffset ?? 0,
  };
}

export function useUserProfile(isProfileActive = false) {
  const [meta, setMeta] = useState<StoredProfile>(loadStoredProfile);
  const metaRef = useRef(meta);
  metaRef.current = meta;

  const [games, setGames] = useState<StoredProfileGame[]>([]);
  const gamesRef = useRef(games);
  gamesRef.current = games;

  const [hasMore, setHasMore] = useState<Partial<Record<ChessPlatform, boolean>>>({});
  const hasMoreRef = useRef(hasMore);
  hasMoreRef.current = hasMore;

  const chessComCursorRef = useRef<
    Partial<Record<ChessPlatform, { archive: { year: number; month: number }; offset: number } | null>>
  >({});

  const [isLoadingCache, setIsLoadingCache] = useState(() => meta.accounts.length > 0);
  const [syncing, setSyncing] = useState<Partial<Record<ChessPlatform, boolean>>>({});
  const syncingRef = useRef(syncing);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [errors, setErrors] = useState<Partial<Record<ChessPlatform, string | null>>>({});
  const [feedError, setFeedError] = useState<string | null>(null);
  const cacheLoadPromiseRef = useRef<Promise<void> | null>(null);

  const applyAccounts = useCallback((accounts: LinkedAccount[]) => {
    metaRef.current = { ...metaRef.current, accounts };
    setMeta(metaRef.current);
  }, []);

  const applyGames = useCallback((next: StoredProfileGame[]) => {
    gamesRef.current = next;
    setGames(next);
  }, []);

  const applyHasMore = useCallback((next: Partial<Record<ChessPlatform, boolean>>) => {
    hasMoreRef.current = next;
    setHasMore(next);
  }, []);

  const setPlatformError = useCallback((platform: ChessPlatform, message: string | null) => {
    setErrors((prev) => ({ ...prev, [platform]: message }));
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          accounts: meta.accounts,
          bannerDismissed: meta.bannerDismissed,
        })
      );
    } catch {
      return;
    }
  }, [meta]);

  const refreshAccount = useCallback(
    async (
      platform: ChessPlatform,
      options?: { silent?: boolean; forceRefresh?: boolean }
    ): Promise<void> => {
      const silent = Boolean(options?.silent);
      const forceRefresh = Boolean(options?.forceRefresh);
      const account = metaRef.current.accounts.find((item) => item.platform === platform);
      if (!account) return;
      if (syncingRef.current[platform]) return;

      syncingRef.current = { ...syncingRef.current, [platform]: true };
      setSyncing(syncingRef.current);
      if (!silent) setPlatformError(platform, null);

      try {
        const existingPlatform = gamesRef.current.filter((game) => game.platform === platform);
        const newestPlayedAt = existingPlatform.reduce(
          (max, g) => Math.max(max, g.playedAt),
          0
        );
        const since =
          platform === 'lichess' && newestPlayedAt > 0 ? newestPlayedAt + 1 : undefined;
        const bundle = await fetchPlatformBundle(platform, account.username, forceRefresh, since);
        const accountKey = makeAccountKey(platform, account.username);
        const now = Date.now();
        const freshGames: StoredProfileGame[] = bundle.fetchedGames.map((game) => ({
          ...game,
          accountKey,
          cachedAt: now,
        }));

        const otherGames = gamesRef.current.filter((game) => game.platform !== platform);
        const mergedPlatform = mergeGameLists(freshGames, existingPlatform);
        applyGames(mergeGameLists(mergedPlatform, otherGames));
        const resolvedHasMore = since
          ? (hasMoreRef.current[platform] ?? existingPlatform.length >= PAGE_SIZE)
          : bundle.nextHasMore;
        applyHasMore({ ...hasMoreRef.current, [platform]: resolvedHasMore });
        if (platform === 'chesscom') {
          chessComCursorRef.current[platform] = bundle.nextArchive
            ? { archive: bundle.nextArchive, offset: bundle.nextOffset ?? 0 }
            : null;
        }

        const nextAccount: LinkedAccount = {
          ...bundle.account,
          linkedAt: account.linkedAt,
          lastSyncedAt: bundle.account.lastSyncedAt || now,
        };
        applyAccounts(
          metaRef.current.accounts.map((item) =>
            item.platform === platform ? nextAccount : item
          )
        );

        await saveCachedGames(accountKey, mergedPlatform);
      } catch (err) {
        if (!silent) {
          setPlatformError(
            platform,
            err instanceof Error ? err.message : tr('Could not connect account.')
          );
        }
      } finally {
        syncingRef.current = { ...syncingRef.current, [platform]: false };
        setSyncing(syncingRef.current);
      }
    },
    [applyAccounts, applyGames, applyHasMore, setPlatformError]
  );

  const linkAccount = useCallback(
    async (platform: ChessPlatform, rawUsername: string): Promise<void> => {
      const username = normalizeUsername(rawUsername);
      if (!username) throw new Error(tr('Enter a username.'));
      if (!isValidUsername(username)) {
        throw new Error(
          tr('Username can only contain letters, numbers, hyphens and underscores.')
        );
      }
      if (syncingRef.current[platform]) return;

      syncingRef.current = { ...syncingRef.current, [platform]: true };
      setSyncing(syncingRef.current);
      setPlatformError(platform, null);

      try {
        const bundle = await fetchPlatformBundle(platform, username);
        const previous = metaRef.current.accounts.find((item) => item.platform === platform);
        const newAccount: LinkedAccount = {
          ...bundle.account,
          linkedAt: previous?.linkedAt ?? bundle.account.linkedAt,
          lastSyncedAt: bundle.account.lastSyncedAt,
        };
        const newKey = makeAccountKey(platform, newAccount.username);
        const oldKey = previous ? makeAccountKey(platform, previous.username) : null;
        if (oldKey && oldKey !== newKey) {
          await removeCachedGames(oldKey);
        }

        const now = Date.now();
        const freshGames: StoredProfileGame[] = bundle.fetchedGames.map((game) => ({
          ...game,
          accountKey: newKey,
          cachedAt: now,
        }));
        const otherGames = gamesRef.current.filter((game) => game.platform !== platform);
        applyGames(mergeGameLists(freshGames, otherGames));
        applyHasMore({ ...hasMoreRef.current, [platform]: bundle.nextHasMore });

        const nextAccounts = [
          ...metaRef.current.accounts.filter((item) => item.platform !== platform),
          newAccount,
        ];
        applyAccounts(nextAccounts);

        await saveCachedGames(newKey, freshGames);
      } catch (err) {
        const message = err instanceof Error ? err.message : tr('Could not connect account.');
        setPlatformError(platform, message);
        throw new Error(message);
      } finally {
        syncingRef.current = { ...syncingRef.current, [platform]: false };
        setSyncing(syncingRef.current);
      }
    },
    [applyAccounts, applyGames, applyHasMore, setPlatformError]
  );

  const unlinkAccount = useCallback(
    async (platform: ChessPlatform): Promise<void> => {
      const account = metaRef.current.accounts.find((item) => item.platform === platform);
      if (!account) return;
      const accountKey = makeAccountKey(platform, account.username);
      applyAccounts(metaRef.current.accounts.filter((item) => item.platform !== platform));
      applyGames(
        gamesRef.current.filter(
          (game) => game.platform !== platform && game.accountKey !== accountKey
        )
      );
      const nextHasMore = { ...hasMoreRef.current };
      delete nextHasMore[platform];
      applyHasMore(nextHasMore);
      setPlatformError(platform, null);
      setFeedError(null);
      await removeCachedGames(accountKey);
    },
    [applyAccounts, applyGames, applyHasMore, setPlatformError]
  );

  const loadMoreGames = useCallback(
    async (requestedPlatform?: ChessPlatform): Promise<void> => {
      if (loadingMoreRef.current) return;

      const targets = requestedPlatform
        ? [requestedPlatform]
        : PLATFORMS.filter((platform) => {
            const account = metaRef.current.accounts.find(
              (item) => item.platform === platform
            );
            return (
              Boolean(account) &&
              hasMoreRef.current[platform] !== false &&
              !syncingRef.current[platform]
            );
          });
      if (targets.length === 0) return;

      loadingMoreRef.current = true;
      setLoadingMore(true);
      setFeedError(null);

      try {
        for (const platform of targets) {
          const account = metaRef.current.accounts.find((item) => item.platform === platform);
          if (!account || syncingRef.current[platform]) continue;

          const accountKey = makeAccountKey(platform, account.username);
          const existingPlatform = gamesRef.current.filter(
            (game) => game.platform === platform
          );
          let oldest: StoredProfileGame | null = null;
          for (const game of existingPlatform) {
            if (!oldest || game.playedAt < oldest.playedAt) oldest = game;
          }

          if (!oldest) {
            await refreshAccount(platform);
            continue;
          }

          let fetchedGames: UserGameEntry[];
          let nextHasMore: boolean;

          if (platform === 'lichess') {
            fetchedGames = await fetchLichessUserGames(account.username, {
              max: PAGE_SIZE,
              until: oldest.playedAt - 1,
            });
            nextHasMore = fetchedGames.length >= PAGE_SIZE;
          } else {
            const cursor = chessComCursorRef.current[platform];
            const startArchive = cursor?.archive ?? previousUtcMonth(oldest.playedAt);
            const startOffset = cursor?.archive ? cursor.offset : 0;
            const page = await fetchChessComGamesPage(account.username, {
              limit: PAGE_SIZE,
              startArchive,
              startOffset,
            });
            fetchedGames = page.games;
            nextHasMore = Boolean(page.nextArchive);
            chessComCursorRef.current[platform] = page.nextArchive
              ? { archive: page.nextArchive, offset: page.nextOffset ?? 0 }
              : null;
          }

          const existingIds = new Set(gamesRef.current.map((game) => game.uid));
          const hasNewGames = fetchedGames.some((game) => !existingIds.has(game.uid));
          if (!hasNewGames) {
            applyHasMore({ ...hasMoreRef.current, [platform]: false });
            continue;
          }

          const now = Date.now();
          const freshGames: StoredProfileGame[] = fetchedGames.map((game) => ({
            ...game,
            accountKey,
            cachedAt: now,
          }));
          const mergedPlatform = mergeGameLists(freshGames, existingPlatform);
          const otherGames = gamesRef.current.filter((game) => game.platform !== platform);
          applyGames(mergeGameLists(mergedPlatform, otherGames));
          applyHasMore({ ...hasMoreRef.current, [platform]: nextHasMore });
          await saveCachedGames(accountKey, mergedPlatform);
        }
      } catch (err) {
        setFeedError(
          err instanceof Error ? err.message : tr('Could not load more games.')
        );
      } finally {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    },
    [applyGames, applyHasMore, refreshAccount]
  );

  const refreshAll = useCallback(
    async (force = false): Promise<void> => {
      const now = Date.now();
      const targets = metaRef.current.accounts.filter(
        (account) => force || now - account.lastSyncedAt > AUTO_REFRESH_MS
      );
      await Promise.all(
        targets.map((account) =>
          refreshAccount(account.platform, { silent: true, forceRefresh: force })
        )
      );
    },
    [refreshAccount]
  );

  const dismissBanner = useCallback(() => {
    if (metaRef.current.bannerDismissed) return;
    metaRef.current = { ...metaRef.current, bannerDismissed: true };
    setMeta(metaRef.current);
  }, []);

  useEffect(() => {
    const currentAccounts = metaRef.current.accounts;
    if (currentAccounts.length === 0) {
      setIsLoadingCache(false);
      cacheLoadPromiseRef.current = Promise.resolve();
      return;
    }
    let cancelled = false;

    cacheLoadPromiseRef.current = (async () => {
      const keys = currentAccounts.map((account) =>
        makeAccountKey(account.platform, account.username)
      );
      const cached = await loadCachedGames(keys);
      if (cancelled) return;

      const existing = gamesRef.current;
      const merged = mergeGameLists(existing, cached);
      if (merged.length !== existing.length) applyGames(merged);

      const counts: Partial<Record<ChessPlatform, number>> = {};
      for (const game of cached) {
        counts[game.platform] = (counts[game.platform] ?? 0) + 1;
      }
      const nextHasMore = { ...hasMoreRef.current };
      for (const account of currentAccounts) {
        if (nextHasMore[account.platform] === undefined) {
          nextHasMore[account.platform] = (counts[account.platform] ?? 0) >= PAGE_SIZE;
        }
      }
      applyHasMore(nextHasMore);
      setIsLoadingCache(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [applyGames, applyHasMore]);

  useEffect(() => {
    let disposed = false;

    const triggerRefresh = () => {
      void (async () => {
        if (cacheLoadPromiseRef.current) {
          await cacheLoadPromiseRef.current;
        }
        if (disposed) return;
        await refreshAll(false);
      })();
    };

    triggerRefresh();

    let timer = 0;
    const isForegroundProfile = () =>
      isProfileActive && document.visibilityState === 'visible';
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      const delay = isForegroundProfile() ? AUTO_REFRESH_MS : BACKGROUND_REFRESH_MS;
      timer = window.setTimeout(() => {
        triggerRefresh();
        schedule();
      }, delay);
    };
    const handleVisibilityChange = () => {
      if (isForegroundProfile()) {
        triggerRefresh();
      }
      schedule();
    };
    const handleFocus = () => {
      if (isForegroundProfile()) {
        triggerRefresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    schedule();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      if (timer) window.clearTimeout(timer);
    };
  }, [isProfileActive, refreshAll]);

  return {
    accounts: meta.accounts,
    bannerDismissed: meta.bannerDismissed,
    games,
    hasMore,
    isLoadingCache,
    syncing,
    loadingMore,
    errors,
    feedError,
    linkAccount,
    unlinkAccount,
    refreshAccount,
    refreshAll,
    loadMoreGames,
    dismissBanner,
  };
}

export type UserProfileState = ReturnType<typeof useUserProfile>;

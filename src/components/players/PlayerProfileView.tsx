import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FilterX,
  Flame,
  Loader2,
  MoreVertical,
  Puzzle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  Swords,
  Timer,
  X,
  Zap,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useI18n } from '../../i18n/locales';
import {
  fetchChessComGamesPage,
  fetchChessComGamesVsOpponent,
  fetchChessComPublicProfile,
  type ChessComArchiveMonth,
  type ChessComPublicProfile,
} from '../../utils/chessComApi';
import {
  fetchLichessFullProfile,
  fetchLichessRatingHistory,
  fetchLichessUserGames,
  type LichessFullProfile,
} from '../../utils/lichessApi';
import { formatGameDate, platformName, timeClassLabel } from '../../utils/profileFormat';
import type { BoardTheme, PieceSetId } from '../../types/chess';
import type {
  AccountRatings,
  PlayerOutcome,
  TimeClass,
  UserGameEntry,
} from '../../types/profile';
import type { RatingSeries } from '../../utils/playerInsights';
import { GameListCard } from '../GameListCard';
import { Modal } from '../Modal';
import { SelectPicker } from '../SelectPicker';
import { SkeletonList } from '../SkeletonList';
import { PlatformBadge, ProfileAvatar } from '../profile/PlatformBadge';
import { PlayerInsightsPanel } from '../profile/PlayerInsightsPanel';

interface PlayerProfileViewProps {
  platform: 'lichess' | 'chesscom';
  username: string;
  onBack: () => void;
  onSelectGame: (game: UserGameEntry, contextList?: UserGameEntry[]) => void;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
}

type RatingKey = TimeClass | 'puzzles';
type ProfilePerfStats = Partial<Record<RatingKey, { prog?: number; games?: number }>>;

function countryFlag(code?: string): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return '';
  return code
    .toUpperCase()
    .replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
}

type ProfileData =
  | { kind: 'lichess'; profile: LichessFullProfile }
  | { kind: 'chesscom'; profile: ChessComPublicProfile };

interface ProfileFilterState {
  search: string;
  side: 'all' | 'w' | 'b';
  outcome: 'all' | PlayerOutcome;
  timeClass: 'all' | TimeClass;
}

const DEFAULT_FILTERS: ProfileFilterState = {
  search: '',
  side: 'all',
  outcome: 'all',
  timeClass: 'all',
};

const INITIAL_PAGE_SIZE = 15;
const BACKGROUND_TARGET = 120;
const DEEP_BATCH_SIZE = 200;
const PAGE_SIZE = 40;
const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'daily'];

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

export function PlayerProfileView({
  platform,
  username,
  onBack,
  onSelectGame,
  boardTheme,
  pieceSetId,
}: PlayerProfileViewProps) {
  const { lang, t } = useI18n();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [games, setGames] = useState<UserGameEntry[]>([]);
  const [isLoadingGames, setIsLoadingGames] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreGames, setHasMoreGames] = useState(false);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const chessComNextArchiveRef = useRef<ChessComArchiveMonth | null>(null);
  const chessComNextOffsetRef = useRef(0);
  const [ratingHistory, setRatingHistory] = useState<Partial<Record<TimeClass, RatingSeries>>>({});
  const [isDeepLoading, setIsDeepLoading] = useState(false);

  const [filters, setFilters] = useState<ProfileFilterState>(DEFAULT_FILTERS);
  const [sectionTab, setSectionTab] = useState<'games' | 'insights'>('games');
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [copiedAllPgn, setCopiedAllPgn] = useState(false);
  const copiedPgnTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedPgnTimerRef.current !== null) {
        window.clearTimeout(copiedPgnTimerRef.current);
      }
    },
    []
  );

  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [modalOpponentInput, setModalOpponentInput] = useState('');
  const [modalSide, setModalSide] = useState<'all' | 'w' | 'b'>('all');
  const [modalOutcome, setModalOutcome] = useState<'all' | PlayerOutcome>('all');
  const [modalTimeClass, setModalTimeClass] = useState<'all' | TimeClass>('all');

  const [activeOpponent, setActiveOpponent] = useState<string | null>(null);
  const [vsGames, setVsGames] = useState<UserGameEntry[]>([]);
  const [isLoadingVs, setIsLoadingVs] = useState(false);
  const [vsError, setVsError] = useState<string | null>(null);
  const [vsHasMore, setVsHasMore] = useState(false);
  const [vsScannedMonths, setVsScannedMonths] = useState(0);
  const vsNextArchiveRef = useRef<ChessComArchiveMonth | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const vsAbortRef = useRef<AbortController | null>(null);

  const normalizedProfile = useMemo(() => {
    if (!profile) return null;
    if (profile.kind === 'lichess') {
      const p = profile.profile;
      const ratings: AccountRatings = {
        bullet: p.perfs.bullet?.rating,
        blitz: p.perfs.blitz?.rating,
        rapid: p.perfs.rapid?.rating,
        classical: p.perfs.classical?.rating,
        daily: p.perfs.correspondence?.rating,
      };
      const perfStats = (key: string): { prog?: number; games?: number } | undefined => {
        const perf = p.perfs[key];
        if (!perf) return undefined;
        return {
          prog: typeof perf.prog === 'number' ? perf.prog : undefined,
          games: typeof perf.games === 'number' ? perf.games : undefined,
        };
      };
      const perfStatsMap: ProfilePerfStats = {
        bullet: perfStats('bullet'),
        blitz: perfStats('blitz'),
        rapid: perfStats('rapid'),
        classical: perfStats('classical'),
        daily: perfStats('correspondence'),
        puzzles: perfStats('puzzle'),
      };
      return {
        username: p.username,
        displayName: [p.firstName, p.lastName].filter(Boolean).join(' ') || p.username,
        title: p.title,
        bio: p.bio,
        avatarUrl: undefined as string | undefined,
        country: p.country,
        location: p.location,
        fideRating: p.fideRating,
        online: p.online,
        seenAt: p.seenAt || undefined,
        ratings,
        perfStats: perfStatsMap,
        puzzleRating: p.perfs.puzzle?.rating,
        followers: undefined as number | undefined,
        joinedMs: p.createdAt || undefined,
        count: p.count,
        url: `https://lichess.org/@/${encodeURIComponent(p.username)}`,
      };
    }

    const p = profile.profile;
    const total = p.record ? p.record.win + p.record.loss + p.record.draw : 0;
    return {
      username: p.username,
      displayName: p.name || p.username,
      title: p.title,
      bio: undefined as string | undefined,
      avatarUrl: p.avatar,
      country: p.country,
      location: p.location,
      fideRating: p.fide,
      online: undefined as boolean | undefined,
      seenAt: undefined as number | undefined,
      ratings: p.ratings,
      perfStats: {} as ProfilePerfStats,
      puzzleRating: p.tactics,
      followers: p.followers,
      joinedMs: p.joined ? p.joined * 1000 : undefined,
      count: p.record
        ? { all: total, win: p.record.win, loss: p.record.loss, draw: p.record.draw }
        : undefined,
      url: p.url,
    };
  }, [profile]);

  const fetchProfile = useCallback(
    async (signal?: AbortSignal, forceRefresh = false) => {
      try {
        setIsLoadingProfile(true);
        setProfileError(null);
        if (platform === 'lichess') {
          const [p, history] = await Promise.all([
            fetchLichessFullProfile(username, signal),
            fetchLichessRatingHistory(username, signal).catch(() => ({} as Partial<Record<TimeClass, RatingSeries>>)),
          ]);
          if (signal?.aborted) return;
          setProfile({ kind: 'lichess', profile: p });
          setRatingHistory(history);
        } else {
          const p = await fetchChessComPublicProfile(username, signal, forceRefresh, true);
          if (signal?.aborted) return;
          if (!p) throw new Error(t('User "{user}" not found on Chess.com.', { user: username }));
          setProfile({ kind: 'chesscom', profile: p });
        }
      } catch (err) {
        if (signal?.aborted) return;
        setProfileError(err instanceof Error ? err.message : t('Could not load profile.'));
      } finally {
        if (!signal?.aborted) setIsLoadingProfile(false);
      }
    },
    [platform, t, username]
  );

  const fetchInitialGames = useCallback(
    async (signal?: AbortSignal, forceRefresh = false) => {
      try {
        setIsLoadingGames(true);
        setGamesError(null);
        chessComNextArchiveRef.current = null;
        chessComNextOffsetRef.current = 0;

        if (platform === 'lichess') {
          let gotFirstBatch = false;
          const list = await fetchLichessUserGames(username, {
            max: BACKGROUND_TARGET,
            signal,
            onBatch: (batch) => {
              if (signal?.aborted) return;
              if (!gotFirstBatch) {
                gotFirstBatch = true;
                setIsLoadingGames(false);
              }
              setGames((prev) => {
                const existing = new Set(prev.map((g) => g.uid));
                const unique = batch.filter((g) => !existing.has(g.uid));
                return unique.length > 0 ? [...prev, ...unique] : prev;
              });
            },
          });
          if (signal?.aborted) return;
          setGames(list);
          setHasMoreGames(list.length >= BACKGROUND_TARGET);
        } else {
          const page = await fetchChessComGamesPage(username, {
            limit: INITIAL_PAGE_SIZE,
            signal,
            forceRefresh,
          });
          if (signal?.aborted) return;
          setGames(page.games);
          chessComNextArchiveRef.current = page.nextArchive;
          chessComNextOffsetRef.current = page.nextOffset ?? 0;
          setHasMoreGames(Boolean(page.nextArchive));
          setIsLoadingGames(false);

          let curArchive = page.nextArchive;
          let curOffset = page.nextOffset ?? 0;
          let totalLoaded = page.games.length;

          while (curArchive && totalLoaded < BACKGROUND_TARGET && !signal?.aborted) {
            const nextPage = await fetchChessComGamesPage(username, {
              limit: 40,
              startArchive: curArchive,
              startOffset: curOffset,
              signal,
              forceRefresh,
            });
            if (signal?.aborted) return;
            setGames((prev) => {
              const existing = new Set(prev.map((g) => g.uid));
              const unique = nextPage.games.filter((g) => !existing.has(g.uid));
              return unique.length > 0 ? [...prev, ...unique] : prev;
            });
            totalLoaded += nextPage.games.length;
            curArchive = nextPage.nextArchive;
            curOffset = nextPage.nextOffset ?? 0;
            chessComNextArchiveRef.current = curArchive;
            chessComNextOffsetRef.current = curOffset;
            setHasMoreGames(Boolean(curArchive));
          }
        }
      } catch (err) {
        if (signal?.aborted) return;
        setGamesError(err instanceof Error ? err.message : t('Could not load games.'));
      } finally {
        if (!signal?.aborted) setIsLoadingGames(false);
      }
    },
    [platform, t, username]
  );

  const handleRefresh = useCallback(() => {
    loadMoreAbortRef.current?.abort();
    vsAbortRef.current?.abort();
    setIsLoadingMore(false);
    setIsLoadingVs(false);
    void fetchProfile(undefined, true);
    void fetchInitialGames(undefined, true);
  }, [fetchInitialGames, fetchProfile]);

  useEffect(() => {
    const controller = new AbortController();
    loadMoreAbortRef.current?.abort();
    vsAbortRef.current?.abort();
    setIsLoadingMore(false);
    setIsLoadingVs(false);
    setIsDeepLoading(false);
    setProfile(null);
    setGames([]);
    setSelectedUids(new Set());
    setFilters(DEFAULT_FILTERS);
    setSectionTab('games');
    setActiveOpponent(null);
    setVsGames([]);
    setVsError(null);
    setVsScannedMonths(0);
    vsNextArchiveRef.current = null;
    chessComNextOffsetRef.current = 0;
    setRatingHistory({});
    void fetchProfile(controller.signal);
    void fetchInitialGames(controller.signal);
    return () => {
      controller.abort();
      loadMoreAbortRef.current?.abort();
      vsAbortRef.current?.abort();
    };
  }, [fetchInitialGames, fetchProfile]);

  const handleLoadMoreGames = useCallback(async () => {
    if (isLoadingMore || !hasMoreGames) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    const { signal } = controller;
    setIsLoadingMore(true);
    setGamesError(null);

    try {
      if (platform === 'lichess') {
        const oldest = games[games.length - 1];
        if (!oldest) {
          setHasMoreGames(false);
          return;
        }
        const more = await fetchLichessUserGames(username, {
          max: PAGE_SIZE,
          until: oldest.playedAt - 1,
          signal,
        });
        if (signal.aborted) return;
        const existing = new Set(games.map((g) => g.uid));
        const unique = more.filter((g) => !existing.has(g.uid));
        if (unique.length === 0) {
          setHasMoreGames(false);
          return;
        }
        setGames((prev) => [...prev, ...unique]);
        setHasMoreGames(more.length >= PAGE_SIZE);
      } else {
        if (!chessComNextArchiveRef.current) {
          setHasMoreGames(false);
          return;
        }
        const page = await fetchChessComGamesPage(username, {
          limit: PAGE_SIZE,
          startArchive: chessComNextArchiveRef.current,
          startOffset: chessComNextOffsetRef.current,
          signal,
        });
        if (signal.aborted) return;
        const existing = new Set(games.map((g) => g.uid));
        const unique = page.games.filter((g) => !existing.has(g.uid));
        chessComNextArchiveRef.current = page.nextArchive;
        chessComNextOffsetRef.current = page.nextOffset ?? 0;
        if (unique.length > 0) {
          setGames((prev) => [...prev, ...unique]);
        }
        setHasMoreGames(Boolean(page.nextArchive));
      }
    } catch (err) {
      if (signal.aborted) return;
      setGamesError(err instanceof Error ? err.message : t('Could not load more games.'));
    } finally {
      if (!signal.aborted) setIsLoadingMore(false);
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
      }
    }
  }, [games, hasMoreGames, isLoadingMore, platform, t, username]);

  const handleLoadMoreForInsights = useCallback(async () => {
    if (isDeepLoading || !hasMoreGames || activeOpponent) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    const { signal } = controller;
    setIsDeepLoading(true);

    try {
      if (platform === 'lichess') {
        const oldest = games[games.length - 1];
        if (!oldest) {
          setHasMoreGames(false);
          return;
        }
        const fetched = await fetchLichessUserGames(username, {
          max: DEEP_BATCH_SIZE,
          until: oldest.playedAt - 1,
          signal,
          onBatch: (batch) => {
            if (signal.aborted) return;
            setGames((prev) => {
              const existing = new Set(prev.map((g) => g.uid));
              const unique = batch.filter((g) => !existing.has(g.uid));
              return unique.length > 0 ? [...prev, ...unique] : prev;
            });
          },
        });
        if (signal.aborted) return;
        setHasMoreGames(fetched.length >= DEEP_BATCH_SIZE);
      } else {
        let curArchive = chessComNextArchiveRef.current;
        let curOffset = chessComNextOffsetRef.current;
        let added = 0;

        while (curArchive && added < DEEP_BATCH_SIZE && !signal.aborted) {
          const page = await fetchChessComGamesPage(username, {
            limit: 80,
            startArchive: curArchive,
            startOffset: curOffset,
            signal,
          });
          if (signal.aborted) return;
          setGames((prev) => {
            const existing = new Set(prev.map((g) => g.uid));
            const unique = page.games.filter((g) => !existing.has(g.uid));
            return unique.length > 0 ? [...prev, ...unique] : prev;
          });
          added += page.games.length;
          curArchive = page.nextArchive;
          curOffset = page.nextOffset ?? 0;
          chessComNextArchiveRef.current = curArchive;
          chessComNextOffsetRef.current = curOffset;
          setHasMoreGames(Boolean(curArchive));
        }
      }
    } catch {
      return;
    } finally {
      if (!signal.aborted) setIsDeepLoading(false);
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
      }
    }
  }, [activeOpponent, games, hasMoreGames, isDeepLoading, platform, username]);

  const runVsOpponentSearch = useCallback(
    async (opponent: string, append = false) => {
      const cleanOpp = opponent.trim().replace(/^@/, '');
      vsAbortRef.current?.abort();
      if (!cleanOpp) {
        setActiveOpponent(null);
        setVsGames([]);
        setVsError(null);
        setVsHasMore(false);
        setVsScannedMonths(0);
        return;
      }

      const controller = new AbortController();
      vsAbortRef.current = controller;
      const { signal } = controller;
      setActiveOpponent(cleanOpp);
      setIsLoadingVs(true);
      setVsError(null);

      try {
        if (platform === 'lichess') {
          const oldest = append ? vsGames[vsGames.length - 1] : undefined;
          const fetched = await fetchLichessUserGames(username, {
            vs: cleanOpp,
            max: 100,
            until: oldest ? oldest.playedAt - 1 : undefined,
            signal,
          });
          if (signal.aborted) return;
          if (append) {
            const existing = new Set(vsGames.map((g) => g.uid));
            const unique = fetched.filter((g) => !existing.has(g.uid));
            setVsGames((prev) => [...prev, ...unique]);
          } else {
            setVsGames(fetched);
          }
          setVsHasMore(fetched.length >= 100);
        } else {
          const page = await fetchChessComGamesVsOpponent(username, cleanOpp, {
            startArchive: append ? (vsNextArchiveRef.current ?? undefined) : undefined,
            maxArchives: 12,
            signal,
          });
          if (signal.aborted) return;
          vsNextArchiveRef.current = page.nextArchive;
          setVsScannedMonths((prev) => (append ? prev + page.scannedArchives : page.scannedArchives));
          if (append) {
            const existing = new Set(vsGames.map((g) => g.uid));
            const unique = page.games.filter((g) => !existing.has(g.uid));
            setVsGames((prev) => [...prev, ...unique]);
          } else {
            setVsGames(page.games);
          }
          setVsHasMore(Boolean(page.nextArchive));
        }
      } catch (err) {
        if (signal.aborted) return;
        setVsError(err instanceof Error ? err.message : t('Could not load games.'));
      } finally {
        if (!signal.aborted) setIsLoadingVs(false);
        if (vsAbortRef.current === controller) {
          vsAbortRef.current = null;
        }
      }
    },
    [platform, t, username, vsGames]
  );

  const openFilterModal = useCallback(() => {
    setModalOpponentInput(activeOpponent ?? '');
    setModalSide(filters.side);
    setModalOutcome(filters.outcome);
    setModalTimeClass(filters.timeClass);
    setIsFilterModalOpen(true);
  }, [activeOpponent, filters.outcome, filters.side, filters.timeClass]);

  const handleApplyModal = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      setFilters((prev) => ({
        ...prev,
        side: modalSide,
        outcome: modalOutcome,
        timeClass: modalTimeClass,
      }));
      setSelectedUids(new Set());
      setIsFilterModalOpen(false);

      const cleanOpp = modalOpponentInput.trim().replace(/^@/, '');
      if (cleanOpp !== (activeOpponent ?? '')) {
        vsNextArchiveRef.current = null;
        setVsScannedMonths(0);
        void runVsOpponentSearch(cleanOpp, false);
      }
    },
    [
      activeOpponent,
      modalOpponentInput,
      modalOutcome,
      modalSide,
      modalTimeClass,
      runVsOpponentSearch,
    ]
  );

  const clearOpponentFilter = useCallback(() => {
    vsAbortRef.current?.abort();
    setIsLoadingVs(false);
    setActiveOpponent(null);
    setVsGames([]);
    setVsError(null);
    setVsHasMore(false);
    setVsScannedMonths(0);
    vsNextArchiveRef.current = null;
    setSelectedUids(new Set());
  }, []);

  const sourceGames = activeOpponent ? vsGames : games;

  const filteredGames = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return sourceGames.filter((g) => {
      if (filters.side !== 'all' && g.playerSide !== filters.side) return false;
      if (filters.outcome !== 'all' && g.playerOutcome !== filters.outcome) return false;
      if (filters.timeClass !== 'all' && g.timeClass !== filters.timeClass) return false;
      if (!q) return true;
      return (
        g.white.toLowerCase().includes(q) ||
        g.black.toLowerCase().includes(q) ||
        (g.opening ?? '').toLowerCase().includes(q) ||
        (g.eco ?? '').toLowerCase().includes(q)
      );
    });
  }, [filters, sourceGames]);

  const totalOnPlatform =
    !activeOpponent && normalizedProfile?.count?.all
      ? Math.max(sourceGames.length, normalizedProfile.count.all)
      : sourceGames.length;

  const vsStats = useMemo(() => {
    if (!activeOpponent) return null;
    let w = 0;
    let d = 0;
    let l = 0;
    for (const g of filteredGames) {
      if (g.playerOutcome === 'win') w += 1;
      else if (g.playerOutcome === 'loss') l += 1;
      else d += 1;
    }
    return { w, d, l, total: filteredGames.length };
  }, [activeOpponent, filteredGames]);

  const selectedGames = useMemo(
    () => filteredGames.filter((g) => selectedUids.has(g.uid)),
    [filteredGames, selectedUids]
  );

  const toggleSelect = useCallback((uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    if (filteredGames.length === 0) return;
    if (selectedUids.size >= filteredGames.length) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(filteredGames.map((g) => g.uid)));
    }
  }, [filteredGames, selectedUids.size]);

  const copyAllPgn = useCallback(async () => {
    const pgnText = selectedGames.map((g) => g.pgn.trim()).join('\n\n');
    try {
      await navigator.clipboard.writeText(pgnText);
    } catch {
      return;
    }
    setCopiedAllPgn(true);
    if (copiedPgnTimerRef.current !== null) {
      window.clearTimeout(copiedPgnTimerRef.current);
    }
    copiedPgnTimerRef.current = window.setTimeout(() => {
      setCopiedAllPgn(false);
      copiedPgnTimerRef.current = null;
    }, 2000);
  }, [selectedGames]);

  const downloadAllPgn = useCallback(() => {
    const pgnText = selectedGames.map((g) => g.pgn.trim()).join('\n\n');
    const blob = new Blob([pgnText], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${username}${activeOpponent ? `_vs_${activeOpponent}` : ''}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [activeOpponent, selectedGames, username]);

  const hasActiveFilter =
    filters.search.trim() !== '' ||
    filters.side !== 'all' ||
    filters.outcome !== 'all' ||
    filters.timeClass !== 'all' ||
    activeOpponent !== null;

  const ratingItems = useMemo(() => {
    if (!normalizedProfile) return [];
    const items: Array<{
      key: RatingKey;
      label: string;
      value: number;
      timeClass: TimeClass | null;
      prog?: number;
      games?: number;
      Icon: typeof Zap;
    }> = [];
    for (const { key, timeClass, Icon } of RATING_FIELDS) {
      const value = normalizedProfile.ratings[key];
      if (typeof value === 'number' && value > 0) {
        const stats = normalizedProfile.perfStats[timeClass];
        items.push({
          key: timeClass,
          label: timeClassLabel(timeClass),
          value,
          timeClass,
          prog: stats?.prog,
          games: stats?.games,
          Icon,
        });
      }
    }
    if (typeof normalizedProfile.puzzleRating === 'number' && normalizedProfile.puzzleRating > 0) {
      const stats = normalizedProfile.perfStats.puzzles;
      items.push({
        key: 'puzzles',
        label: t('Puzzles'),
        value: normalizedProfile.puzzleRating,
        timeClass: null,
        prog: stats?.prog,
        games: stats?.games,
        Icon: Puzzle,
      });
    }
    return items;
  }, [normalizedProfile, t]);

  const wdlCount = normalizedProfile?.count ?? null;
  const wdlTotal = wdlCount
    ? wdlCount.all || wdlCount.win + wdlCount.draw + wdlCount.loss
    : 0;
  const wdlPct = (value: number) =>
    wdlTotal > 0 ? Math.round((value / wdlTotal) * 100) : 0;

  const allSelected =
    filteredGames.length > 0 && selectedUids.size === filteredGames.length;
  const someSelected = selectedUids.size > 0;
  const loadingList = activeOpponent ? isLoadingVs && vsGames.length === 0 : isLoadingGames && games.length === 0;
  const activeError = activeOpponent ? vsError : gamesError;

  return (
    <>
      <div className="lm-learn lm-profile-page lm-tab-enter">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <button type="button" onClick={onBack} className="lm-btn lm-btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('Back')}</span>
            </button>

            <div className="lm-panel-header-actions">
              <button
                type="button"
                onClick={openFilterModal}
                className={`lm-btn lm-btn-sm ${activeOpponent ? 'lm-btn-primary' : ''}`}
                title={t('Head-to-head & filters')}
              >
                <Swords className="h-3.5 w-3.5" />
                <span>{activeOpponent ? `vs @${activeOpponent}` : t('Head-to-head')}</span>
                <MoreVertical className="h-3.5 w-3.5 opacity-70" />
              </button>

              {normalizedProfile && (
                <a
                  href={normalizedProfile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lm-icon-btn"
                  title={t('View on {platform}', { platform: platformName(platform) })}
                  aria-label={t('View on {platform}', { platform: platformName(platform) })}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          {isLoadingProfile && !normalizedProfile ? (
            <div className="lm-empty gap-2 py-8">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t('Loading profile…')}</span>
            </div>
          ) : profileError && !normalizedProfile ? (
            <div className="lm-empty flex-col gap-3 py-8">
              <span>{profileError}</span>
              <button
                type="button"
                onClick={() => void fetchProfile()}
                className="lm-btn lm-btn-sm lm-btn-primary"
              >
                {t('Retry')}
              </button>
            </div>
          ) : normalizedProfile ? (
            <div className="lm-player-profile-body">
              <div className="lm-lobby-top lm-profile-hero lm-profile-hero--player">
                <span className="lm-profile-avatar-wrap">
                  <ProfileAvatar
                    platform={platform}
                    name={normalizedProfile.displayName}
                    username={normalizedProfile.username}
                    avatarUrl={normalizedProfile.avatarUrl}
                    size="lg"
                  />
                  {normalizedProfile.online && (
                    <span className="lm-avatar-online-dot" title={t('Online')} />
                  )}
                </span>

                <div className="lm-profile-hero-body">
                  <div className="flex flex-wrap items-center gap-2">
                    {normalizedProfile.title && (
                      <span className="lm-profile-account-title">{normalizedProfile.title}</span>
                    )}
                    <h1 className="lm-lobby-title">{normalizedProfile.displayName}</h1>
                  </div>

                  <div className="lm-profile-account-meta mt-1 flex-wrap">
                    <PlatformBadge platform={platform} />
                    <span className="lm-profile-account-username">@{normalizedProfile.username}</span>
                    {normalizedProfile.online ? (
                      <span className="lm-profile-online-text">
                        <span className="lm-dot" />
                        {t('Online')}
                      </span>
                    ) : normalizedProfile.seenAt ? (
                      <span className="lm-profile-last-seen">
                        {t('Last seen {time}', {
                          time: formatGameDate(normalizedProfile.seenAt, lang),
                        })}
                      </span>
                    ) : null}
                    {normalizedProfile.country && (
                      <span
                        className="lm-profile-country"
                        title={normalizedProfile.country}
                        aria-label={normalizedProfile.country}
                      >
                        {countryFlag(normalizedProfile.country) || normalizedProfile.country}
                      </span>
                    )}
                    {normalizedProfile.fideRating && (
                      <span className="lm-rating">
                        {t('FIDE {rating}', { rating: normalizedProfile.fideRating })}
                      </span>
                    )}
                    {normalizedProfile.location && (
                      <span className="text-xs text-[var(--text-muted)]">
                        · {normalizedProfile.location}
                      </span>
                    )}
                    {normalizedProfile.followers !== undefined && (
                      <span className="text-xs text-[var(--text-muted)]">
                        · {t('{count} followers', { count: normalizedProfile.followers })}
                      </span>
                    )}
                    {normalizedProfile.joinedMs && (
                      <span className="text-xs text-[var(--text-muted)]">
                        · {t('Joined {year}', { year: new Date(normalizedProfile.joinedMs).getFullYear() })}
                      </span>
                    )}
                  </div>

                  {normalizedProfile.bio && (
                    <p className="lm-lobby-sub mt-2 text-xs">{normalizedProfile.bio}</p>
                  )}
                </div>
              </div>

              {(ratingItems.length > 0 || (wdlCount && wdlCount.all > 0)) && (
                <div className="lm-player-profile-stats">
                  {ratingItems.length > 0 && (
                    <div className="lm-profile-ratings">
                      {ratingItems.map((item) => {
                        const Icon = item.Icon;
                        const content = (
                          <>
                            <div className="lm-profile-rating-top">
                              <Icon className="h-3.5 w-3.5" />
                              <span className="lm-profile-rating-label">{item.label}</span>
                            </div>
                            <div className="lm-profile-rating-val-row">
                              <span className="lm-profile-rating-value">{item.value}</span>
                              {typeof item.prog === 'number' && item.prog !== 0 && (
                                <span
                                  className={`lm-profile-rating-prog ${
                                    item.prog > 0 ? 'is-up' : 'is-down'
                                  }`}
                                >
                                  {item.prog > 0 ? `+${item.prog}` : item.prog}
                                </span>
                              )}
                            </div>
                            {typeof item.games === 'number' && (
                              <span className="lm-profile-rating-games">
                                {t('{count} games', {
                                  count: item.games.toLocaleString(),
                                })}
                              </span>
                            )}
                          </>
                        );

                        if (!item.timeClass) {
                          return (
                            <div key={item.key} className="lm-profile-rating">
                              {content}
                            </div>
                          );
                        }

                        const tc = item.timeClass;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            className={`lm-profile-rating ${
                              filters.timeClass === tc ? 'active' : ''
                            }`}
                            onClick={() =>
                              setFilters((prev) => ({
                                ...prev,
                                timeClass: prev.timeClass === tc ? 'all' : tc,
                              }))
                            }
                            aria-pressed={filters.timeClass === tc}
                            title={item.label}
                          >
                            {content}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {wdlCount && wdlCount.all > 0 && (
                    <div className="lm-player-wdl-card">
                      <div className="lm-player-wdl-head">
                        <span>
                          {t('{count} games', {
                            count: wdlCount.all.toLocaleString(),
                          })}
                        </span>
                        <span className="lm-mono lm-player-wdl-pcts">
                          <span className="text-[var(--success)]">
                            {t('{pct}% W', { pct: wdlPct(wdlCount.win) })}
                          </span>{' '}
                          ·{' '}
                          <span className="text-[var(--text-muted)]">
                            {t('{pct}% D', { pct: wdlPct(wdlCount.draw) })}
                          </span>{' '}
                          ·{' '}
                          <span className="text-[var(--red)]">
                            {t('{pct}% L', { pct: wdlPct(wdlCount.loss) })}
                          </span>
                        </span>
                      </div>
                      <div className="lm-player-wdl-bar" aria-hidden="true">
                        <span
                          className="lm-player-wdl-w"
                          style={{ width: `${wdlPct(wdlCount.win)}%` }}
                        />
                        <span
                          className="lm-player-wdl-d"
                          style={{ width: `${wdlPct(wdlCount.draw)}%` }}
                        />
                        <span
                          className="lm-player-wdl-l"
                          style={{ width: `${wdlPct(wdlCount.loss)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </section>

        <div className="lm-seg lm-profile-section-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'games'}
            className={sectionTab === 'games' ? 'active' : ''}
            onClick={() => setSectionTab('games')}
          >
            {activeOpponent
              ? t('Head-to-head vs @{user}', { user: activeOpponent })
              : t('Recent games')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'insights'}
            className={sectionTab === 'insights' ? 'active' : ''}
            onClick={() => setSectionTab('insights')}
          >
            {t('Player insights')}
          </button>
        </div>

        {sectionTab === 'insights' ? (
          <PlayerInsightsPanel
            games={sourceGames}
            externalRatingSeries={activeOpponent ? undefined : ratingHistory}
            hasMoreGames={!activeOpponent && hasMoreGames}
            isLoadingMore={isDeepLoading}
            onLoadMoreGames={handleLoadMoreForInsights}
            onSelectGame={(uid) => {
              const found = sourceGames.find((g) => g.uid === uid);
              if (found) onSelectGame(found, filteredGames);
            }}
            onSelectOpening={(name, side) => {
              setFilters((prev) => ({ ...prev, search: name, side }));
              setSectionTab('games');
            }}
            onSelectTimeClass={(tc) => {
              setFilters((prev) => ({ ...prev, timeClass: tc }));
              setSectionTab('games');
            }}
          />
        ) : (
          <section className="lm-panel lm-profile-games">
          <div className="lm-profile-games-head">
            <div>
              <h2 className="lm-profile-games-title">
                {activeOpponent
                  ? t('Head-to-head vs @{user}', { user: activeOpponent })
                  : t('Recent games')}
              </h2>
              <span className="lm-profile-games-count">
                {vsStats
                  ? t('{wins}W · {draws}D · {losses}L', {
                      wins: vsStats.w,
                      draws: vsStats.d,
                      losses: vsStats.l,
                    }) +
                    (platform === 'chesscom' && vsScannedMonths > 0
                      ? ` · ${t('Checked last {count} months', { count: vsScannedMonths })}`
                      : '')
                  : totalOnPlatform > games.length
                    ? t('{loaded} of {total} games loaded', {
                        loaded: games.length.toLocaleString(),
                        total: totalOnPlatform.toLocaleString(),
                      })
                    : t('{count} games loaded', { count: games.length.toLocaleString() })}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {activeOpponent && (
                <button
                  type="button"
                  onClick={clearOpponentFilter}
                  className="lm-btn lm-btn-sm"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t('Clear opponent')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isLoadingProfile || isLoadingGames}
                className="lm-icon-btn"
                title={t('Refresh')}
                aria-label={t('Refresh')}
              >
                {isLoadingProfile || isLoadingGames ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={openFilterModal}
                className="lm-icon-btn"
                title={t('Head-to-head & filters')}
                aria-label={t('Head-to-head & filters')}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lm-archive-filters-bar lm-profile-games-filters">
            <div className="lm-studio-search-wrap lm-archive-search">
              <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                placeholder={t('Opponent, opening, ECO...')}
                className="lm-studio-search-input"
                aria-label={t('Filter games')}
              />
            </div>

            <button
              type="button"
              onClick={openFilterModal}
              className={`lm-filter-chip-btn lm-mobile-only ${hasActiveFilter ? 'active' : ''}`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t('Filters')}</span>
            </button>

            <div className="lm-archive-filter-controls lm-desktop-only">
              <div className="lm-seg lm-archive-seg">
                {(['all', 'w', 'b'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, side }))}
                    className={filters.side === side ? 'active' : ''}
                  >
                    {side === 'all' ? t('All') : side === 'w' ? t('White') : t('Black')}
                  </button>
                ))}
              </div>

              <SelectPicker
                value={filters.timeClass}
                options={[
                  { value: 'all', label: t('All controls') },
                  ...TIME_CLASSES.map((tc) => ({
                    value: tc,
                    label: timeClassLabel(tc),
                  })),
                ]}
                onChange={(v) =>
                  setFilters((prev) => ({
                    ...prev,
                    timeClass: v as ProfileFilterState['timeClass'],
                  }))
                }
                ariaLabel={t('Time control filter')}
                className="!mt-0 !h-8 !w-auto"
              />

              <SelectPicker
                value={filters.outcome}
                options={[
                  { value: 'all', label: t('All results') },
                  { value: 'win', label: t('Wins') },
                  { value: 'draw', label: t('Draws') },
                  { value: 'loss', label: t('Losses') },
                ]}
                onChange={(v) =>
                  setFilters((prev) => ({
                    ...prev,
                    outcome: v as ProfileFilterState['outcome'],
                  }))
                }
                ariaLabel={t('Result filter')}
                className="!mt-0 !h-8 !w-auto"
              />

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setFilters(DEFAULT_FILTERS);
                    if (activeOpponent) clearOpponentFilter();
                  }}
                  className="lm-icon-btn"
                  title={t('Reset filters')}
                  aria-label={t('Reset filters')}
                >
                  <FilterX className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {someSelected && (
            <div className="lm-player-selection-bar">
              <span className="text-xs font-semibold">
                {t('{count} selected', { count: selectedGames.length })}
              </span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={toggleSelectAll} className="lm-btn lm-btn-sm">
                  {allSelected ? t('Select none') : t('Select all')}
                </button>
                <button
                  type="button"
                  onClick={() => void copyAllPgn()}
                  className="lm-btn lm-btn-sm lm-btn-primary"
                  aria-live="polite"
                >
                  {copiedAllPgn ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedAllPgn
                      ? t('Copied')
                      : t('Copy PGN ({count})', { count: selectedGames.length })}
                  </span>
                </button>
                <button type="button" onClick={downloadAllPgn} className="lm-btn lm-btn-sm">
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('Download ({count})', { count: selectedGames.length })}</span>
                </button>
              </div>
            </div>
          )}

          {loadingList ? (
            <SkeletonList rows={6} />
          ) : activeError && sourceGames.length === 0 ? (
            <div className="lm-empty flex-col gap-3 py-8">
              <span>{activeError}</span>
              <button
                type="button"
                onClick={() =>
                  activeOpponent
                    ? void runVsOpponentSearch(activeOpponent, false)
                    : void fetchInitialGames()
                }
                className="lm-btn lm-btn-sm lm-btn-primary"
              >
                {t('Retry')}
              </button>
            </div>
          ) : sourceGames.length === 0 ? (
            <div className="lm-empty py-8">
              {activeOpponent
                ? t('No games found against @{user}.', { user: activeOpponent })
                : t('No public games found yet.')}
            </div>
          ) : filteredGames.length === 0 ? (
            <div className="lm-empty py-8">{t('No games match your filters.')}</div>
          ) : (
            <>
              <div className="lm-archive-count-bar">
                <span>
                  {t('Showing {shown} of {total} games', {
                    shown: filteredGames.length.toLocaleString(),
                    total: (hasActiveFilter ? sourceGames.length : totalOnPlatform).toLocaleString(),
                  })}
                </span>
              </div>

              <ul className="lm-gcard-list">
                {filteredGames.map((game) => {
                  const isSelected = selectedUids.has(game.uid);
                  const moveCount = Math.ceil(game.plyCount / 2);

                  return (
                    <GameListCard
                      key={game.uid}
                      game={{
                        uid: game.uid,
                        pgnOrMoves: game.pgn,
                        white: game.white,
                        black: game.black,
                        whiteElo: game.whiteElo,
                        blackElo: game.blackElo,
                        result: game.result,
                        playerSide: game.playerSide,
                        outcome: game.playerOutcome,
                        opening: game.opening,
                        eco: game.eco,
                        metaText: [
                          game.timeControl || timeClassLabel(game.timeClass),
                          t('{count} moves', { count: moveCount }),
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        dateText: formatGameDate(game.playedAt, lang),
                        platform: game.platform,
                        accuracy: game.platformAccuracy,
                        finalFen: game.finalFen,
                      }}
                      boardTheme={boardTheme}
                      pieceSetId={pieceSetId}
                      selectable
                      selected={isSelected}
                      onToggleSelect={() => toggleSelect(game.uid)}
                      onClick={() => onSelectGame(game, filteredGames)}
                    />
                  );
                })}
              </ul>
            </>
          )}

          {activeOpponent && vsHasMore && (
            <div className="lm-profile-games-footer">
              <button
                type="button"
                onClick={() => void runVsOpponentSearch(activeOpponent, true)}
                disabled={isLoadingVs}
                className="lm-btn lm-btn-sm"
              >
                {isLoadingVs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {platform === 'chesscom' ? t('Search older games') : t('Load more games')}
                </span>
              </button>
            </div>
          )}

          {!activeOpponent && hasMoreGames && sourceGames.length > 0 && (
            <div className="lm-profile-games-footer">
              <button
                type="button"
                onClick={() => void handleLoadMoreGames()}
                disabled={isLoadingMore}
                className="lm-btn lm-btn-sm"
              >
                {isLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t('Load more games')}</span>
              </button>
            </div>
          )}

        </section>
        )}
      </div>

      <Modal
        open={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        label={t('Head-to-head & filters')}
        variant="sheet"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('Head-to-head & filters')}</h2>
          <button
            type="button"
            onClick={() => setIsFilterModalOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleApplyModal} className="lm-dialog-body lm-profile-connect">
          <label className="lm-profile-connect-field">
            <span className="lm-field-label">{t('Opponent username')}</span>
            <input
              type="text"
              value={modalOpponentInput}
              onChange={(e) => setModalOpponentInput(e.target.value)}
              placeholder={t('e.g. Hikaru (optional)')}
              className="lm-input"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            <span className="lm-profile-connect-hint">
              {t('Leave empty to filter all games')}
            </span>
          </label>

          <div className="lm-profile-connect-field">
            <span className="lm-field-label">{t('Playing as')}</span>
            <div className="lm-seg lm-profile-connect-tabs">
              {(['all', 'w', 'b'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setModalSide(side)}
                  className={modalSide === side ? 'active' : ''}
                >
                  {side === 'all' ? t('All') : side === 'w' ? t('White') : t('Black')}
                </button>
              ))}
            </div>
          </div>

          <div className="lm-profile-connect-field">
            <span className="lm-field-label">{t('Result')}</span>
            <SelectPicker
              value={modalOutcome}
              options={[
                { value: 'all', label: t('All results') },
                { value: 'win', label: t('Wins') },
                { value: 'draw', label: t('Draws') },
                { value: 'loss', label: t('Losses') },
              ]}
              onChange={(v) => setModalOutcome(v as 'all' | PlayerOutcome)}
              ariaLabel={t('Result')}
              className="!mt-0"
            />
          </div>

          <div className="lm-profile-connect-field">
            <span className="lm-field-label">{t('Time control')}</span>
            <SelectPicker
              value={modalTimeClass}
              options={[
                { value: 'all', label: t('All controls') },
                ...TIME_CLASSES.map((tc) => ({
                  value: tc,
                  label: timeClassLabel(tc),
                })),
              ]}
              onChange={(v) => setModalTimeClass(v as 'all' | TimeClass)}
              ariaLabel={t('Time control')}
              className="!mt-0"
            />
          </div>

          <div className="lm-profile-connect-actions">
            <button
              type="button"
              onClick={() => {
                setModalOpponentInput('');
                setModalSide('all');
                setModalOutcome('all');
                setModalTimeClass('all');
              }}
              className="lm-btn"
            >
              {t('Reset')}
            </button>
            <button type="submit" className="lm-btn lm-btn-primary">
              <Search className="h-3.5 w-3.5" />
              <span>{t('Apply')}</span>
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
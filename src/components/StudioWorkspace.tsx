import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  GraduationCap,
  KeyRound,
  Layers,
  Lightbulb,
  Link2,
  ListTree,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { useStudioProgress } from '../hooks/useStudioProgress';
import type { useStockfish } from '../hooks/useStockfish';
import { STUDIO_CATEGORIES } from '../studio/catalog';
import {
  BOARD_THEMES,
  type BoardShape,
  type EvalInfo,
  type HintState,
  type MoveClassification,
} from '../types/chess';
import type {
  CuratedStudyMeta,
  ParsedStudio,
  StudioCategoryId,
  StudioChapter,
  StudioDefaultMode,
  StudyNode,
} from '../types/studio';
import {
  fetchLichessStudiesByUser,
  fetchLichessStudyPgn,
  getLichessStudyUrl,
  parseLichessStudyInput,
  type LichessStudySummary,
} from '../utils/lichessApi';
import {
  adminBatchImportStudies,
  fetchStudiesCatalog,
  fetchStudyFromServer,
} from '../utils/studioApi';
import {
  clearCatalogCache,
  getAllCachedStudyMetas,
  getCachedCatalog,
  getCachedStudyPgn,
  hasCachedStudy,
  saveCachedStudyPgn,
} from '../utils/studioCache';
import {
  getAllOfflineStudies,
  getOfflineStudy,
  removeOfflineStudy,
  saveOfflineStudy,
  type OfflineStudyRecord,
} from '../utils/offlineStudies';
import { formatNagSymbol, hydrateStudioChapter, isMistakeNag, parseStudyPgn } from '../utils/studioPgn';
import { playChessMoveSound, playSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { MarkdownComment } from './MarkdownComment';
import { Modal } from './Modal';
import { StudyMoveTree } from './StudyMoveTree';

type Engine = ReturnType<typeof useStockfish>;

interface StudioWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  routeStudyId?: string | null;
  onStudyRouteChange?: (studyId: string | null) => void;
  onExitStudy?: () => void;
  onStudioActiveChange?: (active: boolean) => void;
}

interface AdhocSnap {
  fen: string;
  san: string;
  from: string;
  to: string;
}

interface InteractiveAltBranch {
  node: StudyNode;
  isMistake: boolean;
}

const parsedMemoryCache = new Map<string, ParsedStudio>();
const CLIENT_STALE_MS = 1000 * 60 * 60 * 6;

function getParentNodeId(nodeId: string): string | null {
  const lastDot = nodeId.lastIndexOf('.');
  if (lastDot < 0) return null;
  return nodeId.slice(0, lastDot);
}

type MobileMoveToken =
  | { kind: 'open'; key: string }
  | { kind: 'close'; key: string }
  | { kind: 'move'; key: string; node: StudyNode; showNum: boolean; isVar: boolean };

function flattenStudyMoveTokens(
  root: StudyNode,
  visibleNodeIds: Set<string> | null
): MobileMoveToken[] {
  const tokens: MobileMoveToken[] = [];

  const walk = (parent: StudyNode, forceNum: boolean, isVar: boolean) => {
    let cursor: StudyNode | undefined = parent;
    let needNum = forceNum;
    while (cursor && cursor.children.length > 0) {
      const main: StudyNode = cursor.children[0];
      if (visibleNodeIds && !visibleNodeIds.has(main.id)) break;
      const isWhite = main.ply % 2 === 1;
      tokens.push({
        kind: 'move',
        key: main.id,
        node: main,
        showNum: isWhite || needNum,
        isVar,
      });

      const alts = cursor.children
        .slice(1)
        .filter((v) => !visibleNodeIds || visibleNodeIds.has(v.id));

      for (const alt of alts) {
        tokens.push({ kind: 'open', key: `open-${alt.id}` });
        tokens.push({
          kind: 'move',
          key: alt.id,
          node: alt,
          showNum: true,
          isVar: true,
        });
        walk(alt, false, true);
        tokens.push({ kind: 'close', key: `close-${alt.id}` });
      }

      needNum = alts.length > 0;
      cursor = main;
    }
  };

  walk(root, true, false);
  return tokens;
}

function filterLocalStudies(
  items: CuratedStudyMeta[],
  category: StudioCategoryId | 'all',
  q: string,
  sort: 'popular' | 'recent' | 'title'
): CuratedStudyMeta[] {
  const query = q.trim().toLowerCase();
  const filtered = items.filter((s) => {
    if (category !== 'all' && s.category !== category) return false;
    if (!query) return true;
    return (
      s.title.toLowerCase().includes(query) ||
      s.author.toLowerCase().includes(query) ||
      s.description.toLowerCase().includes(query) ||
      s.tags.some((t) => t.toLowerCase().includes(query))
    );
  });

  const copy = [...filtered];
  if (sort === 'title') {
    copy.sort((a, b) => a.title.localeCompare(b.title));
  } else if (sort === 'popular') {
    copy.sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  }
  return copy;
}

export function StudioWorkspace({
  settings,
  engine,
  isEngineReady,
  routeStudyId = null,
  onStudyRouteChange,
  onExitStudy,
  onStudioActiveChange,
}: StudioWorkspaceProps) {
  const { evalInfo, evaluatePosition } = engine;
  const { isChapterCompleted, markChapterCompleted, recordRecentStudy, recentStudies } =
    useStudioProgress();

  const initialCatalog = useMemo(
    () =>
      getCachedCatalog({
        category: 'all',
        q: '',
        sort: 'popular',
        page: 1,
      }),
    []
  );

  const [catalogItems, setCatalogItems] = useState<CuratedStudyMeta[]>(
    () => initialCatalog?.items ?? []
  );
  const [catalogTotal, setCatalogTotal] = useState<number>(
    () => initialCatalog?.total ?? 0
  );
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogTotalPages, setCatalogTotalPages] = useState(
    () => initialCatalog?.totalPages ?? 1
  );
  const [isCatalogLoading, setIsCatalogLoading] = useState(() => !initialCatalog);
  const [isBackendOffline, setIsBackendOffline] = useState(false);
  const catalogReqIdRef = useRef(0);

  const [categoryFilter, setCategoryFilter] = useState<StudioCategoryId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortBy, setSortBy] = useState<'popular' | 'recent' | 'title'>('popular');

  const [urlInput, setUrlInput] = useState('');
  const [userInput, setUserInput] = useState('');
  const [userStudies, setUserStudies] = useState<LichessStudySummary[]>([]);
  const [userSearchLabel, setUserSearchLabel] = useState<string | null>(null);
  const [isSearchingUser, setIsSearchingUser] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [adminKey, setAdminKey] = useState(
    () => (typeof window !== 'undefined' ? window.sessionStorage.getItem('evalmate-admin-key') ?? '' : '')
  );
  const [adminUrlsText, setAdminUrlsText] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminCategory, setAdminCategory] = useState<StudioCategoryId | 'auto'>('auto');
  const [adminLevel, setAdminLevel] = useState('Club');
  const [adminDefaultMode, setAdminDefaultMode] = useState<StudioDefaultMode | 'auto'>('auto');
  const [adminSkipExisting, setAdminSkipExisting] = useState(true);
  const [isImportingAdmin, setIsImportingAdmin] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [studio, setStudio] = useState<ParsedStudio | null>(null);
  const [loadingStudyId, setLoadingStudyId] = useState<string | null>(null);
  const [offlineRecords, setOfflineRecords] = useState<OfflineStudyRecord[]>([]);
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [downloadingStudyId, setDownloadingStudyId] = useState<string | null>(null);
  const offlineMap = useMemo(
    () => new Map(offlineRecords.map((r) => [r.id, r])),
    [offlineRecords]
  );

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [activeNodeId, setActiveNodeId] = useState('0');
  const [mode, setMode] = useState<StudioDefaultMode>('study');
  const [preferredMode, setPreferredMode] = useState<StudioDefaultMode>('study');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [showEval, setShowEval] = useState(false);
  const [isChaptersModalOpen, setIsChaptersModalOpen] = useState(false);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [isMovesModalOpen, setIsMovesModalOpen] = useState(false);

  const [adhocBaseId, setAdhocBaseId] = useState<string | null>(null);
  const [adhocSnaps, setAdhocSnaps] = useState<AdhocSnap[]>([]);
  const [adhocIndex, setAdhocIndex] = useState(-1);

  const [interactiveColor, setInteractiveColor] = useState<'w' | 'b'>('w');
  const [interactiveCompleted, setInteractiveCompleted] = useState(false);
  const [interactiveFeedback, setInteractiveFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [interactiveErrorText, setInteractiveErrorText] = useState<string | null>(null);
  const [awaitingNextReply, setAwaitingNextReply] = useState(false);
  const [wrongPreviewSnap, setWrongPreviewSnap] = useState<AdhocSnap | null>(null);
  const [altBranchPrompt, setAltBranchPrompt] = useState<InteractiveAltBranch | null>(null);
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set(['0']));
  const [isAutoReplying, setIsAutoReplying] = useState(false);

  const sessionRef = useRef(0);
  const loadSessionRef = useRef(0);
  const loadingStudyIdRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);
  const mobileMovesScrollRef = useRef<HTMLDivElement | null>(null);
  const activeMobileMoveRef = useRef<HTMLButtonElement | null>(null);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    onStudioActiveChange?.(studio !== null);
    return () => onStudioActiveChange?.(false);
  }, [onStudioActiveChange, studio]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    let active = true;
    void getAllOfflineStudies().then((list) => {
      if (active) setOfflineRecords(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const syncOfflineCatalogView = useCallback(
    (records: OfflineStudyRecord[]) => {
      const mergedMap = new Map<string, CuratedStudyMeta>();
      for (const r of records) {
        mergedMap.set(r.id, r.meta);
      }
      if (!offlineOnly) {
        for (const cachedMeta of getAllCachedStudyMetas()) {
          if (!mergedMap.has(cachedMeta.id)) {
            mergedMap.set(cachedMeta.id, cachedMeta);
          }
        }
      }
      const source = Array.from(mergedMap.values());
      const next = filterLocalStudies(source, categoryFilter, debouncedQuery, sortBy);
      setCatalogItems(next);
      setCatalogTotal(next.length);
      setCatalogPage(1);
      setCatalogTotalPages(1);
    },
    [categoryFilter, debouncedQuery, offlineOnly, sortBy]
  );

  const loadCatalog = useCallback(
    async (pageToLoad: number, append: boolean) => {
      const reqId = ++catalogReqIdRef.current;

      if (offlineOnly) {
        setIsCatalogLoading(true);
        const saved = await getAllOfflineStudies();
        if (catalogReqIdRef.current !== reqId) return;
        setOfflineRecords(saved);
        syncOfflineCatalogView(saved);
        setIsCatalogLoading(false);
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsBackendOffline(true);
        const saved = await getAllOfflineStudies();
        if (catalogReqIdRef.current !== reqId) return;
        setOfflineRecords(saved);
        syncOfflineCatalogView(saved);
        setIsCatalogLoading(false);
        return;
      }

      const cached = !append
        ? getCachedCatalog({
            category: categoryFilter,
            q: debouncedQuery,
            sort: sortBy,
            page: pageToLoad,
          })
        : null;

      if (cached) {
        setCatalogItems(cached.items);
        setCatalogTotal(cached.total);
        setCatalogPage(cached.page);
        setCatalogTotalPages(cached.totalPages);
        setIsCatalogLoading(false);
      } else {
        if (!append && pageToLoad === 1) {
          setCatalogItems([]);
        }
        setIsCatalogLoading(true);
      }

      try {
        const res = await fetchStudiesCatalog({
          category: categoryFilter,
          q: debouncedQuery,
          sort: sortBy,
          page: pageToLoad,
          limit: 24,
        });
        if (catalogReqIdRef.current !== reqId) return;
        setIsBackendOffline(false);
        setCatalogTotal(res.total);
        setCatalogPage(res.page);
        setCatalogTotalPages(res.totalPages);
        setCatalogItems((prev) => (append ? [...prev, ...res.items] : res.items));
      } catch {
        if (catalogReqIdRef.current !== reqId) return;
        setIsBackendOffline(true);
        const saved = await getAllOfflineStudies();
        if (catalogReqIdRef.current !== reqId) return;
        setOfflineRecords(saved);
        syncOfflineCatalogView(saved);
      } finally {
        if (catalogReqIdRef.current === reqId) {
          setIsCatalogLoading(false);
        }
      }
    },
    [categoryFilter, debouncedQuery, offlineOnly, sortBy, syncOfflineCatalogView]
  );

  useEffect(() => {
    void loadCatalog(1, false);
  }, [loadCatalog]);

  useEffect(() => {
    const handleOnline = () => {
      setIsBackendOffline(false);
      void loadCatalog(1, false);
    };
    const handleOffline = () => {
      setIsBackendOffline(true);
      void getAllOfflineStudies().then((saved) => {
        setOfflineRecords(saved);
        syncOfflineCatalogView(saved);
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadCatalog, syncOfflineCatalogView]);

  const currentChapter: StudioChapter | null = studio?.chapters[chapterIndex] ?? null;

  const activeNode: StudyNode | null = useMemo(() => {
    if (!currentChapter) return null;
    return currentChapter.nodeMap[activeNodeId] ?? currentChapter.root;
  }, [activeNodeId, currentChapter]);

  const resetChapterState = useCallback(
    (
      chapter: StudioChapter,
      targetMode: StudioDefaultMode,
      nextStudio?: ParsedStudio,
      sideOverride?: 'w' | 'b'
    ) => {
      clearTimers();
      sessionRef.current += 1;
      const sessionId = sessionRef.current;

      hydrateStudioChapter(chapter);

      const resolvedMode: StudioDefaultMode = chapter.isTextOnly ? 'study' : targetMode;
      const playerSide: 'w' | 'b' =
        sideOverride ?? (chapter.orientation === 'black' ? 'b' : 'w');

      setMode(resolvedMode);
      setActiveNodeId('0');
      setBoardOrientation(
        sideOverride ? (sideOverride === 'w' ? 'white' : 'black') : chapter.orientation
      );
      setAdhocBaseId(null);
      setAdhocSnaps([]);
      setAdhocIndex(-1);

      setInteractiveColor(playerSide);
      setInteractiveCompleted(false);
      setInteractiveFeedback('none');
      setInteractiveErrorText(null);
      setAwaitingNextReply(false);
      setWrongPreviewSnap(null);
      setAltBranchPrompt(null);
      setHintState(null);
      setRevealedIds(new Set(['0']));
      setIsAutoReplying(false);

      if (resolvedMode === 'interactive' && !chapter.isTextOnly) {
        try {
          const startChess = new Chess(chapter.startFen);
          const firstChild = chapter.root.children[0];
          if (!firstChild) {
            setInteractiveCompleted(true);
          } else if (startChess.turn() !== playerSide) {
            setIsAutoReplying(true);
            scheduleTimer(() => {
              if (sessionRef.current !== sessionId) return;
              setActiveNodeId(firstChild.id);
              setRevealedIds(new Set(['0', firstChild.id]));
              setIsAutoReplying(false);
              try {
                const replyChess = new Chess(chapter.startFen);
                const replyMv = replyChess.move({
                  from: firstChild.from!,
                  to: firstChild.to!,
                  promotion:
                    firstChild.uci && firstChild.uci.length > 4
                      ? (firstChild.uci[4] as 'q' | 'r' | 'b' | 'n')
                      : undefined,
                });
                playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
              } catch {
                playSound('move', settings.soundEnabled);
              }
              if (firstChild.children.length === 0) {
                setInteractiveCompleted(true);
                if (nextStudio) {
                  markChapterCompleted(nextStudio.id, chapter.id);
                }
              }
            }, 340);
          }
        } catch {
          setIsAutoReplying(false);
        }
      }

      if (nextStudio && chapter.isTextOnly) {
        markChapterCompleted(nextStudio.id, chapter.id);
      }
    },
    [clearTimers, markChapterCompleted, scheduleTimer, settings.soundEnabled]
  );

  const openStudyById = useCallback(
    async (
      studyId: string,
      options?: {
        targetChapterId?: string;
        defaultMode?: StudioDefaultMode;
        forceRefresh?: boolean;
        meta?: CuratedStudyMeta;
      }
    ) => {
      const loadId = ++loadSessionRef.current;
      loadingStudyIdRef.current = studyId;
      clearTimers();
      setLobbyError(null);

      const metaFetchedAt = options?.meta?.sourceFetchedAt
        ? new Date(options.meta.sourceFetchedAt).getTime()
        : 0;

      const isCacheFresh = (fetchedAt: number, chaptersLen?: number) => {
        if (options?.forceRefresh) return false;
        if (metaFetchedAt > 0 && metaFetchedAt > fetchedAt) return false;
        if (
          options?.meta?.chaptersCount !== undefined &&
          chaptersLen !== undefined &&
          options.meta.chaptersCount !== chaptersLen
        ) {
          return false;
        }
        return Date.now() - fetchedAt < CLIENT_STALE_MS;
      };

      const mem = parsedMemoryCache.get(studyId);
      if (
        mem &&
        !options?.forceRefresh &&
        (offlineMap.has(studyId) || isCacheFresh(mem.fetchedAt, mem.chapters.length))
      ) {
        let startIdx = 0;
        if (options?.targetChapterId) {
          const idx = mem.chapters.findIndex((c) => c.id === options.targetChapterId);
          if (idx >= 0) startIdx = idx;
        }
        const initialCh = mem.chapters[startIdx];
        hydrateStudioChapter(initialCh);
        setLoadingStudyId(null);
        setIsRefreshing(false);
        setStudio(mem);
        if (routeStudyId !== mem.id) {
          onStudyRouteChange?.(mem.id);
        }
        setChapterIndex(startIdx);
        const studyPreferredMode: StudioDefaultMode =
          options?.defaultMode ?? options?.meta?.defaultMode ?? 'study';
        setPreferredMode(studyPreferredMode);
        recordRecentStudy({
          id: mem.id,
          title: mem.title,
          author: mem.author,
          chaptersCount: mem.chapters.length,
        });
        resetChapterState(
          initialCh,
          initialCh.defaultMode ?? studyPreferredMode,
          mem
        );
        return;
      }

      if (options?.forceRefresh) {
        setIsRefreshing(true);
      } else {
        setLoadingStudyId(studyId);
      }

      try {
        let rawPgn: string | null = null;
        let fetchedAt = Date.now();
        let metaOverride = options?.meta;
        let chapterModes: Record<string, StudioDefaultMode> | undefined =
          options?.meta?.chapterModes;
        let loadedFromOffline = false;

        if (!options?.forceRefresh) {
          const offlineEntry = await getOfflineStudy(studyId);
          if (offlineEntry) {
            rawPgn = offlineEntry.rawPgn;
            fetchedAt = offlineEntry.downloadedAt;
            metaOverride = metaOverride ?? offlineEntry.meta;
            chapterModes = chapterModes ?? offlineEntry.meta.chapterModes;
            loadedFromOffline = true;
          }
        }

        if (!rawPgn) {
          const cached = options?.forceRefresh ? null : getCachedStudyPgn(studyId);
          if (cached && isCacheFresh(cached.fetchedAt)) {
            rawPgn = cached.rawPgn;
            fetchedAt = cached.fetchedAt;
            chapterModes = chapterModes ?? cached.chapterModes;
          }
        }

        if (!rawPgn || (!loadedFromOffline && !chapterModes && !options?.forceRefresh)) {
          try {
            const fromServer = await fetchStudyFromServer(studyId, Boolean(options?.forceRefresh));
            if (fromServer) {
              rawPgn = fromServer.rawPgn;
              fetchedAt = new Date(fromServer.sourceFetchedAt).getTime() || Date.now();
              chapterModes = fromServer.chapterModes ?? chapterModes;
              metaOverride = metaOverride ?? {
                id: fromServer.id,
                title: fromServer.title,
                author: fromServer.author ?? 'Lichess Community',
                category: fromServer.category,
                level: fromServer.level,
                description: fromServer.description,
                tags: fromServer.tags,
                defaultMode: fromServer.defaultMode,
                chapterModes: fromServer.chapterModes,
                chaptersCount: fromServer.chaptersCount,
                views: fromServer.views,
                sourceFetchedAt: fromServer.sourceFetchedAt,
              };
              saveCachedStudyPgn(studyId, rawPgn, fetchedAt, chapterModes, metaOverride);
              setCatalogItems((prev) =>
                prev.map((item) =>
                  item.id === studyId
                    ? {
                        ...item,
                        defaultMode: fromServer.defaultMode,
                        chaptersCount: fromServer.chaptersCount,
                        tags: fromServer.tags,
                        description: fromServer.description,
                        sourceFetchedAt: fromServer.sourceFetchedAt,
                      }
                    : item
                )
              );
            }
          } catch {
            if (!rawPgn) {
              rawPgn = null;
            }
          }
        }

        if (!rawPgn) {
          try {
            rawPgn = await fetchLichessStudyPgn(studyId);
            fetchedAt = Date.now();
            saveCachedStudyPgn(studyId, rawPgn, fetchedAt, chapterModes, metaOverride);
          } catch (err) {
            const stale = getCachedStudyPgn(studyId, true);
            if (stale) {
              rawPgn = stale.rawPgn;
              fetchedAt = stale.fetchedAt;
              chapterModes = chapterModes ?? stale.chapterModes;
            } else {
              const offlineFallback = await getOfflineStudy(studyId);
              if (offlineFallback) {
                rawPgn = offlineFallback.rawPgn;
                fetchedAt = offlineFallback.downloadedAt;
                metaOverride = metaOverride ?? offlineFallback.meta;
                chapterModes = chapterModes ?? offlineFallback.meta.chapterModes;
                loadedFromOffline = true;
              } else {
                throw err;
              }
            }
          }
        }

        if (loadSessionRef.current !== loadId) return;

        const parsed = parseStudyPgn(
          studyId,
          rawPgn,
          fetchedAt,
          0,
          chapterModes,
          metaOverride?.defaultMode,
          metaOverride?.category
        );
        if (parsed.chapters.length === 0) {
          throw new Error('This study has no readable chapters.');
        }

        if (metaOverride?.title && parsed.title.startsWith('Lichess Study ')) {
          parsed.title = metaOverride.title;
        }
        if (metaOverride?.author && !parsed.author) {
          parsed.author = metaOverride.author;
        }

        parsedMemoryCache.set(studyId, parsed);

        if (options?.forceRefresh && !loadedFromOffline && offlineMap.has(studyId)) {
          const existingOffline = offlineMap.get(studyId)!;
          await saveOfflineStudy({
            id: studyId,
            meta: metaOverride ?? {
              ...existingOffline.meta,
              chapterModes: chapterModes ?? existingOffline.meta.chapterModes,
              chaptersCount: parsed.chapters.length,
            },
            rawPgn,
            downloadedAt: fetchedAt,
          });
          const refreshedList = await getAllOfflineStudies();
          if (loadSessionRef.current === loadId) {
            setOfflineRecords(refreshedList);
          }
        }

        let startChapterIdx = 0;
        if (options?.targetChapterId) {
          const foundIdx = parsed.chapters.findIndex((c) => c.id === options.targetChapterId);
          if (foundIdx >= 0) startChapterIdx = foundIdx;
        }

        const initialChapter = parsed.chapters[startChapterIdx];
        hydrateStudioChapter(initialChapter);
        const studyPreferredMode: StudioDefaultMode =
          options?.defaultMode ?? metaOverride?.defaultMode ?? 'study';
        setPreferredMode(studyPreferredMode);
        const initialMode = initialChapter.defaultMode ?? studyPreferredMode;

        setStudio(parsed);
        if (routeStudyId !== parsed.id) {
          onStudyRouteChange?.(parsed.id);
        }
        setChapterIndex(startChapterIdx);
        recordRecentStudy({
          id: parsed.id,
          title: parsed.title,
          author: parsed.author,
          chaptersCount: parsed.chapters.length,
        });
        resetChapterState(initialChapter, initialMode, parsed);
      } catch (err) {
        if (loadSessionRef.current !== loadId) return;
        const msg = err instanceof Error ? err.message : 'Failed to load study.';
        setLobbyError(msg);
      } finally {
        if (loadSessionRef.current === loadId) {
          setLoadingStudyId(null);
          setIsRefreshing(false);
          loadingStudyIdRef.current = null;
        }
      }
    },
    [clearTimers, offlineMap, recordRecentStudy, resetChapterState, onStudyRouteChange, routeStudyId]
  );

  const handleDownloadStudy = useCallback(
    async (meta: CuratedStudyMeta) => {
      if (downloadingStudyId !== null) return;
      setLobbyError(null);
      setDownloadingStudyId(meta.id);

      try {
        const mem = parsedMemoryCache.get(meta.id);
        let rawPgn: string | null = mem?.rawPgn ?? null;
        let chapterModes: Record<string, StudioDefaultMode> | undefined =
          mem?.chapterModes ?? meta.chapterModes;
        let resolvedMeta: CuratedStudyMeta = meta;

        if (!rawPgn) {
          const cached = getCachedStudyPgn(meta.id);
          if (cached && Date.now() - cached.fetchedAt < CLIENT_STALE_MS) {
            rawPgn = cached.rawPgn;
            chapterModes = chapterModes ?? cached.chapterModes;
          }
        }

        if (!rawPgn || !chapterModes) {
          try {
            const fromServer = await fetchStudyFromServer(meta.id, false);
            if (fromServer) {
              rawPgn = fromServer.rawPgn;
              chapterModes = fromServer.chapterModes ?? chapterModes;
              resolvedMeta = {
                id: fromServer.id,
                title: fromServer.title,
                author: fromServer.author ?? 'Lichess Community',
                category: fromServer.category,
                level: fromServer.level,
                description: fromServer.description,
                tags: fromServer.tags,
                defaultMode: fromServer.defaultMode,
                chapterModes: fromServer.chapterModes,
                chaptersCount: fromServer.chaptersCount,
                views: fromServer.views,
                sourceFetchedAt: fromServer.sourceFetchedAt,
              };
              saveCachedStudyPgn(
                meta.id,
                rawPgn,
                new Date(fromServer.sourceFetchedAt).getTime() || Date.now(),
                chapterModes,
                meta
              );
            }
          } catch {
            if (!rawPgn) {
              rawPgn = null;
            }
          }
        }

        if (!rawPgn) {
          rawPgn = await fetchLichessStudyPgn(meta.id);
          saveCachedStudyPgn(meta.id, rawPgn, Date.now(), chapterModes, meta);
        }

        const parsedCheck = parseStudyPgn(meta.id, rawPgn, Date.now(), 0, chapterModes);
        if (parsedCheck.chapters.length === 0) {
          throw new Error('This study has no readable chapters.');
        }

        resolvedMeta = {
          ...resolvedMeta,
          chapterModes: chapterModes ?? resolvedMeta.chapterModes,
          chaptersCount: resolvedMeta.chaptersCount || parsedCheck.chapters.length,
        };

        await saveOfflineStudy({
          id: meta.id,
          meta: resolvedMeta,
          rawPgn,
          downloadedAt: Date.now(),
        });

        const updated = await getAllOfflineStudies();
        setOfflineRecords(updated);
      } catch (err) {
        setLobbyError(err instanceof Error ? err.message : 'Failed to download study.');
      } finally {
        setDownloadingStudyId(null);
      }
    },
    [downloadingStudyId]
  );

  const handleRemoveOfflineStudy = useCallback(
    async (studyId: string) => {
      await removeOfflineStudy(studyId);
      const updated = await getAllOfflineStudies();
      setOfflineRecords(updated);
      if (offlineOnly || isBackendOffline) {
        syncOfflineCatalogView(updated);
      }
    },
    [isBackendOffline, offlineOnly, syncOfflineCatalogView]
  );

  const handleToggleCurrentStudyOffline = useCallback(async () => {
    if (!studio) return;
    if (offlineMap.has(studio.id)) {
      await handleRemoveOfflineStudy(studio.id);
      return;
    }

    setDownloadingStudyId(studio.id);
    try {
      const existingMeta = catalogItems.find((c) => c.id === studio.id);
      const meta: CuratedStudyMeta = existingMeta
        ? { ...existingMeta, chapterModes: studio.chapterModes ?? existingMeta.chapterModes }
        : {
            id: studio.id,
            title: studio.title,
            author: studio.author ?? 'Lichess Community',
            category: 'openings',
            level: 'Study',
            description: `${studio.chapters.length} ${studio.chapters.length === 1 ? 'chapter' : 'chapters'}`,
            tags: [`${studio.chapters.length} Chapters`],
            defaultMode: mode,
            chapterModes: studio.chapterModes,
            chaptersCount: studio.chapters.length,
          };
      await saveOfflineStudy({
        id: studio.id,
        meta,
        rawPgn: studio.rawPgn,
        downloadedAt: Date.now(),
      });
      const updated = await getAllOfflineStudies();
      setOfflineRecords(updated);
    } finally {
      setDownloadingStudyId(null);
    }
  }, [catalogItems, handleRemoveOfflineStudy, mode, offlineMap, studio]);

  const handleOpenFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLichessStudyInput(urlInput);
    if (!parsed) {
      setLobbyError(
        'Paste a valid Lichess study URL (e.g. https://lichess.org/study/iCORwmvf) or 8-character ID.'
      );
      return;
    }
    void openStudyById(parsed.studyId, { targetChapterId: parsed.chapterId });
  };

  const handleSearchUserStudies = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = userInput.trim().replace(/^@/, '');
    if (!clean) return;
    setLobbyError(null);
    setIsSearchingUser(true);
    try {
      const list = await fetchLichessStudiesByUser(clean);
      setUserStudies(list);
      setUserSearchLabel(clean);
      if (list.length === 0) {
        setLobbyError(`User "@${clean}" has no public studies.`);
      }
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Failed to search user studies.');
      setUserStudies([]);
      setUserSearchLabel(null);
    } finally {
      setIsSearchingUser(false);
    }
  };

  const handleAdminImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = adminKey.trim();
    if (!trimmedKey) {
      setAdminStatus({ ok: false, text: 'Enter ADMIN_KEY from server/.env.' });
      return;
    }

    const urls = adminUrlsText
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const username = adminUsername.trim().replace(/^@/, '');

    if (urls.length === 0 && !username) {
      setAdminStatus({ ok: false, text: 'Paste at least one Lichess URL/ID or a username.' });
      return;
    }

    window.sessionStorage.setItem('evalmate-admin-key', trimmedKey);
    setIsImportingAdmin(true);
    setAdminStatus(null);

    try {
      const res = await adminBatchImportStudies(trimmedKey, {
        urls: urls.length > 0 ? urls : undefined,
        username: username || undefined,
        category: adminCategory,
        level: adminLevel,
        defaultMode: adminDefaultMode,
        skipExisting: adminSkipExisting,
      });

      const summary = `Imported: ${res.importedCount}, Skipped: ${res.skippedCount}, Failed: ${res.failedCount}`;
      const firstError = res.failed[0] ? ` (${res.failed[0].input}: ${res.failed[0].error})` : '';
      setAdminStatus({ ok: res.failedCount === 0, text: `${summary}${firstError}` });
      if (res.importedCount > 0) {
        clearCatalogCache();
        setAdminUrlsText('');
        setAdminUsername('');
        void loadCatalog(1, false);
      }
    } catch (err) {
      setAdminStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Import failed.',
      });
    } finally {
      setIsImportingAdmin(false);
    }
  };

  const selectChapter = useCallback(
    (idx: number) => {
      if (!studio || idx < 0 || idx >= studio.chapters.length) return;
      const nextChapter = studio.chapters[idx];
      hydrateStudioChapter(nextChapter);
      setChapterIndex(idx);
      setIsChaptersModalOpen(false);
      setIsMovesModalOpen(false);
      const nextMode = nextChapter.defaultMode ?? preferredMode;
      resetChapterState(nextChapter, nextMode, studio);
    },
    [preferredMode, resetChapterState, studio]
  );

  const switchMode = useCallback(
    (nextMode: StudioDefaultMode) => {
      if (!currentChapter || !studio) return;
      if (nextMode === 'interactive' && currentChapter.isTextOnly) return;
      setPreferredMode(nextMode);
      resetChapterState(currentChapter, nextMode, studio);
    },
    [currentChapter, resetChapterState, studio]
  );

  const selectNode = useCallback((nodeId: string) => {
    setAdhocBaseId(null);
    setAdhocSnaps([]);
    setAdhocIndex(-1);
    setHintState(null);
    setAltBranchPrompt(null);
    setWrongPreviewSnap(null);
    setInteractiveFeedback('none');
    setInteractiveErrorText(null);
    setAwaitingNextReply(false);
    setActiveNodeId(nodeId);
  }, []);

  const stepBackward = useCallback(() => {
    if (!currentChapter || !activeNode) return;
    if (adhocIndex > 0) {
      setAdhocIndex(adhocIndex - 1);
      return;
    }
    if (adhocIndex === 0) {
      setAdhocBaseId(null);
      setAdhocSnaps([]);
      setAdhocIndex(-1);
      return;
    }

    const parentId = getParentNodeId(activeNode.id);
    if (parentId) {
      setHintState(null);
      setAltBranchPrompt(null);
      setInteractiveFeedback('none');
      setInteractiveErrorText(null);
      setAwaitingNextReply(false);
      setActiveNodeId(parentId);
    }
  }, [activeNode, adhocIndex, currentChapter]);

  const stepForward = useCallback(() => {
    if (!currentChapter || !activeNode) return;
    if (adhocBaseId !== null && adhocIndex < adhocSnaps.length - 1) {
      setAdhocIndex(adhocIndex + 1);
      return;
    }
    if (adhocBaseId !== null) return;

    const next = activeNode.children[0];
    if (!next) return;
    if (mode === 'interactive' && !interactiveCompleted && !revealedIds.has(next.id)) return;

    setHintState(null);
    setActiveNodeId(next.id);
  }, [
    activeNode,
    adhocBaseId,
    adhocIndex,
    adhocSnaps.length,
    currentChapter,
    interactiveCompleted,
    mode,
    revealedIds,
  ]);

  const handleAdvanceInteractiveReply = useCallback(() => {
    if (!studio || !currentChapter || !activeNode || !awaitingNextReply) return;
    const oppReply = activeNode.children[0];
    setAwaitingNextReply(false);
    setInteractiveFeedback('none');
    setInteractiveErrorText(null);
    setHintState(null);

    if (!oppReply) {
      setInteractiveCompleted(true);
      markChapterCompleted(studio.id, currentChapter.id);
      playSound('solved', settings.soundEnabled);
      return;
    }

    setActiveNodeId(oppReply.id);
    setRevealedIds((prev) => new Set(prev).add(oppReply.id));

    try {
      const replyChess = new Chess(activeNode.fen);
      const replyMv = replyChess.move({
        from: oppReply.from!,
        to: oppReply.to!,
        promotion:
          oppReply.uci && oppReply.uci.length > 4
            ? (oppReply.uci[4] as 'q' | 'r' | 'b' | 'n')
            : undefined,
      });
      playChessMoveSound(replyChess, replyMv, settings.soundEnabled, true);
    } catch {
      playSound('move', settings.soundEnabled);
    }

    if (oppReply.children.length === 0) {
      setInteractiveCompleted(true);
      markChapterCompleted(studio.id, currentChapter.id);
      const sessionId = sessionRef.current;
      scheduleTimer(() => {
        if (sessionRef.current === sessionId) {
          playSound('solved', settings.soundEnabled);
        }
      }, 220);
    }
  }, [
    activeNode,
    awaitingNextReply,
    currentChapter,
    markChapterCompleted,
    scheduleTimer,
    settings.soundEnabled,
    studio,
  ]);

  useEffect(() => {
    if (!studio || isChaptersModalOpen || isNoteModalOpen || isMovesModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (mode === 'interactive' && awaitingNextReply) {
        if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') {
          e.preventDefault();
          handleAdvanceInteractiveReply();
        }
        return;
      }

      if (mode === 'interactive' && !interactiveCompleted) return;

      if (currentChapter?.isTextOnly) {
        if (
          chapterIndex < studio.chapters.length - 1 &&
          (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')
        ) {
          e.preventDefault();
          selectChapter(chapterIndex + 1);
        } else if (chapterIndex > 0 && e.key === 'ArrowLeft') {
          e.preventDefault();
          selectChapter(chapterIndex - 1);
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || key === 'a' || e.code === 'KeyA') {
        e.preventDefault();
        stepBackward();
      } else if (e.key === 'ArrowRight' || key === 'd' || e.code === 'KeyD') {
        e.preventDefault();
        stepForward();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    awaitingNextReply,
    chapterIndex,
    handleAdvanceInteractiveReply,
    interactiveCompleted,
    isChaptersModalOpen,
    isMovesModalOpen,
    isNoteModalOpen,
    mode,
    selectChapter,
    stepBackward,
    stepForward,
    studio,
  ]);

  const displayedFen = useMemo(() => {
    if (wrongPreviewSnap) return wrongPreviewSnap.fen;
    if (altBranchPrompt) return altBranchPrompt.node.fen;
    if (adhocBaseId !== null && adhocIndex >= 0 && adhocSnaps[adhocIndex]) {
      return adhocSnaps[adhocIndex].fen;
    }
    return activeNode?.fen ?? new Chess().fen();
  }, [activeNode?.fen, adhocBaseId, adhocIndex, adhocSnaps, altBranchPrompt, wrongPreviewSnap]);

  const displayedChess = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  useEffect(() => {
    if (studio && showEval && isEngineReady) {
      evaluatePosition(displayedFen, true);
    }
  }, [displayedFen, evaluatePosition, isEngineReady, showEval, studio]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!showEval) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    if (adhocBaseId === null && !wrongPreviewSnap && !altBranchPrompt && activeNode?.evalInfo) {
      return activeNode.evalInfo;
    }
    return evalInfo;
  }, [
    activeNode?.evalInfo,
    adhocBaseId,
    altBranchPrompt,
    displayedChess,
    evalInfo,
    showEval,
    wrongPreviewSnap,
  ]);

  const handleStudyBoardMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!currentChapter || !activeNode) return false;

      const baseFen =
        adhocBaseId !== null && adhocIndex >= 0 && adhocSnaps[adhocIndex]
          ? adhocSnaps[adhocIndex].fen
          : activeNode.fen;

      const chess = new Chess(baseFen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const nextFen = chess.fen();
      playChessMoveSound(chess, mv, settings.soundEnabled, false);

      if (adhocBaseId === null) {
        const matched = activeNode.children.find((c) => c.uci === playedUci);
        if (matched) {
          setActiveNodeId(matched.id);
          return true;
        }
        setAdhocBaseId(activeNode.id);
        setAdhocSnaps([{ fen: nextFen, san: mv.san, from: mv.from, to: mv.to }]);
        setAdhocIndex(0);
        return true;
      }

      const existingNext = adhocSnaps[adhocIndex + 1];
      if (existingNext && existingNext.fen === nextFen) {
        setAdhocIndex(adhocIndex + 1);
        return true;
      }

      const kept = adhocSnaps.slice(0, adhocIndex + 1);
      const updated = [...kept, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setAdhocSnaps(updated);
      setAdhocIndex(updated.length - 1);
      return true;
    },
    [activeNode, adhocBaseId, adhocIndex, adhocSnaps, currentChapter, settings.soundEnabled]
  );

  const handleInteractiveBoardMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!studio || !currentChapter || !activeNode) return false;
      if (
        isAutoReplying ||
        interactiveCompleted ||
        awaitingNextReply ||
        wrongPreviewSnap ||
        altBranchPrompt
      ) {
        return false;
      }
      if (activeNode.children.length === 0) return false;

      const chess = new Chess(activeNode.fen);
      if (chess.turn() !== interactiveColor) return false;

      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;

      const mainChild = activeNode.children[0];
      if (mainChild && mainChild.uci === playedUci) {
        setHintState(null);
        setInteractiveErrorText(null);
        setInteractiveFeedback('correct');
        setActiveNodeId(mainChild.id);
        setRevealedIds((prev) => new Set(prev).add(mainChild.id));
        playChessMoveSound(chess, mv, settings.soundEnabled, false);

        if (mainChild.children.length === 0) {
          setInteractiveCompleted(true);
          markChapterCompleted(studio.id, currentChapter.id);
          scheduleTimer(() => {
            if (sessionRef.current === sessionId) {
              playSound('solved', settings.soundEnabled);
            }
          }, 180);
          return true;
        }

        if (mainChild.comment.trim().length > 0) {
          setAwaitingNextReply(true);
          return true;
        }

        const oppReply = mainChild.children[0];
        setIsAutoReplying(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setActiveNodeId(oppReply.id);
          setRevealedIds((prev) => new Set(prev).add(oppReply.id));
          setIsAutoReplying(false);
          setInteractiveFeedback('none');
          try {
            const replyChess = new Chess(mainChild.fen);
            const replyMv = replyChess.move({
              from: oppReply.from!,
              to: oppReply.to!,
              promotion:
                oppReply.uci && oppReply.uci.length > 4
                  ? (oppReply.uci[4] as 'q' | 'r' | 'b' | 'n')
                  : undefined,
            });
            playChessMoveSound(replyChess, replyMv, settings.soundEnabled);
          } catch {
            playSound('move', settings.soundEnabled);
          }

          if (oppReply.children.length === 0) {
            setInteractiveCompleted(true);
            markChapterCompleted(studio.id, currentChapter.id);
            scheduleTimer(() => {
              if (sessionRef.current === sessionId) {
                playSound('solved', settings.soundEnabled);
              }
            }, 220);
          }
        }, 380);

        return true;
      }

      const altMatch = activeNode.children.slice(1).find((c) => c.uci === playedUci);
      if (altMatch) {
        const mistake = isMistakeNag(altMatch.nags);
        setHintState(null);
        setInteractiveErrorText(null);
        setInteractiveFeedback('wrong');
        setAltBranchPrompt({ node: altMatch, isMistake: mistake });
        if (mistake) {
          playSound('wrong', settings.soundEnabled);
        } else {
          playChessMoveSound(chess, mv, settings.soundEnabled, false);
        }
        return true;
      }

      setHintState(null);
      setInteractiveFeedback('wrong');
      setInteractiveErrorText('Not the right move - try again.');
      setWrongPreviewSnap({ fen: nextFen, san: mv.san, from: mv.from, to: mv.to });
      playSound('wrong', settings.soundEnabled);

      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        setWrongPreviewSnap(null);
        setInteractiveFeedback('none');
      }, 520);

      return true;
    },
    [
      activeNode,
      altBranchPrompt,
      awaitingNextReply,
      currentChapter,
      interactiveColor,
      interactiveCompleted,
      isAutoReplying,
      markChapterCompleted,
      scheduleTimer,
      settings.soundEnabled,
      studio,
      wrongPreviewSnap,
    ]
  );

  const handleDismissAltBranch = useCallback(() => {
    setAltBranchPrompt(null);
    setInteractiveFeedback('none');
    setInteractiveErrorText(null);
  }, []);

  const handleInteractiveHint = useCallback(() => {
    if (
      !activeNode ||
      mode !== 'interactive' ||
      interactiveCompleted ||
      awaitingNextReply ||
      altBranchPrompt
    ) {
      return;
    }
    const target = activeNode.children[0];
    if (!target || !target.from || !target.to) return;

    if (hintState && hintState.fen === activeNode.fen) {
      if (hintState.stage === 1) {
        setHintState({ ...hintState, stage: 2 });
      }
      return;
    }

    setHintState({
      fen: activeNode.fen,
      from: target.from,
      to: target.to,
      stage: 1,
    });
  }, [activeNode, altBranchPrompt, awaitingNextReply, hintState, interactiveCompleted, mode]);

  const handleViewSolutionStep = useCallback(() => {
    if (
      !activeNode ||
      mode !== 'interactive' ||
      interactiveCompleted ||
      awaitingNextReply ||
      isAutoReplying ||
      altBranchPrompt ||
      wrongPreviewSnap
    ) {
      return;
    }
    const target = activeNode.children[0];
    if (!target || !target.from || !target.to) return;

    const promo =
      target.uci && target.uci.length > 4
        ? (target.uci[4] as 'q' | 'r' | 'b' | 'n')
        : 'q';
    handleInteractiveBoardMove(target.from, target.to, promo);
  }, [
    activeNode,
    altBranchPrompt,
    awaitingNextReply,
    handleInteractiveBoardMove,
    interactiveCompleted,
    isAutoReplying,
    mode,
    wrongPreviewSnap,
  ]);

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const mobileMoveTokens = useMemo(() => {
    if (!currentChapter || currentChapter.isTextOnly) return [];
    if (mode === 'interactive' && !interactiveCompleted) return [];
    return flattenStudyMoveTokens(currentChapter.root, null);
  }, [currentChapter, interactiveCompleted, mode]);

  useEffect(() => {
    const container = mobileMovesScrollRef.current;
    const active = activeMobileMoveRef.current;
    if (!container || !active) return;

    const targetLeft =
      active.offsetLeft - container.clientWidth / 2 + active.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [activeNodeId, adhocBaseId, adhocIndex, chapterIndex, mode]);

  useEffect(() => {
    if (routeStudyId === null) {
      if (studio !== null) {
        clearTimers();
        sessionRef.current += 1;
        loadSessionRef.current += 1;
        setLoadingStudyId(null);
        setIsRefreshing(false);
        setIsMovesModalOpen(false);
        setIsChaptersModalOpen(false);
        setIsNoteModalOpen(false);
        setStudio(null);
      }
      return;
    }

    if (studio?.id !== routeStudyId && loadingStudyIdRef.current !== routeStudyId) {
      void openStudyById(routeStudyId);
    }
  }, [clearTimers, openStudyById, routeStudyId, studio]);

  if (!studio || !currentChapter || !activeNode) {
    return (
      <>
        <div className="lm-learn lm-studio-lobby">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>Studio Library</span>
              <div className="lm-panel-header-actions">
                <span className="lm-muted normal-case tracking-normal">
                  {isBackendOffline
                    ? offlineRecords.length > 0
                      ? `Offline (${offlineRecords.length})`
                      : 'Offline fallback'
                    : `${catalogTotal} courses`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAdminStatus(null);
                    setIsAdminOpen(true);
                  }}
                  className="lm-btn lm-btn-sm"
                  title="Import studies to MongoDB"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Import to DB</span>
                </button>
              </div>
            </div>

            <div className="lm-lobby-top">
              <div className="min-w-0 flex-1">
                <h1 className="lm-lobby-title">Chess Studies</h1>
                <p className="lm-lobby-sub">
                  Browse annotated games, opening repertoires, and interactive lines stored in your
                  database - or open any public Lichess study by link or username.
                </p>
              </div>
            </div>
          </section>

          <section className="lm-panel">
            <div className="lm-panel-header !px-2 lm-studio-catalog-head">
              <div className="lm-tabs lm-tabs--flat lm-studio-cat-tabs">
                {STUDIO_CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`lm-tab ${active ? 'active' : ''}`}
                    >
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="lm-studio-catalog-filters">
                <div className="lm-studio-search-wrap">
                  <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, author, tags..."
                    className="lm-studio-search-input"
                    aria-label="Search studies"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setOfflineOnly((prev) => !prev)}
                  className={`lm-btn lm-btn-sm ${offlineOnly ? 'lm-btn-primary' : ''}`}
                  title="Show only downloaded offline courses"
                  aria-pressed={offlineOnly}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Offline ({offlineRecords.length})</span>
                </button>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'popular' | 'recent' | 'title')}
                  className="lm-select !mt-0 !h-8 !w-auto"
                  aria-label="Sort studies"
                >
                  <option value="popular">Popular</option>
                  <option value="recent">Newest</option>
                  <option value="title">A–Z</option>
                </select>
              </div>
            </div>

            {isBackendOffline && !offlineOnly && (
              <div className="lm-puzzle-banner mx-4 mt-3 justify-between">
                <div className="flex items-center gap-2">
                  <WifiOff className="h-4 w-4 shrink-0 text-[var(--amber)]" />
                  <span>
                    No internet connection — showing only downloaded and cached courses.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadCatalog(1, false)}
                  className="lm-btn lm-btn-sm"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {isCatalogLoading && catalogItems.length === 0 ? (
              <div className="lm-empty gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading studies…</span>
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="lm-empty flex-col gap-2 py-8">
                <span>
                  {offlineOnly
                    ? 'No offline courses downloaded yet.'
                    : isBackendOffline
                      ? 'No internet connection. Download or open courses while online to study them offline.'
                      : 'No studies found.'}
                </span>
                {offlineOnly ? (
                  <button
                    type="button"
                    onClick={() => setOfflineOnly(false)}
                    className="lm-btn lm-btn-sm lm-btn-primary"
                  >
                    <span>Browse all courses</span>
                  </button>
                ) : (
                  !isBackendOffline && (
                    <button
                      type="button"
                      onClick={() => setIsAdminOpen(true)}
                      className="lm-btn lm-btn-sm lm-btn-primary"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Import first studies</span>
                    </button>
                  )
                )}
              </div>
            ) : (
              <ul className="lm-bot-list">
                {catalogItems.map((item) => {
                  const isLoading = loadingStudyId === item.id;
                  const isOffline = offlineMap.has(item.id);
                  const isCached = !isOffline && hasCachedStudy(item.id);
                  const isDownloading = downloadingStudyId === item.id;

                  return (
                    <li key={item.id} className="lm-bot-row">
                      <div className="lm-learn-icon lm-learn-icon--done">
                        {item.category === 'games' ? (
                          <Sparkles className="h-5 w-5" />
                        ) : (
                          <BookOpen className="h-5 w-5" />
                        )}
                      </div>

                      <div className="lm-bot-info">
                        <div className="lm-bot-name">
                          <span>{item.title}</span>
                          <span className="lm-rating">{item.level}</span>
                          {item.chaptersCount ? (
                            <span className="lm-rating">{item.chaptersCount} ch</span>
                          ) : null}
                          {isOffline ? (
                            <span className="lm-learn-done-pill">Offline</span>
                          ) : (
                            isCached && <span className="lm-learn-done-pill">Cached</span>
                          )}
                        </div>
                        <div className="lm-bot-desc">{item.description}</div>
                      </div>

                      <div className="lm-bot-meta">
                        <span className="lm-bot-style">
                          {item.defaultMode === 'interactive' ? 'Interactive' : 'Study'}
                        </span>
                        {isOffline ? (
                          <button
                            type="button"
                            onClick={() => void handleRemoveOfflineStudy(item.id)}
                            className="lm-icon-btn lm-icon-btn--active"
                            title="Remove offline copy"
                            aria-label="Remove offline copy"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={downloadingStudyId !== null}
                            onClick={() => void handleDownloadStudy(item)}
                            className="lm-icon-btn"
                            title="Download for offline"
                            aria-label="Download for offline"
                          >
                            {isDownloading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loadingStudyId !== null}
                          onClick={() => void openStudyById(item.id, { meta: item })}
                          className="lm-btn lm-btn-sm lm-btn-primary"
                        >
                          {isLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <BookOpen className="h-3.5 w-3.5" />
                          )}
                          <span>Open</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {catalogPage < catalogTotalPages && (
              <div className="flex justify-center border-t border-[var(--border)] p-3">
                <button
                  type="button"
                  disabled={isCatalogLoading}
                  onClick={() => void loadCatalog(catalogPage + 1, true)}
                  className="lm-btn lm-btn-sm"
                >
                  {isCatalogLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  <span>Load more ({catalogItems.length} / {catalogTotal})</span>
                </button>
              </div>
            )}
          </section>

          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>Open directly from Lichess</span>
              <span className="lm-muted normal-case tracking-normal">URL, Study ID or Username</span>
            </div>

            <div className="lm-panel-body lm-studio-import-grid">
              <form onSubmit={handleOpenFromUrl} className="lm-studio-form">
                <label className="lm-field-label" htmlFor="studio-url-input">
                  Study link or ID
                </label>
                <div className="lm-studio-input-row">
                  <input
                    id="studio-url-input"
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (lobbyError) setLobbyError(null);
                    }}
                    placeholder="https://lichess.org/study/iCORwmvf"
                    className="lm-input"
                  />
                  <button
                    type="submit"
                    disabled={!urlInput.trim() || loadingStudyId !== null}
                    className="lm-btn lm-btn-primary"
                  >
                    {loadingStudyId ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Link2 className="h-4 w-4" />
                    )}
                    <span>Open</span>
                  </button>
                </div>
              </form>

              <form onSubmit={(e) => void handleSearchUserStudies(e)} className="lm-studio-form">
                <label className="lm-field-label" htmlFor="studio-user-input">
                  Find by Lichess username
                </label>
                <div className="lm-studio-input-row">
                  <input
                    id="studio-user-input"
                    type="text"
                    value={userInput}
                    onChange={(e) => {
                      setUserInput(e.target.value);
                      if (lobbyError) setLobbyError(null);
                    }}
                    placeholder="Username (e.g. lichess)"
                    className="lm-input"
                  />
                  <button
                    type="submit"
                    disabled={!userInput.trim() || isSearchingUser}
                    className="lm-btn"
                  >
                    {isSearchingUser ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    <span>Find</span>
                  </button>
                </div>
              </form>

              {lobbyError && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error lm-studio-span-2" role="alert">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{lobbyError}</span>
                </div>
              )}
            </div>

            {userSearchLabel && userStudies.length > 0 && (
              <div className="lm-studio-user-results">
                <div className="lm-panel-header">
                  <span>Studies by @{userSearchLabel}</span>
                  <span className="lm-muted normal-case tracking-normal">
                    {userStudies.length} public
                  </span>
                </div>
                <ul className="lm-bot-list lm-studio-user-list">
                  {userStudies.slice(0, 20).map((item) => (
                    <li key={item.id} className="lm-bot-row">
                      <div className="lm-learn-icon">
                        <User className="h-4 w-4" />
                      </div>
                      <div className="lm-bot-info">
                        <div className="lm-bot-name">
                          <span>{item.name}</span>
                          <span className="lm-rating">{item.id}</span>
                        </div>
                      </div>
                      <div className="lm-bot-meta">
                        <button
                          type="button"
                          disabled={loadingStudyId === item.id}
                          onClick={() => void openStudyById(item.id)}
                          className="lm-btn lm-btn-sm lm-btn-primary"
                        >
                          {loadingStudyId === item.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <span>Open</span>
                          )}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {recentStudies.length > 0 && (
            <section className="lm-panel">
              <div className="lm-panel-header">
                <span>Recently opened</span>
                <span className="lm-muted normal-case tracking-normal">
                  {recentStudies.length} saved
                </span>
              </div>
              <ul className="lm-bot-list">
                {recentStudies.map((recent) => (
                  <li key={recent.id} className="lm-bot-row">
                    <div className="lm-learn-icon">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{recent.title}</span>
                        <span className="lm-rating">{recent.chaptersCount} ch</span>
                      </div>
                      <div className="lm-bot-desc">
                        {recent.author ? `By ${recent.author} · ` : ''}
                        Study ID: {recent.id}
                      </div>
                    </div>
                    <div className="lm-bot-meta">
                      <button
                        type="button"
                        disabled={loadingStudyId !== null}
                        onClick={() => void openStudyById(recent.id)}
                        className="lm-btn lm-btn-sm"
                      >
                        {loadingStudyId === recent.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>Continue</span>
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <Modal
          open={isAdminOpen}
          onClose={() => setIsAdminOpen(false)}
          label="Import studies to database"
          variant="wide"
        >
          <div className="lm-dialog-header">
            <h2 className="lm-dialog-title">Import Lichess Studies to MongoDB</h2>
            <button
              type="button"
              onClick={() => setIsAdminOpen(false)}
              className="lm-icon-btn"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={(e) => void handleAdminImportSubmit(e)}>
            <div className="lm-dialog-body lm-puzzle-filters">
              <div>
                <label className="lm-field-label" htmlFor="admin-key-input">
                  Admin Key (ADMIN_KEY in server/.env)
                </label>
                <div className="lm-studio-input-row mt-1.5">
                  <input
                    id="admin-key-input"
                    type="password"
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    placeholder="Enter admin key"
                    className="lm-input"
                  />
                </div>
              </div>

              <div>
                <label className="lm-field-label" htmlFor="admin-urls-textarea">
                  Lichess Study URLs or IDs (one per line)
                </label>
                <textarea
                  id="admin-urls-textarea"
                  value={adminUrlsText}
                  onChange={(e) => setAdminUrlsText(e.target.value)}
                  placeholder={'https://lichess.org/study/iCORwmvf\nhttps://lichess.org/study/8jeA0WqK\nhttps://lichess.org/study/Hzjha2b5'}
                  className="lm-import-textarea mt-1.5"
                  spellCheck={false}
                />
              </div>

              <div>
                <label className="lm-field-label" htmlFor="admin-user-import">
                  Or import all public studies of a Lichess author (optional)
                </label>
                <input
                  id="admin-user-import"
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="Lichess username"
                  className="lm-input mt-1.5 w-full"
                />
              </div>

              <div className="lm-studio-import-grid">
                <div>
                  <label className="lm-field-label" htmlFor="admin-cat">
                    Category
                  </label>
                  <select
                    id="admin-cat"
                    value={adminCategory}
                    onChange={(e) => setAdminCategory(e.target.value as StudioCategoryId | 'auto')}
                    className="lm-select"
                  >
                    <option value="auto">Auto (detect from PGN)</option>
                    <option value="openings">Openings</option>
                    <option value="games">Annotated Games</option>
                    <option value="endgames">Endgames</option>
                    <option value="tactics">Tactics</option>
                  </select>
                </div>

                <div>
                  <label className="lm-field-label" htmlFor="admin-mode">
                    Default mode
                  </label>
                  <select
                    id="admin-mode"
                    value={adminDefaultMode}
                    onChange={(e) => setAdminDefaultMode(e.target.value as StudioDefaultMode | 'auto')}
                    className="lm-select"
                  >
                    <option value="auto">Auto (detect from PGN)</option>
                    <option value="study">Study (read &amp; step)</option>
                    <option value="interactive">Interactive (guess moves)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="lm-field-label" htmlFor="admin-level">
                  Level badge
                </label>
                <input
                  id="admin-level"
                  type="text"
                  value={adminLevel}
                  onChange={(e) => setAdminLevel(e.target.value)}
                  placeholder="Beginner – Club / Master Games"
                  className="lm-input mt-1.5 w-full"
                />
              </div>

              <label className="lm-check-row !py-1">
                <input
                  type="checkbox"
                  checked={adminSkipExisting}
                  onChange={(e) => setAdminSkipExisting(e.target.checked)}
                />
                <span>
                  <strong>Skip studies already in DB</strong>
                  <small>Uncheck to force-refresh existing studies from Lichess.</small>
                </span>
              </label>

              {adminStatus && (
                <div
                  className={`lm-puzzle-banner ${
                    adminStatus.ok ? 'lm-puzzle-banner--success' : 'lm-puzzle-banner--error'
                  }`}
                >
                  <span>{adminStatus.text}</span>
                </div>
              )}
            </div>

            <div className="lm-dialog-footer">
              <button type="button" onClick={() => setIsAdminOpen(false)} className="lm-btn">
                Close
              </button>
              <button
                type="submit"
                disabled={isImportingAdmin}
                className="lm-btn lm-btn-primary"
              >
                {isImportingAdmin ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                <span>{isImportingAdmin ? 'Importing…' : 'Start Import'}</span>
              </button>
            </div>
          </form>
        </Modal>
      </>
    );
  }

  const activeAdhocSnap =
    adhocBaseId !== null && adhocIndex >= 0 ? adhocSnaps[adhocIndex] : null;
  const displayedNode = wrongPreviewSnap ? null : altBranchPrompt?.node ?? activeNode;

  const lastMove = wrongPreviewSnap
    ? { from: wrongPreviewSnap.from, to: wrongPreviewSnap.to }
    : activeAdhocSnap
      ? { from: activeAdhocSnap.from, to: activeAdhocSnap.to }
      : displayedNode && displayedNode.from && displayedNode.to
        ? { from: displayedNode.from, to: displayedNode.to }
        : null;

  const lastMoveClassification: MoveClassification | null =
    mode === 'interactive'
      ? interactiveFeedback === 'wrong'
        ? 'blunder'
        : awaitingNextReply || interactiveFeedback === 'correct' || interactiveCompleted
          ? 'best'
          : null
      : null;

  const nextMainChild =
    mode === 'interactive' && !awaitingNextReply && !interactiveCompleted && activeNode
      ? activeNode.children[0] ?? null
      : null;

  const activeShapes: BoardShape[] =
    adhocBaseId !== null || wrongPreviewSnap || !displayedNode
      ? []
      : altBranchPrompt
        ? altBranchPrompt.node.shapes
        : [
            ...displayedNode.shapes,
            ...(nextMainChild?.startingShapes ?? []),
          ];

  const wrongBannerText = wrongPreviewSnap
    ? (interactiveErrorText ?? 'Not the right move - try again.')
    : interactiveErrorText;

  const courseCommentText =
    adhocBaseId !== null
      ? ''
      : altBranchPrompt
        ? altBranchPrompt.node.comment ||
          (altBranchPrompt.isMistake
            ? `${altBranchPrompt.node.san} is marked as an inaccuracy/mistake in the study.`
            : `${altBranchPrompt.node.san} is not the main line - try another move.`)
        : mode === 'interactive'
          ? [activeNode?.comment, nextMainChild?.startingComment]
              .filter(Boolean)
              .join('\n\n')
          : [activeNode?.startingComment, activeNode?.comment]
              .filter(Boolean)
              .join('\n\n');

  const canStepBack =
    adhocBaseId !== null ? true : getParentNodeId(activeNode.id) !== null;
  const canStepForward =
    adhocBaseId !== null
      ? adhocIndex < adhocSnaps.length - 1
      : Boolean(
          activeNode.children[0] &&
            (mode === 'study' || interactiveCompleted || revealedIds.has(activeNode.children[0].id))
        );

  const boardDisabled =
    currentChapter.isTextOnly ||
    (mode === 'interactive' &&
      (isAutoReplying ||
        interactiveCompleted ||
        awaitingNextReply ||
        wrongPreviewSnap !== null ||
        altBranchPrompt !== null));

  const hasNextChapter = chapterIndex < studio.chapters.length - 1;
  const hasPrevChapter = chapterIndex > 0;

  const completedCount = studio.chapters.filter((ch) =>
    isChapterCompleted(studio.id, ch.id)
  ).length;

  const matchPlayersSubtitle =
    currentChapter.white && currentChapter.black
      ? `${currentChapter.white}${currentChapter.whiteElo ? ` (${currentChapter.whiteElo})` : ''} vs ${currentChapter.black}${currentChapter.blackElo ? ` (${currentChapter.blackElo})` : ''}${currentChapter.result && currentChapter.result !== '*' ? ` · ${currentChapter.result}` : ''}`
      : studio.author
        ? `By ${studio.author}`
        : `Chapter ${chapterIndex + 1} of ${studio.chapters.length}`;

  return (
    <>
      <div className={`lm-game lm-game--studio ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <div className="lm-player">
            <div className="lm-player-left">
              <div className="lm-player-avatar">
                {mode === 'interactive' ? (
                  <GraduationCap className="h-4 w-4 text-[var(--green)]" />
                ) : (
                  <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
                )}
              </div>
              <div className="lm-player-info">
                <div className="lm-player-name-row">
                  <span className="lm-player-name">{currentChapter.name}</span>
                  <span className="lm-rating">
                    {chapterIndex + 1}/{studio.chapters.length}
                  </span>
                </div>
                <div className="lm-player-sub">{matchPlayersSubtitle}</div>
              </div>
            </div>

            <div className="lm-player-right">
              {!currentChapter.isTextOnly && (
                <div className="lm-seg lm-studio-mode-seg">
                  <button
                    type="button"
                    onClick={() => switchMode('study')}
                    className={mode === 'study' ? 'active' : ''}
                  >
                    Study
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('interactive')}
                    className={mode === 'interactive' ? 'active' : ''}
                  >
                    Interactive
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  clearTimers();
                  sessionRef.current += 1;
                  loadSessionRef.current += 1;
                  setLoadingStudyId(null);
                  setIsRefreshing(false);
                  setStudio(null);
                  setIsMovesModalOpen(false);
                  if (onExitStudy) {
                    onExitStudy();
                  } else {
                    onStudyRouteChange?.(null);
                  }
                }}
                className="lm-btn lm-btn-sm"
                title="All studies"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="lm-desktop-only">Studies</span>
              </button>
            </div>
          </div>

          <div
            className={`lm-panel lm-learn-mobile-prompt lm-studio-mobile-comment ${
              interactiveFeedback === 'wrong' || wrongBannerText
                ? 'lm-learn-mobile-prompt--error'
                : interactiveCompleted || awaitingNextReply || interactiveFeedback === 'correct'
                  ? 'lm-learn-mobile-prompt--success'
                  : ''
            }`.trim()}
          >
            <div className="lm-learn-mobile-prompt-text">
              {wrongBannerText && !altBranchPrompt && (
                <div className="lm-studio-mobile-error">
                  <X className="h-3.5 w-3.5 shrink-0" />
                  <span>{wrongBannerText}</span>
                </div>
              )}

              {awaitingNextReply ? (
                courseCommentText ? (
                  <MarkdownComment text={courseCommentText} />
                ) : (
                  'Good move! Tap Next to continue.'
                )
              ) : courseCommentText ? (
                <MarkdownComment text={courseCommentText} />
              ) : mode === 'interactive' ? (
                interactiveCompleted ? (
                  'Chapter line completed!'
                ) : !wrongBannerText ? (
                  `Find the study move for ${interactiveColor === 'w' ? 'White' : 'Black'}`
                ) : null
              ) : (
                <span className="lm-muted">
                  {currentChapter.opening || 'Step through the moves or explore on the board.'}
                </span>
              )}
            </div>

            <div className="lm-learn-mobile-prompt-actions">
              {awaitingNextReply && (
                <button
                  type="button"
                  onClick={handleAdvanceInteractiveReply}
                  className="lm-mobile-live-btn"
                >
                  Next
                </button>
              )}
              {courseCommentText.length > 160 && (
                <button
                  type="button"
                  onClick={() => setIsNoteModalOpen(true)}
                  className="lm-mobile-live-btn"
                >
                  Read
                </button>
              )}
              {altBranchPrompt && (
                <button
                  type="button"
                  onClick={handleDismissAltBranch}
                  className="lm-mobile-live-btn"
                >
                  Try again
                </button>
              )}
              {adhocBaseId !== null && (
                <button
                  type="button"
                  onClick={() => selectNode(adhocBaseId)}
                  className="lm-mobile-live-btn"
                >
                  Mainline
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowEval((p) => !p)}
                className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
                title="Toggle Stockfish eval"
                aria-label="Toggle Stockfish eval"
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!currentChapter.isTextOnly &&
            (mode === 'study' || interactiveCompleted) &&
            (mobileMoveTokens.length > 0 || adhocSnaps.length > 0) && (
              <div className="lm-panel lm-learn-mobile-moves" aria-label="Study moves">
                <div ref={mobileMovesScrollRef} className="lm-mobile-moves-scroll">
                  {adhocBaseId === '0' && adhocSnaps.length > 0 && (
                    <>
                      <span className="lm-mobile-var-paren">(</span>
                      {adhocSnaps.map((snap, idx) => (
                        <button
                          key={`adhoc-${idx}`}
                          ref={adhocIndex === idx ? activeMobileMoveRef : null}
                          type="button"
                          onClick={() => setAdhocIndex(idx)}
                          className={`lm-var-move lm-var-move--branch ${adhocIndex === idx ? 'active' : ''}`}
                        >
                          {snap.san}
                        </button>
                      ))}
                      <span className="lm-mobile-var-paren">)</span>
                    </>
                  )}
                  {mobileMoveTokens.map((token) => {
                    if (token.kind === 'open') {
                      return (
                        <span key={token.key} className="lm-mobile-var-paren">
                          (
                        </span>
                      );
                    }
                    if (token.kind === 'close') {
                      return (
                        <span key={token.key} className="lm-mobile-var-paren">
                          )
                        </span>
                      );
                    }
                    const isActive = adhocBaseId === null && activeNode.id === token.node.id;
                    const moveNum = Math.ceil(token.node.ply / 2);
                    const isWhite = token.node.ply % 2 === 1;
                    const nag = token.node.nags.map(formatNagSymbol).find(Boolean) ?? null;

                    return (
                      <span key={token.key} className="lm-mobile-move-wrap">
                        <button
                          ref={isActive ? activeMobileMoveRef : null}
                          type="button"
                          onClick={() => selectNode(token.node.id)}
                          className={`lm-var-move ${token.isVar ? 'lm-var-move--branch' : ''} ${isActive ? 'active' : ''}`}
                        >
                          {token.showNum && (
                            <span className="lm-var-num">
                              {moveNum}
                              {isWhite ? '.' : '…'}
                            </span>
                          )}
                          <span>
                            {token.node.san}
                            {nag ? <span className="lm-studio-nag">{nag}</span> : null}
                          </span>
                          {token.node.comment && (
                            <span className="lm-studio-has-note" aria-hidden="true" />
                          )}
                        </button>
                        {adhocBaseId === token.node.id && adhocSnaps.length > 0 && (
                          <>
                            <span className="lm-mobile-var-paren">(</span>
                            {adhocSnaps.map((snap, idx) => (
                              <button
                                key={`adhoc-${idx}`}
                                ref={adhocIndex === idx ? activeMobileMoveRef : null}
                                type="button"
                                onClick={() => setAdhocIndex(idx)}
                                className={`lm-var-move lm-var-move--branch ${adhocIndex === idx ? 'active' : ''}`}
                              >
                                {snap.san}
                              </button>
                            ))}
                            <span className="lm-mobile-var-paren">)</span>
                          </>
                        )}
                      </span>
                    );
                  })}
                </div>
                <div className="lm-learn-mobile-nav">
                  <button
                    type="button"
                    onClick={stepBackward}
                    disabled={!canStepBack}
                    className="lm-icon-btn"
                    aria-label="Previous move"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stepForward}
                    disabled={!canStepForward}
                    className="lm-icon-btn"
                    aria-label="Next move"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsMovesModalOpen(true)}
                    className="lm-icon-btn"
                    title="Moves and variations"
                    aria-label="Moves and variations"
                  >
                    <ListTree className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

          <div className="lm-board-row">
            {showEval && settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={displayedFen}
                playerColor={mode === 'interactive' ? interactiveColor : 'w'}
                boardOrientation={boardOrientation}
                disabled={boardDisabled}
                lastMove={lastMove}
                lastMoveClassification={lastMoveClassification}
                hint={hintState}
                boardShapes={activeShapes}
                onMove={mode === 'interactive' ? handleInteractiveBoardMove : handleStudyBoardMove}
                boardTheme={boardTheme}
                premovesEnabled={false}
                analysisMode={mode === 'study'}
                showCoordinates={settings.showCoordinates}
                pieceAnimation={settings.pieceAnimation}
                highlightLastMove={settings.highlightLastMove}
                autoQueen={settings.autoQueen}
                soundEnabled={settings.soundEnabled}
              />
            </div>
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--studio">
              <button
                type="button"
                onClick={() => setIsChaptersModalOpen(true)}
                className="lm-btn lm-btn-sm"
                title="All chapters"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Chapters</span>
              </button>

              {mode === 'interactive' && !interactiveCompleted ? (
                <button
                  type="button"
                  onClick={handleInteractiveHint}
                  disabled={
                    awaitingNextReply ||
                    altBranchPrompt !== null ||
                    activeNode.children.length === 0
                  }
                  className="lm-btn lm-btn-sm"
                  title="Hint"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{hintState?.stage === 1 ? 'Arrow' : 'Hint'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stepBackward}
                  disabled={!canStepBack}
                  className="lm-btn lm-btn-sm"
                  title="Previous move"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Prev</span>
                </button>
              )}

              {mode === 'interactive' ? (
                awaitingNextReply ? (
                  <button
                    type="button"
                    onClick={handleAdvanceInteractiveReply}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>Next</span>
                  </button>
                ) : interactiveCompleted ? (
                  hasNextChapter ? (
                    <button
                      type="button"
                      onClick={() => selectChapter(chapterIndex + 1)}
                      className="lm-btn lm-btn-primary lm-btn-sm"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      <span>Next ch.</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio)}
                      className="lm-btn lm-btn-sm"
                      title="Restart chapter"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset</span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handleViewSolutionStep}
                    disabled={
                      isAutoReplying ||
                      altBranchPrompt !== null ||
                      wrongPreviewSnap !== null ||
                      activeNode.children.length === 0
                    }
                    className="lm-btn lm-btn-sm"
                    title="View solution move"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Solution</span>
                  </button>
                )
              ) : currentChapter.isTextOnly && hasNextChapter ? (
                <button
                  type="button"
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title="Next chapter"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stepForward}
                  disabled={!canStepForward}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title="Next move"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="lm-btn lm-btn-sm"
                title="Flip board"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>Flip</span>
              </button>
            </div>
          </div>
        </div>

        <aside className="lm-game-side">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span className="truncate">{studio.title}</span>
              <div className="lm-panel-header-actions">
                <span className="lm-rating normal-case tracking-normal">
                  {completedCount}/{studio.chapters.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void openStudyById(studio.id, {
                      targetChapterId: currentChapter.id,
                      defaultMode: mode,
                      forceRefresh: true,
                    })
                  }
                  disabled={isRefreshing}
                  className="lm-icon-btn"
                  title="Refresh from Lichess"
                  aria-label="Refresh from Lichess"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleCurrentStudyOffline()}
                  disabled={downloadingStudyId === studio.id}
                  className={`lm-icon-btn ${offlineMap.has(studio.id) ? 'lm-icon-btn--active' : ''}`}
                  title={
                    offlineMap.has(studio.id)
                      ? 'Saved offline (click to remove)'
                      : 'Save for offline'
                  }
                  aria-label={
                    offlineMap.has(studio.id) ? 'Remove offline copy' : 'Save for offline'
                  }
                >
                  {downloadingStudyId === studio.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : offlineMap.has(studio.id) ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={getLichessStudyUrl(studio.id, currentChapter.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="lm-icon-btn"
                  title="Open on Lichess"
                  aria-label="Open on Lichess"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="lm-panel-body lm-learn-card-body">
              <div className="lm-studio-chapter-bar">
                <button
                  type="button"
                  disabled={!hasPrevChapter}
                  onClick={() => selectChapter(chapterIndex - 1)}
                  className="lm-icon-btn"
                  title="Previous chapter"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <select
                  value={chapterIndex}
                  onChange={(e) => selectChapter(Number(e.target.value))}
                  className="lm-select !mt-0 !h-8 flex-1"
                  aria-label="Select chapter"
                >
                  {studio.chapters.map((ch, idx) => (
                    <option key={ch.id} value={idx}>
                      {idx + 1}. {ch.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={!hasNextChapter}
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-icon-btn"
                  title="Next chapter"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {mode === 'interactive' && !currentChapter.isTextOnly && (
                <div className="lm-studio-side-switch">
                  <span className="lm-field-label">Practice side</span>
                  <div className="lm-seg">
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio, 'w')}
                      className={interactiveColor === 'w' ? 'active' : ''}
                    >
                      White
                    </button>
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio, 'b')}
                      className={interactiveColor === 'b' ? 'active' : ''}
                    >
                      Black
                    </button>
                  </div>
                </div>
              )}

              {mode === 'interactive' && interactiveCompleted && (
                <div className="lm-learn-coach-actions">
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Trophy className="h-4 w-4 shrink-0" />
                    <span>Chapter completed!</span>
                  </div>
                  <div className="lm-win-row">
                    {hasNextChapter && (
                      <button
                        type="button"
                        onClick={() => selectChapter(chapterIndex + 1)}
                        className="lm-btn lm-btn-primary lm-btn-sm"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        <span>Next chapter</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => switchMode('study')}
                      className="lm-btn lm-btn-sm"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Analyze</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => resetChapterState(currentChapter, 'interactive', studio)}
                      className="lm-btn lm-btn-sm"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Play again</span>
                    </button>
                  </div>
                </div>
              )}

              {mode === 'interactive' && awaitingNextReply && (
                <div className="lm-learn-coach-actions">
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>Good move!</span>
                  </div>
                  {courseCommentText && (
                    <div className="lm-studio-comment-box">
                      <MarkdownComment text={courseCommentText} />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleAdvanceInteractiveReply}
                    className="lm-btn lm-btn-primary lm-btn-sm lm-btn-block"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>Next (Space)</span>
                  </button>
                </div>
              )}

              {mode === 'interactive' &&
                !awaitingNextReply &&
                !interactiveCompleted &&
                interactiveFeedback === 'correct' && (
                  <div className="lm-puzzle-banner lm-puzzle-banner--success">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>Good move!</span>
                  </div>
                )}

              {mode === 'interactive' && altBranchPrompt && (
                <div className="lm-learn-coach-actions">
                  <div
                    className={`lm-puzzle-banner ${
                      altBranchPrompt.isMistake ? 'lm-puzzle-banner--error' : ''
                    }`}
                  >
                    <span>{courseCommentText}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissAltBranch}
                    className="lm-btn lm-btn-primary lm-btn-sm lm-btn-block"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Try again</span>
                  </button>
                </div>
              )}

              {mode === 'interactive' && !altBranchPrompt && wrongBannerText && (
                <div className="lm-puzzle-banner lm-puzzle-banner--error">
                  <X className="h-4 w-4 shrink-0" />
                  <span>{wrongBannerText}</span>
                </div>
              )}

              {!altBranchPrompt &&
                !awaitingNextReply &&
                courseCommentText && (
                  <div className="lm-studio-comment-box">
                    <MarkdownComment text={courseCommentText} />
                  </div>
                )}

              {!altBranchPrompt &&
                !awaitingNextReply &&
                !wrongBannerText &&
                !courseCommentText && (
                  <div className="lm-muted text-xs">
                    {mode === 'interactive'
                      ? `Your turn (${interactiveColor === 'w' ? 'White' : 'Black'}). Find the move played in the study.`
                      : 'No annotation on this move. Use arrows or play freely on the board to analyze.'}
                  </div>
                )}

              {mode === 'interactive' &&
                !currentChapter.isTextOnly &&
                !interactiveCompleted &&
                !awaitingNextReply &&
                !altBranchPrompt && (
                  <div className="lm-win-row">
                    <button
                      type="button"
                      onClick={handleInteractiveHint}
                      disabled={activeNode.children.length === 0}
                      className="lm-btn lm-btn-sm"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>{hintState?.stage === 1 ? 'Show arrow' : 'Get a hint'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleViewSolutionStep}
                      disabled={
                        isAutoReplying ||
                        wrongPreviewSnap !== null ||
                        activeNode.children.length === 0
                      }
                      className="lm-btn lm-btn-sm"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>View solution</span>
                    </button>
                  </div>
                )}

              {adhocBaseId !== null && (
                <button
                  type="button"
                  onClick={() => selectNode(adhocBaseId)}
                  className="lm-btn lm-btn-sm lm-btn-block"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Return to study line</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowEval((p) => !p)}
                className={`lm-btn lm-btn-sm lm-btn-block ${showEval ? 'lm-btn-primary' : ''}`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>{showEval ? 'Stockfish eval: On' : 'Analyze with Stockfish'}</span>
              </button>

              {currentChapter.isTextOnly && hasNextChapter && (
                <button
                  type="button"
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-btn lm-btn-primary lm-btn-sm lm-btn-block"
                >
                  <span>Next chapter</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </section>

          {!currentChapter.isTextOnly && (mode === 'study' || interactiveCompleted) && (
            <section className="lm-panel lm-move-panel" aria-label="Study move tree">
              <div className="lm-panel-header">
                <span>Moves</span>
                <div className="lm-move-nav">
                  <button
                    type="button"
                    onClick={() => selectNode('0')}
                    disabled={activeNode.id === '0' && adhocBaseId === null}
                    className="lm-icon-btn"
                    title="Start position"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={stepBackward}
                    disabled={!canStepBack}
                    className="lm-icon-btn"
                    title="Previous move (←)"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stepForward}
                    disabled={!canStepForward}
                    className="lm-icon-btn"
                    title="Next move (→)"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <StudyMoveTree
                root={currentChapter.root}
                activeNodeId={activeNode.id}
                onSelectNode={selectNode}
                visibleNodeIds={mode === 'interactive' && !interactiveCompleted ? revealedIds : null}
              />
            </section>
          )}
        </aside>
      </div>

      <Modal
        open={isChaptersModalOpen}
        onClose={() => setIsChaptersModalOpen(false)}
        label="Studio chapters"
        variant="wide"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">
            {studio.title} · {studio.chapters.length} chapters
          </h2>
          <button
            type="button"
            onClick={() => setIsChaptersModalOpen(false)}
            className="lm-icon-btn"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body !p-0">
          <ul className="lm-bot-list">
            {studio.chapters.map((ch, idx) => {
              const active = idx === chapterIndex;
              const done = isChapterCompleted(studio.id, ch.id);
              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => selectChapter(idx)}
                    className={`lm-bot-row lm-learn-cat-row ${active ? 'lm-studio-ch-active' : ''}`}
                  >
                    <div className={`lm-learn-icon ${done ? 'lm-learn-icon--done' : ''}`}>
                      {done ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <span className="lm-learn-level-num">{idx + 1}</span>
                      )}
                    </div>
                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{ch.name}</span>
                        {ch.isTextOnly && <span className="lm-rating">Intro</span>}
                        {ch.result && ch.result !== '*' && (
                          <span className="lm-rating">{ch.result}</span>
                        )}
                      </div>
                      <div className="lm-bot-desc">
                        {ch.white && ch.black
                          ? `${ch.white} vs ${ch.black}`
                          : ch.opening || `${ch.orientation} side`}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>

      <Modal
        open={isNoteModalOpen}
        onClose={() => setIsNoteModalOpen(false)}
        label="Chapter annotation"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{currentChapter.name}</h2>
          <button
            type="button"
            onClick={() => setIsNoteModalOpen(false)}
            className="lm-icon-btn"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="lm-dialog-body">
          <MarkdownComment text={courseCommentText} />
        </div>
      </Modal>

      <Modal
        open={isMovesModalOpen}
        onClose={() => setIsMovesModalOpen(false)}
        label="Moves and variations"
        variant="wide"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{currentChapter.name}</h2>
          <button
            type="button"
            onClick={() => setIsMovesModalOpen(false)}
            className="lm-icon-btn"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="lm-dialog-body lm-studio-tree-modal !p-0">
          <StudyMoveTree
            root={currentChapter.root}
            activeNodeId={activeNode.id}
            onSelectNode={(nodeId) => {
              selectNode(nodeId);
              setIsMovesModalOpen(false);
            }}
            visibleNodeIds={mode === 'interactive' && !interactiveCompleted ? revealedIds : null}
          />
        </div>
      </Modal>
    </>
  );
}
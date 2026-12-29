import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/locales';
import { CURATED_STUDIES } from '../studio/catalog';
import type { CuratedStudyMeta, StudioCategoryId, StudioDefaultMode } from '../types/studio';
import { fetchLichessStudiesByUser, fetchLichessStudyPgn, type LichessStudySummary } from '../utils/lichessApi';
import { adminBatchImportStudies, fetchStudiesCatalog, fetchStudyFromServer } from '../utils/studioApi';
import {
  clearCatalogCache,
  getAllCachedStudyMetas,
  getCachedCatalog,
  getCachedStudyPgn,
  saveCachedStudyPgn,
} from '../utils/studioCache';
import {
  getAllOfflineStudies,
  removeOfflineStudy,
  saveOfflineStudy,
  type OfflineStudyRecord,
} from '../utils/offlineStudies';
import { parseStudyPgn } from '../utils/studioPgn';
import { CLIENT_STALE_MS, filterLocalStudies } from '../utils/studioHelpers';

export function useStudioCatalog(
  getMemoryRawPgn: (studyId: string) => { rawPgn: string; chapterModes?: Record<string, StudioDefaultMode> } | null
) {
  const { t } = useI18n();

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
  const [catalogError, setCatalogError] = useState<'network' | 'server' | null>(null);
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

  const [isAdminOpen, setIsAdminOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const clean = window.location.hash.replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '');
    return clean === 'admin';
  });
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

  const [offlineRecords, setOfflineRecords] = useState<OfflineStudyRecord[]>([]);
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [downloadingStudyId, setDownloadingStudyId] = useState<string | null>(null);
  const offlineMap = useMemo(
    () => new Map(offlineRecords.map((r) => [r.id, r])),
    [offlineRecords]
  );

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
        for (const curated of CURATED_STUDIES) {
          if (!mergedMap.has(curated.id)) {
            mergedMap.set(curated.id, curated);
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
        setCatalogError('network');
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
        setCatalogError(null);
        setCatalogTotal(res.total);
        setCatalogPage(res.page);
        setCatalogTotalPages(res.totalPages);
        setCatalogItems((prev) => (append ? [...prev, ...res.items] : res.items));
      } catch {
        if (catalogReqIdRef.current !== reqId) return;
        setIsBackendOffline(true);
        setCatalogError(
          typeof navigator !== 'undefined' && navigator.onLine ? 'server' : 'network'
        );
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
      setCatalogError(null);
      void loadCatalog(1, false);
    };
    const handleOffline = () => {
      setIsBackendOffline(true);
      setCatalogError('network');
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

  const updateCatalogItemMeta = useCallback((studyId: string, patch: Partial<CuratedStudyMeta>) => {
    setCatalogItems((prev) =>
      prev.map((item) => (item.id === studyId ? { ...item, ...patch } : item))
    );
  }, []);

  const knownCatalogIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    knownCatalogIdsRef.current = new Set(catalogItems.map((item) => item.id));
  }, [catalogItems]);

  const handleCatalogStudyAdded = useCallback((meta: CuratedStudyMeta) => {
    if (knownCatalogIdsRef.current.has(meta.id)) return;
    knownCatalogIdsRef.current.add(meta.id);
    setCatalogItems((prev) => {
      if (prev.some((item) => item.id === meta.id)) return prev;
      return [meta, ...prev];
    });
    setCatalogTotal((prev) => prev + 1);
  }, []);

  const handleDownloadStudy = useCallback(
    async (meta: CuratedStudyMeta) => {
      if (downloadingStudyId !== null) return;
      setLobbyError(null);
      setDownloadingStudyId(meta.id);

      try {
        const mem = getMemoryRawPgn(meta.id);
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
          throw new Error(t('This study has no readable chapters.'));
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
        setLobbyError(err instanceof Error ? err.message : t('Failed to download study.'));
      } finally {
        setDownloadingStudyId(null);
      }
    },
    [downloadingStudyId, getMemoryRawPgn, t]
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

  const handleSearchUserStudies = useCallback(
    async (e: React.FormEvent) => {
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
          setLobbyError(t('User "@{user}" has no public studies.', { user: clean }));
        }
      } catch (err) {
        setLobbyError(err instanceof Error ? err.message : t('Failed to search user studies.'));
        setUserStudies([]);
        setUserSearchLabel(null);
      } finally {
        setIsSearchingUser(false);
      }
    },
    [t, userInput]
  );

  const handleAdminImportSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmedKey = adminKey.trim();
      if (!trimmedKey) {
        setAdminStatus({ ok: false, text: t('Enter ADMIN_KEY from server/.env.') });
        return;
      }

      const urls = adminUrlsText
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const username = adminUsername.trim().replace(/^@/, '');

      if (urls.length === 0 && !username) {
        setAdminStatus({ ok: false, text: t('Paste at least one Lichess URL/ID or a username.') });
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

        const summary = t('Imported: {imported}, Skipped: {skipped}, Failed: {failed}', {
          imported: res.importedCount,
          skipped: res.skippedCount,
          failed: res.failedCount,
        });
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
          text: err instanceof Error ? err.message : t('Import failed.'),
        });
      } finally {
        setIsImportingAdmin(false);
      }
    },
    [
      adminCategory,
      adminDefaultMode,
      adminKey,
      adminLevel,
      adminSkipExisting,
      adminUrlsText,
      adminUsername,
      loadCatalog,
      t,
    ]
  );

  return {
    catalogItems,
    catalogTotal,
    catalogPage,
    catalogTotalPages,
    isCatalogLoading,
    isBackendOffline,
    catalogError,
    categoryFilter,
    setCategoryFilter,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    urlInput,
    setUrlInput,
    userInput,
    setUserInput,
    userStudies,
    userSearchLabel,
    isSearchingUser,
    lobbyError,
    setLobbyError,
    isAdminOpen,
    setIsAdminOpen,
    adminKey,
    setAdminKey,
    adminUrlsText,
    setAdminUrlsText,
    adminUsername,
    setAdminUsername,
    adminCategory,
    setAdminCategory,
    adminLevel,
    setAdminLevel,
    adminDefaultMode,
    setAdminDefaultMode,
    adminSkipExisting,
    setAdminSkipExisting,
    isImportingAdmin,
    adminStatus,
    setAdminStatus,
    offlineRecords,
    setOfflineRecords,
    offlineOnly,
    setOfflineOnly,
    downloadingStudyId,
    setDownloadingStudyId,
    offlineMap,
    loadCatalog,
    updateCatalogItemMeta,
    handleCatalogStudyAdded,
    handleDownloadStudy,
    handleRemoveOfflineStudy,
    handleSearchUserStudies,
    handleAdminImportSubmit,
  };
}
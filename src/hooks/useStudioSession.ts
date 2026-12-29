import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import type { GameSettings } from './useGameSettings';
import type { useStockfish } from './useStockfish';
import { useI18n } from '../i18n/locales';
import type {
  BoardShape,
  EvalInfo,
  HintState,
  MoveClassification,
} from '../types/chess';
import type {
  CuratedStudyMeta,
  ParsedStudio,
  RecentStudioEntry,
  StudioChapter,
  StudioDefaultMode,
  StudyNode,
} from '../types/studio';
import { fetchLichessStudyPgn } from '../utils/lichessApi';
import { fetchStudyFromServer, submitPublicStudyToServer } from '../utils/studioApi';
import {
  clearCatalogCache,
  getCachedStudyPgn,
  saveCachedStudyPgn,
} from '../utils/studioCache';
import {
  getAllOfflineStudies,
  getOfflineStudy,
  saveOfflineStudy,
  type OfflineStudyRecord,
} from '../utils/offlineStudies';
import { formatNagSymbol, hydrateStudioChapter, isMistakeNag, parseStudyPgn } from '../utils/studioPgn';
import { playChessMoveSound, playSanMoveSound, playSound } from '../utils/sound';
import { getCachedCommentTranslation, translateChessComment } from '../utils/commentTranslate';
import {
  CLIENT_STALE_MS,
  flattenStudyMoveTokens,
  getParentNodeId,
  type AdhocSnap,
  type InteractiveAltBranch,
} from '../utils/studioHelpers';

type Engine = ReturnType<typeof useStockfish>;

export const parsedMemoryCache = new Map<string, ParsedStudio>();

function isServerUnavailableError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'TypeError' ||
    err.name === 'TimeoutError' ||
    err.name === 'AbortError' ||
    /failed to fetch|networkerror|network request failed|load failed|fetch failed|aborted/i.test(
      err.message
    )
  );
}

interface UseStudioSessionParams {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  routeStudyId: string | null;
  onStudyRouteChange?: (studyId: string | null) => void;
  onExitStudy?: () => void;
  onStudioActiveChange?: (active: boolean) => void;
  markChapterCompleted: (studyId: string, chapterId: string) => void;
  isChapterCompleted: (studyId: string, chapterId: string) => boolean;
  recordRecentStudy: (entry: Omit<RecentStudioEntry, 'lastOpenedAt'>) => void;
  catalogItems: CuratedStudyMeta[];
  updateCatalogItemMeta: (studyId: string, patch: Partial<CuratedStudyMeta>) => void;
  onCatalogStudyAdded?: (meta: CuratedStudyMeta) => void;
  offlineMap: Map<string, OfflineStudyRecord>;
  setOfflineRecords: (records: OfflineStudyRecord[]) => void;
  downloadingStudyId: string | null;
  setDownloadingStudyId: (id: string | null) => void;
  handleRemoveOfflineStudy: (studyId: string) => Promise<void>;
  setLobbyError: (err: string | null) => void;
}

export function useStudioSession({
  settings,
  engine,
  isEngineReady,
  routeStudyId,
  onStudyRouteChange,
  onExitStudy,
  onStudioActiveChange,
  markChapterCompleted,
  isChapterCompleted,
  recordRecentStudy,
  catalogItems,
  updateCatalogItemMeta,
  onCatalogStudyAdded,
  offlineMap,
  setOfflineRecords,
  downloadingStudyId,
  setDownloadingStudyId,
  handleRemoveOfflineStudy,
  setLobbyError,
}: UseStudioSessionParams) {
  const { evalInfo, evaluatePosition } = engine;
  const { lang, t } = useI18n();

  const [studio, setStudio] = useState<ParsedStudio | null>(null);
  const [loadingStudyId, setLoadingStudyId] = useState<string | null>(null);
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

  const [showTranslatedComment, setShowTranslatedComment] = useState(false);
  const [translatedComments, setTranslatedComments] = useState<Record<string, string>>({});
  const [isTranslatingComment, setIsTranslatingComment] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  const sessionRef = useRef(0);
  const loadSessionRef = useRef(0);
  const loadingStudyIdRef = useRef<string | null>(null);
  const failedRouteStudyIdRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);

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
      failedRouteStudyIdRef.current = null;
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
        loadingStudyIdRef.current = null;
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
            let fromServer: Awaited<ReturnType<typeof fetchStudyFromServer>> = null;
            let addedToCatalog = false;
            try {
              fromServer = await fetchStudyFromServer(studyId, Boolean(options?.forceRefresh));
              if (!fromServer) {
                const imported = await submitPublicStudyToServer(studyId);
                fromServer = imported;
                addedToCatalog = imported.addedToCatalog;
                if (addedToCatalog) clearCatalogCache();
              }
            } catch (err) {
              if (!isServerUnavailableError(err)) throw err;
            }

            if (fromServer) {
              rawPgn = fromServer.rawPgn;
              fetchedAt = new Date(fromServer.sourceFetchedAt).getTime() || Date.now();
              chapterModes = fromServer.chapterModes ?? chapterModes;
              const nextMeta: CuratedStudyMeta = {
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
              metaOverride = metaOverride ?? nextMeta;
              saveCachedStudyPgn(studyId, rawPgn, fetchedAt, chapterModes, metaOverride);
              updateCatalogItemMeta(studyId, {
                defaultMode: fromServer.defaultMode,
                chaptersCount: fromServer.chaptersCount,
                tags: fromServer.tags,
                description: fromServer.description,
                sourceFetchedAt: fromServer.sourceFetchedAt,
              });
              if (addedToCatalog) onCatalogStudyAdded?.(nextMeta);
            }
          } catch (err) {
            if (!isServerUnavailableError(err)) throw err;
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
          throw new Error(t('This study has no readable chapters.'));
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
        failedRouteStudyIdRef.current = studyId;
        const msg = err instanceof Error ? err.message : t('Failed to load study.');
        setLobbyError(msg);
      } finally {
        if (loadSessionRef.current === loadId) {
          setLoadingStudyId(null);
          setIsRefreshing(false);
          loadingStudyIdRef.current = null;
        }
      }
    },
    [
      clearTimers,
      offlineMap,
      onCatalogStudyAdded,
      onStudyRouteChange,
      recordRecentStudy,
      resetChapterState,
      routeStudyId,
      setLobbyError,
      setOfflineRecords,
      t,
      updateCatalogItemMeta,
    ]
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
  }, [
    catalogItems,
    handleRemoveOfflineStudy,
    mode,
    offlineMap,
    setDownloadingStudyId,
    setOfflineRecords,
    studio,
  ]);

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
    const node = currentChapter?.nodeMap[nodeId];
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
    playSanMoveSound(node?.san ?? null, settings.soundEnabled);
  }, [currentChapter, settings.soundEnabled]);

  const stepBackward = useCallback(() => {
    if (!currentChapter || !activeNode) return;
    if (adhocIndex > 0) {
      const targetIdx = adhocIndex - 1;
      playSanMoveSound(adhocSnaps[targetIdx]?.san ?? null, settings.soundEnabled);
      setAdhocIndex(targetIdx);
      return;
    }
    if (adhocIndex === 0) {
      const targetIdx = adhocIndex - 1;
      playSanMoveSound(adhocSnaps[targetIdx]?.san ?? null, settings.soundEnabled);
      setAdhocBaseId(null);
      setAdhocSnaps([]);
      setAdhocIndex(targetIdx);
      return;
    }

    const parentId = getParentNodeId(activeNode.id);
    if (parentId) {
      const parent = currentChapter.nodeMap[parentId];
      playSanMoveSound(parent?.san ?? null, settings.soundEnabled);
      setHintState(null);
      setAltBranchPrompt(null);
      setInteractiveFeedback('none');
      setInteractiveErrorText(null);
      setAwaitingNextReply(false);
      setActiveNodeId(parentId);
    }
  }, [activeNode, adhocIndex, adhocSnaps, currentChapter, settings.soundEnabled]);

  const stepForward = useCallback(() => {
    if (!currentChapter || !activeNode) return;
    if (adhocBaseId !== null && adhocIndex < adhocSnaps.length - 1) {
      const targetIdx = adhocIndex + 1;
      playSanMoveSound(adhocSnaps[targetIdx]?.san ?? null, settings.soundEnabled);
      setAdhocIndex(targetIdx);
      return;
    }
    if (adhocBaseId !== null) return;

    const next = activeNode.children[0];
    if (!next) return;
    if (mode === 'interactive' && !interactiveCompleted && !revealedIds.has(next.id)) return;

    playSanMoveSound(next.san ?? null, settings.soundEnabled);
    setHintState(null);
    setActiveNodeId(next.id);
  }, [
    activeNode,
    adhocBaseId,
    adhocIndex,
    adhocSnaps,
    currentChapter,
    interactiveCompleted,
    mode,
    revealedIds,
    settings.soundEnabled,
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
    currentChapter?.isTextOnly,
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
      setInteractiveErrorText(t('Not the right move - try again.'));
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
      t,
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

  const handleToggleTranslateComment = useCallback(() => {
    setTranslateError(null);
    setShowTranslatedComment((prev) => !prev);
  }, []);

  const exitCurrentStudy = useCallback(() => {
    clearTimers();
    sessionRef.current += 1;
    loadSessionRef.current += 1;
    failedRouteStudyIdRef.current = null;
    setLoadingStudyId(null);
    setIsRefreshing(false);
    setStudio(null);
    setIsMovesModalOpen(false);
    setIsChaptersModalOpen(false);
    setIsNoteModalOpen(false);
    if (onExitStudy) {
      onExitStudy();
    } else {
      onStudyRouteChange?.(null);
    }
  }, [clearTimers, onExitStudy, onStudyRouteChange]);

  useEffect(() => {
    if (routeStudyId === null) {
      failedRouteStudyIdRef.current = null;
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

    if (
      studio?.id !== routeStudyId &&
      loadingStudyIdRef.current !== routeStudyId &&
      failedRouteStudyIdRef.current !== routeStudyId
    ) {
      void openStudyById(routeStudyId);
    }
  }, [clearTimers, openStudyById, routeStudyId, studio]);

  const mobileMoveTokens = useMemo(() => {
    if (!currentChapter || currentChapter.isTextOnly) return [];
    if (mode === 'interactive' && !interactiveCompleted) return [];
    return flattenStudyMoveTokens(currentChapter.root, null);
  }, [currentChapter, interactiveCompleted, mode]);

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
    ? (interactiveErrorText ?? t('Not the right move - try again.'))
    : interactiveErrorText;

  const courseCommentText =
    adhocBaseId !== null
      ? ''
      : altBranchPrompt
        ? altBranchPrompt.node.comment ||
          (altBranchPrompt.isMistake
            ? t('{move} is marked as an inaccuracy/mistake in the study.', {
                move: altBranchPrompt.node.san ?? '',
              })
            : t('{move} is not the main line - try another move.', {
                move: altBranchPrompt.node.san ?? '',
              }))
        : mode === 'interactive'
          ? [activeNode?.comment, nextMainChild?.startingComment]
              .filter(Boolean)
              .join('\n\n')
          : [activeNode?.startingComment, activeNode?.comment]
              .filter(Boolean)
              .join('\n\n');

  const trimmedComment = courseCommentText.trim();
  const trKey = `${lang}:${trimmedComment}`;
  const cachedOrStateTranslation =
    lang !== 'en' && trimmedComment
      ? (translatedComments[trKey] ?? getCachedCommentTranslation(trimmedComment, lang))
      : null;

  useEffect(() => {
    if (!showTranslatedComment || lang === 'en' || !trimmedComment) {
      setIsTranslatingComment(false);
      setTranslateError(null);
      return;
    }
    if (cachedOrStateTranslation) {
      setIsTranslatingComment(false);
      setTranslateError(null);
      return;
    }

    const controller = new AbortController();
    setIsTranslatingComment(true);
    setTranslateError(null);

    void translateChessComment(trimmedComment, lang, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setTranslatedComments((prev) => ({ ...prev, [trKey]: result }));
        setIsTranslatingComment(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setIsTranslatingComment(false);
        setTranslateError(err instanceof Error ? err.message : t('Could not translate note.'));
      });

    return () => controller.abort();
  }, [cachedOrStateTranslation, lang, showTranslatedComment, t, trKey, trimmedComment]);

  const displayedCommentText =
    lang !== 'en' && showTranslatedComment && cachedOrStateTranslation
      ? cachedOrStateTranslation
      : courseCommentText;

  const canStepBack =
    adhocBaseId !== null
      ? true
      : activeNode
        ? getParentNodeId(activeNode.id) !== null
        : false;

  const canStepForward =
    adhocBaseId !== null
      ? adhocIndex < adhocSnaps.length - 1
      : Boolean(
          activeNode?.children[0] &&
            (mode === 'study' || interactiveCompleted || revealedIds.has(activeNode.children[0].id))
        );

  const boardDisabled =
    Boolean(currentChapter?.isTextOnly) ||
    (mode === 'interactive' &&
      (isAutoReplying ||
        interactiveCompleted ||
        awaitingNextReply ||
        wrongPreviewSnap !== null ||
        altBranchPrompt !== null));

  const hasNextChapter = studio ? chapterIndex < studio.chapters.length - 1 : false;
  const hasPrevChapter = chapterIndex > 0;

  const completedCount = studio
    ? studio.chapters.filter((ch) => isChapterCompleted(studio.id, ch.id)).length
    : 0;

  const matchPlayersSubtitle =
    currentChapter && studio
      ? currentChapter.white && currentChapter.black
        ? `♔ ${currentChapter.white} · ♚ ${currentChapter.black}${currentChapter.result && currentChapter.result !== '*' ? ` · ${currentChapter.result}` : ''}`
        : studio.author
          ? t('By {author}', { author: studio.author })
          : t('Chapter {current} of {total}', {
              current: chapterIndex + 1,
              total: studio.chapters.length,
            })
      : '';

  return {
    studio,
    currentChapter,
    activeNode,
    loadingStudyId,
    isRefreshing,
    chapterIndex,
    mode,
    boardOrientation,
    setBoardOrientation,
    showEval,
    setShowEval,
    isChaptersModalOpen,
    setIsChaptersModalOpen,
    isNoteModalOpen,
    setIsNoteModalOpen,
    isMovesModalOpen,
    setIsMovesModalOpen,
    adhocBaseId,
    adhocSnaps,
    adhocIndex,
    setAdhocIndex,
    interactiveColor,
    interactiveCompleted,
    interactiveFeedback,
    awaitingNextReply,
    wrongPreviewSnap,
    altBranchPrompt,
    hintState,
    revealedIds,
    isAutoReplying,
    showTranslatedComment,
    isTranslatingComment,
    translateError,
    mobileMoveTokens,
    displayedFen,
    effectiveEvalInfo,
    lastMove,
    lastMoveClassification,
    activeShapes,
    wrongBannerText,
    courseCommentText,
    trimmedComment,
    displayedCommentText,
    canStepBack,
    canStepForward,
    boardDisabled,
    hasNextChapter,
    hasPrevChapter,
    completedCount,
    matchPlayersSubtitle,
    isChapterCompleted,
    downloadingStudyId,
    offlineMap,
    openStudyById,
    handleToggleCurrentStudyOffline,
    selectChapter,
    switchMode,
    selectNode,
    stepBackward,
    stepForward,
    resetChapterState,
    handleAdvanceInteractiveReply,
    handleStudyBoardMove,
    handleInteractiveBoardMove,
    handleDismissAltBranch,
    handleInteractiveHint,
    handleViewSolutionStep,
    handleToggleTranslateComment,
    exitCurrentStudy,
    formatNagSymbol,
  };
}
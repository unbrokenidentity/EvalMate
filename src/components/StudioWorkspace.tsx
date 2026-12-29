import { useCallback } from 'react';
import type { GameSettings } from '../hooks/useGameSettings';
import { useStudioCatalog } from '../hooks/useStudioCatalog';
import { parsedMemoryCache, useStudioSession } from '../hooks/useStudioSession';
import { useStudioProgress } from '../hooks/useStudioProgress';
import type { useStockfish } from '../hooks/useStockfish';
import { StudioLobby } from './studio/StudioLobby';
import { StudioViewer } from './studio/StudioViewer';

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

export function StudioWorkspace({
  settings,
  engine,
  isEngineReady,
  routeStudyId = null,
  onStudyRouteChange,
  onExitStudy,
  onStudioActiveChange,
}: StudioWorkspaceProps) {
  const { isChapterCompleted, markChapterCompleted, recordRecentStudy, recentStudies } =
    useStudioProgress();

  const getMemoryRawPgn = useCallback((studyId: string) => {
    const mem = parsedMemoryCache.get(studyId);
    if (!mem) return null;
    return { rawPgn: mem.rawPgn, chapterModes: mem.chapterModes };
  }, []);

  const catalog = useStudioCatalog(getMemoryRawPgn);

  const session = useStudioSession({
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
    catalogItems: catalog.catalogItems,
    updateCatalogItemMeta: catalog.updateCatalogItemMeta,
    onCatalogStudyAdded: catalog.handleCatalogStudyAdded,
    offlineMap: catalog.offlineMap,
    setOfflineRecords: catalog.setOfflineRecords,
    downloadingStudyId: catalog.downloadingStudyId,
    setDownloadingStudyId: catalog.setDownloadingStudyId,
    handleRemoveOfflineStudy: catalog.handleRemoveOfflineStudy,
    setLobbyError: catalog.setLobbyError,
  });

  if (!session.studio || !session.currentChapter || !session.activeNode) {
    return (
      <StudioLobby
        catalog={catalog}
        loadingStudyId={session.loadingStudyId}
        recentStudies={recentStudies}
        onOpenStudy={(studyId, options) => {
          void session.openStudyById(studyId, options);
        }}
      />
    );
  }

  return <StudioViewer session={session} settings={settings} />;
}
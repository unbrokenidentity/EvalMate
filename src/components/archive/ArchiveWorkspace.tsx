import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/locales';
import type { GameSettings } from '../../hooks/useGameSettings';
import type { useStockfish } from '../../hooks/useStockfish';
import type {
  ArchiveCacheStatus,
  ArchiveGameEntry,
  ArchivePlayerMeta,
  ArchiveTournamentMeta,
} from '../../types/archive';
import { BOARD_THEMES } from '../../types/chess';
import {
  downloadPlayerOffline,
  getArchiveCacheStatus,
  loadArchiveIndex,
  loadPlayerGames,
  loadTournamentsIndex,
  matchesTournamentGame,
  removePlayerOffline,
} from '../../utils/archiveDb';
import { ArchiveGameViewer } from './ArchiveGameViewer';
import { ArchivePlayerGames, type ArchiveGamesFilterState } from './ArchivePlayerGames';
import { ArchivePlayersLobby } from './ArchivePlayersLobby';
import { ArchiveTournamentView } from './ArchiveTournamentView';

type Engine = ReturnType<typeof useStockfish>;

interface ArchiveWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  routeTournamentId?: string | null;
  routePlayerId?: string | null;
  routeGameId?: string | null;
  onArchiveRouteChange?: (
    playerId: string | null,
    gameId?: string | null,
    tournamentId?: string | null
  ) => void;
  onGoBack?: (fallbackPath: string) => void;
  onGameActiveChange?: (active: boolean) => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: 'w' | 'b',
    startFen?: string
  ) => void;
  onOpenInAnalysis?: (pgn: string) => void;
}

const DEFAULT_FILTERS: ArchiveGamesFilterState = {
  search: '',
  side: 'all',
  outcome: 'all',
  opening: 'all',
  sort: 'newest',
};

export function ArchiveWorkspace({
  settings,
  engine,
  isEngineReady,
  routeTournamentId = null,
  routePlayerId = null,
  routeGameId = null,
  onArchiveRouteChange,
  onGoBack,
  onGameActiveChange,
  onPlayVsBot,
  onOpenInAnalysis,
}: ArchiveWorkspaceProps) {
  const [players, setPlayers] = useState<ArchivePlayerMeta[]>([]);
  const [tournaments, setTournaments] = useState<ArchiveTournamentMeta[]>([]);
  const [isLoadingIndex, setIsLoadingIndex] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);

  const [cacheStatus, setCacheStatus] = useState<ArchiveCacheStatus>({
    cachedIds: new Set(),
    pinnedIds: new Set(),
  });
  const [downloadingPlayerId, setDownloadingPlayerId] = useState<string | null>(null);

  const [gamesByPlayer, setGamesByPlayer] = useState<Record<string, ArchiveGameEntry[]>>({});
  const [isLoadingGames, setIsLoadingGames] = useState(false);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ArchiveGamesFilterState>(DEFAULT_FILTERS);
  const gamesByPlayerRef = useRef(gamesByPlayer);
  gamesByPlayerRef.current = gamesByPlayer;
  const boardTheme =
    BOARD_THEMES.find((theme) => theme.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const refreshCacheStatus = useCallback(async () => {
    const status = await getArchiveCacheStatus();
    setCacheStatus(status);
  }, []);

  const fetchIndex = useCallback(async () => {
    setIsLoadingIndex(true);
    setIndexError(null);
    try {
      const [list, tourList, status] = await Promise.all([
        loadArchiveIndex(),
        loadTournamentsIndex(),
        getArchiveCacheStatus(),
      ]);
      setPlayers(list);
      setTournaments(tourList);
      setCacheStatus(status);
    } catch (err) {
      setIndexError(
        err instanceof Error ? err.message : tr('Failed to load archive index.')
      );
    } finally {
      setIsLoadingIndex(false);
    }
  }, []);

  useEffect(() => {
    void fetchIndex();
  }, [fetchIndex]);

  const selectedPlayer = useMemo(
    () => (routePlayerId ? (players.find((p) => p.id === routePlayerId) ?? null) : null),
    [players, routePlayerId]
  );

  const playersById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players]
  );

  const selectedTournament = useMemo(
    () =>
      routeTournamentId
        ? (tournaments.find((t) => t.id === routeTournamentId) ?? null)
        : null,
    [routeTournamentId, tournaments]
  );

  const fetchPlayerGames = useCallback(
    async (player: ArchivePlayerMeta, signal?: AbortSignal) => {
      if (gamesByPlayerRef.current[player.id]) {
        setGamesError(null);
        setIsLoadingGames(false);
        return;
      }
      setIsLoadingGames(true);
      setGamesError(null);
      try {
        const list = await loadPlayerGames(player, signal);
        if (signal?.aborted) return;
        setGamesByPlayer((prev) => ({ ...prev, [player.id]: list }));
        setIsLoadingGames(false);
        void refreshCacheStatus();
      } catch (err) {
        if (signal?.aborted) return;
        setGamesError(
          err instanceof Error ? err.message : tr('Failed to load player games.')
        );
        setIsLoadingGames(false);
      }
    },
    [refreshCacheStatus]
  );

  useEffect(() => {
    if (!selectedPlayer) return;
    const controller = new AbortController();
    void fetchPlayerGames(selectedPlayer, controller.signal);
    return () => controller.abort();
  }, [fetchPlayerGames, selectedPlayer]);

  useEffect(() => {
    setFilters(DEFAULT_FILTERS);
    setGamesError(null);
  }, [routePlayerId]);

  const playerGames = useMemo(
    () => (selectedPlayer ? (gamesByPlayer[selectedPlayer.id] ?? []) : []),
    [gamesByPlayer, selectedPlayer]
  );

  const filteredGames = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = playerGames.filter((g) => {
      if (selectedTournament && !matchesTournamentGame(g, selectedTournament)) return false;
      if (filters.side !== 'all' && g.playerSide !== filters.side) return false;
      if (filters.outcome !== 'all' && g.playerOutcome !== filters.outcome) return false;
      if (filters.opening !== 'all' && g.opening !== filters.opening) return false;
      if (!q) return true;
      return (
        g.white.toLowerCase().includes(q) ||
        g.black.toLowerCase().includes(q) ||
        g.event.toLowerCase().includes(q) ||
        g.eco.toLowerCase().includes(q) ||
        g.opening.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (filters.sort === 'newest') {
      sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || b.date.localeCompare(a.date));
    } else if (filters.sort === 'oldest') {
      sorted.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.date.localeCompare(b.date));
    } else {
      sorted.sort((a, b) => b.plyCount - a.plyCount);
    }
    return sorted;
  }, [filters, playerGames, selectedTournament]);

  const selectedGameIndex = useMemo(() => {
    if (!routeGameId) return -1;
    const inFiltered = filteredGames.findIndex((g) => g.id === routeGameId);
    if (inFiltered >= 0) return inFiltered;
    return -1;
  }, [filteredGames, routeGameId]);

  const selectedGame = useMemo(() => {
    if (!routeGameId) return null;
    if (selectedGameIndex >= 0) return filteredGames[selectedGameIndex];
    return playerGames.find((g) => g.id === routeGameId) ?? null;
  }, [filteredGames, playerGames, routeGameId, selectedGameIndex]);

  useEffect(() => {
    onGameActiveChange?.(Boolean(selectedPlayer && selectedGame));
    return () => onGameActiveChange?.(false);
  }, [onGameActiveChange, selectedGame, selectedPlayer]);

  const handleDownloadOffline = useCallback(
    async (player: ArchivePlayerMeta) => {
      if (downloadingPlayerId !== null) return;
      setDownloadingPlayerId(player.id);
      try {
        await downloadPlayerOffline(player);
        await refreshCacheStatus();
      } finally {
        setDownloadingPlayerId(null);
      }
    },
    [downloadingPlayerId, refreshCacheStatus]
  );

  const handleRemoveOffline = useCallback(
    async (playerId: string) => {
      await removePlayerOffline(playerId);
      await refreshCacheStatus();
    },
    [refreshCacheStatus]
  );

  const goToArchiveLobby = useCallback(() => {
    if (onArchiveRouteChange) {
      onArchiveRouteChange(null, null, null);
    } else {
      onGoBack?.('archive');
    }
  }, [onArchiveRouteChange, onGoBack]);

  if (selectedPlayer && selectedGame) {
    return (
      <ArchiveGameViewer
        player={selectedPlayer}
        game={selectedGame}
        hasPrevGame={selectedGameIndex > 0}
        hasNextGame={selectedGameIndex >= 0 && selectedGameIndex < filteredGames.length - 1}
        settings={settings}
        engine={engine}
        isEngineReady={isEngineReady}
        onPrevGame={() => {
          if (selectedGameIndex > 0) {
            onArchiveRouteChange?.(
              selectedPlayer.id,
              filteredGames[selectedGameIndex - 1].id,
              selectedTournament?.id ?? null
            );
          }
        }}
        onNextGame={() => {
          if (selectedGameIndex >= 0 && selectedGameIndex < filteredGames.length - 1) {
            onArchiveRouteChange?.(
              selectedPlayer.id,
              filteredGames[selectedGameIndex + 1].id,
              selectedTournament?.id ?? null
            );
          }
        }}
        onBackToGames={() => {
          if (selectedTournament) {
            onArchiveRouteChange?.(null, null, selectedTournament.id);
          } else {
            goToArchiveLobby();
          }
        }}
        onBackToPlayerGames={() =>
          onArchiveRouteChange?.(selectedPlayer.id, null, selectedTournament?.id ?? null)
        }
        onPlayVsBot={onPlayVsBot}
        onOpenInAnalysis={onOpenInAnalysis}
      />
    );
  }

  if (selectedPlayer) {
    return (
      <ArchivePlayerGames
        player={selectedPlayer}
        games={playerGames}
        filteredGames={filteredGames}
        filters={filters}
        onChangeFilters={setFilters}
        isLoading={isLoadingGames}
        error={gamesError}
        isPinnedOffline={cacheStatus.pinnedIds.has(selectedPlayer.id)}
        isDownloading={downloadingPlayerId === selectedPlayer.id}
        activeTournament={selectedTournament}
        onClearTournament={() => onArchiveRouteChange?.(selectedPlayer.id, null, null)}
        onBack={() =>
          selectedTournament
            ? onArchiveRouteChange?.(null, null, selectedTournament.id)
            : goToArchiveLobby()
        }
        onSelectGame={(gameId) =>
          onArchiveRouteChange?.(selectedPlayer.id, gameId, selectedTournament?.id ?? null)
        }
        onDownloadOffline={() => void handleDownloadOffline(selectedPlayer)}
        onRemoveOffline={() => void handleRemoveOffline(selectedPlayer.id)}
        onRetry={() => void fetchPlayerGames(selectedPlayer)}
        boardTheme={boardTheme}
        pieceSetId={settings.pieceSetId}
      />
    );
  }

  if (selectedTournament) {
    return (
      <ArchiveTournamentView
        tournament={selectedTournament}
        playersById={playersById}
        onBack={goToArchiveLobby}
        onSelectPlayer={(playerId) =>
          onArchiveRouteChange?.(playerId, null, selectedTournament.id)
        }
      />
    );
  }

  return (
    <ArchivePlayersLobby
      players={players}
      tournaments={tournaments}
      playersById={playersById}
      isLoading={isLoadingIndex}
      error={indexError}
      cacheStatus={cacheStatus}
      downloadingPlayerId={downloadingPlayerId}
      onSelectPlayer={(playerId) => onArchiveRouteChange?.(playerId, null, null)}
      onSelectTournament={(tournamentId) =>
        onArchiveRouteChange?.(null, null, tournamentId)
      }
      onDownloadOffline={(p) => void handleDownloadOffline(p)}
      onRemoveOffline={(id) => void handleRemoveOffline(id)}
      onRetry={() => void fetchIndex()}
    />
  );
}
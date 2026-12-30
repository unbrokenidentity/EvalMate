import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameSettings } from '../../hooks/useGameSettings';
import type { useStockfish } from '../../hooks/useStockfish';
import type { UserProfileState } from '../../hooks/useUserProfile';
import { useI18n } from '../../i18n/locales';
import type {
  ChessPlatform,
  GameReviewRecord,
  ProfileGameFilters,
  StoredProfileGame,
} from '../../types/profile';
import {
  BOARD_THEMES,
  type GameReviewReport,
  type PositionSnapshot,
} from '../../types/chess';
import {
  buildGameReviewRecord,
  getCachedGameReview,
  loadCachedPhaseAccuracies,
  loadCachedReviewAccuracies,
  saveCachedGameReview,
} from '../../utils/profileDb';
import type { PhaseAccuracySummary } from '../../utils/playerInsights';
import { formatGameDate, resolveOpeningMeta } from '../../utils/profileFormat';
import { makeAccountKey } from '../../utils/profileNormalize';
import { GameViewer, type ViewerGame } from '../GameViewer';
import { PlatformBadge, ProfileAvatar } from './PlatformBadge';
import { ProfileConnectModal } from './ProfileConnectModal';
import { ProfilePage } from './ProfilePage';

const DEFAULT_PROFILE_FILTERS: ProfileGameFilters = {
  search: '',
  platform: 'all',
  timeClass: 'all',
  side: 'all',
  outcome: 'all',
};

type Engine = ReturnType<typeof useStockfish>;

interface ProfileWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  profile: UserProfileState;
  routeGameUid?: string | null;
  onProfileRouteChange?: (gameUid: string | null) => void;
  onGoBack?: (fallbackPath: string) => void;
  onGameActiveChange?: (active: boolean) => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: 'w' | 'b',
    startFen?: string
  ) => void;
  onOpenInAnalysis?: (pgn: string) => void;
}

interface ConnectModalState {
  open: boolean;
  platform: ChessPlatform;
}

export function ProfileWorkspace({
  settings,
  engine,
  isEngineReady,
  profile,
  routeGameUid = null,
  onProfileRouteChange,
  onGoBack,
  onGameActiveChange,
  onPlayVsBot,
  onOpenInAnalysis,
}: ProfileWorkspaceProps) {
  const { lang, t } = useI18n();
  const [filters, setFilters] = useState<ProfileGameFilters>(DEFAULT_PROFILE_FILTERS);
  const [connectModal, setConnectModal] = useState<ConnectModalState>({
    open: false,
    platform: 'lichess',
  });
  const [cachedReview, setCachedReview] = useState<{
    uid: string;
    record: GameReviewRecord;
  } | null>(null);
  const [reviewAccuracies, setReviewAccuracies] = useState<
    Record<string, { white?: number; black?: number }>
  >({});
  const [phaseAccuracy, setPhaseAccuracy] = useState<PhaseAccuracySummary | null>(null);

  const boardTheme =
    BOARD_THEMES.find((theme) => theme.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  useEffect(() => {
    let cancelled = false;
    void loadCachedReviewAccuracies().then((accuracies) => {
      if (!cancelled) setReviewAccuracies(accuracies);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (profile.games.length === 0) {
      setPhaseAccuracy(null);
      return;
    }
    let cancelled = false;
    void loadCachedPhaseAccuracies(profile.games).then((summary) => {
      if (!cancelled) setPhaseAccuracy(summary);
    });
    return () => {
      cancelled = true;
    };
  }, [profile.games, reviewAccuracies]);

  useEffect(() => {
    if (profile.accounts.length === 0) return;
    const now = Date.now();
    for (const acc of profile.accounts) {
      if (now - acc.lastSyncedAt > 30_000) {
        void profile.refreshAccount(acc.platform, { silent: true });
      }
    }
  }, []);

  const filteredGames = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return profile.games
      .filter((game) => {
        if (filters.platform !== 'all' && game.platform !== filters.platform) return false;
        if (filters.timeClass !== 'all' && game.timeClass !== filters.timeClass) return false;
        if (filters.side !== 'all' && game.playerSide !== filters.side) return false;
        if (filters.outcome !== 'all' && game.playerOutcome !== filters.outcome) return false;
        if (!query) return true;
        return (
          game.white.toLowerCase().includes(query) ||
          game.black.toLowerCase().includes(query) ||
          (game.opening ?? '').toLowerCase().includes(query) ||
          (game.eco ?? '').toLowerCase().includes(query) ||
          game.timeControl.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => b.playedAt - a.playedAt);
  }, [filters, profile.games]);

  const displayGames = useMemo(() => {
    const hasAccuracies = Object.keys(reviewAccuracies).length > 0;
    if (!hasAccuracies) return filteredGames;
    return filteredGames.map((game) => {
      const accuracy = reviewAccuracies[game.uid];
      return accuracy
        ? { ...game, platformAccuracy: accuracy, accuracySource: 'evalmate' as const }
        : game;
    });
  }, [filteredGames, reviewAccuracies]);

  const allDisplayGames = useMemo(() => {
    const hasAccuracies = Object.keys(reviewAccuracies).length > 0;
    if (!hasAccuracies) return profile.games;
    return profile.games.map((game) => {
      const accuracy = reviewAccuracies[game.uid];
      return accuracy
        ? { ...game, platformAccuracy: accuracy, accuracySource: 'evalmate' as const }
        : game;
    });
  }, [profile.games, reviewAccuracies]);

  const selectedGameIndex = useMemo(() => {
    if (!routeGameUid) return -1;
    return filteredGames.findIndex((game) => game.uid === routeGameUid);
  }, [filteredGames, routeGameUid]);

  const selectedGame = useMemo<StoredProfileGame | null>(() => {
    if (!routeGameUid) return null;
    if (selectedGameIndex >= 0) return filteredGames[selectedGameIndex];
    return profile.games.find((game) => game.uid === routeGameUid) ?? null;
  }, [filteredGames, profile.games, routeGameUid, selectedGameIndex]);

  const isGameOpen = Boolean(selectedGame);

  useEffect(() => {
    onGameActiveChange?.(isGameOpen);
    return () => onGameActiveChange?.(false);
  }, [isGameOpen, onGameActiveChange]);

  useEffect(() => {
    if (!routeGameUid) return;
    let cancelled = false;
    void getCachedGameReview(routeGameUid).then((record) => {
      if (cancelled) return;
      setCachedReview(record ? { uid: routeGameUid, record } : null);
    });
    return () => {
      cancelled = true;
    };
  }, [routeGameUid]);

  const closeGame = useCallback(() => {
    if (onProfileRouteChange) onProfileRouteChange(null);
    else onGoBack?.('profile');
  }, [onGoBack, onProfileRouteChange]);

  const handleSelectGame = useCallback(
    (uid: string) => {
      onProfileRouteChange?.(uid);
    },
    [onProfileRouteChange]
  );

  const handleReviewComputed = useCallback(
    (report: GameReviewReport, snapshots: PositionSnapshot[]) => {
      if (!selectedGame) return;
      const record = buildGameReviewRecord(selectedGame.uid, report, snapshots);
      setCachedReview({ uid: selectedGame.uid, record });
      setReviewAccuracies((prev) => ({
        ...prev,
        [selectedGame.uid]: {
          white: typeof report.white.accuracy === 'number' ? report.white.accuracy : undefined,
          black: typeof report.black.accuracy === 'number' ? report.black.accuracy : undefined,
        },
      }));
      void saveCachedGameReview(record);
    },
    [selectedGame]
  );

  const openConnectModal = useCallback((platform: ChessPlatform) => {
    setConnectModal({ open: true, platform });
  }, []);

  const closeConnectModal = useCallback(() => {
    setConnectModal((prev) => ({ ...prev, open: false }));
  }, []);

  const handleLoadMore = useCallback(() => {
    void profile.loadMoreGames();
  }, [profile]);

  const handleRefresh = useCallback(
    (platform: ChessPlatform) => {
      void profile.refreshAccount(platform, { forceRefresh: true });
    },
    [profile]
  );

  const handleRefreshAll = useCallback(() => {
    void profile.refreshAll(true);
  }, [profile]);

  const handleUnlink = useCallback(
    (platform: ChessPlatform) => {
      void profile.unlinkAccount(platform);
    },
    [profile]
  );

  if (selectedGame) {
    const ownerAccount =
      profile.accounts.find(
        (account) =>
          makeAccountKey(account.platform, account.username) === selectedGame.accountKey
      ) ??
      profile.accounts.find((account) => account.platform === selectedGame.platform) ??
      null;
    const ownerName = ownerAccount?.displayName ?? selectedGame.platform;
    const gameOpening = resolveOpeningMeta(selectedGame.eco, selectedGame.opening);
    const metaText = [
      formatGameDate(selectedGame.playedAt, lang),
      selectedGame.timeControl,
      gameOpening.openingLine,
    ]
      .filter(Boolean)
      .join(' · ');

    const viewerGame: ViewerGame = {
      uid: selectedGame.uid,
      pgn: selectedGame.pgn,
      white: selectedGame.white,
      black: selectedGame.black,
      whiteElo: selectedGame.whiteElo,
      blackElo: selectedGame.blackElo,
      result: selectedGame.result,
      playerSide: selectedGame.playerSide,
      url: selectedGame.url,
    };

    const initialReviewReport =
      cachedReview && cachedReview.uid === selectedGame.uid ? cachedReview.record.report : null;

    return (
      <GameViewer
        game={viewerGame}
        backIcon={
          ownerAccount ? (
            <ProfileAvatar
              platform={ownerAccount.platform}
              name={ownerAccount.displayName}
              username={ownerAccount.username}
              avatarUrl={ownerAccount.avatarUrl}
              size="sm"
            />
          ) : undefined
        }
        backLabel={ownerName}
        backTitle={t('Back to profile')}
        headerMeta={
          <>
            <PlatformBadge platform={selectedGame.platform} />
            <span className="truncate text-xs text-[var(--text-muted)]">{metaText}</span>
          </>
        }
        statusLabel={gameOpening.opening || gameOpening.eco || t('Game')}
        onBack={closeGame}
        onParseErrorBack={closeGame}
        secondaryActionLabel={t('Back to games')}
        onSecondaryAction={closeGame}
        hasPrevGame={selectedGameIndex > 0}
        hasNextGame={
          selectedGameIndex >= 0 && selectedGameIndex < filteredGames.length - 1
        }
        onPrevGame={() => {
          if (selectedGameIndex > 0) {
            handleSelectGame(filteredGames[selectedGameIndex - 1].uid);
          }
        }}
        onNextGame={() => {
          if (selectedGameIndex >= 0 && selectedGameIndex < filteredGames.length - 1) {
            handleSelectGame(filteredGames[selectedGameIndex + 1].uid);
          }
        }}
        settings={settings}
        engine={engine}
        isEngineReady={isEngineReady}
        initialReviewReport={initialReviewReport}
        onReviewComputed={handleReviewComputed}
        onPlayVsBot={onPlayVsBot}
        onOpenInAnalysis={onOpenInAnalysis}
      />
    );
  }

  const canLoadMore = profile.accounts.some(
    (account) => profile.hasMore[account.platform] !== false
  );

  return (
    <>
      <ProfilePage
        accounts={profile.accounts}
        syncing={profile.syncing}
        errors={profile.errors}
        onConnect={openConnectModal}
        onRefresh={handleRefresh}
        onRefreshAll={handleRefreshAll}
        onUnlink={handleUnlink}
        totalGames={profile.games.length}
        filteredGames={displayGames}
        allGames={allDisplayGames}
        phaseAccuracy={phaseAccuracy}
        filters={filters}
        onChangeFilters={setFilters}
        isLoading={profile.isLoadingCache}
        isLoadingMore={profile.loadingMore}
        canLoadMore={canLoadMore}
        feedError={profile.feedError}
        onSelectGame={handleSelectGame}
        onLoadMore={handleLoadMore}
        boardTheme={boardTheme}
        pieceSetId={settings.pieceSetId}
      />
      <ProfileConnectModal
        open={connectModal.open}
        initialPlatform={connectModal.platform}
        onClose={closeConnectModal}
        onConnect={profile.linkAccount}
      />
    </>
  );
}

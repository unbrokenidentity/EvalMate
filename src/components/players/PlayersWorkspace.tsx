import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameSettings } from '../../hooks/useGameSettings';
import type { useStockfish } from '../../hooks/useStockfish';
import { useI18n } from '../../i18n/locales';
import { BOARD_THEMES } from '../../types/chess';
import { GameViewer } from '../GameViewer';
import { resolveOpeningMeta } from '../../utils/profileFormat';
import { PlayersSearchPage } from './PlayersSearchPage';
import { PlayerProfileView } from './PlayerProfileView';
import type { UserGameEntry } from '../../types/profile';
import type { ViewerGame } from '../GameViewer';

type Engine = ReturnType<typeof useStockfish>;

interface PlayersWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  routePlatform: string | null;
  routeUsername: string | null;
  routeGameId: string | null;
  onPlayersRouteChange: (
    platform: string | null,
    username: string | null,
    gameId: string | null
  ) => void;
  onGoBack: (fallbackPath: string) => void;
  onPlayerActiveChange: (active: boolean) => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: 'w' | 'b',
    startFen?: string
  ) => void;
  onOpenInAnalysis?: (pgn: string) => void;
}

export function PlayersWorkspace({
  settings,
  engine,
  isEngineReady,
  routePlatform,
  routeUsername,
  routeGameId,
  onPlayersRouteChange,
  onGoBack,
  onPlayerActiveChange,
  onPlayVsBot,
  onOpenInAnalysis,
}: PlayersWorkspaceProps) {
  const { t } = useI18n();
  const [selectedGame, setSelectedGame] = useState<UserGameEntry | null>(null);
  const [gamesList, setGamesList] = useState<UserGameEntry[]>([]);
  const boardTheme =
    BOARD_THEMES.find((theme) => theme.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  useEffect(() => {
    if (!routeGameId) {
      setSelectedGame(null);
    }
  }, [routeGameId]);

  useEffect(() => {
    setSelectedGame(null);
    setGamesList([]);
  }, [routePlatform, routeUsername]);

  const goToSearch = useCallback(() => {
    onPlayersRouteChange(null, null, null);
  }, [onPlayersRouteChange]);

  const goToProfile = useCallback(() => {
    setSelectedGame(null);
    onPlayersRouteChange(routePlatform, routeUsername, null);
  }, [onPlayersRouteChange, routePlatform, routeUsername]);

  const handleSelectGame = useCallback(
    (game: UserGameEntry, contextList?: UserGameEntry[]) => {
      setSelectedGame(game);
      if (contextList) setGamesList(contextList);
      if (routePlatform && routeUsername) {
        onPlayersRouteChange(routePlatform, routeUsername, game.id);
      }
    },
    [routePlatform, routeUsername, onPlayersRouteChange]
  );

  const selectedGameIndex = useMemo(() => {
    if (!selectedGame) return -1;
    return gamesList.findIndex((g) => g.uid === selectedGame.uid);
  }, [gamesList, selectedGame]);

  const viewerGame = useMemo<ViewerGame | null>(() => {
    if (!selectedGame) return null;
    return {
      uid: `players:${selectedGame.platform}:${selectedGame.id}`,
      pgn: selectedGame.pgn,
      white: selectedGame.white,
      black: selectedGame.black,
      whiteElo: selectedGame.whiteElo,
      blackElo: selectedGame.blackElo,
      result: selectedGame.result,
      playerSide: selectedGame.playerSide,
      url: selectedGame.url,
    };
  }, [selectedGame]);

  const isProfileView = Boolean(routePlatform && routeUsername && !selectedGame);
  const isGameView = Boolean(selectedGame && routeGameId);

  useEffect(() => {
    onPlayerActiveChange(isGameView);
    return () => onPlayerActiveChange(false);
  }, [onPlayerActiveChange, isGameView]);

  if (isGameView && viewerGame && selectedGame) {
    const gameOpening = resolveOpeningMeta(selectedGame.eco, selectedGame.opening);
    return (
      <GameViewer
        game={viewerGame}
        backLabel={routeUsername || selectedGame.white || selectedGame.black}
        backTitle={t('Back to profile')}
        headerMeta={
          <>
            {gameOpening.eco && <span className="lm-rating">{gameOpening.eco}</span>}
            <span className="truncate text-xs text-[var(--text-muted)]">
              {[selectedGame.timeControl, gameOpening.opening].filter(Boolean).join(' · ')}
            </span>
          </>
        }
        statusLabel={gameOpening.opening || gameOpening.eco || t('Player game')}
        onBack={goToProfile}
        onParseErrorBack={goToProfile}
        secondaryActionLabel={t('All games')}
        onSecondaryAction={goToProfile}
        hasPrevGame={selectedGameIndex > 0}
        hasNextGame={selectedGameIndex >= 0 && selectedGameIndex < gamesList.length - 1}
        onPrevGame={() => {
          if (selectedGameIndex > 0) {
            handleSelectGame(gamesList[selectedGameIndex - 1]);
          }
        }}
        onNextGame={() => {
          if (selectedGameIndex >= 0 && selectedGameIndex < gamesList.length - 1) {
            handleSelectGame(gamesList[selectedGameIndex + 1]);
          }
        }}
        settings={settings}
        engine={engine}
        isEngineReady={isEngineReady}
        onPlayVsBot={onPlayVsBot}
        onOpenInAnalysis={onOpenInAnalysis}
      />
    );
  }

  if (isProfileView && routePlatform && routeUsername) {
    return (
      <PlayerProfileView
        platform={routePlatform as 'lichess' | 'chesscom'}
        username={routeUsername}
        onBack={goToSearch}
        onSelectGame={handleSelectGame}
        boardTheme={boardTheme}
        pieceSetId={settings.pieceSetId}
      />
    );
  }

  return (
    <PlayersSearchPage
      onBack={onGoBack}
      onSelectPlayer={(platform, username) => {
        onPlayersRouteChange(platform, username, null);
      }}
    />
  );
}
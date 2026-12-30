import { useCallback, useEffect, useRef, useState } from 'react';
import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { ArchiveWorkspace } from './components/archive/ArchiveWorkspace';
import { BoardEditorWorkspace } from './components/BoardEditorWorkspace';
import { BotLobby } from './components/BotLobby';
import { GameWorkspace } from './components/GameWorkspace';
import { HomePage } from './components/HomePage';
import { ImportPgnWorkspace } from './components/ImportPgnWorkspace';
import { LearnWorkspace } from './components/LearnWorkspace';
import { LocalGameWorkspace } from './components/LocalGameWorkspace';
import { MorePage } from './components/MorePage';
import { OpeningsWorkspace } from './components/OpeningsWorkspace';
import { PlayersWorkspace } from './components/players/PlayersWorkspace';
import { PuzzlesRouter } from './components/PuzzlesRouter';
import { ProfileWorkspace } from './components/profile/ProfileWorkspace';
import { SettingsPage } from './components/SettingsPage';
import { SplashScreen } from './components/SplashScreen';
import { StudioWorkspace } from './components/StudioWorkspace';
import { TopNav } from './components/TopNav';
import { useBootSplash } from './hooks/useBootSplash';
import { useBotGame } from './hooks/useBotGame';
import { useGameSettings } from './hooks/useGameSettings';
import { useHashRoute } from './hooks/useHashRoute';
import { useLocalGame } from './hooks/useLocalGame';
import { useMaiaEngine } from './hooks/useMaiaEngine';
import { useStockfish } from './hooks/useStockfish';
import { useTheme } from './hooks/useTheme';
import { useUserProfile } from './hooks/useUserProfile';
import { useAndroidBackButton } from './hooks/useAndroidBackButton';
import { useOpeningProgress } from './hooks/useOpeningProgress';
import type { BotLevelId } from './types/chess';
import { applyPieceSetStyles } from './utils/pieceSets';
import { prefetchStudiesCatalog } from './utils/studioApi';
import { hasPersistedBotGame } from './utils/botGameStorage';
import { hasPersistedLocalGame } from './utils/localGameStorage';
import { useTimeControlSetting } from './utils/timeControlStore';
import { useVariantSetting } from './utils/gameVariantStore';

export function App() {
  const { theme, setTheme, accentColor, setAccentColor } = useTheme();
  const { settings, setBoardThemeId, setPieceSetId, updateSetting } = useGameSettings();
  const engine = useStockfish(settings.reviewDepth);
  const maia = useMaiaEngine();
  const { timeControlId, setTimeControlId } = useTimeControlSetting();
  const { variant, setVariant } = useVariantSetting();
  const { showSplash, splashClosing, splashProgress } = useBootSplash();

  const [hasActiveGameFlag, setHasActiveGameFlag] = useState(() => hasPersistedBotGame());
  const [hasActiveLocalGame, setHasActiveLocalGame] = useState(() => hasPersistedLocalGame());
  const [isLearnLessonOpen, setIsLearnLessonOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [isPlayersOpen, setIsPlayersOpen] = useState(false);
  const [isImportGameLoaded, setIsImportGameLoaded] = useState(false);
  const [isOpeningTrainerOpen, setIsOpeningTrainerOpen] = useState(false);
  const [isArchiveGameOpen, setIsArchiveGameOpen] = useState(false);
  const [isProfileGameOpen, setIsProfileGameOpen] = useState(false);
  const [analysisSeed, setAnalysisSeed] = useState<{ id: number; fen?: string; pgn?: string } | null>(
    null
  );
  const [editorInitialFen, setEditorInitialFen] = useState<string | null>(null);
  const { activeView, route, navDir, navigateTo, navigateToPath, goBack } =
    useHashRoute(hasActiveGameFlag, hasActiveLocalGame);
  const profile = useUserProfile(activeView === 'profile');
  const localGame = useLocalGame({
    settings,
    engine,
    onGameStarted: () => {
      setHasActiveLocalGame(true);
      navigateTo('local');
    },
  });
  const { progress: openingProgress } = useOpeningProgress();
  const dueOpeningsCount = Object.values(openingProgress.lines).filter(
    (entry) => entry.nextReviewAt <= Date.now()
  ).length;

  useAndroidBackButton();

  const isBoardLayout =
    activeView === 'game' ||
    activeView === 'local' ||
    (activeView === 'puzzles' && route.puzzleMode !== null) ||
    (activeView === 'learn' && isLearnLessonOpen) ||
    (activeView === 'openings' && isOpeningTrainerOpen) ||
    (activeView === 'studio' && isStudioOpen) ||
    (activeView === 'archive' && isArchiveGameOpen) ||
    (activeView === 'profile' && isProfileGameOpen) ||
    (activeView === 'import' && isImportGameLoaded) ||
    (activeView === 'players' && isPlayersOpen) ||
    activeView === 'analysis' ||
    activeView === 'editor';

  const handleMobileBack = useCallback(() => {
    if (activeView === 'local') goBack('bots/pass');
    else if (activeView === 'game') goBack('bots');
    else if (activeView === 'import') goBack('more');
    else if (activeView === 'analysis') goBack('more');
    else if (activeView === 'puzzles' && route.puzzleMode) goBack('puzzles');
    else if (activeView === 'editor') goBack('analysis');
    else if (activeView === 'studio' && route.studioId) goBack('studio');
    else if (activeView === 'players' && route.playerGameId) {
      goBack(`players/${route.playerPlatform}/${route.playerUsername}`);
    } else if (activeView === 'players' && route.playerUsername) {
      goBack('players');
    } else if (
      activeView === 'archive' &&
      route.archiveTournamentId &&
      route.archiveGameId &&
      route.archivePlayerId
    ) {
      goBack(`archive/tournament/${route.archiveTournamentId}/${route.archivePlayerId}`);
    } else if (activeView === 'archive' && route.archiveTournamentId && route.archivePlayerId) {
      goBack(`archive/tournament/${route.archiveTournamentId}`);
    } else if (activeView === 'archive' && route.archiveTournamentId) {
      goBack('archive');
    } else if (activeView === 'archive' && route.archiveGameId && route.archivePlayerId) {
      goBack(`archive/${route.archivePlayerId}`);
    } else if (activeView === 'archive' && route.archivePlayerId) {
      goBack('archive');
    } else if (activeView === 'profile' && route.profileGameUid) {
      goBack('profile');
    } else if (activeView === 'learn' && route.learnLevelId) {
      goBack(`learn/${route.learnCategoryId}/${route.learnLessonId}`);
    } else if (activeView === 'openings' && route.openingCourseId === 'review') {
      goBack('openings');
    } else if (activeView === 'openings' && route.openingSectionId) {
      goBack(`openings/${route.openingCourseId}`);
    } else if (activeView === 'openings' && route.openingCourseId) {
      goBack('openings');
    } else goBack('');
  }, [activeView, goBack, route.archiveGameId, route.archivePlayerId, route.archiveTournamentId, route.learnCategoryId, route.learnLessonId, route.learnLevelId, route.openingCourseId, route.openingSectionId, route.profileGameUid, route.studioId, route.playerGameId, route.playerPlatform, route.playerUsername, route.puzzleMode]);

  const handleGameStarted = useCallback(() => {
    setHasActiveGameFlag(true);
    navigateTo('game');
  }, [navigateTo]);

  const openInAnalysis = useCallback(
    (seed: { fen?: string; pgn?: string }) => {
      setAnalysisSeed({ id: Date.now(), ...seed });
      navigateTo('analysis');
    },
    [navigateTo]
  );

  const openEditor = useCallback(
    (fen?: string) => {
      setEditorInitialFen(fen ?? null);
      navigateTo('editor');
    },
    [navigateTo]
  );

  const openPassAndPlay = useCallback(() => {
    if (localGame.hasActiveGame) {
      navigateTo('local');
      return;
    }
    localGame.startGame({
      mode: 'pass',
      variant,
      timeControlId,
      passViewMode: localGame.passViewMode,
    });
  }, [localGame, navigateTo, timeControlId, variant]);

  const game = useBotGame({
    settings,
    engine,
    isGameViewActive: activeView === 'game',
    onGameStarted: handleGameStarted,
  });

  useEffect(() => {
    applyPieceSetStyles(settings.pieceSetId);
  }, [settings.pieceSetId]);

  useEffect(() => {
    if (
      (activeView === 'bots' && route.botsMode === 'maia') ||
      (activeView === 'game' && game.currentBot.engineType === 'maia')
    ) {
      maia.preload();
    }
  }, [activeView, game.currentBot.engineType, maia.preload, route.botsMode]);

  // Drop a consumed analysis seed when leaving the Analysis tab so re-entering
  // it later doesn't reopen the previously imported game.
  useEffect(() => {
    if (activeView !== 'analysis') {
      setAnalysisSeed(null);
    }
  }, [activeView]);

  const didPrefetchStudioCatalogRef = useRef(false);
  useEffect(() => {
    if (!engine.isEngineReady || didPrefetchStudioCatalogRef.current) return;
    didPrefetchStudioCatalogRef.current = true;
    void prefetchStudiesCatalog();
  }, [engine.isEngineReady]);

  const didPreloadMaiaRef = useRef(false);
  useEffect(() => {
    if (showSplash || !engine.isEngineReady || didPreloadMaiaRef.current) return;
    didPreloadMaiaRef.current = true;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return;
    const timer = window.setTimeout(() => {
      maia.preload();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [engine.isEngineReady, maia.preload, showSplash]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.rawPath]);

  const handlePlayBot = useCallback(
    (selectedId: BotLevelId) => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      game.startNewGame(selectedId, game.colorChoice, { timeControlId, variant });
    },
    [game, timeControlId, variant]
  );

  const handlePlayMaia = useCallback(
    (elo: number) => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      game.setMaiaElo(elo);
      game.startNewGame('maia', game.colorChoice, {
        timeControlId,
        variant: 'standard',
        maiaElo: elo,
      });
    },
    [game, timeControlId]
  );

  const primaryProfileAccount =
    profile.accounts.find((a) => Boolean(a.avatarUrl)) ??
    profile.accounts.find((a) => a.platform === 'chesscom') ??
    profile.accounts[0] ??
    null;

  return (
    <div className="lm-app">
      <TopNav
        activeView={activeView}
        onSelectView={navigateTo}
        hasActiveGame={game.hasActiveGame}
        hasActiveLocalGame={localGame.hasActiveGame}
        isEngineReady={engine.isEngineReady}
        currentBotName={game.currentBot.name}
        hideBottomNav={isBoardLayout}
        hideMobileHeader={isBoardLayout}
        onBack={handleMobileBack}
        profileAccount={primaryProfileAccount}
      />

      <main
        className={`lm-main ${
          isBoardLayout
            ? 'lm-main--game'
            : activeView === 'learn' || activeView === 'openings' || activeView === 'import' || activeView === 'studio' || activeView === 'archive' || activeView === 'profile' || activeView === 'players'
              ? ''
              : 'lm-main--lobby'
        } ${
          activeView === 'editor' && isBoardLayout
            ? 'lm-main--scroll-board'
            : ''
        }`.trim()}>
        <div key={activeView} className={`lm-view lm-view--${navDir}`}>
          {activeView === 'home' ? (
            <HomePage
              hasActiveGame={game.hasActiveGame}
              currentBot={game.currentBot}
              isEngineReady={engine.isEngineReady}
              hasLinkedAccounts={profile.accounts.length > 0}
              isBannerDismissed={profile.bannerDismissed}
              onPlayBots={() => navigateTo('bots')}
              onResumeGame={() => navigateTo('game')}
              onOpenPuzzles={() => navigateTo('puzzles')}
              onOpenLearn={() => navigateTo('learn')}
              onOpenOpenings={() => navigateTo('openings')}
              onOpenStudio={() => navigateTo('studio')}
              onOpenArchive={() => navigateTo('archive')}
              onOpenMore={() => navigateTo('more')}
              onOpenProfile={() => navigateTo('profile')}
              onDismissBanner={profile.dismissBanner}
              onOpenAnalysis={() => navigateTo('analysis')}
              onOpenImport={() => navigateTo('import')}
              onOpenEditor={() => openEditor()}
              onOpenPlayers={() => navigateTo('players')}
              onOpenPassAndPlay={openPassAndPlay}
              hasActiveLocalGame={localGame.hasActiveGame}
              onResumeLocalGame={() => navigateTo('local')}
            />
          ) : activeView === 'more' ? (
            <MorePage
              onOpenSettings={() => navigateTo('settings')}
              onOpenImport={() => navigateTo('import')}
              onOpenOpenings={() => navigateTo('openings')}
              onOpenAnalysis={() => navigateTo('analysis')}
              onOpenEditor={() => openEditor()}
              onOpenArchive={() => navigateTo('archive')}
              onOpenPlayers={() => navigateTo('players')}
              onOpenProfile={() => navigateTo('profile')}
              onOpenStudio={() => navigateTo('studio')}
              onOpenPassAndPlay={openPassAndPlay}
              accounts={profile.accounts}
              theme={theme}
              onSetTheme={setTheme}
              soundEnabled={settings.soundEnabled}
              onToggleSound={() => updateSetting('soundEnabled', !settings.soundEnabled)}
              dueOpeningsCount={dueOpeningsCount}
            />
          ) : activeView === 'settings' ? (
            <SettingsPage
              theme={theme}
              onSetTheme={setTheme}
              accentColor={accentColor}
              onSetAccentColor={setAccentColor}
              settings={settings}
              onSetBoardThemeId={setBoardThemeId}
              onSetPieceSetId={setPieceSetId}
              onUpdateSetting={updateSetting}
              hasActiveGame={game.hasActiveGame}
              onBack={() => navigateTo(game.hasActiveGame ? 'game' : 'home')}
            />
          ) : activeView === 'puzzles' ? (
            <PuzzlesRouter
              mode={route.puzzleMode}
              settings={settings}
              isEngineReady={engine.isEngineReady}
              evalInfo={engine.evalInfo}
              evaluatePosition={engine.evaluatePosition}
              onSelectMode={(mode) => {
                navigateToPath(mode ? `puzzles/${mode}` : 'puzzles');
              }}
              onOpenInAnalysis={(fen) => openInAnalysis({ fen })}
            />
          ) : activeView === 'learn' ? (
            <LearnWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              routeCategoryId={route.learnCategoryId}
              routeLessonId={route.learnLessonId}
              routeLevelId={route.learnLevelId}
              onLearnRouteChange={(catId, lessonId, levelId) => {
                const parts = ['learn'];
                if (catId) parts.push(encodeURIComponent(catId));
                if (lessonId) parts.push(encodeURIComponent(lessonId));
                if (levelId) parts.push(encodeURIComponent(levelId));
                navigateToPath(parts.join('/'));
              }}
              onGoBack={goBack}
              onLessonActiveChange={setIsLearnLessonOpen}
            />
          ) : activeView === 'openings' ? (
            <OpeningsWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              routeCourseId={route.openingCourseId}
              routeTarget={route.openingSectionId}
              onOpeningsRouteChange={(courseId, target) => {
                const parts = ['openings'];
                if (courseId) parts.push(encodeURIComponent(courseId));
                if (target) parts.push(encodeURIComponent(target));
                navigateToPath(parts.join('/'));
              }}
              onGoBack={goBack}
              onTrainerActiveChange={setIsOpeningTrainerOpen}
              onPlayVsBot={(moves, side, startFen) => {
                game.startGameFromMoves(moves, side, undefined, startFen);
              }}
            />
          ) : activeView === 'studio' ? (
            <StudioWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              routeStudyId={route.studioId}
              onStudyRouteChange={(studyId) => {
                navigateToPath(studyId ? `studio/${encodeURIComponent(studyId)}` : 'studio');
              }}
              onExitStudy={() => goBack('studio')}
              onStudioActiveChange={setIsStudioOpen}
            />
          ) : activeView === 'archive' ? (
            <ArchiveWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              routeTournamentId={route.archiveTournamentId}
              routePlayerId={route.archivePlayerId}
              routeGameId={route.archiveGameId}
              onArchiveRouteChange={(playerId, gameId, tournamentId) => {
                const parts = ['archive'];
                if (tournamentId) {
                  parts.push('tournament', encodeURIComponent(tournamentId));
                  if (playerId) parts.push(encodeURIComponent(playerId));
                  if (gameId) parts.push(encodeURIComponent(gameId));
                } else {
                  if (playerId) parts.push(encodeURIComponent(playerId));
                  if (gameId) parts.push(encodeURIComponent(gameId));
                }
                navigateToPath(parts.join('/'));
              }}
              onGoBack={goBack}
              onGameActiveChange={setIsArchiveGameOpen}
              onPlayVsBot={(moves, side, startFen) => {
                game.startGameFromMoves(moves, side, undefined, startFen);
              }}
              onOpenInAnalysis={(pgn) => openInAnalysis({ pgn })}
            />
          ) : activeView === 'players' ? (
            <PlayersWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              routePlatform={route.playerPlatform}
              routeUsername={route.playerUsername}
              routeGameId={route.playerGameId}
              onPlayersRouteChange={(platform, username, gameId) => {
                const parts = ['players'];
                if (platform) parts.push(encodeURIComponent(platform));
                if (username) parts.push(encodeURIComponent(username));
                if (gameId) parts.push(encodeURIComponent(gameId));
                navigateToPath(parts.join('/'));
              }}
              onGoBack={goBack}
              onPlayerActiveChange={setIsPlayersOpen}
              onPlayVsBot={(moves, side, startFen) => {
                game.startGameFromMoves(moves, side, undefined, startFen);
              }}
              onOpenInAnalysis={(pgn) => openInAnalysis({ pgn })}
            />
          ) : activeView === 'profile' ? (
            <ProfileWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              profile={profile}
              routeGameUid={route.profileGameUid}
              onProfileRouteChange={(gameUid) => {
                navigateToPath(
                  gameUid ? `profile/${encodeURIComponent(gameUid)}` : 'profile'
                );
              }}
              onGoBack={goBack}
              onGameActiveChange={setIsProfileGameOpen}
              onPlayVsBot={(moves, side, startFen) => {
                game.startGameFromMoves(moves, side, undefined, startFen);
              }}
              onOpenInAnalysis={(pgn) => openInAnalysis({ pgn })}
            />
          ) : activeView === 'import' ? (
            <ImportPgnWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              onGameLoadedChange={setIsImportGameLoaded}
              onBack={() => goBack('more')}
            />
          ) : activeView === 'analysis' ? (
            <AnalysisWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              initialSeed={analysisSeed}
              defaultPlayerName={
                profile.accounts.find((a) => a.platform === 'lichess')?.username ?? ''
              }
              onOpenEditor={(fen) => openEditor(fen)}
              onBack={() => goBack('more')}
            />
          ) : activeView === 'editor' ? (
            <BoardEditorWorkspace
              settings={settings}
              initialFen={editorInitialFen}
              onAnalyzePosition={(fen) => openInAnalysis({ fen })}
              onPlayVsBotFromFen={(fen, side, botId) => {
                game.startGameFromFen(fen, side, botId);
              }}
              onBack={() => goBack('analysis')}
            />
          ) : activeView === 'bots' ? (
            <BotLobby
              colorChoice={game.colorChoice}
              onChangeColorChoice={game.setColorChoice}
              onPlayBot={handlePlayBot}
              onPlayMaia={handlePlayMaia}
              maiaElo={game.maiaElo}
              onChangeMaiaElo={game.setMaiaElo}
              isEngineReady={engine.isEngineReady}
              maiaStatus={maia.status}
              maiaProgress={maia.progress}
              timeControlId={timeControlId}
              onChangeTimeControlId={setTimeControlId}
              variant={variant}
              onChangeVariant={setVariant}
              initialMode={route.botsMode ?? 'masters'}
              onModeChange={(nextMode) => {
                navigateToPath(nextMode === 'masters' ? 'bots' : `bots/${nextMode}`);
              }}
              passViewMode={localGame.passViewMode}
              onChangePassViewMode={localGame.setPassViewMode}
              hasActiveLocalGame={localGame.hasActiveGame}
              onStartPassAndPlay={openPassAndPlay}
              onResumePassAndPlay={() => navigateTo('local')}
            />
          ) : activeView === 'local' ? (
            <LocalGameWorkspace
              localGame={localGame}
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              onUpdateSetting={updateSetting}
              onOpenInAnalysis={(fen) => openInAnalysis({ fen })}
              onBackToLobby={() => navigateToPath('bots/pass')}
            />
          ) : (
            <GameWorkspace
              game={game}
              settings={settings}
              isEngineReady={engine.isEngineReady}
              profileAccount={primaryProfileAccount}
              onUpdateSetting={updateSetting}
              onOpenInAnalysis={(fen) => openInAnalysis({ fen })}
              onPickAnotherBot={() => navigateTo('bots')}
              onBack={() => goBack('bots')}
            />
          )}
        </div>
      </main>

      {showSplash && <SplashScreen progress={splashProgress} closing={splashClosing} />}
    </div>
  );
}

export default App;
import { useCallback, useEffect, useState } from 'react';
import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { BotLobby } from './components/BotLobby';
import { GameWorkspace } from './components/GameWorkspace';
import { HomePage } from './components/HomePage';
import { ImportPgnWorkspace } from './components/ImportPgnWorkspace';
import { LearnWorkspace } from './components/LearnWorkspace';
import { MorePage } from './components/MorePage';
import { OpeningsWorkspace } from './components/OpeningsWorkspace';
import { PuzzleWorkspace } from './components/PuzzleWorkspace';
import { SettingsPage } from './components/SettingsPage';
import { SplashScreen } from './components/SplashScreen';
import { StudioWorkspace } from './components/StudioWorkspace';
import { TopNav } from './components/TopNav';
import { useBootSplash } from './hooks/useBootSplash';
import { useBotGame } from './hooks/useBotGame';
import { useGameSettings } from './hooks/useGameSettings';
import { useHashRoute } from './hooks/useHashRoute';
import { useStockfish } from './hooks/useStockfish';
import { useTheme } from './hooks/useTheme';
import { useAndroidBackButton } from './hooks/useAndroidBackButton';
import type { BotLevelId } from './types/chess';
import { applyPieceSetStyles } from './utils/pieceSets';

export function App() {
  const { theme, setTheme } = useTheme();
  const { settings, setBoardThemeId, setPieceSetId, updateSetting } = useGameSettings();
  const engine = useStockfish();
  const { showSplash, splashClosing, splashProgress } = useBootSplash({
    isAllEnginesReady: engine.isAllEnginesReady,
    engineProgress: engine.engineProgress,
  });

  const [hasActiveGameFlag, setHasActiveGameFlag] = useState(false);
  const [isLearnLessonOpen, setIsLearnLessonOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [isImportGameLoaded, setIsImportGameLoaded] = useState(false);
  const [isOpeningTrainerOpen, setIsOpeningTrainerOpen] = useState(false);
  const { activeView, route, navDir, navigateTo, navigateToPath, goBack } =
    useHashRoute(hasActiveGameFlag);

  useAndroidBackButton();

  const isBoardLayout =
    activeView === 'game' ||
    activeView === 'puzzles' ||
    (activeView === 'learn' && isLearnLessonOpen) ||
    (activeView === 'openings' && isOpeningTrainerOpen) ||
    (activeView === 'studio' && isStudioOpen) ||
    (activeView === 'import' && isImportGameLoaded) ||
    activeView === 'analysis';

  const handleMobileBack = useCallback(() => {
    if (activeView === 'game') goBack('bots');
    else if (activeView === 'import') goBack('more');
    else if (activeView === 'analysis') goBack('more');
    else if (activeView === 'studio' && route.studioId) goBack('studio');
    else if (activeView === 'learn' && route.learnLevelId) {
      goBack(`learn/${route.learnCategoryId}/${route.learnLessonId}`);
    } else if (activeView === 'openings' && route.openingCourseId === 'review') {
      goBack('openings');
    } else if (activeView === 'openings' && route.openingSectionId) {
      goBack(`openings/${route.openingCourseId}`);
    } else if (activeView === 'openings' && route.openingCourseId) {
      goBack('openings');
    } else goBack('');
  }, [activeView, goBack, route.learnCategoryId, route.learnLessonId, route.learnLevelId, route.openingCourseId, route.openingSectionId, route.studioId]);

  const handleGameStarted = useCallback(() => {
    setHasActiveGameFlag(true);
    navigateTo('game');
  }, [navigateTo]);

  const game = useBotGame({
    settings,
    engine,
    isGameViewActive: activeView === 'game',
    onGameStarted: handleGameStarted,
  });

  useEffect(() => {
    applyPieceSetStyles(settings.pieceSetId);
  }, [settings.pieceSetId]);

  const handlePlayBot = useCallback(
    (selectedId: BotLevelId) => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      game.startNewGame(selectedId, game.colorChoice);
    },
    [game]
  );

  return (
    <div className="lm-app">
      <TopNav
        activeView={activeView}
        onSelectView={navigateTo}
        hasActiveGame={game.hasActiveGame}
        isEngineReady={engine.isEngineReady}
        currentBotName={game.currentBot.name}
        hideBottomNav={isBoardLayout}
        onBack={handleMobileBack}
      />

      <main
        className={`lm-main ${
          isBoardLayout
            ? 'lm-main--game'
            : activeView === 'learn' || activeView === 'openings' || activeView === 'import' || activeView === 'studio'
              ? ''
              : 'lm-main--lobby'
        }`.trim()}>
        <div key={activeView} className={`lm-view ${isBoardLayout ? '' : `lm-view--${navDir}`}`.trim()}>
          {activeView === 'home' ? (
            <HomePage
              hasActiveGame={game.hasActiveGame}
              currentBot={game.currentBot}
              isEngineReady={engine.isEngineReady}
              onPlayBots={() => navigateTo('bots')}
              onResumeGame={() => navigateTo('game')}
              onOpenPuzzles={() => navigateTo('puzzles')}
              onOpenLearn={() => navigateTo('learn')}
              onOpenOpenings={() => navigateTo('openings')}
              onOpenStudio={() => navigateTo('studio')}
              onOpenMore={() => navigateTo('more')}
            />
          ) : activeView === 'more' ? (
            <MorePage
              onOpenSettings={() => navigateTo('settings')}
              onOpenImport={() => navigateTo('import')}
              onOpenOpenings={() => navigateTo('openings')}
              onOpenAnalysis={() => navigateTo('analysis')}
            />
          ) : activeView === 'settings' ? (
            <SettingsPage
              theme={theme}
              onSetTheme={setTheme}
              settings={settings}
              onSetBoardThemeId={setBoardThemeId}
              onSetPieceSetId={setPieceSetId}
              onUpdateSetting={updateSetting}
              hasActiveGame={game.hasActiveGame}
              onBack={() => navigateTo(game.hasActiveGame ? 'game' : 'home')}
            />
          ) : activeView === 'puzzles' ? (
            <PuzzleWorkspace
              settings={settings}
              isEngineReady={engine.isEngineReady}
              evalInfo={engine.evalInfo}
              evaluatePosition={engine.evaluatePosition}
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
              onPlayVsBot={(moves, side) => {
                game.startGameFromMoves(moves, side);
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
          ) : activeView === 'import' ? (
            <ImportPgnWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              onGameLoadedChange={setIsImportGameLoaded}
            />
          ) : activeView === 'analysis' ? (
            <AnalysisWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
            />
          ) : activeView === 'bots' ? (
            <BotLobby
              colorChoice={game.colorChoice}
              onChangeColorChoice={game.setColorChoice}
              onPlayBot={handlePlayBot}
              isEngineReady={engine.isEngineReady}
            />
          ) : (
            <GameWorkspace
              game={game}
              settings={settings}
              isEngineReady={engine.isEngineReady}
              onPickAnotherBot={() => navigateTo('bots')}
            />
          )}
        </div>
      </main>

      {showSplash && <SplashScreen progress={splashProgress} closing={splashClosing} />}
    </div>
  );
}

export default App;
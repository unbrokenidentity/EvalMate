import { useCallback, useEffect, useState } from 'react';
import { BotLobby } from './components/BotLobby';
import { GameWorkspace } from './components/GameWorkspace';
import { HomePage } from './components/HomePage';
import { ImportPgnWorkspace } from './components/ImportPgnWorkspace';
import { LearnWorkspace } from './components/LearnWorkspace';
import { MorePage } from './components/MorePage';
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
  const { activeView, navDir, navigateTo } = useHashRoute(hasActiveGameFlag);

  const isBoardLayout =
    activeView === 'game' ||
    activeView === 'puzzles' ||
    (activeView === 'learn' && isLearnLessonOpen) ||
    (activeView === 'studio' && isStudioOpen) ||
    (activeView === 'import' && isImportGameLoaded);

  const handleMobileBack = useCallback(() => {
    if (activeView === 'game') navigateTo('bots');
    else if (activeView === 'import') navigateTo('more');
    else navigateTo('home');
  }, [activeView, navigateTo]);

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
            : activeView === 'learn' || activeView === 'import' || activeView === 'studio'
              ? ''
              : 'lm-main--lobby'
        }`.trim()}
      >
        <div key={activeView} className={`lm-view lm-view--${navDir}`}>
          {activeView === 'home' ? (
            <HomePage
              hasActiveGame={game.hasActiveGame}
              currentBot={game.currentBot}
              isEngineReady={engine.isEngineReady}
              onPlayBots={() => navigateTo('bots')}
              onResumeGame={() => navigateTo('game')}
              onOpenPuzzles={() => navigateTo('puzzles')}
              onOpenLearn={() => navigateTo('learn')}
              onOpenStudio={() => navigateTo('studio')}
              onOpenMore={() => navigateTo('more')}
            />
          ) : activeView === 'more' ? (
            <MorePage onOpenSettings={() => navigateTo('settings')} onOpenImport={() => navigateTo('import')} />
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
              onLessonActiveChange={setIsLearnLessonOpen}
            />
          ) : activeView === 'studio' ? (
            <StudioWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              onStudioActiveChange={setIsStudioOpen}
            />
          ) : activeView === 'import' ? (
            <ImportPgnWorkspace
              settings={settings}
              engine={engine}
              isEngineReady={engine.isEngineReady}
              onGameLoadedChange={setIsImportGameLoaded}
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

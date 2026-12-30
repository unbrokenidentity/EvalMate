import { useMemo } from 'react';
import type { GameSettings } from '../../hooks/useGameSettings';
import type { useStockfish } from '../../hooks/useStockfish';
import { useI18n } from '../../i18n/locales';
import type { ArchiveGameEntry, ArchivePlayerMeta } from '../../types/archive';
import type { GameResult } from '../../types/profile';
import { buildArchiveGamePgn } from '../../utils/archiveDb';
import { GameViewer, type ViewerGame } from '../GameViewer';
import { ArchivePlayerAvatar } from './ArchivePlayersLobby';

type Engine = ReturnType<typeof useStockfish>;

interface ArchiveGameViewerProps {
  player: ArchivePlayerMeta;
  game: ArchiveGameEntry;
  hasPrevGame: boolean;
  hasNextGame: boolean;
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onPrevGame: () => void;
  onNextGame: () => void;
  onBackToGames: () => void;
  onBackToPlayerGames: () => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: 'w' | 'b',
    startFen?: string
  ) => void;
  onOpenInAnalysis?: (pgn: string) => void;
}

function toViewerResult(result: string): GameResult {
  if (result === '1-0' || result === '0-1' || result === '1/2-1/2') return result;
  return '*';
}

export function ArchiveGameViewer({
  player,
  game,
  hasPrevGame,
  hasNextGame,
  settings,
  engine,
  isEngineReady,
  onPrevGame,
  onNextGame,
  onBackToGames,
  onBackToPlayerGames,
  onPlayVsBot,
  onOpenInAnalysis,
}: ArchiveGameViewerProps) {
  const { lang, t } = useI18n();

  const viewerGame = useMemo<ViewerGame>(
    () => ({
      uid: `archive:${player.id}:${game.id}`,
      pgn: buildArchiveGamePgn(game),
      white: game.white,
      black: game.black,
      whiteElo: game.whiteElo || undefined,
      blackElo: game.blackElo || undefined,
      result: toViewerResult(game.result),
      playerSide: game.playerSide,
    }),
    [game, player.id]
  );

  return (
    <GameViewer
      game={viewerGame}
      backIcon={
        <ArchivePlayerAvatar
          key={player.id}
          player={player}
          className="lm-archive-avatar--sm"
        />
      }
      backLabel={player.name[lang]}
      headerMeta={
        <>
          {game.eco && <span className="lm-rating">{game.eco}</span>}
          <span className="truncate text-xs text-[var(--text-muted)]">
            {[game.year, game.event, game.opening].filter(Boolean).join(' · ') || game.result}
          </span>
        </>
      }
      statusLabel={game.opening || game.event || t('Game archive')}
      onBack={onBackToGames}
      onParseErrorBack={onBackToPlayerGames}
      secondaryActionLabel={t('All games')}
      onSecondaryAction={onBackToPlayerGames}
      hasPrevGame={hasPrevGame}
      hasNextGame={hasNextGame}
      onPrevGame={onPrevGame}
      onNextGame={onNextGame}
      settings={settings}
      engine={engine}
      isEngineReady={isEngineReady}
      onPlayVsBot={onPlayVsBot}
      onOpenInAnalysis={onOpenInAnalysis}
    />
  );
}

import { ArrowLeft, Calendar, ChevronRight, MapPin, Trophy, Users } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { ArchivePlayerMeta, ArchiveTournamentMeta } from '../../types/archive';
import { ArchivePlayerAvatar } from './ArchivePlayersLobby';
import { TournamentCover } from './TournamentCover';

interface ArchiveTournamentViewProps {
  tournament: ArchiveTournamentMeta;
  playersById: Map<string, ArchivePlayerMeta>;
  onBack: () => void;
  onSelectPlayer: (playerId: string) => void;
}

export function ArchiveTournamentView({
  tournament,
  playersById,
  onBack,
  onSelectPlayer,
}: ArchiveTournamentViewProps) {
  const { lang, t } = useI18n();

  const participants = tournament.players
    .map((tp) => {
      const meta = playersById.get(tp.id);
      return meta ? { tp, meta } : null;
    })
    .filter((item): item is { tp: (typeof tournament.players)[number]; meta: ArchivePlayerMeta } =>
      Boolean(item)
    );

  const dateLabel =
    tournament.dateFrom && tournament.dateTo && tournament.dateFrom !== tournament.dateTo
      ? `${tournament.dateFrom} – ${tournament.dateTo}`
      : tournament.dateFrom || (tournament.year ? String(tournament.year) : null);

  return (
    <div className="lm-learn lm-studio-lobby lm-tab-enter">
      <section className="lm-panel">
        <div className="lm-panel-header">
          <button type="button" onClick={onBack} className="lm-btn lm-btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('Games Archive')}</span>
          </button>
          <span className="lm-rating">
            {t('{count} games', { count: tournament.gamesCount })}
          </span>
        </div>

        <div className="lm-tour-hero">
          <div className="lm-tour-hero-media">
            <TournamentCover
              tournament={tournament}
              playersById={playersById}
              variant="hero"
            />
          </div>

          <div className="lm-tour-hero-info">
            <h1 className="lm-lobby-title">{tournament.name}</h1>

            <div className="lm-tour-hero-meta">
              {dateLabel && (
                <span className="lm-tour-meta-pill">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>{dateLabel}</span>
                </span>
              )}
              {tournament.location && (
                <span className="lm-tour-meta-pill">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{tournament.location}</span>
                </span>
              )}
              {tournament.tc && (
                <span className="lm-tour-meta-pill">
                  <Trophy className="h-3.5 w-3.5" />
                  <span>{tournament.tc}</span>
                </span>
              )}
              <span className="lm-tour-meta-pill">
                <Users className="h-3.5 w-3.5" />
                <span>{t('{count} players', { count: participants.length })}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="lm-panel">
        <div className="lm-panel-header">
          <span>{t('Players')}</span>
          <span className="lm-muted normal-case tracking-normal">
            {participants.length}
          </span>
        </div>

        {participants.length === 0 ? (
          <div className="lm-empty py-8">{t('No players found.')}</div>
        ) : (
          <ul className="lm-bot-list">
            {participants.map(({ tp, meta }) => (
              <li key={meta.id} className="lm-bot-row">
                <ArchivePlayerAvatar key={meta.id} player={meta} />

                <button
                  type="button"
                  onClick={() => onSelectPlayer(meta.id)}
                  className="lm-archive-row-trigger"
                >
                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>{meta.name[lang]}</span>
                      <span className="lm-rating">
                        {t('{count} games', { count: tp.gamesCount })}
                      </span>
                    </div>
                    <div className="lm-bot-desc">
                      +{tp.w} ={tp.d} -{tp.l}
                    </div>
                  </div>
                </button>

                <div className="lm-bot-meta">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(meta.id)}
                    className="lm-btn lm-btn-sm lm-btn-primary"
                  >
                    <span>{t('Open')}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
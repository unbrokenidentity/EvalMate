import { BarChart3, Flag, Handshake, LayoutGrid, RotateCcw, Trophy, X } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { BotPreset } from '../types/chess';
import { Modal } from './Modal';

interface GameOverModalProps {
  open: boolean;
  outcome: 'win' | 'loss' | 'draw';
  reason: string;
  bot: BotPreset;
  onReviewGame: () => void;
  onPlayAgain: () => void;
  onPickAnotherBot: () => void;
  onClose: () => void;
}

export function GameOverModal({
  open,
  outcome,
  reason,
  bot,
  onReviewGame,
  onPlayAgain,
  onPickAnotherBot,
  onClose,
}: GameOverModalProps) {
  const { t } = useI18n();
  const Icon = outcome === 'win' ? Trophy : outcome === 'loss' ? Flag : Handshake;
  const title = outcome === 'win' ? t('You won!') : outcome === 'loss' ? t('You lost') : t('Draw');
  const translatedReason = t(reason);
  const subtitle =
    outcome === 'win'
      ? t('{reason} vs {name} · {elo} · {style}', {
          reason: translatedReason,
          name: bot.name,
          elo: bot.eloLabel,
          style: t(bot.styleLabel),
        })
      : t('{reason} · vs {name} ({elo})', {
          reason: translatedReason,
          name: bot.name,
          elo: bot.eloLabel,
        });

  return (
    <Modal open={open} onClose={onClose} label={t('Game over')} variant="compact">
      <button
        type="button"
        onClick={onClose}
        className="lm-dialog-close"
        aria-label={t('Close')}
        title={t('Close')}
      >
        <X className="h-4 w-4" />
      </button>
      <div className="lm-dialog-body">
        <div className="lm-win-icon">
          <Icon className="h-7 w-7" />
        </div>

        <h2 className="lm-win-title">{title}</h2>
        <p className="lm-win-sub">{subtitle}</p>

        <div className="lm-win-actions">
          <button type="button" onClick={onReviewGame} className="lm-btn lm-btn-primary">
            <BarChart3 className="h-4 w-4" />
            <span>{t('Review game')}</span>
          </button>

          <div className="lm-win-row">
            <button type="button" onClick={onPlayAgain} className="lm-btn lm-btn-secondary">
              <RotateCcw className="h-4 w-4" />
              <span>{t('Play again')}</span>
            </button>
            <button type="button" onClick={onPickAnotherBot} className="lm-btn lm-btn-secondary">
              <LayoutGrid className="h-4 w-4" />
              <span>{t('All bots')}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
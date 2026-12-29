import { BarChart3, Flag, Handshake, LayoutGrid, RotateCcw, Trophy, X } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { GameVariant } from '../types/gameVariants';
import { Modal } from './Modal';

interface LocalGameOverModalProps {
  open: boolean;
  winner: 'w' | 'b' | null;
  reason: string;
  variant: GameVariant;
  onReviewGame: () => void;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
  onClose: () => void;
}

export function LocalGameOverModal({
  open,
  winner,
  reason,
  variant,
  onReviewGame,
  onPlayAgain,
  onBackToLobby,
  onClose,
}: LocalGameOverModalProps) {
  const { t } = useI18n();
  const Icon = winner === null ? Handshake : reason === 'By resignation' ? Flag : Trophy;
  const title =
    winner === 'w' ? t('White won!') : winner === 'b' ? t('Black won!') : t('Draw');
  const translatedReason = t(reason);
  const variantLabel = variant === 'chess960' ? t('Chess960') : t('Standard');
  const subtitle = t('{reason} · {variant}', {
    reason: translatedReason,
    variant: variantLabel,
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
            <button type="button" onClick={onBackToLobby} className="lm-btn lm-btn-secondary">
              <LayoutGrid className="h-4 w-4" />
              <span>{t('Back to lobby')}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
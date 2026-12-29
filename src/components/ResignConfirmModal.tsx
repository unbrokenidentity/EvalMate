import { Flag } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { BotPreset } from '../types/chess';
import { Modal } from './Modal';

interface ResignConfirmModalProps {
  open: boolean;
  bot?: BotPreset;
  title?: string;
  subtitle?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ResignConfirmModal({
  open,
  bot,
  title,
  subtitle,
  onConfirm,
  onCancel,
}: ResignConfirmModalProps) {
  const { t } = useI18n();
  const resolvedTitle = title ?? (bot ? t('Resign game?') : t('Confirm resignation'));
  const resolvedSubtitle =
    subtitle ??
    (bot
      ? t('This will count as a loss against {name} ({elo}).', { name: bot.name, elo: bot.eloLabel })
      : t('This will count as a win for {winner}.', { winner: t('You') }));

  return (
    <Modal open={open} onClose={onCancel} label={t('Confirm resignation')} variant="compact">
      <div className="lm-dialog-body">
        <div className="lm-win-icon lm-win-icon--danger">
          <Flag className="h-6 w-6" />
        </div>

        <h2 className="lm-win-title">{resolvedTitle}</h2>
        <p className="lm-win-sub">{resolvedSubtitle}</p>

        <div className="lm-win-row mt-5">
          <button type="button" onClick={onCancel} className="lm-btn lm-btn-secondary">
            {t('Cancel')}
          </button>
          <button type="button" onClick={onConfirm} className="lm-btn lm-btn-danger">
            {t('Resign')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
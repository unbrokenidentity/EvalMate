import { Flag } from 'lucide-react';
import type { BotPreset } from '../types/chess';
import { Modal } from './Modal';

interface ResignConfirmModalProps {
  open: boolean;
  bot: BotPreset;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ResignConfirmModal({
  open,
  bot,
  onConfirm,
  onCancel,
}: ResignConfirmModalProps) {
  return (
    <Modal open={open} onClose={onCancel} label="Confirm resignation" variant="compact">
      <div className="lm-dialog-body">
        <div className="lm-win-icon lm-win-icon--danger">
          <Flag className="h-6 w-6" />
        </div>

        <h2 className="lm-win-title">Resign game?</h2>
        <p className="lm-win-sub">
          This will count as a loss against {bot.name} ({bot.eloLabel}).
        </p>

        <div className="lm-win-row mt-5">
          <button type="button" onClick={onCancel} className="lm-btn lm-btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="lm-btn lm-btn-danger">
            Resign
          </button>
        </div>
      </div>
    </Modal>
  );
}

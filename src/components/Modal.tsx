import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { pushBackModalHandler } from '../utils/backStack';
import { useI18n } from '../i18n/locales';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  label: string;
  variant?: 'default' | 'wide' | 'compact';
  children: ReactNode;
}

export function Modal({ open, onClose, label, variant = 'default', children }: ModalProps) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, 200);
    return () => window.clearTimeout(t);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mounted, onClose]);

  useEffect(() => {
    if (!open) return;
    return pushBackModalHandler(onClose);
  }, [open, onClose]);

  if (!mounted) return null;

  const sizeClass =
    variant === 'wide' ? 'lm-dialog--wide' : variant === 'compact' ? 'lm-dialog--win' : '';

  return createPortal(
    <div
      className={`lm-overlay ${closing ? 'lm-overlay--closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <button
        type="button"
        className="lm-overlay-backdrop"
        onClick={onClose}
        aria-label={t('Close {label}', { label })}
      />
      <div className={`lm-dialog ${sizeClass} ${closing ? 'lm-dialog--closing' : ''}`}>
        {children}
      </div>
    </div>,
    document.body
  );
}

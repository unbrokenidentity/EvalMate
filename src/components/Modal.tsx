import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { pushBackModalHandler } from '../utils/backStack';
import { useI18n } from '../i18n/locales';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  label: string;
  variant?: 'default' | 'wide' | 'compact' | 'sheet';
  children: ReactNode;
}

export function Modal({ open, onClose, label, variant = 'default', children }: ModalProps) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const dragStartYRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const isSheet = variant !== 'compact';

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      setDragOffsetY(0);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
      setDragOffsetY(0);
    }, 200);
    return () => window.clearTimeout(timer);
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
    variant === 'wide'
      ? 'lm-dialog--wide lm-dialog--sheet'
      : variant === 'compact'
        ? 'lm-dialog--win'
        : 'lm-dialog--sheet';

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (!isSheet) return;
    const target = e.target as HTMLElement | null;
    const inHandle = Boolean(target?.closest('.lm-sheet-handle-wrap, .lm-dialog-header'));
    const atTop = (dialogRef.current?.scrollTop ?? 0) <= 0;
    if (!inHandle && !atTop) {
      dragStartYRef.current = null;
      return;
    }
    dragStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? dragStartYRef.current;
    const delta = currentY - dragStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(delta);
    }
  };

  const handleTouchEnd = () => {
    if (dragStartYRef.current === null) return;
    dragStartYRef.current = null;
    if (dragOffsetY > 88) {
      setDragOffsetY(0);
      onClose();
    } else {
      setDragOffsetY(0);
    }
  };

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
      <div
        ref={dialogRef}
        className={`lm-dialog ${sizeClass} ${closing ? 'lm-dialog--closing' : ''}`}
        style={
          dragOffsetY > 0
            ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' }
            : undefined
        }
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {isSheet && (
          <div className="lm-sheet-handle-wrap" aria-hidden="true">
            <span className="lm-sheet-handle" />
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
import { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import { Modal } from './Modal';

export interface SelectPickerOption {
  value: string;
  label: string;
}

interface SelectPickerProps {
  value: string;
  options: SelectPickerOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  title?: string;
  className?: string;
  disabled?: boolean;
}

export function SelectPicker({
  value,
  options,
  onChange,
  ariaLabel,
  title,
  className = '',
  disabled = false,
}: SelectPickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  const selected = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`lm-select-trigger ${className}`.trim()}
        aria-label={ariaLabel}
        title={title ?? ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="lm-select-trigger-text">{selected?.label ?? ''}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-65" />
      </button>

      <Modal open={open} onClose={() => setOpen(false)} label={ariaLabel} variant="sheet">
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{ariaLabel}</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-picker-list" role="listbox" aria-label={ariaLabel}>
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`lm-picker-item ${active ? 'active' : ''}`}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check className="h-4 w-4 shrink-0 text-[var(--green)]" />}
              </button>
            );
          })}
        </div>
      </Modal>
    </>
  );
}
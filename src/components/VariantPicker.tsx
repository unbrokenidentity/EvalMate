import { Shuffle } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { GameVariant } from '../types/gameVariants';

interface VariantPickerProps {
  value: GameVariant;
  onChange: (value: GameVariant) => void;
  label?: string;
}

export function VariantPicker({ value, onChange, label }: VariantPickerProps) {
  const { t } = useI18n();

  return (
    <div className="lm-lobby-side">
      <span className="lm-field-label">
        <Shuffle className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
        {label ?? t('Variant')}
      </span>
      <div className="lm-seg">
        <button
          type="button"
          onClick={() => onChange('standard')}
          className={value === 'standard' ? 'active' : ''}
          aria-pressed={value === 'standard'}
        >
          {t('Standard')}
        </button>
        <button
          type="button"
          onClick={() => onChange('chess960')}
          className={value === 'chess960' ? 'active' : ''}
          aria-pressed={value === 'chess960'}
        >
          {t('Chess960')}
        </button>
      </div>
    </div>
  );
}
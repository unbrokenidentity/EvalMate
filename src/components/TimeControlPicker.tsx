import { Clock } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import { TIME_CONTROL_PRESETS, type TimeControlId } from '../types/timeControl';

interface TimeControlPickerProps {
  value: TimeControlId;
  onChange: (value: TimeControlId) => void;
  label?: string;
}

export function TimeControlPicker({ value, onChange, label }: TimeControlPickerProps) {
  const { t } = useI18n();
  return (
    <div className="lm-lobby-side">
      <span className="lm-field-label">
        <Clock className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
        {label ?? t('Time control')}
      </span>
      <div className="lm-seg lm-seg--wrap">
        {TIME_CONTROL_PRESETS.map((preset) => {
          const selected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.id)}
              className={selected ? 'active' : ''}
              aria-pressed={selected}
            >
              {preset.id === 'none' ? t('No timer') : preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

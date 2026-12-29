import { formatClock } from '../types/timeControl';

interface PlayerClockProps {
  ms: number;
  active: boolean;
  flagged?: boolean;
  label?: string;
}

export function PlayerClock({ ms, active, flagged = false, label }: PlayerClockProps) {
  const text = flagged ? '0:00' : formatClock(ms);
  const low = !flagged && ms <= 20_000;
  const critical = !flagged && ms <= 10_000;
  return (
    <span
      className={`lm-clock ${active ? 'lm-clock--active' : ''} ${low ? 'lm-clock--low' : ''} ${
        critical ? 'lm-clock--critical' : ''
      } ${flagged ? 'lm-clock--flagged' : ''}`.trim()}
      aria-label={label}
    >
      <span className="lm-clock-time">{text}</span>
    </span>
  );
}

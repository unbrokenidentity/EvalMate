import { useId } from 'react';

export type BrandMarkAnimation = 'none' | 'pulse' | 'slash';

interface BrandMarkProps {
  size?: number;
  animated?: BrandMarkAnimation;
  duotone?: boolean;
  className?: string;
}

const TOP_PATH =
  'M39 3.5C50 10 62 18 70.3 27.6Q53 44 34.4 59Q47 47 49.3 35.6C42 36 38 38.5 35.6 40.8L32 45L28 49L20.4 42.6L21.1 37.2L33.1 22.8L33 20.5L40.2 13Z';

const BOTTOM_PATH =
  'M81.4 22.8Q74.5 32.5 66.6 40.3C73.5 47.5 74.5 57.5 71 64.5C68.5 69.5 65.8 73 66.2 76.5L74.3 84.7L74.3 93.2L22.7 93.2L22.7 87.8L30.5 81.2Q33.2 74.8 25 73.2Q55.5 49 81.4 22.8Z';

export function BrandMark({
  size = 24,
  animated = 'none',
  duotone = true,
  className = '',
}: BrandMarkProps) {
  const uid = useId().replace(/:/g, '');
  const clipId = `lm-bm-clip-${uid}`;
  const shimmerId = `lm-bm-shim-${uid}`;

  const topFill = duotone ? 'var(--ink)' : 'currentColor';
  const bottomFill = duotone ? 'var(--green)' : 'currentColor';
  const animClass = animated !== 'none' ? `lm-brand-mark--${animated}` : '';

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`lm-brand-mark ${animClass} ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={TOP_PATH} />
          <path d={BOTTOM_PATH} />
        </clipPath>
        <linearGradient id={shimmerId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop
            offset="0%"
            style={{ stopColor: 'var(--ink-contrast)', stopOpacity: 0 }}
          />
          <stop
            offset="50%"
            style={{ stopColor: 'var(--ink-contrast)', stopOpacity: 0.4 }}
          />
          <stop
            offset="100%"
            style={{ stopColor: 'var(--ink-contrast)', stopOpacity: 0 }}
          />
        </linearGradient>
      </defs>

      <g className="lm-brand-top">
        <path d={TOP_PATH} fill={topFill} />
      </g>

      <g className="lm-brand-bottom">
        <path d={BOTTOM_PATH} fill={bottomFill} />
      </g>

      {animated !== 'none' && (
        <g clipPath={`url(#${clipId})`} className="lm-brand-shimmer-layer">
          <rect
            x="-60"
            y="-20"
            width="48"
            height="140"
            fill={`url(#${shimmerId})`}
            transform="rotate(24 50 50)"
            className="lm-brand-shimmer"
          />
        </g>
      )}

      {animated === 'slash' && (
        <>
          <line
            x1="21"
            y1="72"
            x2="84"
            y2="20"
            stroke="var(--ink-contrast)"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="lm-brand-slash-line"
          />
          <circle
            cx="84"
            cy="20"
            r="2.4"
            fill="var(--ink-contrast)"
            className="lm-brand-spark"
          />
        </>
      )}
    </svg>
  );
}

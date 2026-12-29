import type { ReactNode } from 'react';
import { useI18n } from '../i18n/locales';
import type { MoveClassification } from '../types/chess';
import { getClassificationMeta } from '../utils/moveEvaluation';

interface MoveBadgeProps {
  classification: MoveClassification;
  size?: 'sm' | 'md';
  boxed?: boolean;
  className?: string;
}

function ExclamationGlyph() {
  return (
    <g fill="#ffffff">
      <path d="M10.55 6.1h2.9l-.52 8.4h-1.86z" />
      <circle cx="12" cy="17.75" r="1.65" />
    </g>
  );
}

function QuestionGlyph() {
  return (
    <g>
      <path
        d="M8.5 9.4C8.5 6.9 10.1 5.6 12.2 5.6C14.5 5.6 16 7.1 16 9.2C16 10.9 14.8 11.9 13.5 12.8C12.6 13.5 12 14.2 12 15.3"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="18.3" r="1.45" fill="#ffffff" />
    </g>
  );
}

function ScaledGlyph({
  offset = 0,
  scale = 0.8,
  children,
}: {
  offset?: number;
  scale?: number;
  children: ReactNode;
}) {
  return (
    <g
      transform={`translate(${12 + offset} 12) scale(${scale}) translate(-12 -12)`}
    >
      {children}
    </g>
  );
}

function renderGlyph(classification: MoveClassification): ReactNode {
  switch (classification) {
    case 'best':
      return (
        <path
          d="M12 5.1l2.16 4.38 4.84.7-3.5 3.41.83 4.82L12 16.13l-4.33 2.28.83-4.82L5 10.18l4.84-.7L12 5.1z"
          fill="#ffffff"
          stroke="#ffffff"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
      );
    case 'excellent':
      return (
        <g transform="translate(12 12) scale(0.68) translate(-12 -12)">
          <path
            d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"
            fill="#ffffff"
          />
        </g>
      );
    case 'good':
      return (
        <path
          d="M6.3 12.4l3.8 3.8 7.6-8.3"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'book':
      return (
        <g>
          <path
            d="M12 7.4C10.3 6.1 7.9 5.7 5.5 6.1c-.5.09-.9.52-.9 1.03v8.86c0 .65.6 1.15 1.24 1.02 2.2-.43 4.55-.04 6.11 1.19V7.4z"
            fill="#ffffff"
          />
          <path
            d="M12 7.4c1.7-1.3 4.1-1.7 6.5-1.3.5.09.9.52.9 1.03v8.86c0 .65-.6 1.15-1.24 1.02-2.2-.43-4.55-.04-6.11 1.19V7.4z"
            fill="#ffffff"
          />
          <path d="M12 7.7v10" fill="none" stroke="currentColor" strokeWidth="1.1" />
        </g>
      );
    case 'miss':
      return (
        <path
          d="M8 8l8 8M16 8l-8 8"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      );
    case 'brilliant':
      return (
        <>
          <ScaledGlyph offset={-3.7} scale={0.8}>
            <ExclamationGlyph />
          </ScaledGlyph>
          <ScaledGlyph offset={3.7} scale={0.8}>
            <ExclamationGlyph />
          </ScaledGlyph>
        </>
      );
    case 'great':
      return (
        <ScaledGlyph scale={1.05}>
          <ExclamationGlyph />
        </ScaledGlyph>
      );
    case 'inaccuracy':
      return (
        <>
          <ScaledGlyph offset={-3.7} scale={0.8}>
            <QuestionGlyph />
          </ScaledGlyph>
          <ScaledGlyph offset={3.7} scale={0.8}>
            <ExclamationGlyph />
          </ScaledGlyph>
        </>
      );
    case 'mistake':
      return <QuestionGlyph />;
    case 'blunder':
      return (
        <>
          <ScaledGlyph offset={-3.7} scale={0.8}>
            <QuestionGlyph />
          </ScaledGlyph>
          <ScaledGlyph offset={3.7} scale={0.8}>
            <QuestionGlyph />
          </ScaledGlyph>
        </>
      );
    default:
      return null;
  }
}

export function MoveBadge({
  classification,
  size = 'sm',
  boxed = false,
  className = '',
}: MoveBadgeProps) {
  const { t } = useI18n();
  const meta = getClassificationMeta(classification);
  const label = t(meta.label);
  const classes = [
    'lm-cls',
    `lm-cls-${classification}`,
    size === 'md' ? 'lm-cls--md' : '',
    boxed ? 'lm-cls--boxed' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      title={`${label}: ${t(meta.description)}`}
      aria-label={label}
      role="img"
    >
      <svg className="lm-cls-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="12" fill="currentColor" />
        {renderGlyph(classification)}
      </svg>
    </span>
  );
}

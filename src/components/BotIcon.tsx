import type { BotLevelId } from '../types/chess';

interface BotIconProps {
  botId: BotLevelId;
  className?: string;
}

/**
 * Flat chess-piece avatars. Deliberately simple: a muted square with a single
 * piece glyph, in the spirit of lichess computer levels.
 */
const BOT_LOOKS: Record<BotLevelId, { piece: string; bg: string }> = {
  leo: { piece: '♟', bg: '#8a6d4f' },
  maya: { piece: '♞', bg: '#5f7f8f' },
  oliver: { piece: '♝', bg: '#6f7f5f' },
  chloe: { piece: '♜', bg: '#7d6a8a' },
  marcus: { piece: '♞', bg: '#5f6f8f' },
  elena: { piece: '♝', bg: '#6a7f6a' },
  viktor: { piece: '♜', bg: '#7a5f5f' },
  aria: { piece: '♛', bg: '#6a5f8a' },
  titan: { piece: '♚', bg: '#3d3d3d' },
};

export function BotIcon({ botId, className = 'w-11 h-11' }: BotIconProps) {
  const look = BOT_LOOKS[botId];

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
      focusable="false"
      shapeRendering="geometricPrecision"
    >
      <rect width="64" height="64" fill={look.bg} />
      <text
        x="32"
        y="47"
        textAnchor="middle"
        fontSize="44"
        fill="#ffffff"
        fontFamily="'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols 2', 'DejaVu Sans', serif"
      >
        {look.piece}
      </text>
    </svg>
  );
}

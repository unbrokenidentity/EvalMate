import type { BotLevelId } from '../types/chess';

interface BotIconProps {
  botId: BotLevelId;
  className?: string;
}

const BOT_LOOKS: Record<BotLevelId, { piece: string; bg: string }> = {
  leo: { piece: 'wP', bg: '#8a6d4f' },
  maya: { piece: 'wN', bg: '#5f7f8f' },
  oliver: { piece: 'wB', bg: '#6f7f5f' },
  chloe: { piece: 'wR', bg: '#7d6a8a' },
  marcus: { piece: 'wN', bg: '#5f6f8f' },
  elena: { piece: 'wB', bg: '#6a7f6a' },
  viktor: { piece: 'wR', bg: '#7a5f5f' },
  aria: { piece: 'wQ', bg: '#6a5f8a' },
  titan: { piece: 'wK', bg: '#3d3d3d' },
};

export function BotIcon({ botId, className = 'w-11 h-11' }: BotIconProps) {
  const look = BOT_LOOKS[botId];

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: look.bg,
      }}
      aria-hidden="true"
    >
      <img
        src={`/pieces/cburnett/${look.piece}.svg`}
        alt=""
        draggable={false}
        style={{ width: '82%', height: '82%', objectFit: 'contain' }}
      />
    </span>
  );
}

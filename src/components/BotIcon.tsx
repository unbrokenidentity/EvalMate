import { useState } from 'react';
import { Brain } from 'lucide-react';
import { findBotPreset } from '../types/bots';
import type { BotLevelId } from '../types/chess';

interface BotIconProps {
  botId: BotLevelId;
  avatarUrl?: string;
  className?: string;
}

const FALLBACK_COLORS = [
  '#5f7f8f',
  '#6f7f5f',
  '#7d6a8a',
  '#5f6f8f',
  '#7a5f5f',
  '#8a6d4f',
  '#6a5f8a',
];

function pickColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

export function BotIcon({ botId, avatarUrl, className = 'w-11 h-11' }: BotIconProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (botId === 'maia') {
    return (
      <span
        className={`lm-bot-avatar-maia ${className}`.trim()}
        aria-hidden="true"
      >
        <Brain className="h-5 w-5" />
      </span>
    );
  }

  const preset = findBotPreset(botId);
  const resolvedAvatar = avatarUrl ?? preset.avatarUrl;

  if (resolvedAvatar && !imgFailed) {
    return (
      <span className={`lm-bot-avatar-img-wrap ${className}`.trim()} aria-hidden="true">
        <img
          src={resolvedAvatar}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="lm-bot-avatar-img"
        />
      </span>
    );
  }

  const piece = preset.style === 'aggressive' ? 'wQ' : preset.style === 'tactical' ? 'wN' : 'wK';

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: pickColor(botId),
      }}
      aria-hidden="true"
    >
      <img
        src={`/pieces/cburnett/${piece}.svg`}
        alt=""
        draggable={false}
        style={{ width: '82%', height: '82%', objectFit: 'contain' }}
      />
    </span>
  );
}
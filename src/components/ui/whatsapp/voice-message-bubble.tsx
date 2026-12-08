import React from 'react';
import { AudioPlayerBox } from '@/src/components/MediaPlayers';
import { ChatBubble } from './chat-bubble';
import { cn } from '@/src/lib/utils';

export interface VoiceMessageBubbleProps {
  variant?: 'incoming' | 'outgoing';
  audioSrc: string;
  duration?: string;
  timestamp?: string;
  className?: string;
}

export const VoiceMessageBubble: React.FC<VoiceMessageBubbleProps> = ({
  variant = 'incoming',
  audioSrc,
  duration,
  timestamp,
  className,
}) => {
  return (
    <ChatBubble variant={variant} timestamp={timestamp} className={cn('min-w-[14rem]', className)}>
      <div className="space-y-1">
        <AudioPlayerBox src={audioSrc} />
        {duration && (
          <span className="block text-[0.6875rem] text-wa-text-secondary tabular-nums">
            {duration}
          </span>
        )}
      </div>
    </ChatBubble>
  );
};

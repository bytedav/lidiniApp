import React from 'react';
import { VideoPlayerBox } from '@/src/components/MediaPlayers';
import { ChatBubble } from './chat-bubble';
import { cn } from '@/src/lib/utils';

export interface VideoBubbleProps {
  variant?: 'incoming' | 'outgoing';
  src: string;
  caption?: string;
  timestamp?: string;
  className?: string;
}

export const VideoBubble: React.FC<VideoBubbleProps> = ({
  variant = 'incoming',
  src,
  caption,
  timestamp,
  className,
}) => {
  return (
    <ChatBubble variant={variant} timestamp={timestamp} className={cn('p-1.5 max-w-[18rem]', className)}>
      <VideoPlayerBox src={src} title={caption || 'Video'} mediaClassName="max-h-48" />
      {caption && (
        <p className="mt-1.5 px-1 text-xs text-wa-text-primary whitespace-pre-line">{caption}</p>
      )}
    </ChatBubble>
  );
};

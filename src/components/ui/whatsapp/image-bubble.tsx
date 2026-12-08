import React from 'react';
import { ChatBubble } from './chat-bubble';
import { cn } from '@/src/lib/utils';

export interface ImageBubbleProps {
  variant?: 'incoming' | 'outgoing';
  src: string;
  alt?: string;
  caption?: string;
  timestamp?: string;
  onMediaClick?: () => void;
  className?: string;
}

export const ImageBubble: React.FC<ImageBubbleProps> = ({
  variant = 'incoming',
  src,
  alt,
  caption,
  timestamp,
  onMediaClick,
  className,
}) => {
  return (
    <ChatBubble variant={variant} timestamp={timestamp} className={cn('p-1.5 max-w-[18rem]', className)}>
      <button
        type="button"
        onClick={onMediaClick}
        className="block w-full overflow-hidden rounded-lg bg-slate-100 cursor-pointer focus:outline-none"
      >
        <img
          src={src}
          alt={alt || caption || 'Imagen'}
          loading="lazy"
          className="w-full max-h-56 object-cover"
        />
      </button>
      {caption && (
        <p className="mt-1.5 px-1 text-xs text-wa-text-primary whitespace-pre-line">{caption}</p>
      )}
    </ChatBubble>
  );
};

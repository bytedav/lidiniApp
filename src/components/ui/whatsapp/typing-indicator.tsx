import React from 'react';
import { TypingDotsBubble } from '@/src/components/TypingDotsBubble';
import { cn } from '@/src/lib/utils';

export interface TypingIndicatorProps {
  variant?: 'incoming' | 'outgoing';
  'aria-label'?: string;
  className?: string;
}

export const TypingIndicator: React.FC<TypingIndicatorProps> = ({
  variant = 'incoming',
  'aria-label': ariaLabel = 'Escribiendo...',
  className,
}) => {
  const isOutgoing = variant === 'outgoing';
  return (
    <div className={cn('flex w-full', isOutgoing ? 'justify-end' : 'justify-start', className)}>
      <TypingDotsBubble
        variant={isOutgoing ? 'right-tail' : 'left-tail'}
        ariaLabel={ariaLabel}
      />
    </div>
  );
};

import React from 'react';
import { Check, CheckCheck } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface ChatBubbleProps {
  variant?: 'incoming' | 'outgoing';
  timestamp?: string;
  status?: 'sent' | 'delivered' | 'read';
  showTail?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  variant = 'incoming',
  timestamp,
  status,
  showTail = false,
  className,
  children,
}) => {
  const isOutgoing = variant === 'outgoing';

  return (
    <div className={cn('flex w-full', isOutgoing ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'relative max-w-[85%] rounded-xl px-3 py-2 text-[0.8125rem] leading-relaxed shadow-2xs border',
          isOutgoing
            ? 'bg-wa-outgoing-bg border-emerald-200/70 text-wa-text-primary'
            : 'bg-wa-panel-bg border-wa-border text-wa-text-primary',
          showTail && (isOutgoing ? 'rounded-tr-xs' : 'rounded-tl-xs'),
          className
        )}
      >
        <div className="break-words">{children}</div>
        {(timestamp || status) && (
          <div className="mt-1 flex items-center justify-end gap-1 text-[0.6875rem] text-wa-text-secondary tabular-nums">
            {timestamp && <span>{timestamp}</span>}
            {isOutgoing && status === 'sent' && <Check className="w-3.5 h-3.5 text-slate-400" />}
            {isOutgoing && status === 'delivered' && (
              <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
            )}
            {isOutgoing && status === 'read' && (
              <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

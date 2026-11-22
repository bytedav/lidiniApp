import React from 'react';

interface TypingDotsBubbleProps {
  variant?: 'pill' | 'left-tail' | 'right-tail';
  ariaLabel?: string;
  className?: string;
}

export const TypingDotsBubble: React.FC<TypingDotsBubbleProps> = ({
  variant = 'pill',
  ariaLabel = 'Escribiendo...',
  className = '',
}) => {
  const cornerClass =
    variant === 'left-tail'
      ? 'rounded-tl-sm'
      : variant === 'right-tail'
        ? 'rounded-tr-sm'
        : '';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      className={`px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-2xs inline-flex items-center gap-1 ${cornerClass} ${className}`.trim()}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.15s]" />
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.3s]" />
    </div>
  );
};

import * as React from 'react';
import { cn } from '@/src/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, enterKeyHint, onKeyDown, ...props }, ref) => {
    const isSearchInput =
      type === 'search' ||
      (typeof props.placeholder === 'string' && /\bbuscar\b/i.test(props.placeholder));

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(e);
      if (
        isSearchInput &&
        e.key === 'Enter' &&
        !e.defaultPrevented &&
        !e.nativeEvent.isComposing
      ) {
        e.currentTarget.blur();
      }
    };

    return (
      <input
        type={type}
        ref={ref}
        data-slot="input"
        enterKeyHint={enterKeyHint ?? (isSearchInput ? 'search' : undefined)}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex h-11 md:h-9 w-full rounded-xl md:rounded-lg border border-slate-200 bg-white px-3.5 md:px-3 py-2 md:py-1.5 text-base md:text-sm text-slate-900 shadow-2xs transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:border-[#164e43] focus-visible:ring-2 focus-visible:ring-[#164e43]/15 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

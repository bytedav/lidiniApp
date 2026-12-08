import React from 'react';
import { cn } from '@/src/lib/utils';

export interface MessageInputRightActionContext {
  hasMessage: boolean;
  submit: () => void;
}

export interface MessageInputProps {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  rightAction?: (ctx: MessageInputRightActionContext) => React.ReactNode;
}

export const MessageInput: React.FC<MessageInputProps> = ({
  value,
  onValueChange,
  onSubmit,
  placeholder = 'Escribe un mensaje...',
  disabled = false,
  className,
  rightAction,
}) => {
  const hasMessage = value.trim().length > 0;

  const submit = () => {
    if (disabled || !hasMessage) return;
    onSubmit();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn('flex items-center gap-2', className)}
    >
      <input
        type="text"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="flex-1 min-w-0 h-10 md:h-9 px-3.5 rounded-full bg-wa-panel-bg border border-wa-border text-sm text-wa-text-primary placeholder:text-wa-text-secondary focus:outline-none focus:border-wa-primary"
      />
      {rightAction?.({ hasMessage, submit })}
    </form>
  );
};

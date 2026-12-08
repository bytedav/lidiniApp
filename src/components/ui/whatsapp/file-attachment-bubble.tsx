import React from 'react';
import { Download, FileText } from 'lucide-react';
import { ChatBubble } from './chat-bubble';
import { cn } from '@/src/lib/utils';

export interface FileAttachmentBubbleProps {
  variant?: 'incoming' | 'outgoing';
  fileName: string;
  fileType?: string;
  downloadUrl?: string;
  timestamp?: string;
  className?: string;
}

export const FileAttachmentBubble: React.FC<FileAttachmentBubbleProps> = ({
  variant = 'incoming',
  fileName,
  fileType = 'file',
  downloadUrl,
  timestamp,
  className,
}) => {
  const isPdf = fileType.toLowerCase() === 'pdf';

  return (
    <ChatBubble variant={variant} timestamp={timestamp} className={cn('min-w-[13rem]', className)}>
      <a
        href={downloadUrl || '#'}
        target={downloadUrl ? '_blank' : undefined}
        rel={downloadUrl ? 'noopener noreferrer' : undefined}
        className="flex items-center gap-2.5 rounded-lg bg-wa-bg-wash border border-wa-border/80 px-2.5 py-2 hover:border-wa-primary/40 transition-colors"
      >
        <div className="w-8 h-8 rounded-md bg-wa-primary/10 text-wa-primary flex items-center justify-center shrink-0">
          <FileText className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-wa-text-primary truncate">{fileName}</p>
          <p className="text-[0.6875rem] uppercase text-wa-text-secondary">
            {isPdf ? 'PDF' : fileType}
          </p>
        </div>
        {downloadUrl && <Download className="w-4 h-4 text-wa-text-secondary shrink-0" />}
      </a>
    </ChatBubble>
  );
};

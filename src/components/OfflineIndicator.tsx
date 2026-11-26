import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { Badge } from './ui/badge';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <Badge
      variant="warning"
      appearance="solid"
      className="fixed bottom-22 md:bottom-4 left-3 md:left-4 z-[10040] max-w-[calc(100vw-1.5rem)] gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
      <span className="truncate">Sin conexión — Modo offline activo</span>
    </Badge>
  );
};

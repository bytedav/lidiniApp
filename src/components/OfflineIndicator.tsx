import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-22 md:bottom-4 left-3 md:left-4 z-[10040] max-w-[calc(100vw-1.5rem)] flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
      <span className="truncate">Sin conexión — Modo offline activo</span>
    </div>
  );
};

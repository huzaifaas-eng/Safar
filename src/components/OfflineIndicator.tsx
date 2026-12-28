import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed left-1/2 top-[76px] z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full bg-gold px-3.5 py-1.5 text-[11px] font-extrabold text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5" />
      Offline mode — reconnect to sync changes
    </div>
  );
}

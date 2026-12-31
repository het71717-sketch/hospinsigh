'use client';

import { useEffect, useState } from 'react';

export function PwaManager() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 flex justify-center pointer-events-none">
      {!online && (
        <div className="rounded-xl bg-[#0B2345] px-4 py-3 text-center text-sm font-medium text-white shadow-lg pointer-events-auto">
          You are offline. Feedback submission requires an internet connection.
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';

export default function OfflineBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-4 z-[85] mx-auto max-w-xl rounded-xl border border-amber-400/40 bg-amber-950/95 px-4 py-3 text-center text-sm text-amber-100 shadow-xl sm:bottom-5"
    >
      Sin conexión: puedes seguir editando en este dispositivo. Los cambios se sincronizarán al reconectar.
    </div>
  );
}

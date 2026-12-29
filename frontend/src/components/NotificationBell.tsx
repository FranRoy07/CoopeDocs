import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface NotificationItem {
  id: string;
  verb: string;
  message: string;
  url: string;
  read: boolean;
  createdAt: string;
  actor: { id: string; name: string } | null;
}

export default function NotificationBell({ onNavigate }: { onNavigate: (url: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<{ results: NotificationItem[]; unreadCount: number }>(
        '/api/v1/notifications/',
      );
      setItems(data.results);
      setUnread(data.unreadCount);
    } catch {
      // Si falla la carga de notificaciones no bloqueamos la app.
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => void load(), 30000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [load]);

  const openNotification = async (item: NotificationItem) => {
    if (!item.read) {
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, read: true } : entry)),
      );
      setUnread((current) => Math.max(0, current - 1));
      try {
        await apiRequest(`/api/v1/notifications/${item.id}/read/`, { method: 'POST', body: '{}' });
      } catch {
        // Ignorar: se reintentará al recargar.
      }
    }
    if (item.url) {
      setOpen(false);
      onNavigate(item.url);
    }
  };

  const markAll = async () => {
    try {
      await apiRequest('/api/v1/notifications/read-all/', { method: 'POST', body: '{}' });
      setItems((current) => current.map((entry) => ({ ...entry, read: true })));
      setUnread(0);
    } catch {
      // Ignorar.
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void load();
        }}
        className="btn-ghost btn-sm relative"
        aria-label={t('notifications.open')}
        aria-expanded={open}
      >
        <span aria-hidden="true">🔔</span>
        {unread > 0 ? (
          <span className="notif-badge ml-1 rounded-full bg-[var(--app-accent)] px-1.5 py-0.5 text-[10px] font-semibold text-slate-950">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={t('notifications.title')}
          className="absolute right-0 z-40 mt-2 w-80 max-w-[85vw] rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t('notifications.title')}</h2>
            {unread > 0 ? (
              <button type="button" onClick={() => void markAll()} className="text-xs text-[var(--app-accent)]">
                {t('notifications.markAll')}
              </button>
            ) : null}
          </div>
          <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void openNotification(item)}
                  className={`w-full rounded-xl border px-3 py-2 text-left text-sm transition ${
                    item.read
                      ? 'border-slate-800 text-slate-400 hover:border-slate-700'
                      : 'border-[var(--app-accent)]/40 bg-[color-mix(in_srgb,var(--app-accent)_10%,transparent)] text-slate-100'
                  }`}
                >
                  <span className="block">{item.message}</span>
                  <span className="mt-1 block text-[11px] text-slate-500">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </button>
              </li>
            ))}
            {items.length === 0 ? (
              <li className="py-4 text-center text-sm text-slate-400">{t('notifications.empty')}</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

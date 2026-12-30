import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const [anchor, setAnchor] = useState({ top: 64, right: 16, maxHeight: 420 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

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

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const updateAnchor = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(360, window.innerWidth - 16);
      const right = Math.min(Math.max(8, window.innerWidth - rect.right), Math.max(8, window.innerWidth - width - 8));
      const top = Math.min(rect.bottom + 8, Math.max(16, window.innerHeight - 140));
      const maxHeight = Math.max(140, Math.min(window.innerHeight * 0.7, window.innerHeight - top - 12));
      setAnchor({ top, right, maxHeight });
    };
    updateAnchor();
    const loadTimer = window.setTimeout(() => void load(), 0);
    const focusTimer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>('button')?.focus();
    }, 0);
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => !element.hasAttribute('disabled'));
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', updateAnchor);
    window.addEventListener('scroll', updateAnchor, true);
    return () => {
      window.clearTimeout(loadTimer);
      window.clearTimeout(focusTimer);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updateAnchor);
      window.removeEventListener('scroll', updateAnchor, true);
    };
  }, [open, load, close]);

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
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="btn-ghost btn-sm relative shrink-0"
        aria-label={t('notifications.open')}
        aria-expanded={open}
        title={t('notifications.open')}
      >
        <span aria-hidden="true">🔔</span>
        {unread > 0 ? (
          <span className="notif-badge ml-1 rounded-full bg-[var(--app-accent)] px-1.5 py-0.5 text-[10px] font-semibold text-slate-950">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {open
        ? createPortal(
            <>
              <div className="notif-backdrop sm:hidden" aria-hidden="true" onClick={close} />
              <div
                ref={panelRef}
                role="dialog"
                aria-label={t('notifications.title')}
                className="notif-panel"
                style={{
                  ['--notif-top' as string]: `${anchor.top}px`,
                  ['--notif-right' as string]: `${anchor.right}px`,
                  ['--notif-max-height' as string]: `${anchor.maxHeight}px`,
                }}
              >
                <div className="notif-head">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold">{t('notifications.title')}</h2>
                    {unread > 0 ? (
                      <p className="mt-0.5 text-[11px] text-[var(--app-muted)]">
                        {unread} sin leer
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {unread > 0 ? (
                      <button
                        type="button"
                        onClick={() => void markAll()}
                        className="notif-action"
                      >
                        {t('notifications.markAll')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={close}
                      className="doc-icon-btn notif-close"
                      aria-label="Cerrar notificaciones"
                      title="Cerrar"
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <ul className="notif-list">
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => void openNotification(item)}
                        className={`notif-item ${item.read ? 'is-read' : 'is-unread'}`}
                      >
                        <span className="notif-dot" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="notif-message">{item.message}</span>
                          <span className="notif-meta">
                            {item.actor?.name ? `${item.actor.name} · ` : ''}
                            {new Date(item.createdAt).toLocaleString()}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                  {items.length === 0 ? (
                    <li className="py-8 text-center text-sm text-[var(--app-muted)]">
                      {t('notifications.empty')}
                    </li>
                  ) : null}
                </ul>
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

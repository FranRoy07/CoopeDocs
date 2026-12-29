import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  applyThemePrefs,
  DEFAULT_PREFS,
  loadThemePrefs,
  saveThemePrefs,
  THEMES,
  type ThemePrefs,
} from '../../lib/themes';

export default function ThemePicker() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<ThemePrefs>(() => loadThemePrefs());
  const [anchor, setAnchor] = useState({ top: 72, right: 16 });
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    applyThemePrefs(prefs);
    saveThemePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    if (!open) return;
    const updateAnchor = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setAnchor({
        top: Math.min(window.innerHeight - 140, rect.bottom + 8),
        right: Math.max(8, window.innerWidth - rect.right),
      });
    };
    updateAnchor();
    window.addEventListener('resize', updateAnchor);
    window.addEventListener('scroll', updateAnchor, true);
    return () => {
      window.removeEventListener('resize', updateAnchor);
      window.removeEventListener('scroll', updateAnchor, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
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
    const timer = window.setTimeout(() => {
      const first = panelRef.current?.querySelector<HTMLElement>('button, [href], input, select, textarea');
      first?.focus();
    }, 0);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const update = (patch: Partial<ThemePrefs>) => setPrefs((current) => ({ ...current, ...patch }));

  const panel = open ? (
    <>
      <div
        className="fixed inset-0 z-[70] bg-black/55 sm:hidden"
        aria-hidden="true"
        onClick={() => setOpen(false)}
      />
      <div
        ref={panelRef}
        id="theme-panel-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Personalizar apariencia"
        className="theme-panel fixed inset-x-0 bottom-0 z-[80] max-h-[86dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
        style={{ ['--theme-top' as string]: `${anchor.top}px`, ['--theme-right' as string]: `${anchor.right}px` }}
      >
        <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-3 flex items-start justify-between gap-3 border-b border-slate-800 bg-[var(--app-surface)] px-4 pb-3 pt-4 sm:static sm:m-0 sm:border-0 sm:bg-transparent sm:p-0">
          <div>
            <h2 className="text-base font-semibold">Apariencia</h2>
            <p className="text-xs text-slate-400">Elige un tema o ajusta la interfaz a tu gusto. Se guarda en este dispositivo.</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" className="btn-ghost btn-xs" onClick={() => setPrefs({ ...DEFAULT_PREFS })}>
              Restablecer
            </button>
            <button
              type="button"
              className="btn-ghost btn-xs"
              aria-label="Cerrar personalización"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              ✕
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className="theme-swatch"
              aria-pressed={prefs.theme === theme.id}
              onClick={() => update({ theme: theme.id, accent: undefined })}
            >
              <div className="theme-swatch-preview" aria-hidden="true">
                {theme.preview.map((color, i) => (
                  <span key={i} style={{ background: color }} />
                ))}
              </div>
              <span className="block text-xs font-semibold">{theme.name}</span>
              <span className="block text-[11px] text-slate-400">{theme.description}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 border-t border-slate-700 pt-4">
          <label className="block text-xs text-slate-400">
            Color personalizado
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                type="color"
                aria-label="Color personalizado"
                value={prefs.accent ?? THEMES.find((t) => t.id === prefs.theme)?.vars['--app-accent'] ?? '#72aa82'}
                onChange={(e) => update({ accent: e.target.value })}
                className="h-10 w-12 rounded border border-slate-700 bg-transparent p-1"
              />
              <button type="button" className="btn-ghost btn-xs" onClick={() => update({ accent: undefined })}>
                Usar el del tema
              </button>
            </div>
          </label>
        </div>
      </div>
    </>
  ) : null;

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="theme-panel-dialog"
        className="btn-ghost btn-xs"
        title="Cambiar tema e interfaz"
        aria-label="Cambiar tema e interfaz"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="13.5" cy="6.5" r="1" />
          <circle cx="17.5" cy="10.5" r="1" />
          <circle cx="8.5" cy="7.5" r="1" />
          <circle cx="6.5" cy="12.5" r="1" />
          <path d="M12 2a10 10 0 1 0 0 20c1.4 0 2.5-1.1 2.5-2.5 0-.7-.3-1.3-.7-1.8-.4-.4-.6-1-.6-1.6 0-1.4 1.1-2.5 2.5-2.5H18a4 4 0 0 0 4-4c0-4.4-4.5-8-10-8Z" />
        </svg>
        <span className="hidden sm:inline">Tema</span>
      </button>
      {panel ? createPortal(panel, document.body) : null}
    </div>
  );
}

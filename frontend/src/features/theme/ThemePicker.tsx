import { useEffect, useRef, useState } from 'react';
import {
  applyThemePrefs,
  DEFAULT_PREFS,
  loadThemePrefs,
  saveThemePrefs,
  THEMES,
  type ThemePrefs,
} from '../../lib/themes';

export default function ThemePicker({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<ThemePrefs>(() => loadThemePrefs());
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    applyThemePrefs(prefs);
    saveThemePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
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

  return (
    <div className="relative" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="theme-panel-dialog"
        className={compact ? 'btn-ghost btn-xs' : 'rounded-full border border-slate-500 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-100'}
        title="Cambiar tema e interfaz"
      >
        🎨 Tema
      </button>
      {open ? (
        <div
          ref={panelRef}
          id="theme-panel-dialog"
          role="dialog"
          aria-modal="true"
          aria-label="Personalizar apariencia"
          className="theme-panel absolute right-0 z-50 mt-2 w-[min(92vw,42rem)] rounded-2xl p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Apariencia</h2>
              <p className="text-xs text-slate-400">Elige un tema o ajusta la interfaz a tu gusto. Se guarda en este dispositivo.</p>
            </div>
            <button type="button" className="btn-ghost btn-xs" onClick={() => setPrefs({ ...DEFAULT_PREFS })}>
              Restablecer
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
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
      ) : null}
    </div>
  );
}

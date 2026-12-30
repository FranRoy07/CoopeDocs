import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface CommandAction {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: CommandAction[];
}

export default function CommandPalette({ open, onClose, actions }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return actions;
    return actions.filter((action) =>
      `${action.label} ${action.hint ?? ''} ${action.keywords ?? ''}`.toLowerCase().includes(term),
    );
  }, [actions, query]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const safeIndex = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);
  const choose = (action: CommandAction | undefined) => {
    if (!action) return;
    onClose();
    action.onSelect();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center overflow-y-auto bg-black/60 p-3 pt-[max(0.75rem,8dvh)] sm:p-4 sm:pt-[10vh]"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        className="flex max-h-[min(86dvh,32rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
        onKeyDown={(event) => {
          if (event.key !== 'Tab' || !dialogRef.current) return;
          const focusable = Array.from(
            dialogRef.current.querySelectorAll<HTMLElement>('input, button, [href], [tabindex]:not([tabindex="-1"])'),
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
        }}
      >
        <input
          ref={inputRef}
          aria-label="Buscar acciones"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); onClose(); }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActiveIndex((current) => Math.min(Math.max(0, current) + 1, Math.max(0, filtered.length - 1)));
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((current) => Math.max(0, current - 1));
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              choose(filtered[safeIndex]);
            }
          }}
          placeholder="Escribe una acción o documento…"
          className="flex-none w-full border-b border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none"
        />
        <ul role="listbox" aria-label="Resultados de acciones" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {filtered.map((action, index) => (
            <li key={action.id} role="option" aria-selected={index === safeIndex}>
              <button
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(action)}
                className={
                  'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm ' +
                  (index === activeIndex ? 'bg-[var(--app-accent-strong)] text-white' : 'text-slate-200 hover:bg-slate-800')
                }
              >
                <span>{action.label}</span>
                {action.hint ? <span className="text-xs opacity-70">{action.hint}</span> : null}
              </button>
            </li>
          ))}
          {filtered.length === 0 ? (
            <li className="px-3 py-4 text-sm text-slate-400">No hay acciones que coincidan.</li>
          ) : null}
        </ul>
        <div className="flex flex-none flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-800 px-4 py-2 text-[11px] text-slate-400">
          <span>↑↓ navegar · Enter abrir · Esc cerrar</span>
          <span>Ctrl/Cmd + K</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const SHORTCUTS: Array<{ keys: string; description: string }> = [
  { keys: 'Ctrl/Cmd + F', description: 'Buscar en el documento (panel Editar del editor en la nube)' },
  { keys: 'Ctrl/Cmd + H', description: 'Ir al reemplazo de texto' },
  { keys: 'Ctrl/Cmd + K', description: 'Abrir la paleta de comandos en el panel de documentos' },
  { keys: 'Ctrl/Cmd + /', description: 'Mostrar esta ayuda de atajos' },
  { keys: 'Ctrl + Z / Ctrl + Y', description: 'Deshacer / rehacer' },
  { keys: 'Ctrl + A', description: 'Seleccionar todo el contenido' },
  { keys: 'Ctrl + Shift + V', description: 'Pegar sin formato' },
  { keys: 'Shift + Enter', description: 'Salto de línea dentro del párrafo' },
  { keys: 'Escape', description: 'Cerrar paneles, diálogos o salir del menú' },
];

export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])'),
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
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-dialog-title"
        className="flex max-h-[min(88dvh,42rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
          <h2 id="shortcuts-dialog-title" className="text-lg font-semibold">Atajos de teclado</h2>
          <p className="mt-1 text-sm text-slate-400">Los atajos funcionan dentro de la aplicación cuando el editor o el panel están activos.</p>
          <ul className="mt-4 space-y-2">
            {SHORTCUTS.map((item) => (
              <li key={item.keys} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-2 text-sm">
                <kbd className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-200">{item.keys}</kbd>
                <span className="min-w-0 flex-1 text-right text-slate-300">{item.description}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-none justify-end border-t border-slate-800 p-4">
          <button ref={closeRef} type="button" className="btn-primary btn-sm" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

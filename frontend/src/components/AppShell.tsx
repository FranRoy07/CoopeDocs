import type { ReactNode } from 'react';
import { BrandMark } from './Avatar';
import ThemePicker from '../features/theme/ThemePicker';

interface AppShellProps {
  onHome: () => void;
  homeLabel?: string;
  subtitle?: string;
  badge?: string;
  actions?: ReactNode;
  nav?: ReactNode;
  children: ReactNode;
  maxWidth?: '3xl' | '5xl';
  footer?: boolean;
}

export default function AppShell({
  onHome,
  homeLabel = 'Ir al inicio de Coope Docs',
  subtitle = 'Documentos colaborativos',
  badge,
  actions,
  nav,
  children,
  maxWidth = '5xl',
  footer = false,
}: AppShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-100">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-[#5f7f67]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-[#5f7f67]/10 blur-3xl"
      />

      <div className={(maxWidth === '3xl' ? 'max-w-3xl' : 'max-w-5xl') + ' relative mx-auto flex min-h-screen w-full flex-col px-5 py-6 sm:px-6 sm:py-8'}>
        <header className="no-print flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={onHome} className="flex items-center gap-3 text-left" aria-label={homeLabel}>
            <BrandMark size={40} />
            <div>
              <p className="font-semibold tracking-tight">Coope Docs</p>
              <p className="hidden text-xs text-slate-400 sm:block">{subtitle}</p>
            </div>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {badge ? (
              <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-medium text-slate-300">
                {badge}
              </span>
            ) : null}
            {actions}
            <ThemePicker compact />
          </div>
        </header>

        {nav ? (
          <nav aria-label="Navegación principal" className="no-print mt-4 flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-4">
            {nav}
          </nav>
        ) : null}

        <main id="main-content" tabIndex={-1} className="flex-1 py-6 sm:py-8">
          {children}
        </main>

        {footer ? (
          <footer className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-xs text-slate-400">
            <span>Coope Docs · Crea, guarda y comparte tus documentos</span>
            <span>Modo local sin conexión disponible</span>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

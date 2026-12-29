import type { ReactNode } from 'react';
import { BrandMark } from './Avatar';
import ThemePicker from '../features/theme/ThemePicker';
import LanguagePicker from './LanguagePicker';
import { useI18n } from '../lib/i18n';

interface AppShellProps {
  onHome: () => void;
  homeLabel?: string;
  subtitle?: string;
  badge?: string;
  actions?: ReactNode;
  nav?: ReactNode;
  children: ReactNode;
  maxWidth?: '3xl' | '5xl' | '6xl';
  footer?: boolean;
}

export default function AppShell({
  onHome,
  homeLabel,
  subtitle,
  badge,
  actions,
  nav,
  children,
  maxWidth = '5xl',
  footer = false,
}: AppShellProps) {
  const { t } = useI18n();
  const resolvedHomeLabel = homeLabel ?? t('app.homeAria');
  const resolvedSubtitle = subtitle ?? t('app.subtitle');
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-100">
      <a className="skip-link" href="#main-content">{t('app.skip')}</a>

      <div className={(maxWidth === '3xl' ? 'max-w-3xl' : maxWidth === '6xl' ? 'max-w-6xl' : 'max-w-5xl') + ' relative mx-auto flex min-h-screen w-full flex-col px-5 py-6 sm:px-6 sm:py-8'}>
        <header className="no-print flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={onHome} className="flex items-center gap-3 text-left" title={resolvedHomeLabel}>
            <BrandMark size={40} />
            <div>
              <p className="font-semibold tracking-tight">Coope Docs</p>
              <p className="hidden text-xs text-slate-400 sm:block">{resolvedSubtitle}</p>
            </div>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {badge ? (
              <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-medium text-slate-300">
                {badge}
              </span>
            ) : null}
            {actions}
            <LanguagePicker />
            <ThemePicker />
          </div>
        </header>

        {nav ? (
          <nav aria-label={t('app.navAria')} className="no-print mt-4 flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-4">
            {nav}
          </nav>
        ) : null}

        <main id="main-content" tabIndex={-1} className="flex-1 py-6 sm:py-8">
          {children}
        </main>

        {footer ? (
          <footer className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-xs text-slate-400">
            <span>{t('app.footerTagline')}</span>
            <span className="flex flex-wrap items-center gap-3"><a className="underline hover:text-slate-200" href="/plantillas/">{t('app.templates')}</a><span>{t('app.offline')}</span></span>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { ReactNode } from 'react';

interface OnboardingTipProps {
  id: string;
  title: string;
  children: ReactNode;
}

export default function OnboardingTip({ id, title, children }: OnboardingTipProps) {
  const storageKey = `coopedocs.tip.${id}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  return (
    <aside
      className="no-print rounded-2xl border p-4 text-sm text-slate-200"
      style={{
        borderColor: 'var(--app-accent)',
        backgroundColor: 'color-mix(in srgb, var(--app-accent) 10%, transparent)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-100">{title}</p>
          <div className="mt-1 text-slate-300">{children}</div>
        </div>
        <button
          type="button"
          className="btn-ghost btn-xs shrink-0"
          onClick={() => {
            setDismissed(true);
            try {
              window.localStorage.setItem(storageKey, '1');
            } catch {
              // ignorar almacenamiento no disponible
            }
          }}
        >
          Ocultar
        </button>
      </div>
    </aside>
  );
}

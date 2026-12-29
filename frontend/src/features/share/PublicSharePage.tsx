import { useEffect, useState } from 'react';
import AppShell from '../../components/AppShell';

interface SharePayload {
  title: string;
  itemType: string;
  templateName: string;
  bodyText: string;
  updatedAt: string;
  data: {
    fields?: Record<string, unknown>;
    categories?: string[];
    ingredients?: Array<{ name?: string; amount?: number; unit?: string; note?: string }>;
    steps?: Array<{ bodyText?: string; duration?: number }>;
    attributes?: Array<{ key?: string; value?: unknown }>;
  };
}

function displayValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item))) {
      return value
        .map((row) => Object.entries(row as Record<string, unknown>).map(([, cell]) => String(cell ?? '')).join(' · '))
        .join('\n');
    }
    return value.map(String).join(', ');
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value as Record<string, unknown>).map(([key, cell]) => `${key}: ${String(cell ?? '')}`).join(' · ');
  }
  return value === null || value === undefined ? '' : String(value);
}

export default function PublicSharePage({ token }: { token: string }) {
  const [payload, setPayload] = useState<SharePayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/public/share/${encodeURIComponent(token)}/`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as
          | SharePayload
          | { error?: { message?: string } };
        if (!response.ok || !('title' in body)) {
          throw new Error('error' in body && body.error?.message ? body.error.message : 'El enlace no existe o venció.');
        }
        if (active) setPayload(body);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'El enlace no existe o venció.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  return (
    <AppShell
      onHome={() => { window.location.href = '/'; }}
      maxWidth="3xl"
      subtitle="Documento compartido"
      actions={(
        <>
          <a href="/login" className="btn-secondary btn-sm">Iniciar sesión</a>
          <a href="/" className="btn-primary btn-sm">Crear cuenta</a>
        </>
      )}
    >
      {loading ? (
        <p className="text-sm text-slate-400">Cargando documento…</p>
      ) : error ? (
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">Enlace no disponible</h1>
          <p className="mt-3 text-sm text-slate-300">{error}</p>
          <a href="/" className="btn-primary mt-5">Ir a Coope Docs</a>
        </section>
      ) : payload ? (
        <>
          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300">
              Solo lectura · {payload.templateName}
            </span>
            <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>Imprimir</button>
          </div>
          <article className="document-print-area rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
            <h1 className="text-3xl font-semibold">{payload.title}</h1>
            <p className="no-print mt-1 text-xs text-slate-400">Actualizado {new Date(payload.updatedAt).toLocaleString()}</p>
            {payload.data.fields && Object.keys(payload.data.fields).length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">Datos</h2>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  {Object.entries(payload.data.fields).map(([key, value]) => {
                    const text = displayValue(value);
                    if (!text) return null;
                    return (
                      <div key={key} className="rounded-xl border border-slate-800 p-3">
                        <dt className="text-xs uppercase tracking-wide text-slate-400">{key.replace(/([a-z])([A-Z])/g, '$1 $2')}</dt>
                        <dd className="mt-1 whitespace-pre-wrap text-sm text-slate-200">{text}</dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ) : null}
            {payload.data.categories && payload.data.categories.length > 0 ? (
              <p className="mt-4 text-sm text-slate-400">Categorías: {payload.data.categories.join(', ')}</p>
            ) : null}
            {payload.data.ingredients && payload.data.ingredients.length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">Ingredientes</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
                  {payload.data.ingredients.map((item, index) => (
                    <li key={index}>{[item.amount, item.unit, item.name].filter(Boolean).join(' ')}{item.note ? ` (${item.note})` : ''}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            {payload.data.steps && payload.data.steps.length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">Pasos</h2>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-300">
                  {payload.data.steps.map((item, index) => <li key={index}>{item.bodyText}{item.duration ? ` (${item.duration} min)` : ''}</li>)}
                </ol>
              </section>
            ) : null}
            {payload.data.attributes && payload.data.attributes.length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">Atributos</h2>
                <ul className="mt-2 space-y-1 text-sm text-slate-300">
                  {payload.data.attributes.map((item, index) => <li key={index}><strong>{item.key}:</strong> {displayValue(item.value)}</li>)}
                </ul>
              </section>
            ) : null}
            {payload.bodyText ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">Contenido</h2>
                <div className="mt-2 whitespace-pre-wrap text-base leading-7 text-slate-200">
                  {payload.bodyText.split(/\n{2,}/).map((paragraph, index) => <p key={index} className="mb-3">{paragraph}</p>)}
                </div>
              </section>
            ) : null}
            <p className="no-print mt-8 border-t border-slate-800 pt-4 text-xs text-slate-400">
              Compartido con Coope Docs · <a href="/" className="text-[var(--app-accent)]">Crear mi propio documento</a>
            </p>
          </article>
        </>
      ) : null}
    </AppShell>
  );
}

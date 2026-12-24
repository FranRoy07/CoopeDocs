import { useEffect, useState } from 'react';
import GuestEditor, {
  GuestWorkspace,
} from './features/guest/GuestEditor';
import RegisterImport from './features/auth/RegisterImport';
import type { GuestDocumentIndex } from './lib/guestDocuments';

type ApiStatus = 'loading' | 'ok' | 'error';

const STATUS_VIEW: Record<
  ApiStatus,
  { badgeClass: string; dotClass: string; label: string; message: string }
> = {
  loading: {
    badgeClass: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
    dotClass: 'bg-sky-300',
    label: 'Comprobando',
    message: 'Comprobando el estado de la API…',
  },
  ok: {
    badgeClass: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    dotClass: 'bg-emerald-300',
    label: 'API operativa',
    message: 'La API respondió correctamente. La base está lista para continuar.',
  },
  error: {
    badgeClass: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
    dotClass: 'bg-rose-300',
    label: 'API no disponible',
    message: 'No se pudo contactar con la API. Inicia el backend y vuelve a intentarlo.',
  },
};

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

function isHealthyPayload(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) return false;
  return (
    'status' in payload &&
    payload.status === 'ok' &&
    'service' in payload &&
    payload.service === 'api'
  );
}

export default function App() {
  const [status, setStatus] = useState<ApiStatus>('loading');
  const [refreshKey, setRefreshKey] = useState(0);
  const [guestView, setGuestView] = useState(false);
  const [guestDocument, setGuestDocument] = useState<GuestDocumentIndex | null>(null);
  const [registerView, setRegisterView] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/v1/health/', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Unexpected status ${response.status}`);
        }
        const payload: unknown = await response.json();
        if (!isHealthyPayload(payload)) {
          throw new Error('Unexpected health payload');
        }
        if (!controller.signal.aborted) setStatus('ok');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [refreshKey]);

  const view = STATUS_VIEW[status];

  const retry = () => {
    setStatus('loading');
    setRefreshKey((value) => value + 1);
  };

  if (guestDocument) {
    return (
      <GuestEditor
        document={guestDocument}
        onClose={() => setGuestDocument(null)}
      />
    );
  }

  if (registerView) {
    return <RegisterImport onClose={() => setRegisterView(false)} />;
  }

  if (guestView) {
    return (
      <GuestWorkspace
        onOpen={(document) => setGuestDocument(document)}
      />
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl"
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col px-6 py-8 sm:px-10">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-xl bg-emerald-400 text-sm font-bold text-slate-950"
            >
              CD
            </div>
            <div>
              <p className="font-semibold tracking-tight">Coope Docs</p>
              <p className="text-xs text-slate-400">Documentos colaborativos</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGuestView(true)}
              className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200"
            >
              Abrir modo invitado
            </button>
            <button
              type="button"
              onClick={() => setRegisterView(true)}
              className="rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-xs font-medium text-sky-200"
            >
              Crear cuenta
            </button>
            <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-300">
              Etapa 3 · Local
            </span>
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-center py-16">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-300">
            Base operativa
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            El punto de partida para documentos colaborativos.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
            La API, el servidor de colaboración y la interfaz comparten una base técnica
            preparada para crecer por etapas.
          </p>

          <section
            aria-labelledby="system-status-title"
            className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]"
          >
            <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl shadow-black/20">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 id="system-status-title" className="text-lg font-semibold">
                    Estado del sistema
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Comprobación en vivo del servicio de API.
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${view.badgeClass}`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-1.5 rounded-full ${view.dotClass}`}
                  />
                  {view.label}
                </span>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      API Django
                    </p>
                    <code className="mt-1 block text-sm text-slate-200">
                      /api/v1/health/
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={retry}
                    disabled={status === 'loading'}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Reintentar
                  </button>
                </div>
                <p role="status" aria-live="polite" className="mt-4 text-sm text-slate-300">
                  {view.message}
                </p>
              </div>
            </div>

            <aside className="rounded-3xl border border-slate-800 bg-slate-900/40 p-6">
              <h2 className="text-lg font-semibold">Qué incluye esta base</h2>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-300">
                <li>API REST con Django 5.2 LTS y health checks.</li>
                <li>Servidor colaborativo con Hocuspocus 4 y Yjs.</li>
                <li>Interfaz React 19 con Vite y Tailwind CSS 4.</li>
              </ul>
              <p className="mt-5 border-t border-slate-800 pt-4 text-sm leading-6 text-slate-400">
                La autenticación, los documentos y la edición en tiempo real se incorporan en
                las siguientes etapas.
              </p>
            </aside>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-xs text-slate-500">
          <span>Coope Docs · Etapa 1</span>
          <span>Django · Hocuspocus · React</span>
        </footer>
      </div>
    </div>
  );
}

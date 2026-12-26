import { useEffect, useState } from 'react';
import GuestEditor, {
  GuestWorkspace,
} from './features/guest/GuestEditor';
import RegisterImport from './features/auth/RegisterImport';
import LoginForm from './features/auth/LoginForm';
import WorkspaceDashboard from './features/workspaces/WorkspaceDashboard';
import InvitationResponse from './features/workspaces/InvitationResponse';
import type { GuestDocumentIndex } from './lib/guestDocuments';
import { getPendingGuestDocuments } from './lib/importGuestDocuments';

type ApiStatus = 'loading' | 'ok' | 'error';

interface AuthUser {
  id: string;
  email: string;
  name: string;
  is_staff?: boolean;
}

const STATUS_VIEW: Record<
  ApiStatus,
  { badgeClass: string; dotClass: string; label: string; message: string }
> = {
  loading: {
    badgeClass: 'border-[#6f8f77]/50 bg-[#5f7f67]/10 text-[#d7e5da]',
    dotClass: 'bg-[#9bb29f]',
    label: 'Comprobando',
    message: 'Comprobando el estado de la API…',
  },
  ok: {
    badgeClass: 'border-[#6f8f77]/50 bg-[#5f7f67]/15 text-[#d7e5da]',
    dotClass: 'bg-[#9bb29f]',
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
  const [loginView, setLoginView] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authRefresh, setAuthRefresh] = useState(0);
  const [importForUser, setImportForUser] = useState<AuthUser | null>(null);
  const [highContrast, setHighContrast] = useState(() => localStorage.getItem('coopedocs.contrast') === 'high');
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.contrast = highContrast ? 'high' : 'normal';
    localStorage.setItem('coopedocs.contrast', highContrast ? 'high' : 'normal');
  }, [highContrast]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as unknown as { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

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

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/v1/auth/me/', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          setAuthUser(null);
          return;
        }
        const payload: unknown = await response.json();
        if (
          typeof payload === 'object' &&
          payload !== null &&
          'user' in payload &&
          typeof payload.user === 'object' &&
          payload.user !== null &&
          'id' in payload.user &&
          'email' in payload.user &&
          'name' in payload.user
        ) {
          setAuthUser(payload.user as AuthUser);
        } else {
          setAuthUser(null);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) setAuthUser(null);
      });
    return () => controller.abort();
  }, [authRefresh]);

  const view = STATUS_VIEW[status];
  const invitationToken = window.location.pathname.match(
    /^\/invitations\/([^/]+)\/?$/,
  )?.[1];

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
    return (
      <RegisterImport
        onClose={() => {
          setRegisterView(false);
          setAuthRefresh((value) => value + 1);
        }}
      />
    );
  }

  if (importForUser) {
    return (
      <RegisterImport
        initialUser={importForUser}
        onClose={() => {
          setImportForUser(null);
          setAuthRefresh((value) => value + 1);
        }}
      />
    );
  }

  if (loginView) {
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
        <button type="button" onClick={() => setLoginView(false)} className="btn-ghost btn-sm mb-4">
          ? Volver al inicio
        </button>
        <LoginForm
          onRegister={() => {
            setLoginView(false);
            setRegisterView(true);
          }}
          onAuthenticated={(user) => {
            setAuthUser(user);
            setLoginView(false);
            if (getPendingGuestDocuments().length > 0) {
              setImportForUser(user);
            }
          }}
        />
      </main>
    );
  }

  if (authUser) {
    if (invitationToken) {
      return (
        <InvitationResponse
          token={invitationToken}
          onDone={() => {
            window.history.replaceState(null, '', '/');
            setAuthRefresh((value) => value + 1);
          }}
        />
      );
    }
    return (
      <WorkspaceDashboard
        user={authUser}
        onLogout={() => {
          setAuthUser(null);
          window.history.replaceState(null, '', '/');
        }}
        onImportLocalDocs={() => setImportForUser(authUser)}
      />
    );
  }

  if (guestView) {
    return (
      <GuestWorkspace
        onOpen={(document) => setGuestDocument(document)}
        onClose={() => setGuestView(false)}
      />
    );
  }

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

      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col px-6 py-8 sm:px-10">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-xl bg-[#5f7f67] text-sm font-bold text-[#f3f7f4]"
            >
              CD
            </div>
            <div>
              <p className="font-semibold tracking-tight">Coope Docs</p>
              <p className="text-xs text-slate-400">Documentos colaborativos</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {installPrompt ? (
              <button
                type="button"
                onClick={() => { void installPrompt.prompt(); void installPrompt.userChoice.finally(() => setInstallPrompt(null)); }}
                className="rounded-full border border-emerald-400/30 bg-[#5f7f67]/12 px-3 py-1 text-xs font-medium text-[#d7e5da]"
              >
                Instalar app
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              aria-pressed={highContrast}
              className="rounded-full border border-slate-500 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-100"
            >
              {highContrast ? 'Contraste normal' : 'Alto contraste'}
            </button>
            <button
              type="button"
              onClick={() => setGuestView(true)}
              className="rounded-full border border-emerald-400/30 bg-[#5f7f67]/12 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Abrir modo invitado
            </button>
            <button
              type="button"
              onClick={() => setRegisterView(true)}
              className="rounded-full border border-[#6f8f77]/50 bg-[#5f7f67]/10 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Crear cuenta
            </button>
            <button
              type="button"
              onClick={() => setLoginView(true)}
              className="rounded-full border border-[#6f8f77]/50 bg-[#5f7f67]/10 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Iniciar sesión
            </button>
            <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-300">
              Etapa 8 · Preview local
            </span>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col justify-center py-16">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">
            Coope Docs para tu equipo
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Colaborá en documentos, recetas e ideas desde un mismo espacio.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
            Organizá tus workspaces, editá en equipo y conservá comentarios e historial de
            versiones. También podés seguir trabajando localmente sin conexión.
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
              <h2 className="text-lg font-semibold">Ya disponible en esta versión</h2>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-300">
                <li>Workspaces con roles e invitaciones.</li>
                <li>Documentos, recetas y edición colaborativa.</li>
                <li>Comentarios, versiones y restauración segura.</li>
              </ul>
              <p className="mt-5 border-t border-slate-800 pt-4 text-sm leading-6 text-slate-400">
                Esta vista usa SQLite local. Neon y el envío SMTP real no forman parte del
                preview.
              </p>
            </aside>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-xs text-slate-400">
          <span>Coope Docs · Preview local de Etapa 8</span>
          <span>Django · Hocuspocus · React</span>
        </footer>
      </div>
    </div>
  );
}

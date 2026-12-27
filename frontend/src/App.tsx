import { useEffect, useState } from 'react';
import GuestEditor, {
  GuestWorkspace,
} from './features/guest/GuestEditor';
import RegisterImport from './features/auth/RegisterImport';
import LoginForm from './features/auth/LoginForm';
import WorkspaceDashboard from './features/workspaces/WorkspaceDashboard';
import InvitationResponse from './features/workspaces/InvitationResponse';
import ThemePicker from './features/theme/ThemePicker';
import type { GuestDocumentIndex } from './lib/guestDocuments';
import { getPendingGuestDocuments } from './lib/importGuestDocuments';
import { TEMPLATE_CARDS } from './lib/templateCatalog';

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
  const [guestTemplate, setGuestTemplate] = useState<string>('free');
  const [guestDocument, setGuestDocument] = useState<GuestDocumentIndex | null>(null);
  const [registerView, setRegisterView] = useState(false);
  const [loginView, setLoginView] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authRefresh, setAuthRefresh] = useState(0);
  const [importForUser, setImportForUser] = useState<AuthUser | null>(null);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);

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
  const resetMatch = window.location.pathname.match(/^\/reset-password\/([^/]+)\/([^/]+)\/?$/);
  const [newPassword, setNewPassword] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  const confirmReset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resetMatch) return;
    setResetMsg('Guardando contraseña...');
    try {
      const csrfRes = await fetch('/api/v1/auth/csrf/', { credentials: 'include', headers: { Accept: 'application/json' } });
      const csrf = ((await csrfRes.json()) as { csrf_token: string }).csrf_token;
      const res = await fetch('/api/v1/auth/password-reset/confirm/', {
        method: 'POST', credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
        body: JSON.stringify({ uid: resetMatch[1], token: resetMatch[2], password: newPassword }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string }; token?: string[]; password?: string[] };
      if (!res.ok) throw new Error(body.error?.message || body.token?.[0] || body.password?.[0] || 'No se pudo restablecer.');
      setResetMsg('Contraseña actualizada. Ya puedes iniciar sesión.');
      window.history.replaceState(null, '', '/');
      setLoginView(true);
    } catch (e) { setResetMsg(e instanceof Error ? e.message : 'No se pudo restablecer.'); }
  };

  const retry = () => {
    setStatus('loading');
    setRefreshKey((value) => value + 1);
  };

  if (resetMatch) {
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
        <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
        <h1 className="text-2xl font-semibold">Restablecer contraseña</h1>
        <form onSubmit={confirmReset} className="mt-6 max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <label className="block text-sm text-slate-300">Nueva contraseña
            <input aria-label="Nueva contraseña" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2" />
          </label>
          <button type="submit" className="btn-primary">Guardar contraseña</button>
          {resetMsg ? <p role="status" className="text-sm text-slate-300">{resetMsg}</p> : null}
        </form>
      </main>
    );
  }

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
          ← Volver al inicio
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
        initialTemplate={guestTemplate}
        onOpen={(document) => setGuestDocument(document)}
        onClose={() => { setGuestView(false); setGuestTemplate('free'); }}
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
            <ThemePicker />
            <button
              type="button"
              onClick={() => setGuestView(true)}
              className="rounded-full border border-emerald-400/30 bg-[#5f7f67]/12 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Modo invitado
            </button>
            <button
              type="button"
              onClick={() => setLoginView(true)}
              className="rounded-full border border-[#6f8f77]/50 bg-[#5f7f67]/10 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => setRegisterView(true)}
              className="btn-primary btn-xs"
            >
              Crear cuenta
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col justify-center py-12">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">
            ¿Para qué lo vas a usar?
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Elegí una plantilla y Coope Docs te arma el espacio.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
            Recetas, guías, apuntes, cartas, proyectos y más. Podés empezar en blanco, trabajar local
            sin conexión y después crear cuenta para colaborar.
          </p>

          <section aria-labelledby="templates-title" className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="templates-title" className="text-lg font-semibold">Plantillas</h2>
                <p className="mt-1 text-sm text-slate-400">Elige un punto de partida. Siempre podés empezar en blanco.</p>
              </div>
              <button
                type="button"
                onClick={() => { setGuestTemplate('free'); setGuestView(true); }}
                className="btn-secondary btn-sm"
              >
                Empezar en blanco
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {TEMPLATE_CARDS.map((card) => (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => { setGuestTemplate(card.key); setGuestView(true); }}
                  className="group rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-left transition hover:border-[#6f8f77] hover:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-slate-800 text-xl" aria-hidden="true">{card.icon}</span>
                    <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">{card.category}</span>
                  </div>
                  <h3 className="mt-3 font-semibold text-slate-100">{card.name}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-400">{card.description}</p>
                  <span className="mt-3 inline-block text-xs text-[#b7cbbd]">Usar plantilla →</span>
                </button>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="system-status-title"
            className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]"
          >
            <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl shadow-black/20">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 id="system-status-title" className="text-lg font-semibold">Estado del sistema</h2>
                  <p className="mt-1 text-sm text-slate-400">Comprobación en vivo del servicio de API.</p>
                </div>
                <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${view.badgeClass}`}>
                  <span aria-hidden="true" className={`size-1.5 rounded-full ${view.dotClass}`} />
                  {view.label}
                </span>
              </div>
              <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">API Django</p>
                    <code className="mt-1 block text-sm text-slate-200">/api/v1/health/</code>
                  </div>
                  <button type="button" onClick={retry} disabled={status === 'loading'} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
                    Reintentar
                  </button>
                </div>
                <p role="status" aria-live="polite" className="mt-4 text-sm text-slate-300">{view.message}</p>
              </div>
            </div>

            <aside className="rounded-3xl border border-slate-800 bg-slate-900/40 p-6">
              <h2 className="text-lg font-semibold">Ya disponible en esta versión</h2>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-300">
                <li>Workspaces con roles e invitaciones.</li>
                <li>Documentos, recetas y edición colaborativa.</li>
                <li>Comentarios, versiones y restauración segura.</li>
                <li>Temas visuales personalizables (el diferenciador de Coope Docs).</li>
              </ul>
              <p className="mt-5 border-t border-slate-800 pt-4 text-sm leading-6 text-slate-400">
                Podés empezar en modo invitado. Al crear cuenta, tus documentos locales se pueden importar.
              </p>
            </aside>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-xs text-slate-400">
          <span>Coope Docs · Hecho para crear y colaborar</span>
          <span>Django · Hocuspocus · React</span>
        </footer>
      </div>
    </div>
  );
}

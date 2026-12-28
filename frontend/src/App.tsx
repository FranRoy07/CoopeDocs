import { useCallback, useEffect, useRef, useState } from 'react';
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
import { createGuestDocument, listGuestDocuments } from './lib/guestDocuments';
import { BrandMark } from './components/Avatar';
import { TEMPLATE_CARDS } from './lib/templateCatalog';
import { goBackOr, navigateTo } from './lib/navigation';

interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
  is_staff?: boolean;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

function isAuthUserPayload(payload: unknown): payload is { user: AuthUser } {
  if (typeof payload !== 'object' || payload === null || !('user' in payload)) return false;
  const user = payload.user;
  return (
    typeof user === 'object' &&
    user !== null &&
    'id' in user &&
    'email' in user &&
    'name' in user
  );
}

const isPublicAuthPath = (candidate: string) =>
  candidate === '/' || candidate === '/login' || candidate === '/register';

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [authUser, setAuthUserState] = useState<AuthUser | null>(null);
  const authUserRef = useRef<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authRefresh, setAuthRefresh] = useState(0);
  const [importForUser, setImportForUser] = useState<AuthUser | null>(null);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  const setAuthUser = (next: AuthUser | null) => {
    authUserRef.current = next;
    setAuthUserState(next);
  };

  const navigate = useCallback((to: string, options: { replace?: boolean } = {}) => {
    if (options.replace) {
      navigateTo(to, { replace: true });
    } else if (to !== window.location.pathname) {
      navigateTo(to);
    } else {
      return;
    }
    setPath(window.location.pathname || '/');
  }, []);

  useEffect(() => {
    // Asegura que el estado inicial de historia pertenezca a la app.
    navigateTo(window.location.pathname || '/', { replace: true });
    const onPop = () => {
      let nextPath = window.location.pathname || '/';
      if (authUserRef.current && isPublicAuthPath(nextPath)) {
        navigateTo('/app', { replace: true });
        nextPath = '/app';
      } else if (!authUserRef.current && (nextPath === '/app' || nextPath.startsWith('/app/'))) {
        navigateTo('/login', { replace: true });
        nextPath = '/login';
      }
      setPath(nextPath);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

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
    void fetch('/api/v1/auth/me/', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        const signedIn = response.ok;
        const payload: unknown = signedIn ? await response.json() : null;
        const nextUser = signedIn && isAuthUserPayload(payload) ? payload.user : null;
        authUserRef.current = nextUser;
        setAuthUserState(nextUser);
        if (controller.signal.aborted) return;
        const currentPath = window.location.pathname || '/';
        if (nextUser && isPublicAuthPath(currentPath)) {
          navigateTo('/app', { replace: true });
          setPath('/app');
        } else if (!nextUser && (currentPath === '/app' || currentPath.startsWith('/app/'))) {
          navigateTo('/login', { replace: true });
          setPath('/login');
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          authUserRef.current = null;
          setAuthUserState(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setAuthChecked(true);
      });
    return () => controller.abort();
  }, [authRefresh]);

  const invitationToken = path.match(/^\/invitations\/([^/]+)\/?$/)?.[1];
  const resetMatch = path.match(/^\/reset-password\/([^/]+)\/([^/]+)\/?$/);
  const guestDocMatch = path.match(/^\/guest\/doc\/([^/]+)\/?$/);
  const isGuestWorkspace = path === '/guest' || path === '/guest/';
  const isAppPath = path === '/app' || path.startsWith('/app/');
  const isRegisterPath = path === '/register';
  const isLoginPath = path === '/login';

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
      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; fields?: Record<string, string[] | string> };
      };
      if (!res.ok) {
        const fields = body.error?.fields ?? {};
        const detail =
          fields.password?.[0] ??
          fields.password ??
          fields.token?.[0] ??
          fields.token ??
          body.error?.message;
        throw new Error(typeof detail === 'string' && detail ? detail : 'No se pudo restablecer.');
      }
      setResetMsg('Contraseña actualizada. Ya puedes iniciar sesión.');
      navigate('/login', { replace: true });
    } catch (e) { setResetMsg(e instanceof Error ? e.message : 'No se pudo restablecer.'); }
  };

  const openGuestTemplate = (templateKey: string, title?: string) => {
    const card = TEMPLATE_CARDS.find((item) => item.key === templateKey);
    const document = createGuestDocument(title ?? card?.sampleTitle ?? 'Documento sin título', templateKey);
    navigate(`/guest/doc/${document.id}`);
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
          <p className="text-xs text-slate-400">Debe tener al menos 8 caracteres, no ser común ni parecerse a tu nombre o correo.</p>
          <button type="submit" className="btn-primary">Guardar contraseña</button>
          {resetMsg ? <p role="status" className="text-sm text-slate-300">{resetMsg}</p> : null}
        </form>
      </main>
    );
  }

  if (invitationToken) {
    if (!authChecked && !authUser) {
      return (
        <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
          <p className="text-sm text-slate-400">Comprobando sesión…</p>
        </main>
      );
    }
    if (!authUser) {
      return (
        <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
          <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
          <p className="mb-4 text-sm text-slate-300">Iniciá sesión para responder la invitación.</p>
          <LoginForm
            onRegister={() => navigate('/register')}
            onAuthenticated={(nextUser) => {
              setAuthUser(nextUser);
              navigate(`/invitations/${invitationToken}`, { replace: true });
            }}
          />
        </main>
      );
    }
    return (
      <InvitationResponse
        token={invitationToken}
        onDone={() => {
          navigate('/app', { replace: true });
          setAuthRefresh((value) => value + 1);
        }}
      />
    );
  }

  if (isAppPath) {
    if (!authChecked && !authUser) {
      return (
        <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
          <p className="text-sm text-slate-400">Comprobando sesión…</p>
        </main>
      );
    }
    if (!authUser) {
      return (
        <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
          <p className="text-sm text-slate-400">Redirigiendo al inicio de sesión…</p>
        </main>
      );
    }
    if (importForUser) {
      return (
        <RegisterImport
          initialUser={importForUser}
          onClose={() => {
            setImportForUser(null);
            setAuthRefresh((value) => value + 1);
            navigate('/app', { replace: true });
          }}
        />
      );
    }
    return (
      <WorkspaceDashboard
        user={authUser}
        path={path}
        onNavigate={navigate}
        onLogout={() => {
          setAuthUser(null);
          navigate('/', { replace: true });
        }}
        onImportLocalDocs={() => setImportForUser(authUser)}
        onUserUpdated={(updated) => setAuthUser(updated)}
      />
    );
  }

  if (guestDocMatch) {
    const guestDocument = listGuestDocuments().find((item) => item.id === guestDocMatch[1]) ?? null;
    if (guestDocument) {
      return (
        <GuestEditor
          document={guestDocument}
          onClose={() => goBackOr('/guest', navigate)}
        />
      );
    }
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
        <h1 className="text-2xl font-semibold">Documento local no encontrado</h1>
        <p className="mt-2 text-sm text-slate-400">Este documento ya no está guardado en este navegador.</p>
        <button type="button" onClick={() => navigate('/guest', { replace: true })} className="btn-primary mt-5">Ir al modo invitado</button>
      </main>
    );
  }

  if (isGuestWorkspace) {
    return (
      <GuestWorkspace
        initialTemplate="free"
        onOpen={(document: GuestDocumentIndex) => navigate(`/guest/doc/${document.id}`)}
        onClose={() => goBackOr('/', navigate)}
      />
    );
  }

  if (isRegisterPath) {
    return (
      <RegisterImport
        onClose={() => {
          setAuthRefresh((value) => value + 1);
          navigate(authUser ? '/app' : '/', { replace: true });
        }}
      />
    );
  }

  if (isLoginPath) {
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
        <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
        <button type="button" onClick={() => navigate('/')} className="btn-ghost btn-sm mb-4">
          ← Volver al inicio
        </button>
        {resetMsg ? <p role="status" className="mb-4 rounded-xl border border-[#6f8f77]/50 bg-[#5f7f67]/10 px-3 py-2 text-sm text-[#d7e5da]">{resetMsg}</p> : null}
        <LoginForm
          onRegister={() => navigate('/register')}
          onAuthenticated={(user) => {
            setAuthUser(user);
            if (getPendingGuestDocuments().length > 0) {
              setImportForUser(user);
            }
            navigate('/app', { replace: true });
          }}
        />
      </main>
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

      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col px-6 py-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <button type="button" onClick={() => navigate('/')} className="flex items-center gap-3 text-left" aria-label="Ir al inicio de Coope Docs">
            <BrandMark size={40} />
            <div>
              <p className="font-semibold tracking-tight">Coope Docs</p>
              <p className="hidden text-xs text-slate-400 sm:block">Documentos colaborativos</p>
            </div>
          </button>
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
            <ThemePicker compact />
            <button
              type="button"
              onClick={() => navigate('/guest')}
              className="rounded-full border border-emerald-400/30 bg-[#5f7f67]/12 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Modo invitado
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="rounded-full border border-[#6f8f77]/50 bg-[#5f7f67]/10 px-3 py-1 text-xs font-medium text-[#d7e5da]"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="btn-primary btn-xs"
            >
              Crear cuenta
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col gap-6 py-8">
          <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">
              ¿Para qué lo vas a usar?
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Elegí una plantilla y Coope Docs te arma el espacio.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              Recetas, guías, apuntes, cartas, proyectos y más. Podés empezar en blanco, trabajar local
              sin conexión y después crear cuenta para colaborar.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => openGuestTemplate('free', 'Documento sin título')}
                className="btn-primary"
              >
                Empezar en blanco
              </button>
              <button type="button" onClick={() => navigate('/guest')} className="btn-secondary">
                Ver mis documentos locales
              </button>
            </div>
          </section>

          <section aria-labelledby="templates-title" className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="templates-title" className="text-lg font-semibold">Plantillas</h2>
                <p className="mt-1 text-sm text-slate-400">Elige un punto de partida. La plantilla abre con su estructura lista para completar.</p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {TEMPLATE_CARDS.map((card) => (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => openGuestTemplate(card.key)}
                  className="group rounded-2xl border border-slate-800 bg-slate-950/50 p-4 text-left transition hover:border-[#6f8f77] hover:bg-slate-900"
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
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-xs text-slate-400">
          <span>Coope Docs · Hecho para crear y colaborar</span>
          <span>Django · Hocuspocus · React</span>
        </footer>
      </div>
    </div>
  );
}

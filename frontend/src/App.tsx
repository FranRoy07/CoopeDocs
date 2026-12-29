import { useCallback, useEffect, useRef, useState } from 'react';
import GuestEditor, {
  GuestWorkspace,
} from './features/guest/GuestEditor';
import RegisterImport from './features/auth/RegisterImport';
import LoginForm from './features/auth/LoginForm';
import WorkspaceDashboard from './features/workspaces/WorkspaceDashboard';
import InvitationResponse from './features/workspaces/InvitationResponse';
import InviteLinkResponse from './features/workspaces/InviteLinkResponse';
import PublicSharePage from './features/share/PublicSharePage';
import type { GuestDocumentIndex } from './lib/guestDocuments';
import { getPendingGuestDocuments } from './lib/importGuestDocuments';
import { createGuestDocument, listGuestDocuments } from './lib/guestDocuments';
import AppShell from './components/AppShell';
import TemplateGallery from './components/TemplateGallery';
import OnboardingTip from './components/OnboardingTip';
import { TEMPLATE_CARDS, recordRecentTemplate } from './lib/templateCatalog';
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
  const [emailConfirmMsg, setEmailConfirmMsg] = useState('');
  const [emailConfirmDone, setEmailConfirmDone] = useState(false);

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

  useEffect(() => {
    if (!authChecked || authUser) return;
    if ((window.location.pathname || '/') !== '/') return;
    const key = new URLSearchParams(window.location.search).get('plantilla');
    if (!key) return;
    const card = TEMPLATE_CARDS.find((item) => item.key === key);
    if (!card) return;
    const timer = window.setTimeout(() => {
      const document = createGuestDocument(card.sampleTitle, card.key);
      recordRecentTemplate(card.key);
      window.history.replaceState(window.history.state, '', '/');
      navigateTo(`/guest/doc/${document.id}`);
      setPath(`/guest/doc/${document.id}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authChecked, authUser]);

  const invitationToken = path.match(/^\/invitations\/([^/]+)\/?$/)?.[1];
  const inviteLinkToken = path.match(/^\/invite\/([^/]+)\/?$/)?.[1];
  const shareMatch = path.match(/^\/s\/([^/]+)\/?$/)?.[1];
  const resetMatch = path.match(/^\/reset-password\/([^/]+)\/([^/]+)\/?$/);
  const emailConfirmToken = path.match(/^\/confirm-email\/([^/]+)\/?$/)?.[1];
  const guestDocMatch = path.match(/^\/guest\/doc\/([^/]+)\/?$/);
  const isGuestWorkspace = path === '/guest' || path === '/guest/';
  const isAppPath = path === '/app' || path.startsWith('/app/');
  const isRegisterPath = path === '/register';
  const isLoginPath = path === '/login';

  useEffect(() => {
    if (!emailConfirmToken) return;
    let active = true;
    void (async () => {
      try {
        const csrfRes = await fetch('/api/v1/auth/csrf/', { credentials: 'include', headers: { Accept: 'application/json' } });
        const csrf = ((await csrfRes.json()) as { csrf_token: string }).csrf_token;
        const res = await fetch('/api/v1/auth/email-change/confirm/', {
          method: 'POST', credentials: 'include',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
          body: JSON.stringify({ token: decodeURIComponent(emailConfirmToken) }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          error?: { message?: string; fields?: Record<string, string[] | string> };
        };
        if (!res.ok) {
          const fields = body.error?.fields ?? {};
          const detail = fields.token?.[0] ?? fields.token ?? fields.email?.[0] ?? fields.email ?? body.error?.message;
          throw new Error(typeof detail === 'string' && detail ? detail : 'No se pudo confirmar el correo.');
        }
        if (active) {
          setEmailConfirmMsg('Correo actualizado correctamente.');
          setEmailConfirmDone(true);
          setAuthRefresh((value) => value + 1);
        }
      } catch (error) {
        if (active) {
          setEmailConfirmMsg(error instanceof Error ? error.message : 'No se pudo confirmar el correo.');
          setEmailConfirmDone(false);
        }
      }
    })();
    return () => { active = false; };
  }, [emailConfirmToken]);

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

  if (emailConfirmToken) {
    return (
      <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle="Confirmar correo">
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">Confirmar cambio de correo</h1>
          <p className="mt-3 text-sm text-slate-300" role="status">
            {emailConfirmMsg || 'Verificando enlace…'}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {emailConfirmDone ? (
              <button type="button" className="btn-primary" onClick={() => navigate(authUser ? '/app' : '/login')}>
                {authUser ? 'Ir a mi espacio' : 'Iniciar sesión'}
              </button>
            ) : null}
            <button type="button" className="btn-secondary" onClick={() => navigate('/')}>Volver al inicio</button>
          </div>
        </section>
      </AppShell>
    );
  }

  if (shareMatch) {
    return <PublicSharePage token={shareMatch} />;
  }

  if (inviteLinkToken) {
    if (!authChecked && !authUser) {
      return (
        <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
          <p className="text-sm text-slate-400">Comprobando sesión…</p>
        </main>
      );
    }
    if (!authUser) {
      return (
        <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle="Invitación por enlace">
          <p className="mb-4 text-sm text-slate-300">Inicia sesión o crea una cuenta para unirte al espacio.</p>
          <LoginForm
            onRegister={() => navigate('/register')}
            onAuthenticated={(nextUser) => {
              setAuthUser(nextUser);
              navigate(`/invite/${inviteLinkToken}`, { replace: true });
            }}
          />
        </AppShell>
      );
    }
    return (
      <InviteLinkResponse
        token={inviteLinkToken}
        onDone={() => {
          setAuthRefresh((value) => value + 1);
          navigate('/app', { replace: true });
        }}
      />
    );
  }

  const openGuestTemplate = (templateKey: string, title?: string) => {
    const card = TEMPLATE_CARDS.find((item) => item.key === templateKey);
    const document = createGuestDocument(title ?? card?.sampleTitle ?? 'Documento sin título', templateKey);
    recordRecentTemplate(templateKey);
    navigate(`/guest/doc/${document.id}`);
  };

  if (resetMatch) {
    return (
      <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle="Recuperar acceso">
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">Restablecer contraseña</h1>
          <form onSubmit={confirmReset} className="mt-6 max-w-md space-y-4">
            <label className="block text-sm text-slate-300">Nueva contraseña
              <input aria-label="Nueva contraseña" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input-base mt-2" autoComplete="new-password" />
            </label>
            <p className="text-xs text-slate-400">Debe tener al menos 8 caracteres, no ser común ni parecerse a tu nombre o correo.</p>
            <button type="submit" className="btn-primary">Guardar contraseña</button>
            {resetMsg ? <p role="status" className="text-sm text-slate-300">{resetMsg}</p> : null}
          </form>
        </section>
      </AppShell>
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
        <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle="Invitación">
          <p className="mb-4 text-sm text-slate-300">Inicia sesión para responder la invitación.</p>
          <LoginForm
            onRegister={() => navigate('/register')}
            onAuthenticated={(nextUser) => {
              setAuthUser(nextUser);
              navigate(`/invitations/${invitationToken}`, { replace: true });
            }}
          />
        </AppShell>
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
          onHome={() => navigate('/')}
          onCreateAccount={() => navigate('/register')}
          onLogin={() => navigate('/login')}
          onDocuments={() => navigate('/guest')}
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
        onCreateAccount={() => navigate('/register')}
        onLogin={() => navigate('/login')}
      />
    );
  }

  if (isRegisterPath) {
    return (
      <RegisterImport
        onRegistered={(registered) => {
          setAuthUser(registered);
          setAuthRefresh((value) => value + 1);
        }}
        onClose={() => {
          setAuthRefresh((value) => value + 1);
          navigate(authUserRef.current ? '/app' : '/', { replace: true });
        }}
      />
    );
  }

  if (isLoginPath) {
    return (
      <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle="Tu cuenta" actions={<button type="button" onClick={() => navigate('/')} className="btn-ghost btn-sm">Volver al inicio</button>}>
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
      </AppShell>
    );
  }

  return (
    <AppShell
      onHome={() => navigate('/')}
      footer
      actions={(
        <>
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
            onClick={() => navigate('/guest')}
            className="btn-ghost btn-sm"
          >
            Modo invitado
          </button>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="btn-secondary btn-sm"
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => navigate('/register')}
            className="btn-primary btn-sm"
          >
            Crear cuenta
          </button>
        </>
      )}
    >
      <div className="flex flex-col gap-6">
        <OnboardingTip id="landing" title="Empieza por una plantilla o en blanco">
          <p>Puedes probar todo sin crear cuenta: tus documentos quedan en este navegador y puedes importarlos cuando te registres.</p>
        </OnboardingTip>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">
            ¿Para qué lo vas a usar?
          </p>
          <h1 className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Elige una plantilla y Coope Docs te arma el espacio.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
            Recetas, guías, apuntes, cartas, proyectos y más. Puedes empezar en blanco, trabajar local
            sin conexión y después crear una cuenta para colaborar.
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

        <section aria-labelledby="templates-title" className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <h2 id="templates-title" className="text-lg font-semibold">Plantillas</h2>
          <p className="mt-1 text-sm text-slate-400">Elige un punto de partida. La plantilla abre con su estructura lista para completar.</p>
          <div className="mt-4">
            <TemplateGallery onSelect={openGuestTemplate} />
          </div>
        </section>
      </div>
    </AppShell>
  );
}

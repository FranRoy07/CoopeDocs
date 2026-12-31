import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { GuestDocumentIndex } from './lib/guestDocuments';
import {
  createGuestDocument,
  getPendingGuestDocuments,
  getRecentGuestDocuments,
  listGuestDocuments,
  plainTextToHtml,
  saveGuestPendingHtml,
} from './lib/guestDocuments';
import { useI18n } from './lib/i18n';
import { trackEvent } from './lib/analytics';
import { clearCloudOfflineData } from './lib/offlineCache';
import AppShell from './components/AppShell';
import TemplateGallery from './components/TemplateGallery';
import OnboardingTip from './components/OnboardingTip';
import { TEMPLATE_CARDS, recordRecentTemplate } from './lib/templateCatalog';
import { goBackOr, navigateTo } from './lib/navigation';

// Code-splitting por ruta: el editor (TipTap/Yjs) y los paneles pesados se cargan
// solo cuando se navega a su pantalla, dejando un bundle inicial liviano.
const GuestEditor = lazy(() =>
  import('./features/guest/GuestEditor').then((module) => ({ default: module.default })),
);
const GuestWorkspace = lazy(() =>
  import('./features/guest/GuestEditor').then((module) => ({ default: module.GuestWorkspace })),
);
const RegisterImport = lazy(() => import('./features/auth/RegisterImport'));
const LoginForm = lazy(() => import('./features/auth/LoginForm'));
const WorkspaceDashboard = lazy(() => import('./features/workspaces/WorkspaceDashboard'));
const InvitationResponse = lazy(() => import('./features/workspaces/InvitationResponse'));
const InviteLinkResponse = lazy(() => import('./features/workspaces/InviteLinkResponse'));
const PublicSharePage = lazy(() => import('./features/share/PublicSharePage'));
const PublicCollectionPage = lazy(() => import('./features/share/PublicCollectionPage'));
const OpenFilePage = lazy(() => import('./features/import/OpenFilePage'));

function AppLoading() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
      <p className="text-sm text-slate-400" role="status">Cargando…</p>
    </main>
  );
}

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

const AUTH_CACHE_KEY = 'coopedocs.auth.user.v1';

function isAuthUser(value: unknown): value is AuthUser {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'email' in value &&
    'name' in value &&
    typeof (value as { id?: unknown }).id === 'string' &&
    typeof (value as { email?: unknown }).email === 'string'
  );
}

function readCachedAuthUser(): AuthUser | null {
  try {
    const raw = window.localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isAuthUser(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedAuthUser(user: AuthUser | null): void {
  try {
    if (user) window.localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(AUTH_CACHE_KEY);
  } catch {
    // Si el almacenamiento no está disponible, la app sigue funcionando online.
  }
}

function AppContent() {
  const { t } = useI18n();
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [authUser, setAuthUserState] = useState<AuthUser | null>(() => readCachedAuthUser());
  const authUserRef = useRef<AuthUser | null>(readCachedAuthUser());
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
    writeCachedAuthUser(next);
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
        writeCachedAuthUser(nextUser);
        if (!nextUser) void clearCloudOfflineData();
        if (controller.signal.aborted) return;
        const currentPath = window.location.pathname || '/';
        const hasSharePayload = ['share_title', 'share_text', 'share_url'].some((key) =>
          new URLSearchParams(window.location.search).has(key),
        );
        if (nextUser && isPublicAuthPath(currentPath) && !hasSharePayload) {
          navigateTo('/app', { replace: true });
          setPath('/app');
        } else if (!nextUser && (currentPath === '/app' || currentPath.startsWith('/app/'))) {
          navigateTo('/login', { replace: true });
          setPath('/login');
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          // Sin conexión: conservar la última sesión conocida para abrir documentos
          // desde IndexedDB. Un 401 real (respuesta del servidor) sí limpia la sesión.
          const cached = readCachedAuthUser();
          const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
          if (!offline || !cached) {
            authUserRef.current = null;
            setAuthUserState(null);
            if (!offline) {
              writeCachedAuthUser(null);
              void clearCloudOfflineData();
            }
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setAuthChecked(true);
      });
    return () => controller.abort();
  }, [authRefresh]);

  useEffect(() => {
    const onOnline = () => {
      if (authUserRef.current) setAuthRefresh((value) => value + 1);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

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
      trackEvent('template_selected', { template: card.key, source: 'seo' });
      trackEvent('guest_doc_created', { template: card.key, source: 'seo' });
      window.history.replaceState(window.history.state, '', '/');
      navigateTo(`/guest/doc/${document.id}`);
      setPath(`/guest/doc/${document.id}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authChecked, authUser]);

  useEffect(() => {
    if (!authChecked) return;
    if ((window.location.pathname || '/') !== '/') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('plantilla')) return;
    const sharedTitle = params.get('share_title');
    const sharedText = params.get('share_text');
    const sharedUrl = params.get('share_url');
    if (!sharedText && !sharedUrl) return;
    const timer = window.setTimeout(() => {
      const content = [sharedText, sharedUrl].filter(Boolean).join('\n\n');
      const document = createGuestDocument((sharedTitle || 'Documento compartido').slice(0, 200), 'free');
      saveGuestPendingHtml(document.id, plainTextToHtml(content));
      trackEvent('guest_doc_created', { source: 'share_target' });
      window.history.replaceState(window.history.state, '', '/');
      navigateTo(`/guest/doc/${document.id}`);
      setPath(`/guest/doc/${document.id}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authChecked, authUser]);

  useEffect(() => {
    if (path === '/') trackEvent('landing_view');
    if (path === '/register') trackEvent('signup_started');
  }, [path]);

  const invitationToken = path.match(/^\/invitations\/([^/]+)\/?$/)?.[1];
  const inviteLinkToken = path.match(/^\/invite\/([^/]+)\/?$/)?.[1];
  const shareMatch = path.match(/^\/s\/([^/]+)\/?$/)?.[1];
  const collectionShareMatch = path.match(/^\/c\/([^/]+)\/?$/)?.[1];
  const isOpenFilePath = path === '/open-file';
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
      <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle={t('auth.confirmEmail')}>
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">{t('auth.confirmEmailTitle')}</h1>
          <p className="mt-3 text-sm text-slate-300" role="status">
            {emailConfirmMsg || t('auth.verifying')}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {emailConfirmDone ? (
              <button type="button" className="btn-primary" onClick={() => navigate(authUser ? '/app' : '/login')}>
                {authUser ? t('auth.goWorkspace') : t('landing.login')}
              </button>
            ) : null}
            <button type="button" className="btn-secondary" onClick={() => navigate('/')}>{t('auth.backHome')}</button>
          </div>
        </section>
      </AppShell>
    );
  }

  if (shareMatch) {
    return <PublicSharePage token={shareMatch} />;
  }

  if (collectionShareMatch) {
    return <PublicCollectionPage token={collectionShareMatch} />;
  }

  if (isOpenFilePath) {
    return (
      <OpenFilePage
        authenticated={Boolean(authUser)}
        authPending={!authChecked && !authUser}
        onNavigate={navigate}
      />
    );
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
        <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle={t('invite.subtitle')}>
          <p className="mb-4 text-sm text-slate-300">{t('auth.invitationLoginLead')}</p>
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
    trackEvent('template_selected', { template: templateKey, source: 'landing' });
    trackEvent('guest_doc_created', { template: templateKey, source: 'landing' });
    navigate(`/guest/doc/${document.id}`);
  };

  if (resetMatch) {
    return (
      <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle={t('auth.recoverTitle')}>
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">{t('auth.resetTitle')}</h1>
          <form onSubmit={confirmReset} className="mt-6 max-w-md space-y-4">
            <label className="block text-sm text-slate-300">{t('auth.newPassword')}
              <input aria-label="Nueva contraseña" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input-base mt-2" autoComplete="new-password" />
            </label>
            <p className="text-xs text-slate-400">{t('auth.passwordHint')}</p>
            <button type="submit" className="btn-primary">{t('auth.savePassword')}</button>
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
        <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle={t('invite.subtitle')}>
          <p className="mb-4 text-sm text-slate-300">{t('auth.requiredLogin')}</p>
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
          void clearCloudOfflineData();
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
          key={guestDocument.id}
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
          trackEvent('signup_completed');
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
      <AppShell onHome={() => navigate('/')} maxWidth="3xl" subtitle={t('auth.accountSubtitle')} actions={<button type="button" onClick={() => navigate('/')} className="btn-ghost btn-sm">{t('auth.backHome')}</button>}>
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

  const recentGuestDocuments = getRecentGuestDocuments(4);
  const recentGuestTemplateMap = new Map(TEMPLATE_CARDS.map((card) => [card.key, card]));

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
              {t('landing.install')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => navigate('/guest')}
            className="btn-ghost btn-sm"
          >
            {t('landing.guestMode')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="btn-secondary btn-sm"
          >
            {t('landing.login')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/register')}
            className="btn-primary btn-sm"
          >
            {t('landing.register')}
          </button>
        </>
      )}
    >
      <div className="flex flex-col gap-6">
        <OnboardingTip id="landing" title={t('landing.tipTitle')}>
          <p>{t('landing.tipBody')}</p>
        </OnboardingTip>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">
            {t('landing.eyebrow')}
          </p>
          <h1 className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            {t('landing.title')}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
            {t('landing.lead')}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => openGuestTemplate('free', 'Documento sin título')}
              className="btn-primary"
            >
              {t('landing.startBlank')}
            </button>
            <button type="button" onClick={() => navigate('/guest')} className="btn-secondary">
              {t('landing.myLocalDocs')}
            </button>
          </div>
        </section>

        {recentGuestDocuments.length > 0 ? (
          <section aria-labelledby="recent-docs-title" className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="recent-docs-title" className="text-lg font-semibold">Documentos recientes</h2>
                <p className="mt-1 text-sm text-slate-400">Continúa donde lo dejaste. Estos documentos están guardados en este navegador.</p>
              </div>
              <button type="button" onClick={() => navigate('/guest')} className="btn-ghost btn-sm">
                {t('landing.myLocalDocs')}
              </button>
            </div>
            <div className="doc-recent-grid mt-4">
              {recentGuestDocuments.map((doc) => {
                const card = doc.templateKey ? recentGuestTemplateMap.get(doc.templateKey) : undefined;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => navigate(`/guest/doc/${doc.id}`)}
                    className="doc-recent-card"
                  >
                    <span className="doc-recent-icon" aria-hidden="true">{card?.icon ?? '📄'}</span>
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-semibold text-[var(--app-text)]">{doc.title || 'Documento sin título'}</span>
                      <span className="mt-1 block text-xs text-[var(--app-muted)]">
                        {card?.name ?? 'Documento'} · {new Date(doc.updatedAt).toLocaleString()}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-[var(--app-accent)]">Abrir</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="templates-title" className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <h2 id="templates-title" className="text-lg font-semibold">{t('landing.templatesTitle')}</h2>
          <p className="mt-1 text-sm text-slate-400">{t('landing.templatesLead')}</p>
          <div className="mt-4">
            <TemplateGallery onSelect={openGuestTemplate} recentTitle="Plantillas usadas recientemente" />
          </div>
        </section>
      </div>
    </AppShell>
  );
}

export default function App() {
  return (
    <Suspense fallback={<AppLoading />}>
      <AppContent />
    </Suspense>
  );
}

import { useEffect, useState } from 'react';
import AppShell from '../../components/AppShell';
import { roleLabel } from '../../lib/labels';
import { useI18n } from '../../lib/i18n';

interface InviteLinkDetails {
  workspace: { id: string; name: string };
  role: string;
  expiresAt: string | null;
  invitedBy: string;
  alreadyMember: boolean;
}

async function getCsrf(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await response.json()) as { csrf_token: string }).csrf_token;
}

export default function InviteLinkResponse({ token, onDone }: { token: string; onDone: () => void }) {
  const { t } = useI18n();
  const [details, setDetails] = useState<InviteLinkDetails | null>(null);
  const [message, setMessage] = useState(t('invite.loading'));
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/workspaces/invite-link/${encodeURIComponent(token)}/`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const body = (await response.json()) as InviteLinkDetails | { error?: { message?: string } };
        if (!response.ok || !('workspace' in body)) {
          throw new Error('error' in body && body.error?.message ? body.error.message : t('share.notFound'));
        }
        if (active) {
          setDetails(body);
          setMessage('');
        }
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'No se pudo cargar la invitación.');
      });
    return () => { active = false; };
  }, [t, token]);

  const join = async () => {
    setAccepting(true);
    setMessage(t('invite.joining'));
    try {
      const csrf = await getCsrf();
      const response = await fetch(`/api/v1/workspaces/invite-link/${encodeURIComponent(token)}/`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRFToken': csrf,
        },
        body: '{}',
      });
      const body = (await response.json()) as
        | { status: string; workspaceName?: string }
        | { error?: { message?: string } };
      if (!response.ok || !('status' in body)) {
        throw new Error('error' in body && body.error?.message ? body.error.message : 'No se pudo aceptar la invitación.');
      }
      setMessage(
        body.status === 'already_member'
          ? t('invite.joined')
          : t('invite.joinedNow', { name: body.workspaceName ?? '' }),
      );
      onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo aceptar la invitación.');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <AppShell onHome={onDone} maxWidth="3xl" subtitle={t('invite.subtitle')}>
      <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">{t('invite.title')}</h1>
        {details ? (
          <>
            <p className="mt-4 text-slate-300">
              {t('invite.invitedBy', {
                name: details.invitedBy,
                workspace: details.workspace.name,
                role: roleLabel(details.role),
              })}
            </p>
            {details.expiresAt ? (
              <p className="mt-2 text-xs text-slate-400">
                {t('invite.expires', { date: new Date(details.expiresAt).toLocaleString() })}
              </p>
            ) : null}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn-primary" disabled={accepting} onClick={() => void join()}>
                {details.alreadyMember ? t('invite.goWorkspace') : accepting ? t('invite.joining') : t('invite.join')}
              </button>
              <button type="button" className="btn-secondary" onClick={onDone}>{t('invite.back')}</button>
            </div>
          </>
        ) : null}
        {message ? <p role="status" className="mt-4 text-sm text-slate-300">{message}</p> : null}
      </section>
    </AppShell>
  );
}

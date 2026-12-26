import { useEffect, useState } from 'react';

interface InvitationDetails {
  workspace: { id: string; name: string };
  invited_by: string;
  role: string;
  expires_at: string;
}

async function csrfToken(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await response.json()) as { csrf_token: string }).csrf_token;
}

export default function InvitationResponse({
  token,
  onDone,
}: {
  token: string;
  onDone: () => void;
}) {
  const [invitation, setInvitation] = useState<InvitationDetails | null>(null);
  const [message, setMessage] = useState('Cargando invitación…');

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/workspaces/invitation/${encodeURIComponent(token)}/`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const body = (await response.json()) as
          | InvitationDetails
          | { error?: { message?: string } };
        if (!response.ok || !('workspace' in body)) {
          throw new Error(
            'error' in body
              ? body.error?.message ?? 'Invitación no disponible.'
              : 'Invitación no disponible.',
          );
        }
        if (active) {
          setInvitation(body);
          setMessage('');
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage(error instanceof Error ? error.message : 'No se pudo cargar la invitación.');
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const respond = async (action: 'accept' | 'reject') => {
    setMessage('Procesando invitación…');
    try {
      const csrf = await csrfToken();
      const response = await fetch(
        `/api/v1/workspaces/invitation/${encodeURIComponent(token)}/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRFToken': csrf,
          },
          body: JSON.stringify({ action }),
        },
      );
      const body = (await response.json()) as
        | { status: string }
        | { error?: { message?: string } };
      if (!response.ok || !('status' in body)) {
        throw new Error(
          'error' in body
            ? body.error?.message ?? 'No se pudo responder.'
            : 'No se pudo responder.',
        );
      }
      setMessage(action === 'accept' ? 'Te uniste al workspace.' : 'Invitación rechazada.');
      if (action === 'accept') onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo responder a la invitación.');
    }
  };

  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl px-6 py-10">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <h1 className="text-2xl font-semibold">Invitación a Coope Docs</h1>
        {invitation ? (
          <>
            <p className="mt-4 text-slate-300">
              <strong>{invitation.invited_by}</strong> te invitó a{' '}
              <strong>{invitation.workspace.name}</strong> con el rol{' '}
              <strong>{invitation.role}</strong>.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Vence: {new Date(invitation.expires_at).toLocaleString()}
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => void respond('accept')}
                className="rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-slate-950"
              >
                Aceptar
              </button>
              <button
                type="button"
                onClick={() => void respond('reject')}
                className="rounded-lg border border-slate-700 px-4 py-2"
              >
                Rechazar
              </button>
            </div>
          </>
        ) : null}
        <button type="button" onClick={onDone} className="mt-5 text-sm text-sky-300">
          Volver a mis workspaces
        </button>
        {message ? <p role="status" className="mt-4 text-sm text-slate-300">{message}</p> : null}
      </section>
    </main>
  );
}

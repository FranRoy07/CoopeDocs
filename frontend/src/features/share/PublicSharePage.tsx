import { useCallback, useEffect, useRef, useState } from 'react';
import AppShell from '../../components/AppShell';
import { trackEvent } from '../../lib/analytics';
import { useI18n } from '../../lib/i18n';

interface SharePayload {
  title: string;
  itemType: string;
  templateName: string;
  bodyText: string;
  updatedAt: string;
  allowComments: boolean;
  data: {
    fields?: Record<string, unknown>;
    categories?: string[];
    ingredients?: Array<{ name?: string; amount?: number; unit?: string; note?: string }>;
    steps?: Array<{ bodyText?: string; duration?: number }>;
    attributes?: Array<{ key?: string; value?: unknown }>;
  };
}

interface PublicComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string };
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
  const { t } = useI18n();
  const [payload, setPayload] = useState<SharePayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [commentName, setCommentName] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [commentStatus, setCommentStatus] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const trackedRef = useRef(false);

  const loadComments = useCallback(async (secret = '') => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (secret) headers['X-Share-Password'] = secret;
    try {
      const response = await fetch(`/api/v1/public/share/${encodeURIComponent(token)}/comments/`, {
        headers,
      });
      if (!response.ok) return;
      const body = (await response.json()) as { results?: PublicComment[] };
      setComments(body.results ?? []);
    } catch {
      // Los comentarios no bloquean la lectura del documento.
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/public/share/${encodeURIComponent(token)}/`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as SharePayload | ApiErrorBody;
        if (response.status === 403 && 'error' in body && body.error?.code === 'password_required') {
          if (active) {
            setNeedsPassword(true);
            setLoading(false);
          }
          return;
        }
        if (!response.ok || !('title' in body)) {
          throw new Error('error' in body && body.error?.message ? body.error.message : t('share.notFound'));
        }
        if (active) setPayload(body);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : t('share.notFound'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [t, token]);

  useEffect(() => {
    if (!payload || trackedRef.current) return;
    trackedRef.current = true;
    const timer = window.setTimeout(() => {
      trackEvent('public_share_viewed');
      if (payload.allowComments) void loadComments(password);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadComments, password, payload]);

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault();
    setUnlocking(true);
    setPasswordError('');
    try {
      const response = await fetch(`/api/v1/public/share/${encodeURIComponent(token)}/`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const body = (await response.json().catch(() => ({}))) as SharePayload | ApiErrorBody;
      if (!response.ok || !('title' in body)) {
        throw new Error('error' in body && body.error?.message ? body.error.message : t('share.notFound'));
      }
      setPayload(body);
      setNeedsPassword(false);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : t('share.notFound'));
    } finally {
      setUnlocking(false);
    }
  };

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!commentName.trim() || !commentBody.trim()) return;
    setPostingComment(true);
    setCommentStatus('');
    try {
      const response = await fetch(`/api/v1/public/share/${encodeURIComponent(token)}/comments/`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(password ? { 'X-Share-Password': password } : {}),
        },
        body: JSON.stringify({ authorName: commentName, body: commentBody, password }),
      });
      const body = (await response.json().catch(() => ({}))) as PublicComment | ApiErrorBody;
      if (!response.ok || !('id' in body)) {
        throw new Error('error' in body && body.error?.message ? body.error.message : 'No se pudo publicar el comentario.');
      }
      setComments((current) => [...current, body]);
      setCommentBody('');
      trackEvent('public_comment_created');
    } catch (err) {
      setCommentStatus(err instanceof Error ? err.message : 'No se pudo publicar el comentario.');
    } finally {
      setPostingComment(false);
    }
  };

  return (
    <AppShell
      onHome={() => { window.location.href = '/'; }}
      maxWidth="3xl"
      subtitle={t('share.subtitle')}
      actions={(
        <>
          <a href="/login" className="btn-secondary btn-sm">{t('landing.login')}</a>
          <a href="/" className="btn-primary btn-sm">{t('landing.register')}</a>
        </>
      )}
    >
      {loading ? (
        <p className="text-sm text-slate-400">{t('share.loading')}</p>
      ) : needsPassword && !payload ? (
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">{t('share.passwordTitle')}</h1>
          <p className="mt-3 text-sm text-slate-300">{t('share.passwordLead')}</p>
          <form onSubmit={(event) => void unlock(event)} className="mt-5 flex max-w-md flex-col gap-3 sm:flex-row">
            <label className="flex-1 text-sm text-slate-300">
              <span className="sr-only">{t('share.passwordLabel')}</span>
              <input
                type="password"
                aria-label={t('share.passwordLabel')}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="off"
                required
                className="input-base py-2 text-sm"
              />
            </label>
            <button type="submit" disabled={unlocking || !password} className="btn-primary btn-sm disabled:opacity-45">
              {unlocking ? t('share.unlocking') : t('share.unlock')}
            </button>
          </form>
          {passwordError ? <p role="alert" className="mt-3 text-sm text-rose-300">{passwordError}</p> : null}
        </section>
      ) : error ? (
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">{t('share.unavailable')}</h1>
          <p className="mt-3 text-sm text-slate-300">{error}</p>
          <a href="/" className="btn-primary mt-5">{t('share.goHome')}</a>
        </section>
      ) : payload ? (
        <>
          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300">
              {t('share.readOnly')} · {payload.templateName}
            </span>
            <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>{t('share.print')}</button>
          </div>
          <article className="document-print-area rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
            <h1 className="text-3xl font-semibold">{payload.title}</h1>
            <p className="no-print mt-1 text-xs text-slate-400">
              {t('share.updated', { date: new Date(payload.updatedAt).toLocaleString() })}
            </p>
            {payload.data.fields && Object.keys(payload.data.fields).length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">{t('share.data')}</h2>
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
              <p className="mt-4 text-sm text-slate-400">
                {t('share.categories', { list: payload.data.categories.join(', ') })}
              </p>
            ) : null}
            {payload.data.ingredients && payload.data.ingredients.length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">{t('share.ingredients')}</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
                  {payload.data.ingredients.map((item, index) => (
                    <li key={index}>{[item.amount, item.unit, item.name].filter(Boolean).join(' ')}{item.note ? ` (${item.note})` : ''}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            {payload.data.steps && payload.data.steps.length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">{t('share.steps')}</h2>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-300">
                  {payload.data.steps.map((item, index) => <li key={index}>{item.bodyText}{item.duration ? ` (${item.duration} min)` : ''}</li>)}
                </ol>
              </section>
            ) : null}
            {payload.data.attributes && payload.data.attributes.length > 0 ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">{t('share.attributes')}</h2>
                <ul className="mt-2 space-y-1 text-sm text-slate-300">
                  {payload.data.attributes.map((item, index) => <li key={index}><strong>{item.key}:</strong> {displayValue(item.value)}</li>)}
                </ul>
              </section>
            ) : null}
            {payload.bodyText ? (
              <section className="mt-6">
                <h2 className="text-lg font-semibold">{t('share.content')}</h2>
                <div className="mt-2 whitespace-pre-wrap text-base leading-7 text-slate-200">
                  {payload.bodyText.split(/\n{2,}/).map((paragraph, index) => <p key={index} className="mb-3">{paragraph}</p>)}
                </div>
              </section>
            ) : null}
            <p className="no-print mt-8 border-t border-slate-800 pt-4 text-xs text-slate-400">
              {t('share.sharedWith')} · <a href="/" className="text-[var(--app-accent)]">{t('share.createOwn')}</a>
            </p>
          </article>

          {payload.allowComments ? (
            <section className="no-print mt-6 rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
              <h2 className="text-xl font-semibold">{t('share.commentsTitle')}</h2>
              <ul className="mt-4 space-y-3">
                {comments.map((comment) => (
                  <li key={comment.id} className="rounded-xl border border-slate-800 p-3">
                    <p className="text-xs text-slate-400">
                      {comment.authorName} · {new Date(comment.createdAt).toLocaleString()}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">{comment.body}</p>
                  </li>
                ))}
                {comments.length === 0 ? <li className="text-sm text-slate-400">{t('share.commentsEmpty')}</li> : null}
              </ul>
              <form onSubmit={(event) => void submitComment(event)} className="mt-5 space-y-3">
                <label className="block text-sm text-slate-300">
                  {t('share.commentName')}
                  <input
                    aria-label={t('share.commentName')}
                    value={commentName}
                    onChange={(event) => setCommentName(event.target.value)}
                    maxLength={80}
                    required
                    className="input-base mt-1 py-2 text-sm"
                  />
                </label>
                <label className="block text-sm text-slate-300">
                  {t('share.commentBody')}
                  <textarea
                    aria-label={t('share.commentBody')}
                    value={commentBody}
                    onChange={(event) => setCommentBody(event.target.value)}
                    maxLength={4000}
                    required
                    className="input-base mt-1 min-h-20 py-2 text-sm"
                  />
                </label>
                <button type="submit" disabled={postingComment || !commentName.trim() || !commentBody.trim()} className="btn-primary btn-sm disabled:opacity-45">
                  {t('share.commentSubmit')}
                </button>
                {commentStatus ? <p role="alert" className="text-sm text-rose-300">{commentStatus}</p> : null}
              </form>
            </section>
          ) : null}
        </>
      ) : null}
    </AppShell>
  );
}

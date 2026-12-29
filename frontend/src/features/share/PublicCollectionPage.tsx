import { useEffect, useState } from 'react';
import AppShell from '../../components/AppShell';
import { useI18n } from '../../lib/i18n';

interface CollectionSharePayload {
  name: string;
  templateName: string;
  documents: Array<{
    title: string;
    templateName: string;
    bodyText: string;
    updatedAt: string;
  }>;
}

interface ApiErrorBody {
  error?: { message?: string };
}

export default function PublicCollectionPage({ token }: { token: string }) {
  const { t } = useI18n();
  const [payload, setPayload] = useState<CollectionSharePayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/public/collection/${encodeURIComponent(token)}/`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as CollectionSharePayload | ApiErrorBody;
        if (!response.ok || !('name' in body)) {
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

  return (
    <AppShell
      onHome={() => { window.location.href = '/'; }}
      maxWidth="3xl"
      subtitle={t('collectionShare.subtitle')}
      actions={(
        <>
          <a href="/login" className="btn-secondary btn-sm">{t('landing.login')}</a>
          <a href="/" className="btn-primary btn-sm">{t('landing.register')}</a>
        </>
      )}
    >
      {loading ? (
        <p className="text-sm text-slate-400">{t('share.loading')}</p>
      ) : error ? (
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">{t('share.unavailable')}</h1>
          <p className="mt-3 text-sm text-slate-300">{error}</p>
          <a href="/" className="btn-primary mt-5">{t('share.goHome')}</a>
        </section>
      ) : payload ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300">
              {t('share.readOnly')} · {payload.templateName}
            </span>
            <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>{t('share.print')}</button>
          </div>
          <h1 className="text-3xl font-semibold">{payload.name}</h1>
          <h2 className="mt-8 text-lg font-semibold">{t('collectionShare.documents')}</h2>
          {payload.documents.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">{t('collectionShare.empty')}</p>
          ) : (
            <div className="mt-4 space-y-4">
              {payload.documents.map((document, index) => (
                <article key={index} className="document-print-area rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold">{document.title}</h3>
                    <span className="text-xs text-slate-400">
                      {document.templateName} · {new Date(document.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {document.bodyText ? (
                    <div className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                      {document.bodyText.split(/\n{2,}/).map((paragraph, pIndex) => (
                        <p key={pIndex} className="mb-2">{paragraph}</p>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
          <p className="no-print mt-8 border-t border-slate-800 pt-4 text-xs text-slate-400">
            {t('share.sharedWith')} · <a href="/" className="text-[var(--app-accent)]">{t('share.createOwn')}</a>
          </p>
        </>
      ) : null}
    </AppShell>
  );
}

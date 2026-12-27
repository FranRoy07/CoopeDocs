import { useEffect, useState } from 'react';

interface CommentEntry {
  id: string;
  author: { id: string; name: string };
  body: string;
  deleted: boolean;
  edited_at: string | null;
}

interface CommentThread {
  id: string;
  author: { id: string; name: string };
  is_resolved: boolean;
  comments: CommentEntry[];
}

interface Snapshot {
  id: string;
  revision: number;
  reason: string;
  label: string;
  author: string | null;
  projection: Record<string, unknown>;
  created_at: string;
}

interface SnapshotComparison {
  from: { label: string; projection: Record<string, unknown> };
  to: { label: string; projection: Record<string, unknown> };
}

async function csrfToken(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  const data = (await response.json()) as { csrf_token: string };
  return data.csrf_token;
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.method && init.method !== 'GET') {
    headers.set('X-CSRFToken', await csrfToken());
  }
  if (init.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    throw new Error(payload?.error?.message ?? `Error ${response.status}.`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export default function DocumentTools({
  documentId,
  currentUserId,
  role,
  contentEpoch,
  commentsRevision,
  onRestore,
}: {
  documentId: string;
  currentUserId: string;
  role: string;
  contentEpoch: number;
  commentsRevision: number;
  onRestore: (epoch: number) => void;
}) {
  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [newComment, setNewComment] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editDraft, setEditDraft] = useState<{ id: string; body: string } | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [comparison, setComparison] = useState<SnapshotComparison | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [exportFormat, setExportFormat] = useState<'md' | 'html' | 'txt' | 'json' | 'pdf' | 'docx'>('md');
  const [tab, setTab] = useState<'comments' | 'history' | 'export'>('comments');
  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';

  const exportDocument = () => {
    const url = `/api/v1/documents/${documentId}/export/${encodeURIComponent(exportFormat)}/`;
    // Descarga misma-origen; el navegador envía cookies de sesión.
    window.open(url, '_blank', 'noopener');
  };

  const printDocument = () => {
    const url = `/api/v1/documents/${documentId}/export/html/`;
    const win = window.open(url, '_blank', 'noopener');
    if (!win) {
      setStatus('No se pudo abrir la vista de impresión. Revisa el bloqueo de ventanas emergentes.');
      return;
    }
    setStatus('Se abrió la vista imprimible. Usa "Imprimir" o "Guardar como PDF" en tu navegador.');
  };

  const copyDocumentLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus('Enlace copiado.');
    } catch {
      setStatus('No se pudo copiar el enlace.');
    }
  };

  useEffect(() => {
    let active = true;
    const fetchTools = async () => {
      try {
        const [loadedThreads, loadedSnapshots] = await Promise.all([
          apiRequest<CommentThread[]>(`/api/v1/documents/${documentId}/comments/`),
          apiRequest<Snapshot[]>(`/api/v1/documents/${documentId}/snapshots/`),
        ]);
        if (active) {
          setThreads(loadedThreads);
          setSnapshots(loadedSnapshots);
          setStatus('');
        }
      } catch (error) {
        if (active) {
          setStatus(error instanceof Error ? error.message : 'No se pudo cargar el historial.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchTools();
    return () => {
      active = false;
    };
  }, [documentId, commentsRevision]);

  const createThread = async () => {
    try {
      const thread = await apiRequest<CommentThread>(
        `/api/v1/documents/${documentId}/comments/`,
        { method: 'POST', body: JSON.stringify({ body: newComment }) },
      );
      setThreads((current) => [thread, ...current]);
      setNewComment('');
      setStatus('Comentario agregado.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo agregar el comentario.');
    }
  };

  const reply = async (threadId: string) => {
    const body = replyDrafts[threadId] ?? '';
    try {
      const comment = await apiRequest<CommentEntry>(
        `/api/v1/documents/${documentId}/comments/threads/${threadId}/replies/`,
        { method: 'POST', body: JSON.stringify({ body }) },
      );
      setThreads((current) =>
        current.map((thread) =>
          thread.id === threadId
            ? { ...thread, comments: [...thread.comments, comment] }
            : thread,
        ),
      );
      setReplyDrafts((current) => ({ ...current, [threadId]: '' }));
      setStatus('Respuesta agregada.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo responder.');
    }
  };

  const saveComment = async () => {
    if (!editDraft) return;
    try {
      const updated = await apiRequest<CommentEntry>(
        `/api/v1/documents/${documentId}/comments/${editDraft.id}/`,
        { method: 'PATCH', body: JSON.stringify({ body: editDraft.body }) },
      );
      setThreads((current) =>
        current.map((thread) => ({
          ...thread,
          comments: thread.comments.map((comment) =>
            comment.id === updated.id ? updated : comment,
          ),
        })),
      );
      setEditDraft(null);
      setStatus('Comentario actualizado.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo editar el comentario.');
    }
  };

  const deleteComment = async (commentId: string) => {
    try {
      await apiRequest<void>(
        `/api/v1/documents/${documentId}/comments/${commentId}/`,
        { method: 'DELETE' },
      );
      setThreads((current) =>
        current.map((thread) => ({
          ...thread,
          comments: thread.comments.map((comment) =>
            comment.id === commentId ? { ...comment, body: '', deleted: true } : comment,
          ),
        })),
      );
      setStatus('Comentario eliminado.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo eliminar el comentario.');
    }
  };

  const resolveThread = async (threadId: string, resolved: boolean) => {
    try {
      const updated = await apiRequest<CommentThread>(
        `/api/v1/documents/${documentId}/comments/threads/${threadId}/resolve/`,
        { method: 'POST', body: JSON.stringify({ resolved }) },
      );
      setThreads((current) =>
        current.map((thread) =>
          thread.id === threadId ? { ...thread, is_resolved: updated.is_resolved } : thread,
        ),
      );
      setStatus(resolved ? 'Hilo resuelto.' : 'Hilo reabierto.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo actualizar el hilo.');
    }
  };

  const createSnapshot = async () => {
    try {
      const snapshot = await apiRequest<Snapshot>(
        `/api/v1/documents/${documentId}/snapshots/`,
        { method: 'POST', body: JSON.stringify({ label: snapshotLabel }) },
      );
      setSnapshots((current) => [snapshot, ...current]);
      setSnapshotLabel('');
      setStatus('Versión guardada.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo guardar la versión.');
    }
  };

  const compare = async (snapshotId: string) => {
    try {
      const result = await apiRequest<SnapshotComparison>(
        `/api/v1/documents/${documentId}/snapshots/${snapshotId}/compare/`,
      );
      setComparison(result);
      setStatus('Comparación lista.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo comparar la versión.');
    }
  };

  const restore = async (snapshot: Snapshot) => {
    if (!window.confirm(`¿Restaurar «${snapshot.label || `Revisión ${snapshot.revision}`}»?`)) {
      return;
    }
    try {
      const result = await apiRequest<{ newEpoch: number }>(
        `/api/v1/documents/${documentId}/snapshots/${snapshot.id}/restore/`,
        {
          method: 'POST',
          body: JSON.stringify({
            event_id: crypto.randomUUID(),
            expected_epoch: contentEpoch,
          }),
        },
      );
      setStatus('Versión restaurada; se está reconectando al documento.');
      onRestore(result.newEpoch);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo restaurar la versión.');
    }
  };

  return (
    <div className="mt-8 space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Panel del documento</p>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Panel del documento">
          {([
            ['comments', `Comentarios (${threads.length})`],
            ['history', `Historial (${snapshots.length})`],
            ['export', 'Archivo'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg border px-3 py-2 text-sm transition ${tab === id ? 'border-[#6f8f77] bg-[#5f7f67]/15 text-[#d7e5da]' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section className={tab === 'export' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">Archivo</h2>
        <p className="mt-1 text-sm text-slate-400">Descarga, imprime o comparte el documento.</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Descargar / exportar</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                aria-label="Formato de exportación"
                value={exportFormat}
                onChange={(event) => setExportFormat(event.target.value as 'md' | 'html' | 'txt' | 'json' | 'pdf' | 'docx')}
                className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="md">Markdown (.md)</option>
                <option value="html">HTML (.html)</option>
                <option value="txt">Texto plano (.txt)</option>
                <option value="json">JSON (.json)</option>
                <option value="pdf">PDF (.pdf)</option>
                <option value="docx">Word (.docx)</option>
              </select>
              <button type="button" onClick={exportDocument} className="btn-primary btn-sm">Descargar</button>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {exportFormat === 'txt' ? 'Texto plano no conserva formato.' : ''}
              {exportFormat === 'md' ? 'Markdown conserva estructura básica.' : ''}
              {exportFormat === 'html' ? 'HTML exporta una versión simple del contenido.' : ''}
              {exportFormat === 'json' ? 'JSON incluye datos/metadatos para uso técnico.' : ''}
              {exportFormat === 'pdf' ? 'PDF simple (texto/título), útil para leer o imprimir.' : ''}
              {exportFormat === 'docx' ? 'DOCX editable simple (texto/título).' : ''}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Imprimir / guardar como PDF</h3>
            <p className="mt-2 text-sm text-slate-400">Abre una vista imprimible. Desde ahí puedes imprimir o guardar como PDF en PC/móvil.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={printDocument} className="btn-secondary btn-sm">Abrir vista de impresión</button>
              <button type="button" onClick={() => void copyDocumentLink()} className="btn-ghost btn-sm">Copiar enlace</button>
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-amber-200/90">
          Aviso: la exportación usa el contenido/texto disponible. Algunos campos estructurados o formato rico pueden no representarse completamente según el formato.
        </p>
      </section>

      <section className={tab === 'comments' || tab === 'history' ? 'grid gap-6 lg:grid-cols-2' : 'hidden'}>
      <section className={tab === 'comments' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">Comentarios</h2>
        {canComment ? (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <textarea
              aria-label="Nuevo comentario"
              value={newComment}
              onChange={(event) => setNewComment(event.target.value)}
              className="min-h-20 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            />
            <button
              type="button"
              disabled={!newComment.trim()}
              onClick={() => void createThread()}
              className="h-fit btn-primary btn-sm disabled:opacity-45"
            >
              Comentar
            </button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Tu rol permite leer, pero no comentar.</p>
        )}
        <div className="mt-5 space-y-4">
          {threads.map((thread) => (
            <article key={thread.id} className="rounded-xl border border-slate-800 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  {thread.is_resolved ? 'Resuelto' : 'Abierto'}
                </span>
                {(role === 'owner' || role === 'editor' || thread.author.id === currentUserId) ? (
                  <button
                    type="button"
                    onClick={() => void resolveThread(thread.id, !thread.is_resolved)}
                    className="text-xs text-[#b7cbbd]"
                  >
                    {thread.is_resolved ? 'Reabrir' : 'Resolver'}
                  </button>
                ) : null}
              </div>
              <div className="space-y-3">
                {thread.comments.map((comment) => (
                  <div key={comment.id} className="border-l border-slate-700 pl-3">
                    <p className="text-xs text-slate-400">{comment.author.name}</p>
                    {editDraft?.id === comment.id ? (
                      <div className="mt-1 flex gap-2">
                        <textarea
                          aria-label="Editar comentario"
                          value={editDraft.body}
                          onChange={(event) =>
                            setEditDraft({ ...editDraft, body: event.target.value })
                          }
                          className="min-h-16 flex-1 rounded border border-slate-700 bg-slate-950 p-2 text-sm"
                        />
                        <button type="button" onClick={() => void saveComment()} className="text-xs text-[#b7cbbd]">
                          Guardar
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1 whitespace-pre-wrap text-sm">
                        {comment.deleted ? 'Comentario eliminado' : comment.body}
                      </p>
                    )}
                    {!comment.deleted &&
                    (comment.author.id === currentUserId ||
                      role === 'owner' ||
                      role === 'editor') ? (
                      <div className="mt-1 flex gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setEditDraft({ id: comment.id, body: comment.body })}
                          className="text-slate-400"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteComment(comment.id)}
                          className="text-rose-300"
                        >
                          Eliminar
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
              {!thread.is_resolved && canComment ? (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    aria-label={`Responder hilo ${thread.id}`}
                    value={replyDrafts[thread.id] ?? ''}
                    onChange={(event) =>
                      setReplyDrafts((current) => ({
                        ...current,
                        [thread.id]: event.target.value,
                      }))
                    }
                    className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void reply(thread.id)}
                    className="text-sm text-[#b7cbbd]"
                  >
                    Responder
                  </button>
                </div>
              ) : null}
            </article>
          ))}
          {!loading && threads.length === 0 ? (
            <p className="text-sm text-slate-400">Todavía no hay comentarios.</p>
          ) : null}
        </div>
      </section>

      <section className={tab === 'history' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-5' : 'hidden'}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Historial</h2>
          {role === 'owner' || role === 'editor' ? (
            <button
              type="button"
              onClick={() => void createSnapshot()}
              className="rounded-lg bg-[#5f7f67] hover:bg-[#6a8b72] px-3 py-2 text-sm font-semibold text-[#f3f7f4] border border-[#6f8f77] transition-colors"
            >
              Guardar versión
            </button>
          ) : null}
        </div>
        {role === 'owner' || role === 'editor' ? (
          <input
            aria-label="Descripción de la versión"
            value={snapshotLabel}
            onChange={(event) => setSnapshotLabel(event.target.value)}
            placeholder="Descripción opcional"
            className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
        ) : null}
        <ol className="mt-4 space-y-3">
          {snapshots.map((snapshot) => (
            <li key={snapshot.id} className="rounded-xl border border-slate-800 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">
                    {snapshot.label || `Revisión ${snapshot.revision}`}
                  </p>
                  <p className="text-xs text-slate-400">
                    {snapshot.reason} · {snapshot.author ?? 'Sistema'} ·{' '}
                    {new Date(snapshot.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => void compare(snapshot.id)}
                    className="text-xs text-[#b7cbbd]"
                  >
                    Comparar
                  </button>
                  {role === 'owner' ? (
                    <button
                      type="button"
                      onClick={() => void restore(snapshot)}
                      className="text-xs text-amber-300"
                    >
                      Restaurar
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {snapshots.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">No hay versiones guardadas.</p>
        ) : null}
        {comparison ? (
          <div className="mt-5 rounded-xl border border-[#6f8f77]/40 bg-[#5f7f67]/8 p-3">
            <h3 className="text-sm font-semibold">
              {comparison.from.label} → {comparison.to.label}
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[comparison.from, comparison.to].map((version) => (
                <pre
                  key={version.label}
                  className="max-h-60 overflow-auto whitespace-pre-wrap text-xs text-slate-300"
                >
                  {JSON.stringify(version.projection, null, 2)}
                </pre>
              ))}
            </div>
          </div>
        ) : null}
      </section>
      {status ? <p role="status" className="lg:col-span-2 text-sm text-slate-300">{status}</p> : null}
      </section>
    </div>
  );
}

import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import Image from '@tiptap/extension-image';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { getTemplateSeed } from '../../lib/templateSeed';
import DocumentTools from './DocumentTools';
import RecipeFields from '../templates/RecipeFields';
import WikiFields from '../templates/WikiFields';

interface CloudToken {
  documentId: string;
  wsUrl: string;
  token: string;
  expiresAt: string;
  role: string;
  readOnly: boolean;
  contentEpoch: number;
  contentSchemaVersion: number;
}

export default function CloudEditor({
  documentId,
  title,
  templateKey = 'free',
  workspaceId,
  collectionId,
  workspaceName,
  collectionName,
  currentUserId,
  initialState,
  onOpenCopy,
  onClose,
}: {
  documentId: string;
  title: string;
  templateKey?: string;
  workspaceId: string;
  collectionId: string;
  workspaceName?: string;
  collectionName?: string;
  currentUserId: string;
  initialState?: Uint8Array;
  onOpenCopy: (document: {
    id: string;
    title: string;
    templateKey: string;
    workspaceId: string;
    collectionId: string;
    initialState: Uint8Array;
  }) => void;
  onClose: () => void;
}) {
  const [ydoc] = useState(() => new Y.Doc());
  const [status, setStatus] = useState<
    'loading' | 'local' | 'cloud' | 'error' | 'conflict'
  >('loading');
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [guidedMode, setGuidedMode] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const seededRef = useRef(false);
  const [coverStatus, setCoverStatus] = useState('');
  const [role, setRole] = useState('viewer');
  const [contentEpoch, setContentEpoch] = useState(1);
  const [staleEpoch, setStaleEpoch] = useState<number | null>(null);
  const [commentsRevision, setCommentsRevision] = useState(0);
  const [relationsRevision, setRelationsRevision] = useState(0);
  const [copyStatus, setCopyStatus] = useState('');
  const persistenceRef = useRef<IndexeddbPersistence | null>(null);
  const restoreCopyState = useRef<Uint8Array | null>(null);

  useEffect(() => {
    const onOffline = () =>
      setStatus((current) => (current === 'conflict' ? current : 'local'));
    const onOnline = () =>
      setStatus((current) => (current === 'conflict' ? current : 'loading'));
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(() => {
    const persistence = new IndexeddbPersistence(`coopedocs.cloud.${documentId}`, ydoc);
    persistenceRef.current = persistence;
    let active = true;
    let hocuspocus: HocuspocusProvider | null = null;

    const connect = async () => {
      try {
        if (!persistence.synced) {
          await new Promise<void>((resolve) => persistence.once('synced', () => resolve()));
        }
        if (initialState) Y.applyUpdate(ydoc, initialState);
        const csrf = await fetch('/api/v1/auth/csrf/', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!csrf.ok) throw new Error('CSRF unavailable');
        const csrfBody = (await csrf.json()) as { csrf_token: string };
        const response = await fetch(
          `/api/v1/documents/${documentId}/collab-token/`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'X-CSRFToken': csrfBody.csrf_token,
            },
            body: JSON.stringify({ contentSchemaVersion: 1 }),
          },
        );
        if (!response.ok) throw new Error('Collaboration access denied');
        const tokenBody = (await response.json()) as CloudToken;
        if (!active) return;
        setRole(tokenBody.role);
        setContentEpoch(tokenBody.contentEpoch);
        const storedEpoch = Number(
          window.localStorage.getItem(`coopedocs.contentEpoch.${documentId}`),
        );
        if (Number.isInteger(storedEpoch) && storedEpoch > 0 && storedEpoch < tokenBody.contentEpoch) {
          setStaleEpoch(tokenBody.contentEpoch);
          setStatus('conflict');
          return;
        }
        setReadOnly(tokenBody.readOnly);
        ydoc.getText('title').insert(0, ydoc.getText('title').length === 0 ? title : '');

        hocuspocus = new HocuspocusProvider({
          url: tokenBody.wsUrl,
          name: documentId,
          document: ydoc,
          token: tokenBody.token,
          onSynced: () => {
            window.localStorage.setItem(
              `coopedocs.contentEpoch.${documentId}`,
              String(tokenBody.contentEpoch),
            );
            setStatus('cloud');
          },
          onStatus: ({ status: providerStatus }) => {
            if (providerStatus === 'connected') {
              setStatus((current) =>
                current === 'cloud' || current === 'conflict' ? current : 'local',
              );
            } else if (providerStatus === 'disconnected') {
              // Sin conexión los cambios siguen guardándose en IndexedDB.
              setStatus((current) => (current === 'conflict' ? current : 'local'));
            }
          },
          onAuthenticationFailed: () =>
            setStatus((current) => (current === 'conflict' ? current : 'error')),
          onStateless: ({ payload }) => {
            try {
              const message = JSON.parse(payload) as {
                type?: string;
                readOnly?: boolean;
                revision?: number;
                epoch?: number;
              };
              if (message.type === 'role-changed') {
                setReadOnly(Boolean(message.readOnly));
              }
              if (message.type === 'persisted') {
                if (typeof message.epoch === 'number') {
                  setContentEpoch(message.epoch);
                  window.localStorage.setItem(
                    `coopedocs.contentEpoch.${documentId}`,
                    String(message.epoch),
                  );
                }
                setStatus('cloud');
                setRelationsRevision((current) => current + 1);
              }
              if (message.type === 'comments-changed') {
                setCommentsRevision((current) => current + 1);
              }
              if (message.type === 'restore-started') {
                restoreCopyState.current = Y.encodeStateAsUpdate(ydoc);
              }
              if (message.type === 'restored' && typeof message.epoch === 'number') {
                setStaleEpoch(message.epoch);
                setStatus('conflict');
                hocuspocus?.destroy();
              }
            } catch {
              // Ignore unrecognized stateless messages.
            }
          },
        });
        hocuspocus.setAwarenessField('user', {
          id: 'local',
          name: 'Usuario',
          color: '#2563EB',
        });
        setProvider(hocuspocus);
      } catch {
        if (active) setStatus('error');
      }
    };

    void connect();
    return () => {
      active = false;
      hocuspocus?.destroy();
      persistence.destroy();
      if (persistenceRef.current === persistence) persistenceRef.current = null;
      ydoc.destroy();
    };
  }, [documentId, title, ydoc, initialState]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: false,
      }),
      Image.configure({ inline: false, allowBase64: false }),
      Collaboration.configure({
        document: ydoc,
        field: 'body',
      }),
      ...(provider
        ? [
            CollaborationCaret.configure({
              provider,
              user: {
                name: 'Usuario',
                color: '#2563EB',
              },
            }),
          ]
        : []),
    ],
    editable: !readOnly,
    immediatelyRender: false,
  });

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setCoverStatus('Formato no permitido.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCoverStatus('La portada supera los 5 MB.');
      return;
    }
    setCoverStatus('Preparando portada…');
    try {
      const csrf = await fetch('/api/v1/auth/csrf/', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!csrf.ok) throw new Error('CSRF unavailable');
      const csrfBody = (await csrf.json()) as { csrf_token: string };
      const uploadRequest = await fetch(
        `/api/v1/documents/${documentId}/cover/upload/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfBody.csrf_token,
          },
          body: JSON.stringify({
            mime_type: file.type,
            size: file.size,
            alt_text: `Portada de ${title}`,
          }),
        },
      );
      if (!uploadRequest.ok) throw new Error('Upload request failed');
      const uploadBody = (await uploadRequest.json()) as {
        assetId: string;
        uploadUrl: string;
      };
      const upload = await fetch(uploadBody.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!upload.ok) throw new Error('Object upload failed');
      const confirm = await fetch(
        `/api/v1/assets/${uploadBody.assetId}/confirm/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'X-CSRFToken': csrfBody.csrf_token,
          },
        },
      );
      if (!confirm.ok) throw new Error('Cover confirmation failed');
      setCoverStatus('Portada subida y confirmada.');
    } catch {
      setCoverStatus('No se pudo subir la portada.');
    }
  };

  const saveLocalCopy = async () => {
    if (role !== 'owner' && role !== 'editor') return;
    setCopyStatus('Creando una copia…');
    try {
      const csrf = await fetch('/api/v1/auth/csrf/', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!csrf.ok) throw new Error('No se pudo validar la solicitud.');
      const csrfBody = (await csrf.json()) as { csrf_token: string };
      const response = await fetch('/api/v1/documents/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRFToken': csrfBody.csrf_token,
        },
        body: JSON.stringify({
          workspace: workspaceId,
          collection: collectionId,
          title: `${title} (copia)`,
          item_type: templateKey,
        }),
      });
      if (!response.ok) throw new Error('No se pudo crear el documento de copia.');
      const copy = (await response.json()) as { id: string; title: string };
      onOpenCopy({
        id: copy.id,
        title: copy.title,
        templateKey,
        workspaceId,
        collectionId,
        initialState:
          restoreCopyState.current ?? Y.encodeStateAsUpdate(ydoc),
      });
    } catch (error) {
      setCopyStatus(
        error instanceof Error ? error.message : 'No se pudo guardar la copia local.',
      );
    }
  };

  useEffect(() => {
    if (!editor || status !== 'cloud' || seededRef.current) return;
    const seed = getTemplateSeed(templateKey);
    const isEmpty = editor.isEmpty && editor.getText().trim().length === 0;
    const fields = ydoc.getMap<unknown>('fields');
    const ingredients = ydoc.getMap<Y.Map<unknown>>('ingredients');
    const steps = ydoc.getMap<Y.Map<unknown>>('steps');
    const categories = ydoc.getMap<boolean>('categories');
    const hasStructured = fields.size > 0 || ingredients.size > 0 || steps.size > 0 || categories.size > 0;
    if (!isEmpty || hasStructured || !templateKey || templateKey === 'free') return;
    seededRef.current = true;
    editor.commands.setContent(seed.bodyHtml);
    if (seed.fields) {
      Object.entries(seed.fields).forEach(([k, v]) => { if (fields.get(k) === undefined) fields.set(k, v as never); });
    }
    if (seed.categories) {
      seed.categories.forEach((c: string) => { if (!categories.has(c)) categories.set(c, true); });
    }
    if (seed.ingredients && ingredients.size === 0) {
      seed.ingredients.forEach((ing: { name: string; amount?: number; unit?: string; note?: string }, i: number) => {
        const m = new Y.Map<unknown>();
        m.set('order', String(i));
        m.set('amount', ing.amount ?? 0);
        m.set('unit', ing.unit ?? '');
        m.set('name', ing.name);
        m.set('note', ing.note ?? '');
        ingredients.set(`ing-${i}`, m);
      });
    }
    if (seed.steps && steps.size === 0) {
      seed.steps.forEach((st: { body: string; duration?: number }, i: number) => {
        const m = new Y.Map<unknown>();
        m.set('order', String(i));
        m.set('body', st.body);
        m.set('duration', st.duration ?? 0);
        steps.set(`step-${i}`, m);
      });
    }
  }, [editor, status, templateKey, ydoc]);

  const discardLocalChanges = async () => {
    const persistence = persistenceRef.current;
    if (persistence) await persistence.clearData();
    window.localStorage.removeItem(`coopedocs.contentEpoch.${documentId}`);
    window.location.reload();
  };

  return (
    <main id="main-content" tabIndex={-1} className={"mx-auto min-h-screen w-full px-4 py-6 sm:px-6 sm:py-8 " + (focusMode ? "max-w-4xl" : "max-w-5xl")}>
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
            <button type="button" onClick={onClose} className="btn-ghost btn-sm shrink-0">
              ← Volver
            </button>
            <h1 className="break-words text-2xl font-semibold sm:text-3xl">{title}</h1>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {workspaceName || 'Espacio'} <span aria-hidden="true">›</span> {collectionName || 'Colección'} <span aria-hidden="true">›</span> <span className="text-slate-200">{title || 'Sin título'}</span>
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-0">
          <button type="button" className="btn-ghost btn-sm" onClick={() => setFocusMode((v) => !v)}>{focusMode ? 'Salir de enfoque' : 'Modo enfoque'}</button>
          <span className="text-xs text-slate-400 sm:text-right" role="status" aria-live="polite">
          {status === 'conflict'
            ? 'Restauración pendiente'
            : status === 'cloud'
            ? 'Guardado en la nube'
            : status === 'local'
              ? 'Guardado en este dispositivo'
              : status === 'error'
                ? 'Error al guardar / conectar'
                : 'Cargando…'}
        </span>
        </div>
      </header>
      {status === 'conflict' ? (
        <section className="mb-5 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4">
          <h2 className="font-semibold text-amber-100">El documento fue restaurado</h2>
          <p className="mt-2 text-sm text-amber-100/80">
            Esta copia local pertenece a una versión anterior y no se sincronizará para
            evitar recuperar contenido eliminado. Epoch actual: {staleEpoch ?? contentEpoch}.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {(role === 'owner' || role === 'editor') ? (
              <button
                type="button"
                onClick={() => void saveLocalCopy()}
                className="rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-slate-950"
              >
                Guardar mis cambios como copia
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void discardLocalChanges()}
              className="rounded-lg border border-amber-300/40 px-3 py-2 text-sm text-amber-100"
            >
              Descartar cambios locales y recargar
            </button>
          </div>
          {copyStatus ? <p role="status" className="mt-2 text-sm">{copyStatus}</p> : null}
        </section>
      ) : null}
      {readOnly ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">
          Este documento está en solo lectura para tu rol o versión de esquema.
        </p>
      ) : null}
      <div className="overflow-hidden rounded-2xl border border-slate-800">
        <EditorContent editor={editor} className="min-h-[320px] px-4 py-4 sm:min-h-[420px] sm:px-6 sm:py-5" />
      </div>
      {templateKey === 'cooking' || templateKey === 'wiki' ? (
        <div className="mt-6">
          <label className="mb-5 block rounded-2xl border border-slate-800 p-4 text-sm text-slate-300">
            Portada {templateKey === 'wiki' ? 'de la ficha' : 'de la receta'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={readOnly}
              onChange={(event) => void uploadCover(event.target.files?.[0])}
              className="mt-3 block w-full text-sm"
            />
            {coverStatus ? <span className="mt-2 block text-xs text-slate-400">{coverStatus}</span> : null}
          </label>
          {templateKey === 'cooking' ? (
            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-sm text-slate-300">Modo lectura guiada / paso a paso</p>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setGuidedMode((v) => !v)}>
                  {guidedMode ? 'Salir de modo guiado' : 'Activar modo guiado'}
                </button>
              </div>
              <div className={guidedMode ? 'guided-reading space-y-4 text-base leading-7' : ''}>
                <RecipeFields ydoc={ydoc} readOnly={readOnly || guidedMode} />
              </div>
              {guidedMode ? <p className="mt-2 text-xs text-slate-400">Modo guiado: lectura enfocada paso a paso. Desactívalo para editar.</p> : null}
            </div>
          ) : (
            <WikiFields
              ydoc={ydoc}
              readOnly={readOnly}
              documentId={documentId}
              collectionId={collectionId}
              workspaceId={workspaceId}
              relationsRevision={relationsRevision}
            />
          )}
        </div>
      ) : null}
      {!focusMode ? (
        <DocumentTools
          documentId={documentId}
          currentUserId={currentUserId}
          role={role}
          contentEpoch={contentEpoch}
          commentsRevision={commentsRevision}
          title={title}
          workspaceName={workspaceName}
          collectionName={collectionName}
          workspaceId={workspaceId}
          editor={editor}
          onRestore={setContentEpoch}
          onOpenWorkspace={onClose}
        />
      ) : null}
    </main>
  );
}

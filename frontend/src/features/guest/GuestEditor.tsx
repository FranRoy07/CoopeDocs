import Collaboration from '@tiptap/extension-collaboration';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { IndexeddbPersistence } from 'y-indexeddb';
import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';

import {
  createGuestDocument,
  listGuestDocuments,
  removeGuestDocument,
  updateGuestDocument,
  type GuestDocumentIndex,
} from '../../lib/guestDocuments';

interface DocumentEditorProps {
  title: string;
  onTitleObserved: (title: string) => void;
  onStatusChange: (status: 'local' | 'synced') => void;
  persistence: IndexeddbPersistence;
  ydoc: Y.Doc;
}

function DocumentEditor({
  title,
  onTitleObserved,
  onStatusChange,
  persistence,
  ydoc,
}: DocumentEditorProps) {
  const titleText = useMemo(() => ydoc.getText('title'), [ydoc]);
  const body = useMemo(() => ydoc.getXmlFragment('body'), [ydoc]);

  useEffect(() => {
    if (!titleText.toString()) titleText.insert(0, title);
  }, [title, titleText]);

  useEffect(() => {
    const observeTitle = () => onTitleObserved(titleText.toString());
    titleText.observe(observeTitle);
    return () => titleText.unobserve(observeTitle);
  }, [onTitleObserved, titleText]);

  useEffect(() => {
    const provider = persistence;
    provider.once('synced', () => onStatusChange('synced'));
    return () => {
      provider.destroy();
      ydoc.destroy();
    };
  }, [onStatusChange, persistence, ydoc]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: false,
      }),
      Placeholder.configure({
        placeholder: 'Escribe aqu?...',
      }),
      Collaboration.configure({
        document: ydoc,
        field: 'body',
      }),
    ],
    immediatelyRender: false,
  });

  useEffect(() => {
    void body.length;
  }, [body]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60">
      <EditorContent
        editor={editor}
        className="min-h-[420px] px-6 py-5 text-slate-100 [&_.tiptap]:min-h-[380px] [&_.tiptap]:outline-none [&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none [&_.tiptap_p.is-editor-empty:first-child::before]:float-left [&_.tiptap_p.is-editor-empty:first-child::before]:h-0 [&_.tiptap_p.is-editor-empty:first-child::before]:text-slate-400 [&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]"
      />
    </div>
  );
}

export default function GuestEditor({
  document,
  onClose,
}: {
  document: GuestDocumentIndex;
  onClose: () => void;
}) {
  const ydoc = useMemo(() => new Y.Doc(), []);
  const [persistence] = useState(
    () => new IndexeddbPersistence(`coopedocs.guest.${document.id}`, ydoc),
  );
  const [synced, setSynced] = useState(false);
  const [title, setTitle] = useState(document.title);

  useEffect(() => {
    let active = true;
    persistence.whenSynced.then(() => {
      if (active) setSynced(true);
    });
    return () => {
      active = false;
    };
  }, [persistence]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    ydoc.getText('title').delete(0, ydoc.getText('title').length);
    ydoc.getText('title').insert(0, nextTitle);
    updateGuestDocument(document.id, {
      title: nextTitle || 'Documento sin título',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleTitleObserved = (nextTitle: string) => {
    setTitle(nextTitle);
    updateGuestDocument(document.id, {
      title: nextTitle || 'Documento sin título',
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-8">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="mb-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onClose}
          className="btn-ghost btn-sm"
        >
          ← Volver
        </button>
        <span role="status" aria-live="polite" className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-400">
          {synced ? 'Guardado en este dispositivo' : 'Cargando documento local...'}
        </span>
      </header>
      <input
        aria-label="Título del documento"
        value={title}
        onChange={(event) => handleTitleChange(event.target.value)}
        className="mb-4 w-full border-0 bg-transparent text-4xl font-semibold outline-none"
      />
      {synced ? (
        <DocumentEditor
          title={title}
          onTitleObserved={handleTitleObserved}
          onStatusChange={() => setSynced(true)}
          persistence={persistence}
          ydoc={ydoc}
        />
      ) : (
        <div className="rounded-2xl border border-slate-800 p-8 text-slate-400">
          Cargando IndexedDB...
        </div>
      )}
    </main>
  );
}

export function GuestWorkspace({
  onOpen,
  onClose,
}: {
  onOpen: (document: GuestDocumentIndex) => void;
  onClose: () => void;
}) {
  const [documents, setDocuments] = useState(() => listGuestDocuments());

  const createDocument = () => {
    const document = createGuestDocument();
    setDocuments(listGuestDocuments());
    onOpen(document);
  };

  const deleteDocument = (id: string) => {
    removeGuestDocument(id);
    setDocuments(listGuestDocuments());
  };

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <div className="mb-6">
        <button type="button" onClick={onClose} className="btn-ghost btn-sm">← Volver al inicio</button>
      </div>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#b7cbbd]">Modo invitado</p>
          <h1 className="mt-2 text-3xl font-semibold">Mis documentos locales</h1>
        </div>
        <button
          type="button"
          onClick={createDocument}
          className="btn-primary self-start"
        >
          Nuevo documento
        </button>
      </div>
      <p className="mb-6 text-sm text-amber-200/90">
        Estos documentos viven solo en este navegador. Si borras los datos del navegador, se
        perderán.
      </p>
      {documents.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 p-8 text-slate-400">
          Todavía no tienes documentos locales.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {documents.map((document) => (
            <article
              key={document.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
            >
              <button
                type="button"
                onClick={() => onOpen(document)}
                className="block w-full text-left"
              >
                <h2 className="font-semibold">{document.title}</h2>
                <p className="mt-2 text-xs text-slate-400">
                  Solo local ? {new Date(document.updatedAt).toLocaleString()}
                </p>
              </button>
              <button
                type="button"
                onClick={() => deleteDocument(document.id)}
                className="mt-4 text-xs text-rose-300"
              >
                Eliminar
              </button>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

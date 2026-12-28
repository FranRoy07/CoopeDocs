import Collaboration from '@tiptap/extension-collaboration';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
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
import { getTemplateSeed } from '../../lib/templateSeed';
import RecipeFields from '../templates/RecipeFields';
import { TEMPLATE_CARDS } from '../../lib/templateCatalog';
import ThemePicker from '../theme/ThemePicker';

interface DocumentEditorProps {
  title: string;
  templateKey?: string;
  onTitleObserved: (title: string) => void;
  onStatusChange: (status: 'local' | 'synced') => void;
  persistence: IndexeddbPersistence;
  ydoc: Y.Doc;
}

function DocumentEditor({
  title,
  templateKey,
  synced,
  onTitleObserved,
  onStatusChange,
  persistence,
  ydoc,
}: DocumentEditorProps & { synced: boolean }) {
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
      Image.configure({ inline: false, allowBase64: true }),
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

  useEffect(() => {
    if (!editor || !synced) return;
    const seed = getTemplateSeed(templateKey);
    const isEmpty = editor.isEmpty && editor.getText().trim().length === 0;
    const fields = ydoc.getMap<unknown>('fields');
    const ingredients = ydoc.getMap<Y.Map<unknown>>('ingredients');
    const steps = ydoc.getMap<Y.Map<unknown>>('steps');
    const categories = ydoc.getMap<boolean>('categories');
    const hasStructured = fields.size > 0 || ingredients.size > 0 || steps.size > 0 || categories.size > 0;
    if (!isEmpty || hasStructured || templateKey === 'free' || !templateKey) return;
    editor.commands.setContent(seed.bodyHtml);
    if (seed.fields) {
      Object.entries(seed.fields).forEach(([k, v]) => fields.set(k, v as never));
    }
    if (seed.categories) {
      seed.categories.forEach((c) => categories.set(c, true));
    }
    if (seed.ingredients) {
      seed.ingredients.forEach((ing, i) => {
        const m = new Y.Map<unknown>();
        m.set('order', String(i));
        m.set('amount', ing.amount ?? 0);
        m.set('unit', ing.unit ?? '');
        m.set('name', ing.name);
        m.set('note', ing.note ?? '');
        ingredients.set(`ing-${i}`, m);
      });
    }
    if (seed.steps) {
      seed.steps.forEach((st, i) => {
        const m = new Y.Map<unknown>();
        m.set('order', String(i));
        m.set('body', st.body);
        m.set('duration', st.duration ?? 0);
        steps.set(`step-${i}`, m);
      });
    }
  }, [editor, templateKey, ydoc, synced]);

  const insertImageFile = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { window.alert('Imagen demasiado grande para modo invitado (máx 2 MB).'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (src) editor?.chain().focus().setImage({ src, alt: file.name }).run();
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
        <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().undo().run()}>Deshacer</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().redo().run()}>Rehacer</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleBold().run()}>Negrita</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleItalic().run()}>Cursiva</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleBulletList().run()}>Lista</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>Lista numerada</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().setHorizontalRule().run()}>Separador</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => void insertImageFile()}>Insertar imagen</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => { const url = window.prompt('URL de imagen (https://...)'); if (url) editor?.chain().focus().setImage({ src: url }).run(); }}>Imagen por URL</button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60">
        <EditorContent
          editor={editor}
          className="min-h-[420px] px-6 py-5 text-slate-100 [&_.tiptap]:min-h-[380px] [&_.tiptap]:outline-none [&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none [&_.tiptap_p.is-editor-empty:first-child::before]:float-left [&_.tiptap_p.is-editor-empty:first-child::before]:h-0 [&_.tiptap_p.is-editor-empty:first-child::before]:text-slate-400 [&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]"
        />
      </div>
      <p className="text-xs text-slate-400">Modo invitado: podés editar e insertar contenido localmente. Para descargar/exportar, creá una cuenta.</p>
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
        <>
          <DocumentEditor
            title={title}
            templateKey={document.templateKey}
            synced={synced}
            onTitleObserved={handleTitleObserved}
            onStatusChange={() => setSynced(true)}
            persistence={persistence}
            ydoc={ydoc}
          />
          {document.templateKey === 'cooking' ? (
            <div className="mt-6">
              <RecipeFields ydoc={ydoc} readOnly={false} />
            </div>
          ) : null}
        </>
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
  initialTemplate = 'free',
}: {
  onOpen: (document: GuestDocumentIndex) => void;
  onClose: () => void;
  initialTemplate?: string;
}) {
  const [documents, setDocuments] = useState(() => listGuestDocuments());
  const [selectedTemplate, setSelectedTemplate] = useState(initialTemplate);

  const createDocument = (templateKey = selectedTemplate) => {
    const card = TEMPLATE_CARDS.find((item) => item.key === templateKey);
    const document = createGuestDocument(card?.sampleTitle ?? 'Documento sin título', templateKey);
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
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="btn-ghost btn-sm">← Volver al inicio</button>
        <ThemePicker compact />
      </div>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#b7cbbd]">Modo invitado</p>
          <h1 className="mt-2 text-3xl font-semibold">¿Para qué es tu documento?</h1>
          <p className="mt-2 text-sm text-slate-400">Elige una plantilla o empieza en blanco. Se guarda solo en este navegador.</p>
        </div>
        <button type="button" onClick={() => createDocument('free')} className="btn-primary self-start">Empezar en blanco</button>
      </div>

      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {TEMPLATE_CARDS.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => { setSelectedTemplate(card.key); createDocument(card.key); }}
            className={`rounded-2xl border p-4 text-left transition hover:border-[#6f8f77] ${selectedTemplate === card.key ? 'border-[#6f8f77] bg-slate-900' : 'border-slate-800 bg-slate-900/60'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-slate-800 text-xl" aria-hidden="true">{card.icon}</span>
              <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">{card.category}</span>
            </div>
            <h3 className="mt-3 font-semibold text-slate-100">{card.name}</h3>
            <p className="mt-1 text-sm leading-6 text-slate-400">{card.description}</p>
          </button>
        ))}
      </div>

      <p className="mb-6 text-sm text-amber-200/90">
        Estos documentos viven solo en este navegador. Si borras los datos del navegador, se perderán.
      </p>
      {documents.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 p-8 text-slate-400">
          <p className="font-medium text-slate-200">Todavía no tienes documentos locales.</p>
          <p className="mt-2 text-sm">Elige una plantilla arriba para crear el primero, o usa “En blanco”.</p>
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
                  Solo local · {new Date(document.updatedAt).toLocaleString()}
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

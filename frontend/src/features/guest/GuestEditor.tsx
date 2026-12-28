import Collaboration from '@tiptap/extension-collaboration';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { NodeSelection } from '@tiptap/pm/state';
import { IndexeddbPersistence } from 'y-indexeddb';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Y from 'yjs';

import {
  createGuestDocument,
  listGuestDocuments,
  removeGuestDocument,
  updateGuestDocument,
  type GuestDocumentIndex,
} from '../../lib/guestDocuments';
import {
  applyTemplateSeedData,
  getTemplateSeed,
  hasTemplateSeedData,
} from '../../lib/templateSeed';
import RecipeFields from '../templates/RecipeFields';
import WikiFields from '../templates/WikiFields';
import { TEMPLATE_CARDS, WIKI_TEMPLATE_KEYS } from '../../lib/templateCatalog';
import ThemePicker from '../theme/ThemePicker';

interface DocumentEditorProps {
  title: string;
  templateKey?: string;
  onTitleChange: (title: string) => void;
  onTitleObserved: (title: string) => void;
  ydoc: Y.Doc;
}

function DocumentEditor({
  title,
  templateKey,
  synced,
  onTitleChange,
  onTitleObserved,
  ydoc,
}: DocumentEditorProps & { synced: boolean }) {
  const titleText = useMemo(() => ydoc.getText('title'), [ydoc]);
  const seededRef = useRef(false);

  useEffect(() => {
    if (!titleText.toString()) titleText.insert(0, title);
  }, [title, titleText]);

  useEffect(() => {
    const observeTitle = () => onTitleObserved(titleText.toString());
    titleText.observe(observeTitle);
    return () => titleText.unobserve(observeTitle);
  }, [onTitleObserved, titleText]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: false,
      }),
      Image.configure({
        inline: false,
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ['bottom-right', 'right', 'bottom'],
          minWidth: 60,
          minHeight: 60,
          alwaysPreserveAspectRatio: true,
        },
        HTMLAttributes: { class: 'max-w-full h-auto rounded-lg' },
      }),
      Placeholder.configure({
        placeholder: 'Escribe aquí...',
      }),
      Collaboration.configure({
        document: ydoc,
        field: 'body',
      }),
    ],
    immediatelyRender: false,
  });

  useEffect(() => {
    if (!editor || !synced || seededRef.current) return;
    if (!templateKey || templateKey === 'free') return;
    const isEmpty = editor.isEmpty && editor.getText().trim().length === 0;
    const hasStructured = hasTemplateSeedData(ydoc);
    if (!isEmpty || hasStructured) return;
    seededRef.current = true;
    const seed = getTemplateSeed(templateKey);
    editor.commands.setContent(seed.bodyHtml);
    applyTemplateSeedData(ydoc, templateKey);
  }, [editor, templateKey, ydoc, synced]);

  const insertImageNode = (attrs: { src: string; alt: string; width?: number; height?: number }) => {
    if (!editor) return;
    const { selection } = editor.state;
    const pos = selection instanceof NodeSelection ? selection.to : selection.from;
    editor.chain().focus().insertContentAt(pos, { type: 'image', attrs }).run();
  };

  const insertImageFile = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        window.alert('Formato no admitido. Usa JPG, PNG o WebP.');
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        window.alert('Imagen demasiado grande para modo invitado (máx 2 MB).');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (!src) return;
        const probe = new window.Image();
        probe.onload = () => {
          const maxWidth = 520;
          const scale = probe.naturalWidth > maxWidth ? maxWidth / probe.naturalWidth : 1;
          insertImageNode({
            src,
            alt: file.name,
            width: Math.max(60, Math.round(probe.naturalWidth * scale)),
            height: Math.max(60, Math.round(probe.naturalHeight * scale)),
          });
        };
        probe.onerror = () => {
          insertImageNode({ src, alt: file.name });
        };
        probe.src = src;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const syncSelectedImageDomSize = (width: number | null, height: number | null) => {
    if (!editor) return;
    const selection = editor.state.selection;
    if (!(selection instanceof NodeSelection)) return;
    const dom = editor.view.nodeDOM(selection.from);
    const img =
      dom instanceof HTMLElement
        ? dom.matches('img')
          ? dom
          : dom.querySelector('img')
        : null;
    if (!(img instanceof HTMLElement)) return;
    img.style.width = width ? `${width}px` : '';
    img.style.height = height ? `${height}px` : '';
  };

  const resizeSelectedImage = (factor: number) => {
    if (!editor?.isActive('image')) return;
    const attrs = editor.getAttributes('image') as { width?: number | null; height?: number | null };
    let current = Number(attrs.width) || 0;
    if (!current) {
      const selection = editor.state.selection;
      if (selection instanceof NodeSelection) {
        const dom = editor.view.nodeDOM(selection.from);
        const img = dom instanceof HTMLElement ? (dom.matches('img') ? dom : dom.querySelector('img')) : null;
        if (img) current = img.getBoundingClientRect().width || img.naturalWidth || 420;
      }
    }
    if (!current) current = 420;
    const nextWidth = Math.max(60, Math.min(1600, Math.round(current * factor)));
    const ratio = attrs.width && attrs.height
      ? Number(attrs.height) / Number(attrs.width)
      : (current > 0 ? ((() => {
          const selection = editor.state.selection;
          if (!(selection instanceof NodeSelection)) return null;
          const dom = editor.view.nodeDOM(selection.from);
          const img = dom instanceof HTMLElement ? (dom.matches('img') ? dom : dom.querySelector('img')) : null;
          if (!img || !img.naturalWidth || !img.naturalHeight) return null;
          return img.naturalHeight / img.naturalWidth;
        })() ?? null) : null);
    const nextHeight = ratio ? Math.max(40, Math.round(nextWidth * ratio)) : null;
    editor
      .chain()
      .focus()
      .updateAttributes('image', { width: nextWidth, height: nextHeight })
      .run();
    syncSelectedImageDomSize(nextWidth, nextHeight);
  };

  const shrinkSelectedImage = () => resizeSelectedImage(0.8);
  const enlargeSelectedImage = () => resizeSelectedImage(1.25);

  const resetSelectedImageSize = () => {
    if (!editor?.isActive('image')) return;
    editor.chain().focus().updateAttributes('image', { width: null, height: null }).run();
    syncSelectedImageDomSize(null, null);
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
        <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().undo().run()}>Deshacer</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().redo().run()}>Rehacer</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleBold().run()}>Negrita</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleItalic().run()}>Cursiva</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleBulletList().run()}>Lista</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>Lista numerada</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().setHorizontalRule().run()}>Separador</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => void insertImageFile()}>Insertar imagen local</button>
        <button type="button" className="btn-ghost btn-sm" onClick={shrinkSelectedImage} title="Seleccioná una imagen y achicala">Achicar imagen</button>
        <button type="button" className="btn-ghost btn-sm" onClick={enlargeSelectedImage} title="Seleccioná una imagen y agrandala">Agrandar imagen</button>
        <button type="button" className="btn-ghost btn-sm" onClick={resetSelectedImageSize} title="Seleccioná una imagen para restaurar su tamaño">Tamaño original</button>
      </div>
      <input
        aria-label="Título del documento"
        value={title}
        onChange={(event) => onTitleChange(event.target.value)}
        className="mb-4 w-full border-0 bg-transparent text-4xl font-semibold outline-none"
      />
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60">
        <EditorContent
          editor={editor}
          className="min-h-[420px] px-6 py-5 text-slate-100 [&_.tiptap]:min-h-[380px] [&_.tiptap]:outline-none [&_.tiptap_img]:max-w-full [&_.tiptap_img]:rounded-lg [&_.tiptap_img.ProseMirror-selectednode]:ring-2 [&_.tiptap_img.ProseMirror-selectednode]:ring-[var(--app-accent)] [&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none [&_.tiptap_p.is-editor-empty:first-child::before]:float-left [&_.tiptap_p.is-editor-empty:first-child::before]:h-0 [&_.tiptap_p.is-editor-empty:first-child::before]:text-slate-400 [&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]"
        />
      </div>
      <p className="no-print text-xs text-slate-400">
        Modo invitado: podés editar, insertar imágenes locales y achicarlas desde la barra o arrastrando el control de la imagen. Para descargar/exportar, creá una cuenta.
      </p>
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
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    void persistence.whenSynced.then(() => {
      if (active) setSynced(true);
    });
    return () => {
      active = false;
      mountedRef.current = false;
      // React StrictMode desmonta/remonta en desarrollo: destruir solo si no hubo remontaje.
      window.setTimeout(() => {
        if (!mountedRef.current) {
          void persistence.destroy();
          ydoc.destroy();
        }
      }, 0);
    };
  }, [persistence, ydoc]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    const titleText = ydoc.getText('title');
    ydoc.transact(() => {
      titleText.delete(0, titleText.length);
      titleText.insert(0, nextTitle);
    });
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

  const showRecipeFields = document.templateKey === 'cooking';
  const showWikiFields = Boolean(
    document.templateKey && WIKI_TEMPLATE_KEYS.has(document.templateKey),
  );

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-8">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="btn-ghost btn-sm shrink-0">
          ← Volver
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <ThemePicker compact />
          <span role="status" aria-live="polite" className="text-xs text-slate-400 sm:text-right">
            {synced ? 'Guardado en este dispositivo' : 'Cargando documento local...'}
          </span>
        </div>
      </header>
      <div className="document-print-area">
        {synced ? (
          <>
            <DocumentEditor
              title={title}
              templateKey={document.templateKey}
              synced={synced}
              onTitleChange={handleTitleChange}
              onTitleObserved={handleTitleObserved}
              ydoc={ydoc}
            />
            {showRecipeFields ? (
              <div className="mt-6">
                <RecipeFields ydoc={ydoc} readOnly={false} />
              </div>
            ) : null}
            {showWikiFields ? (
              <WikiFields ydoc={ydoc} readOnly={false} />
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl border border-slate-800 p-8 text-slate-400">
            Cargando IndexedDB...
          </div>
        )}
      </div>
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

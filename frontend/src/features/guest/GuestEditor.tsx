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
import { TEMPLATE_CARDS, WIKI_TEMPLATE_KEYS, hasTemplateFields, recordRecentTemplate } from '../../lib/templateCatalog';
import TemplateFields from '../templates/TemplateFields';
import AppShell from '../../components/AppShell';
import TemplateGallery from '../../components/TemplateGallery';
import ConfirmDialog from '../../components/ConfirmDialog';
import OnboardingTip from '../../components/OnboardingTip';
import { useToast } from '../../components/ToastProvider';
import EditorToolbar from '../../components/EditorToolbar';
import { compressImageFile } from '../../lib/image';
import { extractXmlText } from '../../lib/importGuestDocuments';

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
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const { showToast } = useToast();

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
        link: { openOnClick: false, autolink: true, linkOnPaste: true },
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
        showToast('Formato no admitido. Usa JPG, PNG o WebP.', 'error');
        return;
      }
      try {
        const compressed = await compressImageFile(file, { maxWidth: 1400, quality: 0.8 });
        if (compressed.size > 2 * 1024 * 1024) {
          showToast('Imagen demasiado grande para modo invitado (máx. 2 MB después de comprimir).', 'error');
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
              alt: compressed.name,
              width: Math.max(60, Math.round(probe.naturalWidth * scale)),
              height: Math.max(60, Math.round(probe.naturalHeight * scale)),
            });
          };
          probe.onerror = () => {
            insertImageNode({ src, alt: compressed.name });
          };
          probe.src = src;
        };
        reader.readAsDataURL(compressed);
      } catch {
        showToast('No se pudo procesar la imagen.', 'error');
      }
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
      <div className="no-print space-y-2">
        <EditorToolbar editor={editor} toolbarLabel="Herramientas del documento" />
        <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
          <button type="button" className="btn-secondary btn-sm" onClick={() => void insertImageFile()}>Insertar imagen local</button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            aria-expanded={moreToolsOpen}
            aria-controls="guest-more-tools"
            onClick={() => setMoreToolsOpen((value) => !value)}
          >
            Más herramientas {moreToolsOpen ? '▾' : '▸'}
          </button>
        </div>
        {moreToolsOpen ? (
          <div id="guest-more-tools" className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
            <button type="button" className="btn-ghost btn-sm" onClick={shrinkSelectedImage} title="Selecciona una imagen y achícala">Achicar imagen</button>
            <button type="button" className="btn-ghost btn-sm" onClick={enlargeSelectedImage} title="Selecciona una imagen y agrándala">Agrandar imagen</button>
            <button type="button" className="btn-ghost btn-sm" onClick={resetSelectedImageSize} title="Selecciona una imagen para restaurar su tamaño">Tamaño original</button>
          </div>
        ) : null}
      </div>
      <input
        aria-label="Título del documento"
        value={title}
        onChange={(event) => onTitleChange(event.target.value)}
        className="w-full border-0 bg-transparent text-3xl font-semibold outline-none sm:text-4xl"
      />
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60">
        <EditorContent
          editor={editor}
          className="min-h-[420px] px-6 py-5 text-slate-100 [&_.tiptap]:min-h-[380px] [&_.tiptap]:outline-none [&_.tiptap_img]:max-w-full [&_.tiptap_img]:rounded-lg [&_.tiptap_img.ProseMirror-selectednode]:ring-2 [&_.tiptap_img.ProseMirror-selectednode]:ring-[var(--app-accent)] [&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none [&_.tiptap_p.is-editor-empty:first-child::before]:float-left [&_.tiptap_p.is-editor-empty:first-child::before]:h-0 [&_.tiptap_p.is-editor-empty:first-child::before]:text-slate-400 [&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]"
        />
      </div>
      <p className="no-print text-xs text-slate-400">
        Modo invitado: puedes editar e insertar imágenes locales. Selecciona una imagen para achicarla o agrandarla desde “Más herramientas” o arrastrando el control.
      </p>
    </div>
  );
}

export default function GuestEditor({
  document,
  onClose,
  onHome,
  onCreateAccount,
  onLogin,
  onDocuments,
}: {
  document: GuestDocumentIndex;
  onClose: () => void;
  onHome: () => void;
  onCreateAccount: () => void;
  onLogin: () => void;
  onDocuments: () => void;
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

  const exportLocalDocument = (format: 'md' | 'html' | 'json') => {
    const safeTitle = title || 'Documento sin título';
    const bodyText = extractXmlText(ydoc.getXmlFragment('body')).replace(/\n{3,}/g, '\n\n').trim();
    const fields = ydoc.getMap('fields').toJSON() as Record<string, unknown>;
    const categories = Array.from(ydoc.getMap<boolean>('categories').keys()).filter((key) => ydoc.getMap<boolean>('categories').get(key));
    const ingredients = Array.from(ydoc.getMap<Y.Map<unknown>>('ingredients').values()).map((item) => item.toJSON() as Record<string, unknown>);
    const steps = Array.from(ydoc.getMap<Y.Map<unknown>>('steps').values()).map((item) => item.toJSON() as Record<string, unknown>);
    const attributes = Array.from(ydoc.getMap<Y.Map<unknown>>('attributes').values()).map((item) => item.toJSON() as Record<string, unknown>);
    let content: string;
    let mime: string;
    let extension: string;
    if (format === 'json') {
      content = JSON.stringify({ title: safeTitle, templateKey: document.templateKey, bodyText, fields, categories, ingredients, steps, attributes }, null, 2);
      mime = 'application/json;charset=utf-8';
      extension = 'json';
    } else if (format === 'md') {
      const lines = [`# ${safeTitle}`, ''];
      const fieldLines = Object.entries(fields).filter(([key, value]) => key !== 'cover' && value !== '' && value !== null && value !== undefined)
        .map(([key, value]) => `- **${key}:** ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
      if (fieldLines.length) lines.push('## Datos', '', ...fieldLines, '');
      if (categories.length) lines.push(`**Categorías:** ${categories.join(', ')}`, '');
      if (ingredients.length) {
        lines.push('## Ingredientes', '');
        ingredients.forEach((item) => lines.push(`- ${String(item.name ?? '')} ${String(item.amount ?? '')} ${String(item.unit ?? '')}`.trim()));
        lines.push('');
      }
      if (steps.length) {
        lines.push('## Pasos', '');
        steps.forEach((item, index) => lines.push(`${index + 1}. ${String(item.body ?? '')}`));
        lines.push('');
      }
      if (attributes.length) {
        lines.push('## Atributos', '');
        attributes.forEach((item) => lines.push(`- **${String(item.key ?? '')}:** ${String(item.value ?? '')}`));
        lines.push('');
      }
      if (bodyText) lines.push('## Contenido', '', bodyText, '');
      content = lines.join('\n').trim() + '\n';
      mime = 'text/markdown;charset=utf-8';
      extension = 'md';
    } else {
      const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const fieldHtml = Object.entries(fields).filter(([key, value]) => key !== 'cover' && value !== '' && value !== null && value !== undefined)
        .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(typeof value === 'object' ? JSON.stringify(value) : String(value))}</dd>`).join('');
      const bodyHtml = bodyText.split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('');
      content = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(safeTitle)}</title><style>body{font-family:Georgia,serif;max-width:800px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#111}h1{font-size:2rem}dt{font-weight:700;margin-top:.5rem}dd{margin:0 0 .3rem}p{margin:0 0 .8rem;white-space:pre-wrap}</style></head><body><h1>${escapeHtml(safeTitle)}</h1>${fieldHtml ? `<dl>${fieldHtml}</dl>` : ''}${bodyHtml}</body></html>`;
      mime = 'text/html;charset=utf-8';
      extension = 'html';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = `${(safeTitle || 'documento').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'documento'}.${extension}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const showRecipeFields = document.templateKey === 'cooking';
  const showWikiFields = Boolean(
    document.templateKey && WIKI_TEMPLATE_KEYS.has(document.templateKey),
  );
  const showTemplateFields = Boolean(
    document.templateKey && document.templateKey !== 'cooking' && hasTemplateFields(document.templateKey),
  );

  return (
    <AppShell
      onHome={onHome}
      subtitle="Editor invitado"
      badge="Modo invitado"
      actions={(
        <>
          <span role="status" aria-live="polite" className="text-xs text-slate-400 sm:text-right">
            {synced ? 'Guardado en este dispositivo' : 'Cargando documento local…'}
          </span>
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">Volver</button>
          <button type="button" onClick={onDocuments} className="btn-secondary btn-sm">Mis documentos</button>
          <button type="button" onClick={onLogin} className="btn-secondary btn-sm">Iniciar sesión</button>
          <button type="button" onClick={onCreateAccount} className="btn-primary btn-sm">Crear cuenta</button>
        </>
      )}
    >
      <OnboardingTip id="guest-editor" title="Tu documento se guarda solo en este navegador">
        <p>Puedes crear una cuenta cuando quieras para guardarlo en la nube, exportarlo y colaborar. Tus documentos locales se pueden importar después.</p>
      </OnboardingTip>
      <div className="no-print mt-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
        <div>
          <p>¿Quieres guardar en la nube, exportar o compartir?</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Descargar local:</span>
            <button type="button" className="btn-ghost btn-xs" onClick={() => exportLocalDocument('md')}>Exportar .md</button>
            <button type="button" className="btn-ghost btn-xs" onClick={() => exportLocalDocument('html')}>Exportar .html</button>
            <button type="button" className="btn-ghost btn-xs" onClick={() => exportLocalDocument('json')}>Exportar .json</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary btn-sm" onClick={onCreateAccount}>Crear cuenta y guardar</button>
          <button type="button" className="btn-secondary btn-sm" onClick={onLogin}>Ya tengo cuenta</button>
        </div>
      </div>
      <div className="document-print-area mt-4">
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
            {showTemplateFields ? (
              <div className="mt-6">
                <TemplateFields ydoc={ydoc} templateKey={document.templateKey ?? 'free'} readOnly={false} />
              </div>
            ) : null}
            {showRecipeFields ? (
              <div className="mt-6">
                <RecipeFields ydoc={ydoc} readOnly={false} />
              </div>
            ) : null}
            {showWikiFields ? (
              <div className="mt-6">
                <WikiFields ydoc={ydoc} readOnly={false} />
              </div>
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl border border-slate-800 p-8 text-slate-400">
            Cargando documento local…
          </div>
        )}
      </div>
    </AppShell>
  );
}

export function GuestWorkspace({
  onOpen,
  onClose,
  onCreateAccount,
  onLogin,
  initialTemplate = 'free',
}: {
  onOpen: (document: GuestDocumentIndex) => void;
  onClose: () => void;
  onCreateAccount: () => void;
  onLogin: () => void;
  initialTemplate?: string;
}) {
  const [documents, setDocuments] = useState(() => listGuestDocuments());
  const [selectedTemplate, setSelectedTemplate] = useState(initialTemplate);
  const [pendingDelete, setPendingDelete] = useState<GuestDocumentIndex | null>(null);
  const { showToast } = useToast();

  const createDocument = (templateKey = selectedTemplate) => {
    const card = TEMPLATE_CARDS.find((item) => item.key === templateKey);
    const document = createGuestDocument(card?.sampleTitle ?? 'Documento sin título', templateKey);
    recordRecentTemplate(templateKey);
    setDocuments(listGuestDocuments());
    onOpen(document);
  };

  const deleteDocument = (document: GuestDocumentIndex) => {
    removeGuestDocument(document.id);
    setDocuments(listGuestDocuments());
    setPendingDelete(null);
    showToast('Documento local eliminado.', 'success');
  };

  return (
    <AppShell
      onHome={onClose}
      subtitle="Sin cuenta"
      badge="Modo invitado"
      actions={(
        <>
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">Inicio</button>
          <button type="button" onClick={onLogin} className="btn-secondary btn-sm">Iniciar sesión</button>
          <button type="button" onClick={onCreateAccount} className="btn-primary btn-sm">Crear cuenta</button>
        </>
      )}
    >
      <div className="space-y-6">
        <OnboardingTip id="guest-workspace" title="Trabaja sin cuenta y decide después">
          <p>Lo que crees aquí se guarda solo en este navegador. Si quieres continuar en otro dispositivo, exportar o compartir, crea una cuenta e importa tus documentos.</p>
        </OnboardingTip>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">Modo invitado</p>
              <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">¿Para qué es tu documento?</h1>
              <p className="mt-2 text-sm text-slate-400">Elige una plantilla o empieza en blanco. Se guarda solo en este navegador.</p>
            </div>
            <button type="button" onClick={() => createDocument('free')} className="btn-primary self-start">Empezar en blanco</button>
          </div>
          <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">
            Estos documentos viven solo en este navegador. Si borras los datos del navegador, se perderán.
          </p>
        </section>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Plantillas</h2>
          <p className="mt-1 text-sm text-slate-400">Elige un punto de partida. La plantilla abre con su estructura lista para completar.</p>
          <div className="mt-4">
            <TemplateGallery onSelect={(key) => { setSelectedTemplate(key); createDocument(key); }} />
          </div>
        </section>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Mis documentos locales</h2>
              <p className="mt-1 text-sm text-slate-400">Documentos guardados en este navegador.</p>
            </div>
            <span className="text-xs text-slate-400">{documents.length} documento(s)</span>
          </div>
          {documents.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-slate-800 p-6 text-slate-400">
              <p className="font-medium text-slate-200">Todavía no tienes documentos locales.</p>
              <p className="mt-2 text-sm">Elige una plantilla arriba para crear el primero, o usa “En blanco”.</p>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {documents.map((document) => (
                <article key={document.id} className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
                  <button type="button" onClick={() => onOpen(document)} className="block w-full text-left">
                    <h3 className="font-semibold">{document.title}</h3>
                    <p className="mt-2 text-xs text-slate-400">
                      Solo local <span aria-hidden="true">·</span> {new Date(document.updatedAt).toLocaleString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(document)}
                    className="mt-3 text-xs text-rose-300"
                  >
                    Eliminar
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
          <div>
            <h2 className="font-semibold">¿Quieres guardar en la nube y colaborar?</h2>
            <p className="mt-1 text-sm text-slate-400">Crea una cuenta y te ayudamos a importar tus documentos locales.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" onClick={onCreateAccount}>Crear cuenta</button>
            <button type="button" className="btn-secondary btn-sm" onClick={onLogin}>Iniciar sesión</button>
          </div>
        </section>
      </div>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="¿Eliminar este documento local?"
        message={pendingDelete ? `Se eliminará "${pendingDelete.title}" de este navegador. Esta acción no se puede deshacer.` : ''}
        confirmLabel="Eliminar"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => { if (pendingDelete) deleteDocument(pendingDelete); }}
      />
    </AppShell>
  );
}

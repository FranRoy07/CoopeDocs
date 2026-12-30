import Collaboration from '@tiptap/extension-collaboration';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { NodeSelection } from '@tiptap/pm/state';
import { IndexeddbPersistence } from 'y-indexeddb';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Y from 'yjs';

import {
  createGuestDocument,
  listGuestDocuments,
  removeGuestDocument,
  takeGuestPendingHtml,
  touchGuestDocument,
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
import DocPaper from '../../components/DocPaper';
import { FontSize } from '../../lib/fontSize';
import { Pagination } from '../../lib/pagination';
import { ArrowLeft, ChevronDown, CloseIcon, DownloadIcon, HistoryIcon, ImageIcon, MinusIcon, PlusIcon } from '../../components/EditorIcons';
import { clearGuestHistory, listGuestVersions, restoreGuestVersion, saveGuestVersion, type GuestVersion } from '../../lib/guestHistory';
import { BrandMark } from '../../components/Avatar';
import ThemePicker from '../theme/ThemePicker';
import LanguagePicker from '../../components/LanguagePicker';
import { compressImageFile } from '../../lib/image';
import { extractXmlText } from '../../lib/importGuestDocuments';
import { useI18n } from '../../lib/i18n';
import { trackEvent } from '../../lib/analytics';

interface DocumentEditorProps {
  documentId: string;
  title: string;
  templateKey?: string;
  onTitleObserved: (title: string) => void;
  ydoc: Y.Doc;
  toolbarSlot: HTMLDivElement | null;
}

function DocumentEditor({
  documentId,
  title,
  templateKey,
  synced,
  onTitleObserved,
  ydoc,
  toolbarSlot,
}: DocumentEditorProps & { synced: boolean }) {
  const titleText = useMemo(() => ydoc.getText('title'), [ydoc]);
  const seededRef = useRef(false);
  const pendingCheckedRef = useRef(false);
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
      FontSize,
      Pagination,
      Collaboration.configure({
        document: ydoc,
        field: 'body',
      }),
    ],
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Contenido del documento',
        'aria-multiline': 'true',
      },
    },
  });

  useEffect(() => {
    if (!editor || !synced || pendingCheckedRef.current) return;
    pendingCheckedRef.current = true;
    const pendingHtml = takeGuestPendingHtml(documentId);
    if (pendingHtml) {
      seededRef.current = true;
      editor.commands.setContent(pendingHtml);
    }
  }, [documentId, editor, synced]);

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
    <div className="guest-document-editor">
      {toolbarSlot
        ? createPortal(
            <>
              <EditorToolbar editor={editor} toolbarLabel="Herramientas del documento" />
              <div className="doc-toolbar-extra">
                <button type="button" className="toolbar-btn" onClick={() => void insertImageFile()} title="Insertar imagen local">
                  <ImageIcon size={14} />
                  <span>Insertar imagen</span>
                </button>
                <span className="toolbar-sep" aria-hidden="true" />
                <button type="button" className="toolbar-btn" onClick={shrinkSelectedImage} title="Selecciona una imagen y achícala" aria-label="Achicar imagen">
                  <MinusIcon />
                </button>
                <button type="button" className="toolbar-btn" onClick={enlargeSelectedImage} title="Selecciona una imagen y agrándala" aria-label="Agrandar imagen">
                  <PlusIcon />
                </button>
                <button type="button" className="toolbar-btn" onClick={resetSelectedImageSize} title="Selecciona una imagen para restaurar su tamaño">
                  Tamaño original
                </button>
              </div>
            </>,
            toolbarSlot,
          )
        : null}
      <DocPaper editor={editor} className="doc-paper-main guest-doc-paper">
        <h1 className="doc-print-title">{title || 'Documento sin título'}</h1>
        <EditorContent
          editor={editor}
          className="doc-paper-editor doc-guest-editor [&_.tiptap_img]:max-w-full [&_.tiptap_img]:rounded-lg [&_.tiptap_img.ProseMirror-selectednode]:ring-2 [&_.tiptap_img.ProseMirror-selectednode]:ring-[var(--app-accent)] [&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none [&_.tiptap_p.is-editor-empty:first-child::before]:float-left [&_.tiptap_p.is-editor-empty:first-child::before]:h-0 [&_.tiptap_p.is-editor-empty:first-child::before]:text-slate-400 [&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]"
        />
      </DocPaper>
      <p className="no-print doc-guest-hint">
        Modo invitado: se guarda en este navegador. Puedes insertar imágenes locales y ajustar su tamaño con la barra de herramientas.
      </p>
    </div>
  );
}

export default function GuestEditor({
  document,
  onClose,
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
  const { t } = useI18n();
  const { showToast } = useToast();
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<GuestVersion[]>([]);
  const [expandedVersion, setExpandedVersion] = useState<number | null>(null);
  const [pendingRestore, setPendingRestore] = useState<GuestVersion | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const titleRef = useRef(title);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    const header = headerRef.current;
    const shell = shellRef.current;
    if (!header || !shell) return;
    const updateHeight = () => {
      shell.style.setProperty('--doc-header-height', `${Math.round(header.getBoundingClientRect().height)}px`);
    };
    updateHeight();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateHeight) : null;
    observer?.observe(header);
    window.addEventListener('resize', updateHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, []);

  const refreshVersions = async () => {
    try {
      const list = await listGuestVersions(document.id);
      setVersions(list);
    } catch {
      setVersions([]);
    }
  };

  const saveManualVersion = async () => {
    setHistoryBusy(true);
    try {
      const saved = await saveGuestVersion(document.id, ydoc, titleRef.current, 'manual');
      await refreshVersions();
      if (saved) {
        setExpandedVersion(saved.id);
        showToast('Versión guardada en este dispositivo.', 'success');
      }
    } catch {
      showToast('No se pudo guardar la versión en este dispositivo.', 'error');
    } finally {
      setHistoryBusy(false);
    }
  };

  const restoreVersion = async (version: GuestVersion) => {
    setHistoryBusy(true);
    try {
      await saveGuestVersion(document.id, ydoc, titleRef.current, 'pre-restore');
      await restoreGuestVersion(document.id, version);
      updateGuestDocument(document.id, {
        title: version.title || 'Documento sin título',
        updatedAt: new Date().toISOString(),
      });
      showToast('Versión restaurada.', 'success');
      window.setTimeout(() => window.location.reload(), 200);
    } catch {
      setHistoryBusy(false);
      showToast('No se pudo restaurar la versión.', 'error');
    }
  };

  const toggleHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) void refreshVersions();
  };

  useEffect(() => {
    if (!historyOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHistoryOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyOpen]);

  useEffect(() => {
    if (!synced) return;
    let cancelled = false;
    let timer = 0;
    let lastSaved = Date.now();
    const snapshot = (reason: 'initial' | 'auto') => {
      if (cancelled) return;
      void saveGuestVersion(document.id, ydoc, titleRef.current, reason)
        .then((saved) => {
          if (!saved || cancelled) return;
          lastSaved = Date.now();
          if (historyOpen) void refreshVersions();
        })
        .catch(() => undefined);
    };
    void (async () => {
      try {
        const existing = await listGuestVersions(document.id);
        if (!cancelled && existing.length === 0) snapshot('initial');
      } catch {
        // El historial es opcional.
      }
    })();
    const queueAuto = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => snapshot('auto'), 20000);
    };
    const onUpdate = () => queueAuto();
    ydoc.on('update', onUpdate);
    const interval = window.setInterval(() => {
      if (Date.now() - lastSaved >= 120000) snapshot('auto');
    }, 120000);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      window.clearInterval(interval);
      ydoc.off('update', onUpdate);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [document.id, synced, ydoc]);

  useEffect(() => {
    if (!exportOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!exportMenuRef.current?.contains(event.target as Node)) setExportOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportOpen]);

  useEffect(() => {
    trackEvent('guest_editor_used', { template: document.templateKey ?? 'free' });
  }, [document.templateKey]);

  useEffect(() => {
    let timer = 0;
    const onUpdate = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        touchGuestDocument(document.id);
      }, 600);
    };
    ydoc.on('update', onUpdate);
    return () => {
      if (timer) window.clearTimeout(timer);
      ydoc.off('update', onUpdate);
    };
  }, [document.id, ydoc]);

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
    <div ref={shellRef} className="doc-shell guest-shell min-h-screen">
      <a className="skip-link" href="#main-content">{t('app.skip')}</a>
      <div ref={headerRef} className="doc-header no-print">
        <header className="doc-topbar">
          <div className="doc-topbar-left">
            <button type="button" onClick={onClose} className="doc-icon-btn" aria-label={t('guest.back')} title={t('guest.back')}>
              <ArrowLeft />
              <span className="hidden sm:inline">{t('guest.back')}</span>
            </button>
            <BrandMark size={26} />
            <div className="doc-title-wrap">
              <input
                aria-label="Título del documento"
                value={title}
                onChange={(event) => handleTitleChange(event.target.value)}
                className="doc-title-input"
                placeholder="Documento sin título"
              />
            </div>
          </div>
          <div className="doc-topbar-right">
            <span className="hidden md:inline-flex">
              <span role="status" aria-live="polite" className="doc-status">
                <span className="doc-status-dot" aria-hidden="true" />
                {synced ? t('guest.savedLocal') : t('guest.loadingLocal')}
              </span>
            </span>
            <span className="hidden 2xl:inline-flex"><span className="doc-badge">{t('guest.mode')}</span></span>
            <span className="hidden 2xl:inline-flex"><LanguagePicker /></span>
            <ThemePicker />
          <button
            type="button"
            className={`doc-icon-btn ${historyOpen ? 'is-active' : ''}`}
            onClick={toggleHistory}
            aria-label="Historial"
            title="Historial de versiones"
            aria-expanded={historyOpen}
          >
            <HistoryIcon />
            <span className="hidden sm:inline">Historial</span>
          </button>
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              className="btn-ghost btn-xs"
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              aria-label="Exportar"
              title="Exportar"
              onClick={() => setExportOpen((value) => !value)}
            >
              <DownloadIcon size={14} />
              <span className="hidden sm:inline">Exportar</span>
              <ChevronDown size={12} />
            </button>
            {exportOpen ? (
              <div className="doc-menu-panel" role="menu" aria-label="Exportar documento">
                <button type="button" role="menuitem" className="doc-menu-item" onClick={() => { exportLocalDocument('md'); setExportOpen(false); }}>
                  {t('guest.exportMd')}
                </button>
                <button type="button" role="menuitem" className="doc-menu-item" onClick={() => { exportLocalDocument('html'); setExportOpen(false); }}>
                  {t('guest.exportHtml')}
                </button>
                <button type="button" role="menuitem" className="doc-menu-item" onClick={() => { exportLocalDocument('json'); setExportOpen(false); }}>
                  {t('guest.exportJson')}
                </button>
              </div>
            ) : null}
          </div>
          <span className="hidden 2xl:inline-flex">
            <button type="button" onClick={onDocuments} className="btn-ghost btn-xs">{t('guest.myDocs')}</button>
          </span>
          <span className="hidden lg:inline-flex">
            <button type="button" onClick={onLogin} className="btn-ghost btn-xs">{t('guest.login')}</button>
          </span>
          <button type="button" onClick={onCreateAccount} className="btn-primary btn-xs">{t('guest.register')}</button>
          </div>
        </header>
        <div ref={setToolbarSlot} className="doc-toolbar-bar" />
      </div>
      <main id="main-content" tabIndex={-1} className="doc-main guest-main">
        {synced ? (
          <div className="document-print-area doc-print-area">
            <DocumentEditor
              documentId={document.id}
              title={title}
              templateKey={document.templateKey}
              synced={synced}
              onTitleObserved={handleTitleObserved}
              ydoc={ydoc}
              toolbarSlot={toolbarSlot}
            />
            {showTemplateFields || showRecipeFields || showWikiFields ? (
              <div className="doc-fields">
                {showTemplateFields ? (
                  <TemplateFields ydoc={ydoc} templateKey={document.templateKey ?? 'free'} readOnly={false} />
                ) : null}
                {showRecipeFields ? (
                  <div className={showTemplateFields ? 'mt-6' : ''}>
                    <RecipeFields ydoc={ydoc} readOnly={false} />
                  </div>
                ) : null}
                {showWikiFields ? (
                  <div className={showTemplateFields || showRecipeFields ? 'mt-6' : ''}>
                    <WikiFields ydoc={ydoc} readOnly={false} />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="doc-paper-loading">
            {t('guest.loadingLocal')}
          </div>
        )}
      </main>
      {historyOpen ? (
        <>
          <div className="doc-drawer-backdrop no-print" aria-hidden="true" onClick={() => setHistoryOpen(false)} />
          <aside className="doc-drawer no-print" role="dialog" aria-modal="true" aria-label="Historial de versiones">
            <header className="doc-drawer-head">
              <div className="flex min-w-0 items-center gap-2">
                <span className="doc-drawer-icon" aria-hidden="true"><HistoryIcon /></span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">Historial de versiones</p>
                  <p className="truncate text-[11px] text-[var(--app-muted)]">Guardado en este dispositivo</p>
                </div>
              </div>
              <button
                type="button"
                className="doc-icon-btn"
                aria-label="Cerrar historial"
                title="Cerrar"
                onClick={() => setHistoryOpen(false)}
              >
                <CloseIcon />
              </button>
            </header>
            <div className="doc-drawer-body">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--app-muted)]">Se guardan versiones automáticas y manuales de este documento.</p>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => void saveManualVersion()}
                  disabled={historyBusy}
                >
                  Guardar versión
                </button>
              </div>
              {versions.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--app-muted)]">Todavía no hay versiones guardadas. Se creará una automáticamente mientras editás.</p>
              ) : (
                <ol className="doc-history-list mt-4">
                  {versions.map((version, index) => {
                    const day = new Date(version.createdAt).toLocaleDateString('es', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    });
                    const previousDay = index > 0
                      ? new Date(versions[index - 1]!.createdAt).toLocaleDateString('es', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                        })
                      : null;
                    const reasonLabels: Record<GuestVersion['reason'], string> = {
                      initial: 'Versión inicial',
                      auto: 'Guardado automático',
                      manual: 'Versión manual',
                      'pre-restore': 'Antes de restaurar',
                    };
                    return (
                      <Fragment key={version.id}>
                        {day !== previousDay ? <li className="doc-history-day">{day}</li> : null}
                        <li className="doc-history-item">
                          <span className="doc-history-dot" aria-hidden="true" />
                          <div className="doc-history-card">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-semibold">
                                {new Date(version.createdAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}
                              </p>
                              <span className="doc-history-tag">{reasonLabels[version.reason]}</span>
                            </div>
                            <p className="mt-1 truncate text-xs text-[var(--app-muted)]">{version.title}</p>
                            {expandedVersion === version.id ? (
                              <p className="doc-history-preview mt-2 whitespace-pre-wrap">
                                {version.preview || 'Documento sin contenido de texto.'}
                              </p>
                            ) : (
                              <p className="doc-history-preview mt-2 line-clamp-2">
                                {version.preview || 'Documento sin contenido de texto.'}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button
                                type="button"
                                className="btn-ghost btn-xs"
                                onClick={() => setExpandedVersion((current) => (current === version.id ? null : version.id))}
                              >
                                {expandedVersion === version.id ? 'Ocultar' : 'Ver'}
                              </button>
                              <button
                                type="button"
                                className="btn-secondary btn-xs"
                                onClick={() => setPendingRestore(version)}
                                disabled={historyBusy}
                              >
                                Restaurar
                              </button>
                            </div>
                          </div>
                        </li>
                      </Fragment>
                    );
                  })}
                </ol>
              )}
            </div>
          </aside>
        </>
      ) : null}
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="¿Restaurar esta versión?"
        message={pendingRestore ? `Se reemplazará el contenido actual por la versión del ${new Date(pendingRestore.createdAt).toLocaleString('es')}. Se guardará una copia de la versión actual antes de restaurar.` : ''}
        confirmLabel="Restaurar versión"
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          const version = pendingRestore;
          setPendingRestore(null);
          if (version) void restoreVersion(version);
        }}
      />
    </div>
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
  const { t } = useI18n();

  const createDocument = (templateKey = selectedTemplate) => {
    const card = TEMPLATE_CARDS.find((item) => item.key === templateKey);
    const document = createGuestDocument(card?.sampleTitle ?? 'Documento sin título', templateKey);
    recordRecentTemplate(templateKey);
    trackEvent('template_selected', { template: templateKey, source: 'guest_workspace' });
    trackEvent('guest_doc_created', { template: templateKey, source: 'guest_workspace' });
    setDocuments(listGuestDocuments());
    onOpen(document);
  };

  const deleteDocument = (document: GuestDocumentIndex) => {
    removeGuestDocument(document.id);
    void clearGuestHistory(document.id);
    setDocuments(listGuestDocuments());
    setPendingDelete(null);
    showToast('Documento local eliminado.', 'success');
  };

  return (
    <AppShell
      onHome={onClose}
      subtitle={t('guest.workspaceSubtitle')}
      badge={t('guest.mode')}
      actions={(
        <>
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">{t('guest.home')}</button>
          <button type="button" onClick={onLogin} className="btn-secondary btn-sm">{t('guest.login')}</button>
          <button type="button" onClick={onCreateAccount} className="btn-primary btn-sm">{t('guest.register')}</button>
        </>
      )}
    >
      <div className="space-y-6">
        <OnboardingTip id="guest-workspace" title={t('guest.workspaceTipTitle')}>
          <p>{t('guest.workspaceTipBody')}</p>
        </OnboardingTip>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">{t('guest.mode')}</p>
              <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{t('guest.workspaceTitle')}</h1>
              <p className="mt-2 text-sm text-slate-400">{t('guest.workspaceLead')}</p>
            </div>
            <button type="button" onClick={() => createDocument('free')} className="btn-primary self-start">{t('guest.startBlank')}</button>
          </div>
          <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">
            {t('guest.localWarning')}
          </p>
        </section>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <h2 className="text-lg font-semibold">{t('guest.templates')}</h2>
          <p className="mt-1 text-sm text-slate-400">{t('guest.templatesLead')}</p>
          <div className="mt-4">
            <TemplateGallery onSelect={(key) => { setSelectedTemplate(key); createDocument(key); }} />
          </div>
        </section>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{t('guest.myLocalDocs')}</h2>
              <p className="mt-1 text-sm text-slate-400">{t('guest.myLocalDocsLead')}</p>
            </div>
            <span className="text-xs text-slate-400">{t('guest.docsCount', { count: documents.length })}</span>
          </div>
          {documents.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-slate-800 p-6 text-slate-400">
              <p className="font-medium text-slate-200">{t('guest.noDocsTitle')}</p>
              <p className="mt-2 text-sm">Elige una plantilla arriba para crear el primero, o usa “En blanco”.</p>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {documents.map((document) => (
                <article key={document.id} className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
                  <button type="button" onClick={() => onOpen(document)} className="block w-full text-left">
                    <h3 className="font-semibold">{document.title}</h3>
                    <p className="mt-2 text-xs text-slate-400">
                      {t('guest.onlyLocal')} <span aria-hidden="true">·</span> {new Date(document.updatedAt).toLocaleString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(document)}
                    className="mt-3 text-xs text-rose-300"
                  >
                    {t('guest.delete')}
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
            <button type="button" className="btn-primary btn-sm" onClick={onCreateAccount}>{t('guest.register')}</button>
            <button type="button" className="btn-secondary btn-sm" onClick={onLogin}>{t('guest.login')}</button>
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

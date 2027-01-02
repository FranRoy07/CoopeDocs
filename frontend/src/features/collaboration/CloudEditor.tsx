import CharacterCount from '@tiptap/extension-character-count';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import {
  applyTemplateSeedData,
  getTemplateSeed,
  hasTemplateSeedData,
} from '../../lib/templateSeed';
import { WIKI_TEMPLATE_KEYS, hasTemplateFields } from '../../lib/templateCatalog';
import TemplateFields from '../templates/TemplateFields';
import type { DocumentToolsTab } from './DocumentTools';
import DocumentDrawer from './DocumentDrawer';
import RecipeFields from '../templates/RecipeFields';
import EditorToolbar from '../../components/EditorToolbar';
import { useToast } from '../../components/ToastProvider';
import { compressImageFile } from '../../lib/image';
import { saveCustomTemplate } from '../../lib/customTemplates';
import type { TemplateFieldSpec } from '../../lib/templateCatalog';
import WikiFields from '../templates/WikiFields';
import Avatar from '../../components/Avatar';
import NotificationBell from '../../components/NotificationBell';
import DocPaper from '../../components/DocPaper';
import { FontSize } from '../../lib/fontSize';
import { Pagination } from '../../lib/pagination';
import { SearchHighlight } from '../../lib/searchHighlight';
import { clampDocZoom, loadDocZoom, saveDocZoom } from '../../lib/docZoom';
import { useI18n } from '../../lib/i18n';
import { EditorWordCount } from '../../components/EditorWordCount';
import SelectionBubbleMenu from '../../components/SelectionBubbleMenu';
import { ArrowLeft, FocusIcon, HistoryIcon, MenuIcon, ShareIcon } from '../../components/EditorIcons';
import { BrandMark } from '../../components/Avatar';
import { readDocumentAccess, rememberDocumentAccess } from '../../lib/offlineCache';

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
  currentUserName = 'Usuario',
  initialState,
  onOpenCopy,
  onClose,
  onNavigateToCollection,
}: {
  documentId: string;
  title: string;
  templateKey?: string;
  workspaceId: string;
  collectionId: string;
  workspaceName?: string;
  collectionName?: string;
  currentUserId: string;
  currentUserName?: string;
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
  onNavigateToCollection?: (workspaceId: string, collectionId?: string) => void;
}) {
  const [ydoc] = useState(() => new Y.Doc());
  const { showToast } = useToast();
  const { t } = useI18n();
  const [status, setStatus] = useState<
    'loading' | 'local' | 'cloud' | 'error' | 'conflict' | 'revoked'
  >('loading');
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [collaborators, setCollaborators] = useState<Array<{ id: string; name: string; color: string; avatar?: string }>>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [accessRevoked, setAccessRevoked] = useState(false);
  const revokedRef = useRef(false);
  const [guidedMode, setGuidedMode] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [panelTab, setPanelTab] = useState<DocumentToolsTab | null>(null);
  const [docZoom, setDocZoom] = useState(() => (typeof window === 'undefined' ? 100 : loadDocZoom()));
  const changeDocZoom = (next: number) => {
    const clamped = clampDocZoom(next);
    setDocZoom(clamped);
    saveDocZoom(clamped);
  };
  const [pendingCommentAnchor, setPendingCommentAnchor] = useState<{
    from: number;
    to: number;
    quote: string;
    nonce: number;
  } | null>(null);
  const seededRef = useRef(false);
  const hasSyncedRef = useRef(false);
  // Panel fijo arriba del título; comentarios debajo del documento.
  const [coverStatus, setCoverStatus] = useState('');
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [role, setRole] = useState('viewer');
  const [contentEpoch, setContentEpoch] = useState(1);
  const [commentsRevision, setCommentsRevision] = useState(0);
  const [relationsRevision, setRelationsRevision] = useState(0);
  const [copyStatus, setCopyStatus] = useState('');
  const [titleValue, setTitleValue] = useState(title);
  const [titleDraft, setTitleDraft] = useState(title);
  const [titleStatus, setTitleStatus] = useState('');
  const titleTimer = useRef<number | null>(null);
  const persistenceRef = useRef<IndexeddbPersistence | null>(null);
  const restoreCopyState = useRef<Uint8Array | null>(null);
  const providerRef = useRef<HocuspocusProvider | null>(null);
  const connectRef = useRef<(() => Promise<void>) | null>(null);
  const shellRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);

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

  const saveTitle = async (nextDraft: string = titleDraft, syncDraft = false) => {
    const next = nextDraft.trim() || 'Documento sin título';
    if (next === titleValue) {
      if (syncDraft) setTitleDraft(next);
      setTitleStatus('');
      return;
    }
    setTitleStatus('Guardando título…');
    try {
      const csrfRes = await fetch('/api/v1/auth/csrf/', { credentials: 'include', headers: { Accept: 'application/json' } });
      const csrf = csrfRes.ok ? ((await csrfRes.json()) as { csrf_token?: string }).csrf_token : '';
      const res = await fetch(`/api/v1/documents/${documentId}/`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRFToken': csrf } : {}) },
        body: JSON.stringify({ title: next }),
      });
      if (!res.ok) throw new Error('No se pudo guardar el título.');
      setTitleValue(next);
      if (syncDraft) setTitleDraft(next);
      setTitleStatus('Título guardado.');
    } catch {
      setTitleStatus('No se pudo guardar el título.');
    }
  };

  const handleTitleDraftChange = (value: string) => {
    setTitleDraft(value);
    if (titleTimer.current) window.clearTimeout(titleTimer.current);
    if (!value.trim() || value.trim() === titleValue) {
      setTitleStatus('');
      return;
    }
    setTitleStatus('Guardando título…');
    titleTimer.current = window.setTimeout(() => { void saveTitle(value, false); }, 900);
  };

  useEffect(() => () => {
    if (titleTimer.current) window.clearTimeout(titleTimer.current);
  }, []);

  useEffect(() => {
    const onOffline = () =>
      setStatus((current) => (current === 'conflict' ? current : 'local'));
    const onOnline = () => {
      setStatus((current) => (current === 'conflict' ? current : 'loading'));
      if (!providerRef.current) void connectRef.current?.();
    };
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
    let markReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });

    const connect = async () => {
      await ready;
      if (!active || hocuspocus) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus((current) => (current === 'conflict' ? current : 'local'));
        return;
      }
      try {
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
        rememberDocumentAccess(documentId, { role: tokenBody.role, readOnly: tokenBody.readOnly });
        setContentEpoch(tokenBody.contentEpoch);
        const storedEpoch = Number(
          window.localStorage.getItem(`coopedocs.contentEpoch.${documentId}`),
        );
        if (Number.isInteger(storedEpoch) && storedEpoch > 0 && storedEpoch < tokenBody.contentEpoch) {
          setStatus('conflict');
          return;
        }
        setReadOnly(tokenBody.readOnly);
        if (!tokenBody.readOnly) {
          ydoc.getText('title').insert(0, ydoc.getText('title').length === 0 ? title : '');
        }

        hocuspocus = new HocuspocusProvider({
          url: tokenBody.wsUrl,
          name: documentId,
          document: ydoc,
          token: tokenBody.token,
          onSynced: () => {
            if (revokedRef.current) return;
            hasSyncedRef.current = true;
            window.localStorage.setItem(
              `coopedocs.contentEpoch.${documentId}`,
              String(tokenBody.contentEpoch),
            );
            setStatus('cloud');
          },
          onStatus: ({ status: providerStatus }) => {
            if (revokedRef.current) return;
            if (providerStatus === 'connected') {
              setStatus((current) =>
                current === 'cloud' || current === 'conflict' ? current : 'local',
              );
            } else if (providerStatus === 'disconnected') {
              // Sin conexión los cambios siguen guardándose en IndexedDB.
              setStatus((current) => (current === 'conflict' ? current : 'local'));
            }
          },
          onAuthenticationFailed: () => {
            if (revokedRef.current) return;
            setStatus((current) => (current === 'conflict' ? current : 'error'));
          },
          onStateless: ({ payload }) => {
            try {
              const message = JSON.parse(payload) as {
                type?: string;
                readOnly?: boolean;
                userId?: string;
                revision?: number;
                epoch?: number;
              };
              if (
                message.type === 'access-revoked' &&
                (!message.userId || message.userId === currentUserId)
              ) {
                revokedRef.current = true;
                setAccessRevoked(true);
                setReadOnly(true);
                setStatus('revoked');
                hocuspocus?.disconnect();
                return;
              }
              if (revokedRef.current) return;
              if (
                message.type === 'role-changed' &&
                (!message.userId || message.userId === currentUserId)
              ) {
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
                setStatus('conflict');
                hocuspocus?.destroy();
              }
            } catch {
              // Ignore unrecognized stateless messages.
            }
          },
        });
        providerRef.current = hocuspocus;
        setProvider(hocuspocus);
      } catch {
        if (active) {
          const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
          setStatus(offline ? 'local' : 'error');
        }
      }
    };
    connectRef.current = connect;

    void (async () => {
      try {
        if (!persistence.synced) {
          await new Promise<void>((resolve) => persistence.once('synced', () => resolve()));
        }
        if (!active) return;
        if (initialState) Y.applyUpdate(ydoc, initialState);
        const cachedAccess = readDocumentAccess(documentId);
        if (cachedAccess) {
          setRole(cachedAccess.role);
          setReadOnly(cachedAccess.readOnly);
        } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setRole('viewer');
          setReadOnly(true);
        }
        markReady();
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setStatus('local');
          return;
        }
        await connect();
      } catch {
        if (active) setStatus('error');
        markReady();
      }
    })();

    return () => {
      active = false;
      connectRef.current = null;
      providerRef.current = null;
      hocuspocus?.destroy();
      persistence.destroy();
      if (persistenceRef.current === persistence) persistenceRef.current = null;
      ydoc.destroy();
    };
  }, [documentId, title, ydoc, initialState, currentUserId]);

  useEffect(() => {
    if (!provider) return;
    const publishPresence = () => {
      provider.setAwarenessField('user', {
        id: currentUserId,
        name: currentUserName,
        color: '#2563EB',
      });
    };
    publishPresence();
    if (status === 'cloud') publishPresence();
  }, [provider, status, currentUserId, currentUserName]);

  useEffect(() => {
    const awareness = provider?.awareness;
    if (!awareness) return;
    const updatePresence = () => {
      const seen = new Map<string, { id: string; name: string; color: string; avatar?: string }>();
      for (const state of awareness.getStates().values()) {
        const user = (state as { user?: { id?: string; name?: string; color?: string; avatar?: string } }).user;
        if (!user?.id || !user.name || seen.has(user.id)) continue;
        seen.set(user.id, {
          id: user.id,
          name: user.name,
          color: typeof user.color === 'string' ? user.color : '#2563EB',
          avatar: typeof user.avatar === 'string' && user.avatar ? user.avatar : undefined,
        });
      }
      setCollaborators(Array.from(seen.values()));
    };
    updatePresence();
    awareness.on('change', updatePresence);
    awareness.on('update', updatePresence);
    const interval = window.setInterval(updatePresence, 1000);
    return () => {
      window.clearInterval(interval);
      awareness.off('change', updatePresence);
      awareness.off('update', updatePresence);
    };
  }, [provider]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: false,
        link: { openOnClick: false, autolink: true, linkOnPaste: true },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
        resize: {
          enabled: true,
          directions: ['bottom-right', 'right', 'bottom'],
          minWidth: 60,
          minHeight: 60,
          alwaysPreserveAspectRatio: true,
        },
        HTMLAttributes: { class: 'max-w-full h-auto rounded-lg' },
      }),
      FontSize,
      Pagination,
      SearchHighlight,
      Placeholder.configure({
        placeholder: 'Escribe aquí...',
      }),
      CharacterCount,
      Collaboration.configure({
        document: ydoc,
        field: 'body',
      }),
      ...(provider
        ? [
            CollaborationCaret.configure({
              provider,
              user: {
                name: currentUserName,
                color: '#2563EB',
              },
            }),
          ]
        : []),
    ],
    editable: !readOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Contenido del documento',
        'aria-multiline': 'true',
      },
    },
    // Recrear el editor cuando llega el provider para montar CollaborationCaret
    // (los cursores remotos necesitan la extensión desde el primer render del editor).
  }, [provider, currentUserName]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key === '/' || event.key === '?') {
        event.preventDefault();
        setPanelTab('help');
        return;
      }
      const key = event.key.toLowerCase();
      if (key !== 'f' && key !== 'h') return;
      event.preventDefault();
      setPanelTab('edit');
      window.setTimeout(() => {
        const selector =
          key === 'h' ? '[aria-label="Reemplazar por"]' : '[aria-label="Buscar en el documento"]';
        const input = document.querySelector<HTMLInputElement>(selector);
        input?.focus();
        input?.select();
      }, 60);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/v1/documents/${documentId}/cover/`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) return;
        const body = (await response.json()) as { coverUrl?: string | null };
        if (active) setCoverUrl(body.coverUrl ?? null);
      } catch {
        // La portada es opcional; si falla no bloquea el editor.
      }
    })();
    return () => { active = false; };
  }, [documentId]);

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setCoverStatus('Formato no permitido.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setCoverStatus('La portada supera los 8 MB.');
      return;
    }
    setCoverStatus('Preparando portada…');
    try {
      const compressed = await compressImageFile(file, { maxWidth: 1600, quality: 0.82 });
      if (compressed.size > 5 * 1024 * 1024) {
        setCoverStatus('La portada supera los 5 MB después de comprimir.');
        return;
      }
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
            mime_type: compressed.type,
            size: compressed.size,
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
        // La URL prefirmada de S3 incluye Content-Type y Cache-Control en la firma.
        headers: {
          'Content-Type': compressed.type,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
        body: compressed,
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
      setCoverUrl(`/api/v1/assets/${uploadBody.assetId}/content/`);
      setCoverStatus('Portada subida y confirmada.');
    } catch {
      setCoverStatus('No se pudo subir la portada.');
    }
  };

  const saveAsTemplate = () => {
    const currentFields = ydoc.getMap('fields').toJSON() as Record<string, unknown>;
    const seedFields: Record<string, unknown> = {};
    const specs: TemplateFieldSpec[] = [];
    for (const [key, value] of Object.entries(currentFields)) {
      if (key === 'cover') continue;
      seedFields[key] = value;
      const base = {
        key,
        label: key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (char) => char.toUpperCase()),
      };
      if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item))) {
        const columns = Array.from(new Set(value.flatMap((item) => Object.keys(item as Record<string, unknown>))));
        specs.push({ ...base, type: 'table', columns: columns.map((column) => ({ key: column, label: column })) });
      } else if (Array.isArray(value)) {
        const isChecklist = value.some((item) => typeof item === 'object' && item !== null && 'done' in item);
        specs.push({ ...base, type: isChecklist ? 'checklist' : 'tags' });
      } else if (typeof value === 'number') {
        specs.push({ ...base, type: 'number' });
      } else if (typeof value === 'boolean') {
        specs.push({ ...base, type: 'boolean' });
      } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        specs.push({ ...base, type: 'date' });
      } else {
        specs.push({ ...base, type: 'text' });
      }
    }
    const name = (titleValue || 'Mi plantilla').trim() || 'Mi plantilla';
    const record = saveCustomTemplate({
      name,
      description: 'Plantilla creada desde un documento.',
      icon: '✨',
      category: 'Mis plantillas',
      sampleTitle: titleValue || 'Nuevo documento',
      fields: specs,
      seed: { bodyHtml: editor?.getHTML() ?? '<p></p>', fields: seedFields },
    });
    showToast(`Plantilla "${record.name}" guardada en Mis plantillas.`, 'success');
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
          title: `${titleValue || 'Documento sin título'} (copia)`,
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
    if (!editor || seededRef.current || readOnly) return;
    if (status !== 'cloud' && !(status === 'local' && hasSyncedRef.current)) return;
    if (!templateKey || templateKey === 'free') {
      seededRef.current = true;
      return;
    }
    const isEmptyBody = editor.isEmpty && editor.getText().trim().length === 0;
    const hasStructured = hasTemplateSeedData(ydoc);
    if (!isEmptyBody && hasStructured) {
      seededRef.current = true;
      return;
    }
    seededRef.current = true;
    const seed = getTemplateSeed(templateKey);
    if (isEmptyBody) editor.commands.setContent(seed.bodyHtml);
    if (!hasStructured) applyTemplateSeedData(ydoc, templateKey);
  }, [editor, readOnly, status, templateKey, ydoc]);

  const discardLocalChanges = async () => {
    const persistence = persistenceRef.current;
    if (persistence) await persistence.clearData();
    window.localStorage.removeItem(`coopedocs.contentEpoch.${documentId}`);
    window.location.reload();
  };

  const isRecipe = templateKey === 'cooking';
  const isWikiLike = WIKI_TEMPLATE_KEYS.has(templateKey);
  const hasGenericFields = templateKey !== 'cooking' && hasTemplateFields(templateKey);
  const hasStructuredFields = isRecipe || isWikiLike || hasGenericFields;
  if (accessRevoked) {
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center px-6 py-10">
        <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
        <section role="alert" className="rounded-3xl border border-rose-400/40 bg-rose-950/30 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold text-rose-100">Ya no tienes acceso a este documento</h1>
          <p className="mt-3 text-sm text-rose-100/80">
            Tu acceso al espacio fue retirado o el documento ya no está disponible. Los cambios locales no se sincronizarán.
          </p>
          <button type="button" onClick={onClose} className="btn-secondary mt-5">Volver al inicio</button>
        </section>
      </main>
    );
  }

  const canEditTitle = role === 'owner' || role === 'editor';
  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';
  const statusLabel =
    status === 'revoked'
      ? t('status.revoked')
      : status === 'conflict'
        ? t('status.conflictPending')
        : status === 'cloud'
          ? t('doc.savedCloud')
          : status === 'local'
            ? t('doc.savedDevice')
            : status === 'error'
              ? t('doc.error')
              : t('doc.loading');
  const statusTone =
    status === 'cloud'
      ? 'doc-status-ok'
      : status === 'local'
        ? 'doc-status-local'
        : status === 'error' || status === 'revoked'
          ? 'doc-status-error'
          : status === 'conflict'
            ? 'doc-status-warn'
            : '';

  return (
    <main ref={shellRef} id="main-content" tabIndex={-1} className="doc-shell">
      <a className="skip-link" href="#main-content">{t('app.skip')}</a>
      <div ref={headerRef} className="doc-header no-print">
        <header className="doc-topbar">
        <div className="doc-topbar-left">
          <button type="button" onClick={onClose} className="doc-icon-btn" aria-label={t('doc.back')} title={t('doc.back')}>
            <ArrowLeft />
            <span className="hidden sm:inline">{t('doc.back')}</span>
          </button>
          <BrandMark size={26} />
          <div className="doc-title-wrap">
            {workspaceName || collectionName ? (
              <nav aria-label={t('doc.breadcrumb')} className="doc-breadcrumb">
                {workspaceName ? (
                  onNavigateToCollection ? (
                    <button type="button" onClick={() => onNavigateToCollection(workspaceId)}>
                      {workspaceName}
                    </button>
                  ) : (
                    <span>{workspaceName}</span>
                  )
                ) : null}
                {collectionName ? (
                  <>
                    <span aria-hidden="true">›</span>
                    {onNavigateToCollection ? (
                      <button
                        type="button"
                        onClick={() => onNavigateToCollection(workspaceId, collectionId)}
                      >
                        {collectionName}
                      </button>
                    ) : (
                      <span>{collectionName}</span>
                    )}
                  </>
                ) : null}
                <span aria-hidden="true">›</span>
                <span className="doc-breadcrumb-current">{titleValue || 'Documento sin título'}</span>
              </nav>
            ) : null}
            <input
              aria-label="Título del documento"
              value={titleDraft}
              readOnly={!canEditTitle}
              onChange={(e) => { if (canEditTitle) handleTitleDraftChange(e.target.value); }}
              onBlur={() => {
                if (!canEditTitle) return;
                if (titleTimer.current) window.clearTimeout(titleTimer.current);
                void saveTitle(titleDraft, true);
              }}
              onKeyDown={(e) => {
                if (!canEditTitle) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (titleTimer.current) window.clearTimeout(titleTimer.current);
                  void saveTitle(titleDraft, true);
                  e.currentTarget.blur();
                }
                if (e.key === 'Escape') {
                  if (titleTimer.current) window.clearTimeout(titleTimer.current);
                  setTitleDraft(titleValue);
                  setTitleStatus('');
                  e.currentTarget.blur();
                }
              }}
              className="doc-title-input"
              placeholder={t('doc.placeholder')}
              title={canEditTitle ? t('title.rename') : t('title.documentTitle')}
            />
          </div>
        </div>
        <div className="doc-topbar-right">
          {titleStatus ? <span role="status" className="doc-title-status hidden xl:inline">{titleStatus}</span> : null}
          {collaborators.length > 0 ? (
            <div
              role="group"
              aria-label={`Colaboradores conectados: ${collaborators.map((item) => item.name).join(', ')}`}
              className="doc-presence"
            >
              <span className="flex items-center -space-x-1.5">
                {collaborators.slice(0, 6).map((item) => (
                  <span key={item.id} title={item.name} className="inline-flex rounded-full ring-2 ring-[var(--app-surface)]">
                    <Avatar name={item.name} src={item.avatar} size={24} />
                  </span>
                ))}
              </span>
              <span className="doc-presence-label">
                {collaborators.length} conectado{collaborators.length === 1 ? '' : 's'}
              </span>
            </div>
          ) : null}
          <span className={`doc-status ${statusTone}`} role="status" aria-live="polite">
            <span className="doc-status-dot" aria-hidden="true" />
            {statusLabel}
          </span>
          <EditorWordCount editor={editor} />
          <NotificationBell
            onNavigate={(url) => {
              if (url && url !== window.location.pathname) window.location.assign(url);
            }}
          />
          <button
            type="button"
            className={`doc-icon-btn ${panelTab === 'history' ? 'is-active' : ''}`}
            onClick={() => setPanelTab((current) => (current === 'history' ? null : 'history'))}
            aria-label={t('doc.history')}
            title={t('doc.history')}
            aria-expanded={panelTab === 'history'}
          >
            <HistoryIcon />
            <span className="hidden lg:inline">Historial</span>
          </button>
          <button
            type="button"
            className="doc-icon-btn"
            onClick={() => setFocusMode((v) => !v)}
            aria-label={focusMode ? t('doc.exitFocus') : t('doc.focusMode')}
            title={focusMode ? t('doc.exitFocus') : t('doc.focusMode')}
          >
            <FocusIcon />
            <span className="hidden xl:inline">{focusMode ? 'Salir de enfoque' : 'Modo enfoque'}</span>
          </button>
          <button
            type="button"
            className="btn-secondary btn-xs"
            onClick={() => setPanelTab((current) => (current === 'share' ? null : 'share'))}
            aria-expanded={panelTab === 'share'}
            aria-label={t('doc.share')}
          >
            <ShareIcon size={14} />
            <span className="hidden sm:inline">{t('doc.share')}</span>
          </button>
          <button
            type="button"
            className="doc-icon-btn lg:hidden"
            onClick={() => setPanelTab((current) => (current ? null : 'edit'))}
            aria-label={t('doc.documentPanel')}
            title={t('doc.documentPanel')}
            aria-expanded={Boolean(panelTab)}
          >
            <MenuIcon />
          </button>
        </div>
        </header>
        <div className="doc-toolbar-bar">
          <EditorToolbar editor={editor} />
        </div>
      </div>
      {status === 'conflict' ? (
        <section className="no-print doc-banner border-amber-400/40 bg-amber-400/10 p-4">
          <h2 className="font-semibold text-amber-100">El documento fue restaurado</h2>
          <p className="mt-2 text-sm text-amber-100/80">
            Esta copia local pertenece a una versión anterior del documento y no se sincronizará automáticamente
            para no recuperar contenido eliminado. Puedes guardarla como copia nueva o descartar los cambios locales y recargar.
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
        <p className="no-print doc-banner border-amber-400/30 text-sm text-amber-200">
          Este documento está en solo lectura para tu rol o versión de esquema.
        </p>
      ) : null}
      <div className={`doc-body ${panelTab ? 'has-drawer' : ''} ${focusMode ? 'is-focus' : ''}`}>
        <div className="doc-canvas">
          <div className="document-print-area doc-print-area">
            <DocPaper editor={editor} className="doc-paper-main" zoom={docZoom}>
              <h1 className="doc-print-title">{titleValue || 'Documento sin título'}</h1>
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={`Portada de ${titleValue || 'documento'}`}
                  className="doc-cover mb-6 w-full object-cover"
                />
              ) : null}
              <EditorContent editor={editor} className="doc-paper-editor" />
              <SelectionBubbleMenu
                editor={editor}
                readOnly={readOnly}
                canComment={!readOnly && canComment}
                onComment={() => {
                  if (!editor) return;
                  const { from, to } = editor.state.selection;
                  if (from === to) return;
                  const quote = editor.state.doc.textBetween(from, to, ' ').trim().slice(0, 300);
                  if (!quote) return;
                  setPendingCommentAnchor({ from, to, quote, nonce: Date.now() });
                  setPanelTab('comments');
                }}
              />
            </DocPaper>
            {hasStructuredFields ? (
              <div className="doc-fields">
                <label className="no-print mb-5 block rounded-2xl border border-slate-800 p-4 text-sm text-slate-300">
                  Portada {isWikiLike ? 'de la ficha' : 'de la receta'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={readOnly}
                    onChange={(event) => void uploadCover(event.target.files?.[0])}
                    className="mt-3 block w-full text-sm"
                  />
                  {coverStatus ? <span className="mt-2 block text-xs text-slate-400">{coverStatus}</span> : null}
                </label>
                {isRecipe ? (
                  <div>
                    <div className="no-print mb-3 flex items-center justify-between gap-3">
                      <p className="text-sm text-slate-300">Modo lectura guiada / paso a paso</p>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setGuidedMode((v) => !v)}>
                        {guidedMode ? 'Salir de modo guiado' : 'Activar modo guiado'}
                      </button>
                    </div>
                    <div className={guidedMode ? 'guided-reading space-y-4 text-base leading-7' : ''}>
                      <RecipeFields ydoc={ydoc} readOnly={readOnly || guidedMode} />
                    </div>
                    {guidedMode ? <p className="no-print mt-2 text-xs text-slate-400">Modo guiado: lectura enfocada paso a paso. Desactívalo para editar.</p> : null}
                  </div>
                ) : null}
                {hasGenericFields ? (
                  <div className={isRecipe ? 'mt-6' : ''}>
                    <TemplateFields ydoc={ydoc} templateKey={templateKey} readOnly={readOnly} />
                  </div>
                ) : null}
                {isWikiLike ? (
                  <div className={hasGenericFields ? 'mt-6' : ''}>
                    <WikiFields
                      ydoc={ydoc}
                      readOnly={readOnly}
                      documentId={documentId}
                      collectionId={collectionId}
                      workspaceId={workspaceId}
                      relationsRevision={relationsRevision}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <DocumentDrawer
          activeTab={panelTab}
          onSelect={setPanelTab}
          hidden={focusMode}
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
          onSaveAsTemplate={saveAsTemplate}
          pendingCommentAnchor={pendingCommentAnchor}
          zoom={docZoom}
          onZoomChange={changeDocZoom}
        />
      </div>
    </main>
  );
}

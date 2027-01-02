import { Fragment, useCallback, useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import ThemePicker from '../theme/ThemePicker';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useToast } from '../../components/ToastProvider';
import { applyThemePrefs, loadThemePrefs, saveThemePrefs } from '../../lib/themes';
import { activityVerbLabel, roleLabel } from '../../lib/labels';
import { compressImageFile } from '../../lib/image';
import { resizeSelectedImage } from '../../lib/imageResize';
import { setSearchHighlights } from '../../lib/searchHighlight';
import ZoomControl from '../../components/ZoomControl';
import { useI18n } from '../../lib/i18n';
import { trackEvent } from '../../lib/analytics';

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
  anchor?: { from?: number; to?: number; quote?: string } | null;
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

type RelationEntry = {
  id?: string;
  type?: string;
  targetId?: string;
  sourceId?: string;
  title?: string;
  available?: boolean;
};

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

type ActivityItem = { id: string; verb: string; label?: string; actor?: { email?: string; name?: string } | null; created_at?: string; createdAt?: string; metadata?: Record<string, unknown> };

const SNAPSHOT_REASON_LABELS: Record<string, string> = {
  automatic: 'Automática',
  manual: 'Manual',
  pre_restore: 'Antes de restaurar',
};

function snapshotExcerpt(snapshot: Snapshot): string {
  const projection = snapshot.projection ?? {};
  const body = typeof projection.bodyText === 'string' ? projection.bodyText.trim() : '';
  if (body) return body.slice(0, 280);
  const fields = projection.fields;
  if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
    const values = Object.entries(fields as Record<string, unknown>)
      .map(([key, value]) => {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
          return `${key}: ${String(value)}`;
        }
        return '';
      })
      .filter(Boolean);
    if (values.length > 0) return values.join(' · ').slice(0, 280);
  }
  return 'Sin texto de vista previa.';
}

function formatHistoryDay(iso: string): string {
  return new Date(iso).toLocaleDateString('es', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export type DocumentToolsTab = 'comments' | 'history' | 'export' | 'edit' | 'view' | 'insert' | 'share' | 'relations' | 'activity' | 'help' | 'settings';

export default function DocumentTools({
  documentId,
  currentUserId,
  role,
  contentEpoch,
  commentsRevision,
  title,
  workspaceName,
  collectionName,
  workspaceId,
  editor,
  onRestore,
  onNewDocument,
  onOpenWorkspace,
  onSaveAsTemplate,
  layout = 'full',
  initialTab,
  activeTab,
  onTabChange,
  hideNav = false,
  onClosePanel,
  pendingCommentAnchor,
  zoom,
  onZoomChange,
}: {
  documentId: string;
  currentUserId: string;
  role: string;
  contentEpoch: number;
  commentsRevision: number;
  title?: string;
  workspaceName?: string;
  collectionName?: string;
  workspaceId?: string;
  editor?: Editor | null;
  onRestore: (epoch: number) => void;
  onNewDocument?: () => void;
  onOpenWorkspace?: () => void;
  onSaveAsTemplate?: () => void;
  layout?: 'full' | 'panel' | 'comments';
  initialTab?: DocumentToolsTab;
  activeTab?: DocumentToolsTab;
  onTabChange?: (tab: DocumentToolsTab) => void;
  hideNav?: boolean;
  onClosePanel?: () => void;
  pendingCommentAnchor?: { from: number; to: number; quote: string; nonce: number } | null;
  zoom?: number;
  onZoomChange?: (next: number) => void;
}) {
  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [newComment, setNewComment] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editDraft, setEditDraft] = useState<{ id: string; body: string } | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [comparison, setComparison] = useState<SnapshotComparison | null>(null);
  const [status, setStatus] = useState('');
  const [relations, setRelations] = useState<{ outgoing: RelationEntry[]; incoming: RelationEntry[] }>({ outgoing: [], incoming: [] });
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [members, setMembers] = useState<Array<{ id: string; name?: string; email?: string; role?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [exportFormat, setExportFormat] = useState<'md' | 'html' | 'txt' | 'json' | 'docx' | 'pdf' | 'csv'>('md');
  const [internalTab, setInternalTab] = useState<DocumentToolsTab>(() => initialTab ?? (layout === 'panel' ? 'edit' : 'comments'));
  const tab = activeTab ?? internalTab;
  const selectTab = (next: DocumentToolsTab) => {
    if (onTabChange) onTabChange(next);
    else setInternalTab(next);
    setMoreOpen(false);
  };
  const [moreOpen, setMoreOpen] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<Snapshot | null>(null);
  const [pendingDeleteComment, setPendingDeleteComment] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<Array<{ id: string; createdAt: string; expiresAt: string | null; lastViewedAt: string | null; hasPassword?: boolean; allowComments?: boolean }>>([]);
  const [shareUrl, setShareUrl] = useState('');
  const [shareExpiryDays, setShareExpiryDays] = useState(30);
  const [sharePassword, setSharePassword] = useState('');
  const [shareAllowComments, setShareAllowComments] = useState(true);
  const [commentAnchor, setCommentAnchor] = useState<{ from: number; to: number; quote: string } | null>(null);
  useEffect(() => {
    if (!pendingCommentAnchor) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza el anclaje pedido desde la burbuja de selección
    setCommentAnchor({
      from: pendingCommentAnchor.from,
      to: pendingCommentAnchor.to,
      quote: pendingCommentAnchor.quote,
    });
  }, [pendingCommentAnchor]);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findMessage, setFindMessage] = useState('');
  const [findIndex, setFindIndex] = useState(-1);
  const [toc, setToc] = useState<Array<{ level: number; text: string; pos: number }>>([]);
  const { showToast } = useToast();
  const { t } = useI18n();
  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';

  const setStatusMessage = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setStatus(text);
    if (!text.trim()) return;
    const isError = /no se pudo|error|no se encontr|no admitido|supera/i.test(text);
    showToast(text, isError ? 'error' : tone);
  }, [showToast]);

  const exportDocument = () => {
    const url = `/api/v1/documents/${documentId}/export/${encodeURIComponent(exportFormat)}/`;
    // Descarga directa sin abrir pestañas: usa cookies de sesión (mismo origen) y el
    // nombre/extensión que envía Content-Disposition desde el backend.
    const link = document.createElement('a');
    link.href = url;
    link.download = '';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setStatusMessage('Descarga iniciada.', 'success');
  };

  const copyDocumentLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatusMessage('Enlace copiado. Solo funciona para personas con acceso al documento.', 'success');
    } catch {
      setStatusMessage('No se pudo copiar el enlace.');
    }
  };

  const insertImageFile = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setStatusMessage('Formato de imagen no admitido. Usa JPG, PNG o WebP.');
        return;
      }
      if (file.size > 8 * 1024 * 1024) { setStatusMessage('La imagen supera los 8 MB.'); return; }
      try {
        setStatusMessage('Preparando imagen...');
        const compressed = await compressImageFile(file, { maxWidth: 1600, quality: 0.82 });
        if (compressed.size > 5 * 1024 * 1024) { setStatusMessage('La imagen supera los 5 MB después de comprimir.'); return; }
        setStatusMessage('Subiendo imagen...');
        const req = await apiRequest<{ assetId: string; uploadUrl: string }>(`/api/v1/documents/${documentId}/images/upload/`, {
          method: 'POST',
          body: JSON.stringify({ mime_type: compressed.type, size: compressed.size, alt_text: compressed.name }),
        });
        const upload = await fetch(req.uploadUrl, { method: 'PUT', headers: { 'Content-Type': compressed.type, 'Cache-Control': 'public, max-age=31536000, immutable' }, body: compressed });
        if (!upload.ok) throw new Error('No se pudo subir la imagen.');
        await apiRequest(`/api/v1/assets/${req.assetId}/confirm/`, { method: 'POST', body: '{}' });
        const read = await apiRequest<{ url: string; altText: string }>(`/api/v1/assets/${req.assetId}/url/`);
        editor?.chain().focus().setImage({ src: read.url, alt: read.altText || compressed.name }).run();
        setStatusMessage('Imagen insertada.');
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'No se pudo insertar la imagen.');
      }
    };
    input.click();
  };

  useEffect(() => {
    if (tab !== 'relations') return;
    let active = true;
    void (async () => {
      try {
        const data = await apiRequest<{ outgoing?: RelationEntry[]; incoming?: RelationEntry[]; relations?: RelationEntry[]; backlinks?: RelationEntry[] }>(`/api/v1/documents/${documentId}/relations/`);
        if (!active) return;
        const outgoing = (data.outgoing ?? data.relations ?? []) as RelationEntry[];
        const incoming = (data.incoming ?? data.backlinks ?? []) as RelationEntry[];
        setRelations({ outgoing, incoming });
      } catch {
        if (active) setRelations({ outgoing: [], incoming: [] });
      }
    })();
    return () => { active = false; };
  }, [tab, documentId]);

  useEffect(() => {
    if (tab !== 'activity' || !workspaceId) return;
    let active = true;
    void (async () => {
      try {
        const data = await apiRequest<{ results: ActivityItem[] }>(`/api/v1/workspaces/${workspaceId}/activity/`);
        if (active) setActivity(data.results ?? []);
      } catch {
        if (active) setActivity([]);
      }
    })();
    return () => { active = false; };
  }, [tab, workspaceId]);

  useEffect(() => {
    if (tab !== 'share' || !workspaceId) return;
    let active = true;
    void (async () => {
      try {
        const data = await apiRequest<{ results?: Array<{ id: string; name?: string; email?: string; role?: string }>; members?: Array<{ id: string; name?: string; email?: string; role?: string }> } | Array<{ id: string; name?: string; email?: string; role?: string }>>(`/api/v1/workspaces/${workspaceId}/members/`);
        if (!active) return;
        const list = Array.isArray(data) ? data : (data.results ?? data.members ?? []);
        setMembers(list);
      } catch {
        if (active) setMembers([]);
      }
    })();
    return () => { active = false; };
  }, [tab, workspaceId]);

  useEffect(() => {
    if (tab !== 'share' || (role !== 'owner' && role !== 'editor')) return;
    let active = true;
    void (async () => {
      try {
        const data = await apiRequest<{ results: Array<{ id: string; createdAt: string; expiresAt: string | null; lastViewedAt: string | null }> }>(
          `/api/v1/documents/${documentId}/share-links/`,
        );
        if (active) setShareLinks(data.results ?? []);
      } catch {
        if (active) setShareLinks([]);
      }
    })();
    return () => { active = false; };
  }, [tab, documentId, role]);

  const createShareLink = async () => {
    try {
      setStatusMessage('Creando enlace público…');
      const result = await apiRequest<{ id: string; token: string; url: string; createdAt: string; expiresAt: string | null; hasPassword: boolean; allowComments: boolean }>(
        `/api/v1/documents/${documentId}/share-links/`,
        {
          method: 'POST',
          body: JSON.stringify({
            expires_in_days: shareExpiryDays,
            ...(sharePassword.trim() ? { password: sharePassword } : {}),
            allow_comments: shareAllowComments,
          }),
        },
      );
      const absoluteUrl = `${window.location.origin}${result.url}`;
      setShareUrl(absoluteUrl);
      setSharePassword('');
      setShareLinks([{ id: result.id, createdAt: result.createdAt, expiresAt: result.expiresAt, lastViewedAt: null, hasPassword: result.hasPassword, allowComments: result.allowComments }]);
      trackEvent('share_created', { kind: 'document' });
      setStatusMessage(
        result.hasPassword
          ? 'Enlace público protegido creado. Comparte el enlace y la contraseña por separado.'
          : 'Enlace público creado. Cualquiera con el enlace puede leer el documento.',
        'success',
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo crear el enlace público.');
    }
  };

  const revokeShareLink = async (linkId: string) => {
    try {
      await apiRequest(`/api/v1/documents/${documentId}/share-links/${linkId}/`, { method: 'DELETE' });
      setShareLinks((current) => current.filter((link) => link.id !== linkId));
      setShareUrl('');
      setStatusMessage('Enlace público revocado.', 'success');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo revocar el enlace.');
    }
  };

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatusMessage('Enlace público copiado.', 'success');
    } catch {
      setStatusMessage('No se pudo copiar el enlace.');
    }
  };

  const duplicateDocument = async () => {
    try {
      const result = await apiRequest<{ id: string; title: string }>(
        `/api/v1/documents/${documentId}/duplicate/`,
        { method: 'POST', body: '{}' },
      );
      setStatusMessage(`Copia creada: ${result.title}. Búscala en tu espacio de trabajo.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo duplicar el documento.');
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
          setStatusMessage('');
        }
      } catch (error) {
        if (active) {
          setStatusMessage(error instanceof Error ? error.message : 'No se pudo cargar el historial.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchTools();
    return () => {
      active = false;
    };
  }, [documentId, commentsRevision, setStatusMessage]);

  const captureSelectionAnchor = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const quote = editor.state.doc.textBetween(from, to, ' ').replace(/\s+/g, ' ').trim();
    if (!quote) {
      setStatusMessage('Selecciona texto en el documento para anclar el comentario.');
      return;
    }
    setCommentAnchor({ from, to, quote: quote.slice(0, 300) });
  };

  const createThread = async () => {
    try {
      const thread = await apiRequest<CommentThread>(
        `/api/v1/documents/${documentId}/comments/`,
        { method: 'POST', body: JSON.stringify({ body: newComment, ...(commentAnchor ? { anchor: commentAnchor } : {}) }) },
      );
      setThreads((current) => [thread, ...current]);
      setNewComment('');
      setCommentAnchor(null);
      setStatusMessage('Comentario agregado.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo agregar el comentario.');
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
      setStatusMessage('Respuesta agregada.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo responder.');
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
      setStatusMessage('Comentario actualizado.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo editar el comentario.');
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
      setStatusMessage('Comentario eliminado.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo eliminar el comentario.');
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
      setStatusMessage(resolved ? 'Hilo resuelto.' : 'Hilo reabierto.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo actualizar el hilo.');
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
      setStatusMessage('Versión guardada.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo guardar la versión.');
    }
  };

  const compare = async (snapshotId: string) => {
    try {
      const result = await apiRequest<SnapshotComparison>(
        `/api/v1/documents/${documentId}/snapshots/${snapshotId}/compare/`,
      );
      setComparison(result);
      setStatusMessage('Comparación lista.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo comparar la versión.');
    }
  };

  const restore = async (snapshot: Snapshot) => {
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
      setStatusMessage('Versión restaurada; se está reconectando al documento.');
      onRestore(result.newEpoch);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'No se pudo restaurar la versión.');
    }
  };

  const findMatches = (query: string) => {
    if (!editor || !query.trim()) return [] as Array<{ from: number; to: number }>;
    const needle = query.toLowerCase();
    const matches: Array<{ from: number; to: number }> = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      const haystack = node.text.toLowerCase();
      let index = haystack.indexOf(needle);
      while (index >= 0) {
        matches.push({ from: pos + index, to: pos + index + query.length });
        index = haystack.indexOf(needle, index + query.length);
      }
    });
    return matches;
  };

  const findInDocument = (direction: 1 | -1 = 1) => {
    if (!editor || !findQuery.trim()) {
      setFindMessage('Escribe un texto para buscar.');
      return;
    }
    const matches = findMatches(findQuery);
    setSearchHighlights(editor, matches);
    if (matches.length === 0) {
      setFindMessage('No se encontró el texto.');
      setFindIndex(-1);
      return;
    }
    const base =
      findIndex >= 0 && findIndex < matches.length ? findIndex : direction === 1 ? -1 : 0;
    const nextIndex = (base + direction + matches.length) % matches.length;
    const match = matches[nextIndex]!;
    setFindIndex(nextIndex);
    editor.chain().focus().setTextSelection({ from: match.from, to: match.to }).scrollIntoView().run();
    setFindMessage(`Coincidencia ${nextIndex + 1} de ${matches.length}.`);
  };

  const replaceCurrentInDocument = () => {
    if (!editor || !findQuery.trim()) {
      setFindMessage('Escribe un texto para buscar.');
      return;
    }
    const matches = findMatches(findQuery);
    if (matches.length === 0) {
      setFindMessage('No se encontró el texto para reemplazar.');
      return;
    }
    const index = findIndex >= 0 && findIndex < matches.length ? findIndex : 0;
    const match = matches[index]!;
    const tr = editor.state.tr.insertText(replaceQuery, match.from, match.to);
    editor.view.dispatch(tr);
    editor.commands.focus();
    const remaining = findMatches(findQuery);
    setSearchHighlights(editor, remaining);
    setFindIndex(remaining.length ? Math.min(index, remaining.length - 1) : -1);
    setFindMessage(
      remaining.length
        ? `Reemplazo realizado. Quedan ${remaining.length} coincidencia(s).`
        : 'Reemplazo realizado. No quedan coincidencias.',
    );
  };

  const replaceAllInDocument = () => {
    if (!editor || !findQuery.trim()) {
      setFindMessage('Escribe un texto para buscar.');
      return;
    }
    const matches = findMatches(findQuery);
    if (matches.length === 0) {
      setFindMessage('No se encontró el texto para reemplazar.');
      return;
    }
    const tr = editor.state.tr;
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index]!;
      tr.insertText(replaceQuery, match.from, match.to);
    }
    editor.view.dispatch(tr);
    editor.commands.focus();
    const remaining = findMatches(findQuery);
    setSearchHighlights(editor, remaining);
    setFindIndex(-1);
    setFindMessage(`${matches.length} reemplazo(s) realizados.`);
    showToast(`${matches.length} reemplazo(s) realizados.`, 'success');
  };

  /* eslint-disable react-hooks/set-state-in-effect -- sincroniza resaltado/estado al cambiar la consulta de búsqueda */
  useEffect(() => {
    if (!editor) return;
    if (!findQuery.trim()) {
      setSearchHighlights(editor, []);
      setFindIndex(-1);
      setFindMessage('');
      return;
    }
    const matches = findMatches(findQuery);
    setSearchHighlights(editor, matches);
    setFindIndex(-1);
    setFindMessage(
      matches.length
        ? `${matches.length} coincidencia(s) encontrada(s).`
        : 'No se encontró el texto.',
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recalcular solo al cambiar la consulta o el editor
  }, [findQuery, editor]);
  /* eslint-enable react-hooks/set-state-in-effect */

  /* eslint-disable react-hooks/set-state-in-effect -- tabla de contenidos derivada de las transacciones del editor */
  useEffect(() => {
    if (!editor) {
      setToc([]);
      return;
    }
    const read = () => {
      const entries: Array<{ level: number; text: string; pos: number }> = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'heading') return;
        const level = Math.min(3, Math.max(1, Number(node.attrs.level) || 1));
        const text = node.textContent.trim();
        if (text) entries.push({ level, text, pos });
      });
      setToc((previous) =>
        previous.length === entries.length &&
        previous.every(
          (item, index) =>
            item.level === entries[index]!.level &&
            item.text === entries[index]!.text &&
            item.pos === entries[index]!.pos,
        )
          ? previous
          : entries,
      );
    };
    read();
    editor.on('transaction', read);
    return () => {
      editor.off('transaction', read);
    };
  }, [editor]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const showPanel = layout !== 'comments';
  const showComments = layout !== 'panel';

  return (
    <div className="doc-tools no-print space-y-4">
      {showPanel ? (<>
      {!hideNav ? (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Panel del documento</p>
          {onClosePanel ? (
            <button type="button" className="btn-ghost btn-xs" aria-label="Cerrar panel" onClick={onClosePanel}>
              Cerrar
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Panel del documento">
          {([
            ['export', 'Archivo'],
            ['edit', 'Editar'],
            ['view', 'Ver'],
            ['insert', 'Insertar'],
            ['share', 'Compartir'],
          ] as Array<[string, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => selectTab(id as DocumentToolsTab)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${tab === id ? 'border-[#6f8f77] bg-[#5f7f67]/15 text-[#d7e5da]' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${moreOpen || ['relations', 'activity', 'help', 'settings'].includes(tab) ? 'border-[#6f8f77] bg-[#5f7f67]/15 text-[#d7e5da]' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
            aria-expanded={moreOpen}
            aria-controls="document-tools-more"
            onClick={() => setMoreOpen((value) => !value)}
          >
            Más{['relations', 'activity', 'help', 'settings'].includes(tab) ? ` · ${({ relations: 'Relaciones', activity: 'Actividad', help: 'Ayuda', settings: 'Ajustes' } as Record<string, string>)[tab]}` : ''} {moreOpen ? '▾' : '▸'}
          </button>
          {moreOpen ? (
            <div id="document-tools-more" className="flex w-full flex-wrap gap-2 border-t border-slate-800 pt-2">
              {([
                ['relations', 'Relaciones'],
                ['activity', 'Actividad'],
                ['help', 'Ayuda'],
                ['settings', 'Ajustes'],
              ] as Array<[string, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => selectTab(id as DocumentToolsTab)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${tab === id ? 'border-[#6f8f77] bg-[#5f7f67]/15 text-[#d7e5da]' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      ) : null}

      <section className={tab === 'export' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.fileTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">{t('tools.fileLead')}</p>

        <div className="mt-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">{t('tools.exportTitle')}</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                aria-label={t('tools.exportFormat')}
                value={exportFormat}
                onChange={(event) => setExportFormat(event.target.value as 'md' | 'html' | 'txt' | 'json' | 'docx' | 'pdf' | 'csv')}
                className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="md">Markdown (.md)</option>
                <option value="html">HTML (.html)</option>
                <option value="txt">Texto plano (.txt)</option>
                <option value="json">JSON (.json)</option>
                <option value="docx">Word (.docx)</option>
                <option value="pdf">PDF (.pdf)</option>
                <option value="csv">Hoja de cálculo (.csv)</option>
              </select>
              <button type="button" onClick={exportDocument} className="btn-primary btn-sm">{t('tools.download')}</button>
              <button type="button" onClick={() => void copyDocumentLink()} className="btn-ghost btn-sm">{t('tools.copyLink')}</button>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {exportFormat === 'txt' ? 'Texto plano no conserva formato.' : ''}
              {exportFormat === 'md' ? 'Markdown conserva estructura básica.' : ''}
              {exportFormat === 'html' ? 'HTML exporta una versión simple del contenido.' : ''}
              {exportFormat === 'json' ? 'JSON incluye datos/metadatos para uso técnico.' : ''}
              {exportFormat === 'docx' ? 'DOCX con texto, campos y tablas.' : ''}
              {exportFormat === 'pdf' ? 'PDF listo para descargar con texto, campos y tablas.' : ''}
              {exportFormat === 'csv' ? 'CSV para tablas (presupuesto, tareas, inventario, etc.).' : ''}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Acciones del documento</h3>
            <p className="mt-2 text-sm text-slate-400">Acciones rápidas sobre este documento.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void duplicateDocument()} className="btn-secondary btn-sm">Duplicar</button>
              {onSaveAsTemplate ? <button type="button" onClick={onSaveAsTemplate} className="btn-secondary btn-sm">Guardar como plantilla</button> : null}
              <button type="button" onClick={onNewDocument ?? onOpenWorkspace} className="btn-ghost btn-sm">Nuevo / abrir</button>
              {onOpenWorkspace ? <button type="button" onClick={onOpenWorkspace} className="btn-ghost btn-sm">Volver al espacio</button> : null}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Propiedades</h3>
            <dl className="mt-2 space-y-1 text-sm text-slate-400">
              {title ? <div><dt className="inline text-slate-500">Título: </dt><dd className="inline">{title}</dd></div> : null}
              {workspaceName ? <div><dt className="inline text-slate-500">Espacio: </dt><dd className="inline">{workspaceName}</dd></div> : null}
              {collectionName ? <div><dt className="inline text-slate-500">Colección: </dt><dd className="inline">{collectionName}</dd></div> : null}
              <div><dt className="inline text-slate-500">Tu rol: </dt><dd className="inline">{roleLabel(role)}</dd></div>
              <div><dt className="inline text-slate-500">Versión de contenido: </dt><dd className="inline">{contentEpoch}</dd></div>
              <div><dt className="inline text-slate-500">ID: </dt><dd className="inline break-all">{documentId}</dd></div>
            </dl>
          </div>
        </div>

        <p className="mt-4 text-xs text-amber-200/90">
          Aviso: la exportación usa el contenido/texto disponible. Algunos campos estructurados o formato rico pueden no representarse completamente según el formato.
        </p>
      </section>

      <section className={tab === 'edit' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.editTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">{t('tools.editLead')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary btn-sm font-bold"
            aria-label="Negrita"
            aria-pressed={editor?.isActive('bold') ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            disabled={!editor}
          >
            Negrita
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm italic"
            aria-label="Cursiva"
            aria-pressed={editor?.isActive('italic') ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            disabled={!editor}
          >
            Cursiva
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().undo().run()} disabled={!editor?.can().undo()}>Deshacer</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().redo().run()} disabled={!editor?.can().redo()}>Rehacer</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => editor?.chain().focus().selectAll().run()}>Seleccionar todo</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}>Limpiar formato</button>
          <button type="button" className="btn-ghost btn-sm" onClick={async () => {
            try {
              const txt = await navigator.clipboard.readText();
              if (txt) editor?.chain().focus().insertContent(txt).run();
            } catch {
              showToast('No se pudo leer el portapapeles. Usa Ctrl+Shift+V.', 'error');
            }
          }}>Pegar sin formato</button>
        </div>
        <div className="mt-4 grid gap-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3 sm:grid-cols-2">
          <label className="text-xs text-slate-400">
            {t('tools.searchInDoc')}
            <input
              aria-label={t('tools.searchInDoc')}
              value={findQuery}
              onChange={(event) => setFindQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  findInDocument(event.shiftKey ? -1 : 1);
                }
              }}
              className="input-base mt-1 py-2 text-sm"
              placeholder={t('tools.searchPlaceholder')}
            />
          </label>
          <label className="text-xs text-slate-400">
            {t('tools.replaceWith')}
            <input
              aria-label={t('tools.replaceWith')}
              value={replaceQuery}
              onChange={(event) => setReplaceQuery(event.target.value)}
              className="input-base mt-1 py-2 text-sm"
              placeholder={t('tools.replacePlaceholder')}
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => findInDocument(-1)}>{t('tools.previous')}</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => findInDocument(1)}>{t('tools.next')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={replaceCurrentInDocument}>{t('tools.replace')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={replaceAllInDocument}>{t('tools.replaceAll')}</button>
          </div>
        </div>
        {findMessage ? <p role="status" className="mt-2 text-xs text-slate-300">{findMessage}</p> : null}
        <p className="mt-3 text-xs text-slate-400">Atajos: Ctrl+Z deshacer, Ctrl+Y rehacer, Ctrl+A seleccionar todo, Ctrl+F buscar, Ctrl+H reemplazar, Ctrl+Shift+V pegar sin formato.</p>
      </section>

      <section className={tab === 'view' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.viewTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">{t('tools.viewLead')}</p>
        <div className="mt-4">
          <h3 className="text-sm font-semibold">{t('tools.zoomTitle')}</h3>
          {zoom !== undefined && onZoomChange ? (
            <div className="mt-2">
              <ZoomControl zoom={zoom} onChange={onZoomChange} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-400">El zoom está disponible dentro de un documento.</p>
          )}
        </div>
        <div className="mt-5">
          <h3 className="text-sm font-semibold">{t('tools.tocTitle')}</h3>
          {toc.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400">{t('tools.tocEmpty')}</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {toc.map((item) => (
                <li key={`${item.pos}-${item.level}`}>
                  <button
                    type="button"
                    className="doc-toc-item w-full rounded px-2 py-1 text-left text-sm text-slate-300 hover:text-[var(--app-accent)]"
                    style={{ paddingLeft: `${(item.level - 1) * 12 + 8}px` }}
                    onClick={() => {
                      editor?.chain().focus().setTextSelection(item.pos + 1).scrollIntoView().run();
                    }}
                  >
                    {item.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-5">
          <h3 className="text-sm font-semibold">{t('tools.textSizeTitle')}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => { document.documentElement.style.fontSize = '15px'; }}>Texto pequeño</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { document.documentElement.style.fontSize = '16px'; }}>Texto medio</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { document.documentElement.style.fontSize = '18px'; }}>Texto grande</button>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-400">Para modo enfoque/lectura, usa el tema “Papel/Claro”.</p>
      </section>

      <section className={tab === 'insert' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.insertTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">{t('tools.insertLead')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => void insertImageFile()}>Subir imagen</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => resizeSelectedImage(editor ?? null, 0.8)}>Achicar imagen</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => resizeSelectedImage(editor ?? null, 1.25)}>Agrandar imagen</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().setHorizontalRule().run()}>Separador</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleBulletList().run()}>Lista</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>Lista numerada</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => editor?.chain().focus().toggleBlockquote().run()}>Cita</button>
        </div>
        <p className="mt-3 text-xs text-slate-400">Selecciona una imagen del documento para achicarla o agrandarla. La subida de archivos al almacenamiento estará disponible cuando el servidor tenga almacenamiento configurado.</p>
      </section>

      <section className={tab === 'share' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.shareTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">Comparte el acceso desde el espacio de trabajo. Los permisos se respetan por rol.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 sm:col-span-2">
            <h3 className="text-sm font-semibold">Enlace público de solo lectura</h3>
            <p className="mt-2 text-sm text-slate-400">
              Cualquier persona con el enlace puede ver este documento sin iniciar sesión. Puedes elegir vencimiento, protegerlo con contraseña y decidir si acepta comentarios públicos.
            </p>
            {role === 'owner' || role === 'editor' ? (
              <div className="mt-3 space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="block text-xs text-slate-400">
                    Vencimiento
                    <select
                      aria-label="Vencimiento del enlace público"
                      value={shareExpiryDays}
                      onChange={(event) => setShareExpiryDays(Number(event.target.value))}
                      className="input-base mt-1 py-1.5 text-sm"
                    >
                      <option value={7}>7 días</option>
                      <option value={30}>30 días</option>
                      <option value={90}>90 días</option>
                      <option value={0}>Sin vencimiento</option>
                    </select>
                  </label>
                  <label className="block text-xs text-slate-400">
                    Contraseña (opcional)
                    <input
                      aria-label="Contraseña del enlace público"
                      type="password"
                      value={sharePassword}
                      onChange={(event) => setSharePassword(event.target.value)}
                      autoComplete="new-password"
                      placeholder="Mín. 4 caracteres"
                      className="input-base mt-1 py-1.5 text-sm"
                    />
                  </label>
                  <label className="flex items-center gap-2 self-end text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={shareAllowComments}
                      onChange={(event) => setShareAllowComments(event.target.checked)}
                    />
                    Permitir comentarios públicos
                  </label>
                </div>
                {shareUrl ? (
                  <div className="flex flex-wrap gap-2">
                    <input
                      readOnly
                      aria-label="Enlace público"
                      value={shareUrl}
                      onFocus={(event) => event.currentTarget.select()}
                      className="input-base min-w-0 flex-1 py-2 text-sm"
                    />
                    <button type="button" className="btn-primary btn-sm" onClick={() => void copyShareUrl()}>Copiar enlace</button>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  {shareLinks.length === 0 ? (
                    <button type="button" className="btn-secondary btn-sm" onClick={() => void createShareLink()}>Crear enlace público</button>
                  ) : (
                    <>
                      <span className="text-xs text-slate-400">
                        Enlace activo desde {new Date(shareLinks[0]!.createdAt).toLocaleDateString()}
                        {shareLinks[0]!.expiresAt ? ` · vence ${new Date(shareLinks[0]!.expiresAt).toLocaleDateString()}` : ''}
                      </span>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => void createShareLink()}>Renovar enlace</button>
                      <button
                        type="button"
                        className="text-xs text-rose-300"
                        onClick={() => {
                          const link = shareLinks[0];
                          if (link) void revokeShareLink(link.id);
                        }}
                      >
                        Revocar
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-400">Solo propietarios y editores pueden crear enlaces públicos.</p>
            )}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Enlace y rol</h3>
            <p className="mt-2 text-sm text-slate-400">Tu rol actual: <span className="text-slate-200">{roleLabel(role)}</span></p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-secondary btn-sm" onClick={() => void copyDocumentLink()}>Copiar enlace (con acceso)</button>
              {onOpenWorkspace ? <button type="button" className="btn-ghost btn-sm" onClick={onOpenWorkspace}>Ir al espacio para invitar</button> : null}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Colaboradores del espacio</h3>
            <p className="mt-2 text-sm text-slate-400">Personas con acceso (según roles del espacio).</p>
            <ul className="mt-3 space-y-1 text-sm text-slate-300">
              {members.length ? members.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 px-2 py-1">
                  <span className="truncate">{m.name || m.email || m.id}</span>
                  <span className="text-xs text-slate-400">{roleLabel(m.role) || 'Miembro'}</span>
                </li>
              )) : <li className="text-slate-400">{workspaceId ? 'No se pudieron cargar o no hay miembros visibles.' : 'Abre el espacio para ver colaboradores.'}</li>}
            </ul>
          </div>
        </div>
      </section>

      <section className={tab === 'relations' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.relationsTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">Conexiones entre fichas/documentos. Se muestran solo relaciones permitidas.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Vista gráfica (simple)</h3>
            <svg viewBox="0 0 320 180" className="mt-3 w-full rounded-lg border border-slate-800 bg-slate-950">
              <circle cx="160" cy="90" r="26" fill="#5f7f67" />
              <text x="160" y="94" textAnchor="middle" fontSize="10" fill="#f3f7f4">Este doc</text>
              {relations.outgoing.slice(0, 5).map((r, i) => {
                const x = 40 + i * 60;
                const y = 30;
                const label = r.available ? (r.title || 'Ficha') : 'Sin acceso';
                return <g key={`o-${i}`}><line x1="160" y1="64" x2={x} y2={y + 10} stroke="#7f9f87" /><circle cx={x} cy={y} r="14" fill="#334155" /><text x={x} y={y + 3} textAnchor="middle" fontSize="8" fill="#e5e7eb">{String(label).slice(0, 8)}</text></g>;
              })}
              {relations.incoming.slice(0, 5).map((r, i) => {
                const x = 40 + i * 60;
                const y = 150;
                const label = r.available ? (r.title || 'Ficha') : 'Sin acceso';
                return <g key={`i-${i}`}><line x1="160" y1="116" x2={x} y2={y - 10} stroke="#7f9f87" /><circle cx={x} cy={y} r="14" fill="#334155" /><text x={x} y={y + 3} textAnchor="middle" fontSize="8" fill="#e5e7eb">{String(label).slice(0, 8)}</text></g>;
              })}
            </svg>
            <p className="mt-2 text-xs text-slate-400">Vista simplificada. La lista accesible tiene el detalle completo.</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold">Lista accesible</h3>
            <div className="mt-3 space-y-3 text-sm">
              <div>
                <p className="font-medium text-slate-200">Salientes</p>
                <ul className="mt-1 list-disc pl-5 text-slate-400">
                  {relations.outgoing.length ? relations.outgoing.map((r, i) => <li key={i}>{String(r.type || 'relación')}: {r.available ? String(r.title || 'Ficha') : 'No disponible / sin acceso'}</li>) : <li>No hay relaciones salientes.</li>}
                </ul>
              </div>
              <div>
                <p className="font-medium text-slate-200">Entrantes</p>
                <ul className="mt-1 list-disc pl-5 text-slate-400">
                  {relations.incoming.length ? relations.incoming.map((r, i) => <li key={i}>{String(r.type || 'referencia')}: {r.available ? String(r.title || 'Ficha') : 'No disponible / sin acceso'}</li>) : <li>No hay referencias entrantes.</li>}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={tab === 'activity' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.activityTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">Movimientos recientes del espacio (permisos aplicados).</p>
        <div className="mt-4 space-y-2">
          {activity.length ? activity.slice(0, 12).map((item) => (
            <div key={item.id} className="rounded-lg border border-slate-800 px-3 py-2 text-sm">
              <p className="text-slate-200">{activityVerbLabel(item.verb, item.label)}</p>
              <p className="text-xs text-slate-400">{item.actor?.name || item.actor?.email || 'Sistema'}{(item.createdAt || item.created_at) ? ` · ${new Date(item.createdAt || item.created_at || '').toLocaleString()}` : ''}</p>
            </div>
          )) : <p className="text-sm text-slate-400">{workspaceId ? 'No hay actividad reciente para mostrar.' : 'Abre el espacio para ver la actividad.'}</p>}
        </div>
        {onOpenWorkspace ? <button type="button" className="btn-ghost btn-sm mt-4" onClick={onOpenWorkspace}>Ver en el espacio</button> : null}
      </section>

      <section className={tab === 'help' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.helpTitle')}</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-300">
          <li><strong>Ctrl+K</strong>: abrir la paleta de comandos y atajos.</li>
          <li><strong>Ctrl+Z / Ctrl+Y</strong>: deshacer / rehacer.</li>
          <li><strong>Ctrl+A</strong>: seleccionar todo.</li>
          <li><strong>Ctrl+F</strong>: buscar en el documento.</li>
          <li><strong>Ctrl+H</strong>: reemplazar texto en el documento.</li>
          <li><strong>Ctrl+/</strong>: mostrar esta ayuda de atajos.</li>
          <li><strong>Archivo</strong>: exportar (incluye PDF), duplicar.</li>
          <li><strong>Compartir</strong>: invita desde el espacio y copia el enlace.</li>
        </ul>
      </section>

            <section className={tab === 'settings' ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.settingsTitle')}</h2>
        <p className="mt-1 text-sm text-slate-400">Personaliza el aspecto. Los cambios se guardan en este navegador.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ThemePicker />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => {
            const prefs = loadThemePrefs();
            const next = { ...prefs, theme: 'alto-contraste' as const };
            saveThemePrefs(next); applyThemePrefs(next);
          }}>Alto contraste</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => {
            const prefs = loadThemePrefs();
            const next = { ...prefs, theme: prefs.theme === 'alto-contraste' ? ('grafito' as const) : prefs.theme };
            saveThemePrefs(next); applyThemePrefs(next);
          }}>Contraste normal</button>
        </div>
        <p className="mt-3 text-xs text-slate-400">Tip: también puedes cambiar el color personalizado desde el selector de tema.</p>
      </section>

      </>) : null}

      {showComments ? (
      <>
      <section className={(tab === 'comments' || layout === 'comments') ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <h2 className="text-lg font-semibold">{t('tools.commentsTitle')}</h2>
        {canComment ? (
          <div className="mt-4 space-y-2">
            {commentAnchor ? (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-[var(--app-accent)]/50 bg-[color-mix(in_srgb,var(--app-accent)_10%,transparent)] px-3 py-2 text-xs text-slate-200">
                <span className="min-w-0">Comentario anclado a: «{commentAnchor.quote}»</span>
                <button type="button" className="shrink-0 text-slate-400" onClick={() => setCommentAnchor(null)}>Quitar anclaje</button>
              </div>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                aria-label="Nuevo comentario"
                value={newComment}
                onChange={(event) => setNewComment(event.target.value)}
                placeholder="Escribe un comentario. Menciona con @correo para notificar."
                className="min-h-20 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              />
              <div className="flex h-fit flex-col gap-2">
                <button
                  type="button"
                  disabled={!newComment.trim()}
                  onClick={() => void createThread()}
                  className="btn-primary btn-sm disabled:opacity-45"
                >
                  Comentar
                </button>
                {editor ? (
                  <button type="button" onClick={captureSelectionAnchor} className="btn-secondary btn-sm">
                    Anclar a selección
                  </button>
                ) : null}
              </div>
            </div>
            <p className="text-xs text-slate-500">Menciona a alguien con @correo para enviarle una notificación.</p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Tu rol permite leer, pero no comentar.</p>
        )}
        <div className="mt-5 space-y-4">
          {threads
            .map((thread) => ({
              ...thread,
              comments: thread.comments.filter((comment) => !comment.deleted),
            }))
            .filter((thread) => thread.comments.length > 0)
            .map((thread) => (
            <article key={thread.id} className="rounded-xl border border-slate-800 p-4">
              {thread.anchor?.quote ? (
                <button
                  type="button"
                  className="mb-2 block w-full border-l-2 border-[var(--app-accent)] pl-2 text-left text-xs italic text-slate-400 hover:text-slate-200"
                  onClick={() => {
                    if (editor && typeof thread.anchor?.from === 'number' && typeof thread.anchor?.to === 'number') {
                      try {
                        const max = editor.state.doc.content.size;
                        const from = Math.min(Math.max(0, thread.anchor.from), max);
                        const to = Math.min(Math.max(from, thread.anchor.to), max);
                        editor.chain().focus().setTextSelection({ from, to }).run();
                      } catch {
                        setStatusMessage('La selección original ya no está disponible en el documento.');
                      }
                    }
                  }}
                >
                  «{thread.anchor.quote}»
                </button>
              ) : null}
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
                      <p className="mt-1 whitespace-pre-wrap text-sm">{comment.body}</p>
                    )}
                    {(comment.author.id === currentUserId ||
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
                          onClick={() => setPendingDeleteComment(comment.id)}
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
          {!loading && threads.every((thread) => thread.comments.every((comment) => comment.deleted)) ? (
            <p className="text-sm text-slate-400">Todavía no hay comentarios.</p>
          ) : null}
        </div>
      </section>

      <section className={(tab === 'history' || layout === 'comments') ? 'rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5' : 'hidden'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t('tools.historyTitle')}</h2>
            <p className="mt-1 text-xs text-[var(--app-muted)]">Versiones guardadas automáticamente y manualmente.</p>
          </div>
          {role === 'owner' || role === 'editor' ? (
            <button
              type="button"
              onClick={() => void createSnapshot()}
              className="btn-secondary btn-sm"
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
            placeholder="Descripción opcional para la próxima versión"
            className="input-base mt-3 py-2 text-sm"
          />
        ) : null}
        {snapshots.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">No hay versiones guardadas todavía. Las versiones automáticas aparecen mientras se edita y sincroniza el documento.</p>
        ) : (
          <ol className="doc-history-list mt-4">
            {[...snapshots]
              .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
              .map((snapshot, index, list) => {
                const day = formatHistoryDay(snapshot.created_at);
                const previousDay = index > 0 ? formatHistoryDay(list[index - 1]!.created_at) : null;
                const createdAt = new Date(snapshot.created_at);
                return (
                  <Fragment key={snapshot.id}>
                    {day !== previousDay ? <li className="doc-history-day">{day}</li> : null}
                    <li className="doc-history-item">
                      <span className="doc-history-dot" aria-hidden="true" />
                      <div className="doc-history-card">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold">
                            {createdAt.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}
                          </p>
                          <span className="doc-history-tag">
                            {SNAPSHOT_REASON_LABELS[snapshot.reason] ?? snapshot.reason}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-medium">
                          {snapshot.label || `Revisión ${snapshot.revision}`}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                          {snapshot.author ?? 'Sistema'} · rev. {snapshot.revision}
                        </p>
                        <p className="doc-history-preview mt-2 line-clamp-3">{snapshotExcerpt(snapshot)}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void compare(snapshot.id)}
                            className="btn-ghost btn-xs"
                          >
                            Comparar
                          </button>
                          {role === 'owner' ? (
                            <button
                              type="button"
                              onClick={() => setPendingRestore(snapshot)}
                              className="btn-secondary btn-xs text-amber-200"
                            >
                              Restaurar
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  </Fragment>
                );
              })}
          </ol>
        )}
        {comparison ? (
          <div className="mt-5 rounded-xl border border-[#6f8f77]/40 bg-[#5f7f67]/8 p-3">
            <h3 className="text-sm font-semibold">
              {comparison.from.label} → {comparison.to.label}
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[comparison.from, comparison.to].map((version) => (
                <div key={version.label}>
                  <p className="mb-1 text-xs font-medium text-[var(--app-muted)]">{version.label}</p>
                  <pre className="max-h-60 overflow-auto whitespace-pre-wrap text-xs text-slate-300">
                    {JSON.stringify(version.projection, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>
      </>
      ) : null}
      {status ? <p role="status" className="text-sm text-slate-300">{status}</p> : null}
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="¿Restaurar esta versión?"
        message={pendingRestore ? `Se restaurará «${pendingRestore.label || `Revisión ${pendingRestore.revision}`}». Esta acción reemplaza el contenido actual del documento.` : ''}
        confirmLabel="Restaurar versión"
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          const snapshot = pendingRestore;
          setPendingRestore(null);
          if (snapshot) void restore(snapshot);
        }}
      />
      <ConfirmDialog
        open={Boolean(pendingDeleteComment)}
        destructive
        title="¿Eliminar este comentario?"
        message="El comentario se eliminará del hilo. Esta acción no se puede deshacer."
        confirmLabel="Eliminar comentario"
        onCancel={() => setPendingDeleteComment(null)}
        onConfirm={() => {
          const commentId = pendingDeleteComment;
          setPendingDeleteComment(null);
          if (commentId) void deleteComment(commentId);
        }}
      />
    </div>
  );
}

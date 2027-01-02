import { useCallback, useEffect, useRef, useState } from 'react';
import CloudEditor from '../collaboration/CloudEditor';
import CollectionDesigner from '../designer/CollectionDesigner';
import type { CollectionDesign, TemplateSpec } from '../designer/designerModel';
import { apiRequest } from '../../lib/api';
import { sanitizeHighlightHtml } from '../../lib/sanitizeHighlight';
import { readDocumentMeta, rememberDocumentMeta, type CachedDocumentMeta } from '../../lib/offlineCache';
import { getPendingGuestDocuments } from '../../lib/importGuestDocuments';
import { TEMPLATE_CARDS, recordRecentTemplate } from '../../lib/templateCatalog';
import { invitationStatusLabel, roleLabel } from '../../lib/labels';
import { importFileToCloud, importParsedToCloud, takePendingParsedImport } from '../../lib/fileImport';
import { useI18n } from '../../lib/i18n';
import { trackEvent } from '../../lib/analytics';
import NotificationBell from '../../components/NotificationBell';
import { goBackOr, navigateTo } from '../../lib/navigation';
import {
  loadFavoriteDocumentIds,
  loadRecentDocumentIds,
  loadSavedSearches,
  markRecentDocument,
  removeSavedSearch,
  saveSearch,
  toggleFavoriteDocument,
  type SavedSearch,
} from '../../lib/workspacePrefs';
import Avatar from '../../components/Avatar';
import AppShell from '../../components/AppShell';
import TemplateGallery from '../../components/TemplateGallery';
import CommandPalette, { type CommandAction } from '../../components/CommandPalette';
import ConfirmDialog from '../../components/ConfirmDialog';
import ShortcutsDialog from '../../components/ShortcutsDialog';
import OnboardingTip from '../../components/OnboardingTip';
import { useToast } from '../../components/ToastProvider';
import AdminPanel from '../admin/AdminPanel';

interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
  is_staff?: boolean;
}

interface Workspace {
  id: string;
  name: string;
  role: string;
}

interface Collection {
  id: string;
  name: string;
  template_key: string;
}

interface DocumentRecord {
  id: string;
  workspace: string;
  collection: string;
  item_type: string;
  title: string;
}

interface Invitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expires_at: string;
}

interface ActiveDocument {
  id: string;
  title: string;
  templateKey: string;
  workspaceId: string;
  collectionId: string;
  initialState?: Uint8Array;
}

interface DesignerState {
  collection: CollectionDesign;
  template: TemplateSpec;
}

interface SearchResult {
  id: string;
  title: string;
  plainTitle: string;
  collection: string;
  collectionId: string | null;
  itemType: string;
  snippet: string;
  updatedAt: string;
}

interface SearchResponse {
  query: string;
  results: SearchResult[];
  total?: number;
  page?: number;
  perPage?: number;
}

interface TrashItem {
  id: string;
  title: string;
  deletedAt: string;
  deletedBy: string | null;
  purgeAfter: string;
  canRestore: boolean;
  canPurge: boolean;
}

interface ActivityItem {
  id: string;
  verb: string;
  label: string;
  actor: { id: string; name: string } | null;
  targetType: string;
  target: { id?: string; title?: string; name?: string; unavailable?: boolean } | null;
  createdAt: string;
}

function resizeAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const source = typeof reader.result === 'string' ? reader.result : '';
      if (!source) {
        reject(new Error('No se pudo leer la imagen.'));
        return;
      }
      const image = new window.Image();
      image.onerror = () => reject(new Error('La imagen no es válida.'));
      image.onload = () => {
        try {
          const size = 256;
          const sourceSide = Math.min(image.naturalWidth, image.naturalHeight);
          const sourceX = Math.max(0, Math.round((image.naturalWidth - sourceSide) / 2));
          const sourceY = Math.max(0, Math.round((image.naturalHeight - sourceSide) / 2));
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext('2d');
          if (!context) {
            resolve(source);
            return;
          }
          context.drawImage(image, sourceX, sourceY, sourceSide, sourceSide, 0, 0, size, size);
          const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          resolve(canvas.toDataURL(outputType, 0.86));
        } catch {
          resolve(source);
        }
      };
      image.src = source;
    };
    reader.readAsDataURL(file);
  });
}


async function postWithFieldErrors(path: string, body: Record<string, unknown>): Promise<void> {
  const csrfRes = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!csrfRes.ok) throw new Error('No se pudo validar la solicitud.');
  const csrf = ((await csrfRes.json()) as { csrf_token: string }).csrf_token;
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrf,
    },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    error?: { message?: string; fields?: Record<string, string[] | string> };
  };
  if (!response.ok) {
    const fields = payload.error?.fields ?? {};
    const firstField = Object.values(fields)[0];
    const detail = Array.isArray(firstField) ? firstField[0] : firstField;
    throw new Error(detail ?? payload.error?.message ?? payload.message ?? `Error ${response.status}.`);
  }
}

const TEMPLATE_CARD_LOOKUP: Record<string, (typeof TEMPLATE_CARDS)[number]> = Object.fromEntries(
  TEMPLATE_CARDS.map((card) => [card.key, card]),
);

export default function WorkspaceDashboard({
  user,
  onLogout,
  onImportLocalDocs,
  path = '/app',
  onNavigate,
  onUserUpdated,
}: {
  user: AuthUser;
  onLogout: () => void;
  onImportLocalDocs?: () => void;
  path?: string;
  onNavigate?: (to: string, options?: { replace?: boolean }) => void;
  onUserUpdated?: (user: AuthUser) => void;
}) {
  const navigate = useCallback((to: string, options: { replace?: boolean } = {}) => {
    if (onNavigate) {
      onNavigate(to, options);
      return;
    }
    if (options.replace) navigateTo(to, { replace: true });
    else if (to !== window.location.pathname) navigateTo(to);
  }, [onNavigate]);
  const docRouteId = path.match(/^\/app\/doc\/([^/]+)\/?$/)?.[1] ?? null;
  const designerRouteId = path.match(/^\/app\/colecciones\/([^/]+)\/diseno\/?$/)?.[1] ?? null;
  const collectionsRoute = path === '/app/colecciones' || path === '/app/collections';
  const profileRoute = path === '/app/perfil' || path === '/app/profile';
  const documentsRoute = path === '/app/documentos' || path === '/app/documentos/';
  const spacesRoute = path === '/app/espacios' || path === '/app/espacios/';
  const activityRoute = path === '/app/actividad' || path === '/app/actividad/';
  const adminRoute = path === '/app/admin';
  const showHome = !documentsRoute && !spacesRoute && !activityRoute && !profileRoute && !collectionsRoute;

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionId, setCollectionId] = useState('');
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [newWorkspace, setNewWorkspace] = useState('');
  const [newDocument, setNewDocument] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('commenter');
  const [inviteLinkRole, setInviteLinkRole] = useState('editor');
  const [inviteLinks, setInviteLinks] = useState<Array<{ id: string; role: string; createdAt: string; expiresAt: string | null; acceptedCount: number }>>([]);
  const [inviteLinkUrl, setInviteLinkUrl] = useState('');
  const [spaceMembers, setSpaceMembers] = useState<Array<{ user: { id: string; email: string; name?: string }; role: string }>>([]);
  const [importingFile, setImportingFile] = useState(false);
  const [activeDocument, setActiveDocument] = useState<ActiveDocument | null>(null);
  const [designer, setDesigner] = useState<DesignerState | null>(null);
  const [collectionNames, setCollectionNames] = useState<Record<string, string>>({});
  const [newCollectionName, setNewCollectionName] = useState('');

  // Búsqueda avanzada (Etapa 12)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAuthor, setSearchAuthor] = useState('');
  const [searchDateFrom, setSearchDateFrom] = useState('');
  const [searchOrder, setSearchOrder] = useState<'relevance' | 'date' | 'name' | 'visits'>('relevance');
  const [searchCollection, setSearchCollection] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Etapa 14: papelera y actividad
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);
  const [loadingTrash, setLoadingTrash] = useState(false);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [profileName, setProfileName] = useState(user.name || '');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(user.avatar_url || '');
  const [profileStatus, setProfileStatus] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailStatus, setEmailStatus] = useState('');
  const [recentDocIds, setRecentDocIds] = useState<string[]>(() => loadRecentDocumentIds());
  const [favoriteDocIds, setFavoriteDocIds] = useState<string[]>(() => loadFavoriteDocumentIds());
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>(() => loadSavedSearches());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [docOrdering, setDocOrdering] = useState('-updated_at');
  const [docNextPage, setDocNextPage] = useState<string | null>(null);
  const [loadingMoreDocs, setLoadingMoreDocs] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [bulkMoveCollection, setBulkMoveCollection] = useState('');
  const [bulkWorking, setBulkWorking] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { showToast } = useToast();
  const { t } = useI18n();
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [collectionShareLinks, setCollectionShareLinks] = useState<Record<string, { id: string; url: string }>>({});
  const pendingParsedRef = useRef(false);

  const notify = useCallback((text: string) => {
    if (!text.trim()) return;
    const isError = /no se pudo|error|vac[ií]o|supera|formato no admitido|no se encontr/i.test(text);
    showToast(text, isError ? 'error' : 'success');
  }, [showToast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key === '/' || event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshWorkspaces = async () => {
    try {
      const result = await apiRequest<{ results: Workspace[] }>('/api/v1/workspaces/');
      setWorkspaces(result.results);
      const firstWorkspace = result.results[0];
      if (!workspaceId && firstWorkspace) setWorkspaceId(firstWorkspace.id);
      notify('');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudieron cargar los espacios.');
    }
  };

  useEffect(() => {
    let active = true;
    const loadWorkspaces = async () => {
      try {
        const result = await apiRequest<{ results: Workspace[] }>('/api/v1/workspaces/');
        if (!active) return;
        setWorkspaces(result.results);
        const firstWorkspace = result.results[0];
        if (firstWorkspace) setWorkspaceId(firstWorkspace.id);
      } catch (error) {
        if (active) {
          notify(
            error instanceof Error ? error.message : 'No se pudieron cargar los espacios.',
          );
        }
      }
    };
    void loadWorkspaces();
    return () => {
      active = false;
    };
  }, [notify]);

  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    const loadWorkspace = async () => {
      try {
        const [loadedCollections, loadedDocuments] = await Promise.all([
          apiRequest<Collection[]>(`/api/v1/workspaces/${workspaceId}/collections/`),
          apiRequest<{ results: DocumentRecord[]; next?: string | null }>(
            `/api/v1/documents/?workspace=${encodeURIComponent(workspaceId)}&ordering=${encodeURIComponent(docOrdering)}`,
          ),
        ]);
        const selectedWorkspace = workspaces.find((item) => item.id === workspaceId);
        const loadedInvitations =
          selectedWorkspace?.role === 'owner'
            ? await apiRequest<Invitation[]>(
                `/api/v1/workspaces/${workspaceId}/invitations/`,
              )
            : [];
        if (!active) return;
        setCollections(loadedCollections);
        setCollectionId((current) =>
          loadedCollections.some((item) => item.id === current)
            ? current
            : loadedCollections[0]?.id ?? '',
        );
        setDocuments(loadedDocuments.results);
        setDocNextPage(loadedDocuments.next ?? null);
        setInvitations(loadedInvitations);
      } catch (error) {
        if (active) {
          notify(error instanceof Error ? error.message : 'No se pudo cargar el espacio.');
        }
      }
    };
    void loadWorkspace();
    return () => {
      active = false;
    };
  }, [workspaceId, workspaces, notify, docOrdering]);

  const workspace = workspaces.find((item) => item.id === workspaceId);

  useEffect(() => {
    if (!spacesRoute || !workspaceId || workspace?.role !== 'owner') return;
    let active = true;
    void (async () => {
      try {
        const [linksResponse, membersResponse] = await Promise.all([
          apiRequest<{ results: Array<{ id: string; role: string; createdAt: string; expiresAt: string | null; acceptedCount: number }> }>(
            `/api/v1/workspaces/${workspaceId}/invite-links/`,
          ),
          apiRequest<{ results: Array<{ user: { id: string; email: string; name?: string }; role: string }> }>(
            `/api/v1/workspaces/${workspaceId}/members/`,
          ),
        ]);
        if (!active) return;
        setInviteLinks(linksResponse.results ?? []);
        setSpaceMembers(membersResponse.results ?? []);
      } catch {
        if (active) {
          setInviteLinks([]);
          setSpaceMembers([]);
        }
      }
    })();
    return () => { active = false; };
  }, [spacesRoute, workspaceId, workspace?.role]);

  useEffect(() => {
    if (pendingParsedRef.current || !workspaceId || !collectionId) return;
    const timer = window.setTimeout(() => {
      if (pendingParsedRef.current) return;
      const pending = takePendingParsedImport();
      if (!pending) return;
      pendingParsedRef.current = true;
      setImportingFile(true);
      void (async () => {
        try {
          const imported = await importParsedToCloud(pending, { workspaceId, collectionId });
          const record: DocumentRecord = {
            id: imported.id,
            workspace: workspaceId,
            collection: collectionId,
            item_type: 'free',
            title: imported.title,
          };
          setDocuments((current) => [record, ...current]);
          markRecentDocument(record.id);
          setRecentDocIds(loadRecentDocumentIds());
          setActiveDocument({
            id: record.id,
            title: record.title,
            templateKey: record.item_type,
            workspaceId: record.workspace,
            collectionId: record.collection,
          });
          navigate(`/app/doc/${record.id}`);
          showToast('Archivo importado.', 'success');
        } catch (error) {
          notify(error instanceof Error ? error.message : 'No se pudo importar el archivo.');
        } finally {
          setImportingFile(false);
        }
      })();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo una vez cuando hay espacio y colección listos
  }, [workspaceId, collectionId]);

  const openDocument = (document: { id: string; title: string; item_type: string; workspace: string; collection: string }) => {
    markRecentDocument(document.id);
    setRecentDocIds(loadRecentDocumentIds());
    setActiveDocument({
      id: document.id,
      title: document.title,
      templateKey: document.item_type,
      workspaceId: document.workspace,
      collectionId: document.collection,
    });
    navigate(`/app/doc/${document.id}`);
  };

  const toggleFavorite = (id: string) => {
    const next = toggleFavoriteDocument(id);
    setFavoriteDocIds(next);
    showToast(next.includes(id) ? 'Documento agregado a favoritos.' : 'Documento quitado de favoritos.', 'success');
  };

  const createTemplateDocument = async (templateKey: string) => {
    if (!workspaceId || !collectionId) {
      notify('Selecciona un espacio y una colección.');
      return;
    }
    try {
      const card = TEMPLATE_CARD_LOOKUP[templateKey];
      const res = await apiRequest<{ id: string; title: string }>('/api/v1/documents/', {
        method: 'POST',
        body: JSON.stringify({
          workspace: workspaceId,
          collection: collectionId,
          title: card?.sampleTitle ?? 'Documento sin título',
          item_type: templateKey,
        }),
      });
      const created: DocumentRecord = {
        id: res.id,
        workspace: workspaceId,
        collection: collectionId,
        item_type: templateKey,
        title: res.title || card?.sampleTitle || 'Documento sin título',
      };
      setDocuments((current) => [created, ...current]);
      recordRecentTemplate(templateKey);
      trackEvent('document_created', { template: templateKey });
      notify('Documento creado.');
      openDocument(created);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo crear el documento.');
    }
  };

  const createWorkspace = async () => {
    try {
      const result = await apiRequest<Workspace>('/api/v1/workspaces/', {
        method: 'POST',
        body: JSON.stringify({ name: newWorkspace }),
      });
      setNewWorkspace('');
      await refreshWorkspaces();
      setWorkspaceId(result.id);
      notify('Espacio creado.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo crear el espacio.');
    }
  };

  const createDocument = async () => {
    if (!workspaceId || !collectionId) return;
    try {
      const document = await apiRequest<DocumentRecord>('/api/v1/documents/', {
        method: 'POST',
        body: JSON.stringify({
          workspace: workspaceId,
          collection: collectionId,
          title: newDocument,
          item_type: collections.find((item) => item.id === collectionId)?.template_key ?? 'free',
        }),
      });
      setDocuments((current) => [document, ...current]);
      setNewDocument('');
      trackEvent('document_created', { source: 'blank' });
      notify('Documento creado.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo crear el documento.');
    }
  };

  const sendInvitation = async () => {
    if (!workspaceId) return;
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/invitations/`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      setInviteEmail('');
      const updated = await apiRequest<Invitation[]>(
        `/api/v1/workspaces/${workspaceId}/invitations/`,
      );
      setInvitations(updated);
      notify('Invitación enviada por correo.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo enviar la invitación.');
    }
  };

  const revokeInvitation = async (invitationId: string) => {
    try {
      await apiRequest(
        `/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/`,
        { method: 'DELETE' },
      );
      setInvitations((current) =>
        current.map((invitation) =>
          invitation.id === invitationId ? { ...invitation, status: 'revoked' } : invitation,
        ),
      );
      notify('Invitación revocada.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo revocar la invitación.');
    }
  };

  const openDesigner = (targetCollectionId = collectionId) => {
    if (!targetCollectionId) return;
    navigate(`/app/colecciones/${targetCollectionId}/diseno`);
  };

  const renameCollection = async (collection: Collection) => {
    const nextName = (collectionNames[collection.id] ?? collection.name).trim();
    if (!nextName) {
      notify('El nombre de la colección no puede estar vacío.');
      return;
    }
    try {
      const updated = await apiRequest<Collection>(`/api/v1/collections/${collection.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({ name: nextName }),
      });
      setCollections((current) =>
        current.map((item) =>
          item.id === collection.id
            ? { ...item, ...updated, name: updated.name ?? nextName }
            : item,
        ),
      );
      setCollectionNames((current) => ({ ...current, [collection.id]: updated.name ?? nextName }));
      notify('Colección renombrada.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo renombrar la colección.');
    }
  };

  const createCollection = async () => {
    if (!workspaceId) return;
    const name = newCollectionName.trim();
    if (!name) {
      notify('Escribe un nombre para la nueva colección.');
      return;
    }
    try {
      const created = await apiRequest<Collection>(
        `/api/v1/workspaces/${workspaceId}/collections/`,
        {
          method: 'POST',
          body: JSON.stringify({ name }),
        },
      );
      setCollections((current) => [...current, created]);
      setCollectionNames((current) => ({ ...current, [created.id]: created.name }));
      setNewCollectionName('');
      setCollectionId(created.id);
      notify('Colección creada.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo crear la colección.');
    }
  };

  const loadTrash = async (wsId = workspaceId) => {
    if (!wsId) { setTrashItems([]); return; }
    setLoadingTrash(true);
    try {
      const res = await apiRequest<{ results: TrashItem[] }>(`/api/v1/workspaces/${wsId}/trash/`);
      setTrashItems(res.results);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo cargar la papelera.');
    } finally {
      setLoadingTrash(false);
    }
  };

  const loadActivity = async (wsId = workspaceId) => {
    if (!wsId) { setActivityItems([]); return; }
    setLoadingActivity(true);
    try {
      const res = await apiRequest<{ results: ActivityItem[] }>(`/api/v1/workspaces/${wsId}/activity/`);
      setActivityItems(res.results);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo cargar la actividad.');
    } finally {
      setLoadingActivity(false);
    }
  };

  useEffect(() => {
    const wsId = workspaceId;
    if (!wsId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial al cambiar workspace
    void loadTrash(wsId);
    void loadActivity(wsId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const restoreTrashItem = async (documentId: string) => {
    try {
      await apiRequest(`/api/v1/documents/${documentId}/restore/`, { method: 'POST', body: '{}' });
      notify('Documento restaurado.');
      await Promise.all([loadTrash(), loadActivity(), refreshWorkspaces()]);
      // refresh docs list
      if (workspaceId) {
        const loadedDocuments = await apiRequest<{ results: DocumentRecord[]; next?: string | null }>(
          `/api/v1/documents/?workspace=${encodeURIComponent(workspaceId)}&ordering=${encodeURIComponent(docOrdering)}`,
        );
        setDocuments(loadedDocuments.results);
        setDocNextPage(loadedDocuments.next ?? null);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo restaurar el documento.');
    }
  };

  const purgeTrashItem = async (documentId: string) => {
    try {
      await apiRequest(`/api/v1/documents/${documentId}/purge/`, { method: 'DELETE' });
      notify('Documento eliminado definitivamente.');
      await Promise.all([loadTrash(), loadActivity()]);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo eliminar definitivamente.');
    }
  };

  const runSearch = async (page = 1, append = false, overrides?: Partial<SavedSearch>) => {
    const query = (overrides?.query ?? searchQuery).trim();
    if (!workspaceId || !query) {
      setSearchResults([]);
      setSearchTotal(0);
      setHasSearched(false);
      return;
    }
    const collectionFilter = overrides?.collection ?? searchCollection;
    const authorFilter = (overrides?.author ?? searchAuthor).trim();
    const dateFilter = overrides?.dateFrom ?? searchDateFrom;
    const orderFilter = overrides?.order ?? searchOrder;
    setSearching(true);
    try {
      const params = new URLSearchParams();
      params.set('q', query);
      params.set('page', String(page));
      params.set('per_page', '10');
      params.set('order', orderFilter);
      if (collectionFilter) params.set('collection_id', collectionFilter);
      if (authorFilter) params.set('author', authorFilter);
      if (dateFilter) params.set('date_from', dateFilter);
      const result = await apiRequest<SearchResponse>(
        `/api/v1/workspaces/${workspaceId}/search/?${params.toString()}`,
      );
      setSearchResults((current) => (append ? [...current, ...result.results] : result.results));
      setSearchTotal(result.total ?? result.results.length);
      setSearchPage(result.page ?? page);
      setHasSearched(true);
      notify('');
      if (!overrides) {
        setSavedSearches(saveSearch({
          query,
          collection: collectionFilter,
          author: authorFilter,
          dateFrom: dateFilter,
          order: orderFilter,
        }));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo ejecutar la búsqueda.');
    } finally {
      setSearching(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout/', { method: 'POST', body: '{}' });
      onLogout();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo cerrar sesión.');
    }
  };

  const saveProfile = async () => {
    setProfileStatus('Guardando perfil...');
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/v1/auth/me/', {
        method: 'PATCH',
        body: JSON.stringify({ name: profileName, avatar_url: profileAvatarUrl }),
      });
      setProfileName(res.user.name || '');
      setProfileAvatarUrl(res.user.avatar_url || '');
      onUserUpdated?.(res.user);
      setProfileStatus('Perfil actualizado.');
      showToast('Perfil actualizado.', 'success');
    } catch (err) {
      const text = err instanceof Error ? err.message : 'No se pudo actualizar el perfil.';
      setProfileStatus(text);
      showToast(text, 'error');
    }
  };

  const handleAvatarFile = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setProfileStatus('Formato no admitido. Usa JPG, PNG o WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileStatus('La imagen supera los 5 MB.');
      return;
    }
    setProfileStatus('Preparando foto...');
    try {
      const dataUrl = await resizeAvatarFile(file);
      setProfileAvatarUrl(dataUrl);
      setProfileStatus('Foto lista. Guarda el perfil para aplicarla.');
    } catch (err) {
      setProfileStatus(err instanceof Error ? err.message : 'No se pudo preparar la foto.');
    }
  };

  const changePassword = async () => {
    if (newPassword !== confirmPassword) {
      setPasswordStatus('Las contraseñas nuevas no coinciden.');
      return;
    }
    setPasswordStatus('Actualizando contraseña...');
    try {
      await postWithFieldErrors('/api/v1/auth/password-change/', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus('Contraseña actualizada.');
      showToast('Contraseña actualizada.', 'success');
    } catch (error) {
      const text = error instanceof Error ? error.message : 'No se pudo cambiar la contraseña.';
      setPasswordStatus(text);
      showToast(text, 'error');
    }
  };

  const requestEmailChange = async () => {
    setEmailStatus('Enviando enlace de confirmación...');
    try {
      await postWithFieldErrors('/api/v1/auth/email-change/', {
        new_email: newEmail,
        password: emailPassword,
      });
      setEmailPassword('');
      setEmailStatus('Te enviamos un enlace al nuevo correo. Ábrelo para confirmar el cambio.');
      showToast('Enlace de confirmación enviado.', 'success');
    } catch (error) {
      const text = error instanceof Error ? error.message : 'No se pudo solicitar el cambio de correo.';
      setEmailStatus(text);
      showToast(text, 'error');
    }
  };

  useEffect(() => {
    if (!designerRouteId) return;
    if (designer?.collection.id === designerRouteId) return;
    let active = true;
    void (async () => {
      try {
        const [catalog, collection] = await Promise.all([
          apiRequest<TemplateSpec[]>('/api/v1/templates/'),
          apiRequest<CollectionDesign>(`/api/v1/collections/${designerRouteId}/`),
        ]);
        const template = catalog.find((item) => item.key === collection.template_key);
        if (!template) throw new Error('La plantilla de esta colección no está registrada.');
        if (active) {
          setDesigner({ collection, template });
          notify('');
        }
      } catch (error) {
        if (active) {
          notify(error instanceof Error ? error.message : 'No se pudo abrir el diseñador.');
          navigate('/app/colecciones', { replace: true });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [designerRouteId, designer?.collection.id, navigate, notify]);

  useEffect(() => {
    if (!activeDocument) return;
    rememberDocumentMeta({
      id: activeDocument.id,
      title: activeDocument.title,
      templateKey: activeDocument.templateKey,
      workspaceId: activeDocument.workspaceId,
      collectionId: activeDocument.collectionId,
      workspaceName: workspaces.find((item) => item.id === activeDocument.workspaceId)?.name ?? workspace?.name,
      collectionName: collections.find((item) => item.id === activeDocument.collectionId)?.name,
    });
  }, [activeDocument, workspaces, workspace, collections]);

  useEffect(() => {
    if (!docRouteId) return;
    if (activeDocument?.id === docRouteId) return;
    if (documents.some((item) => item.id === docRouteId)) return;
    let active = true;
    void apiRequest<DocumentRecord>(`/api/v1/documents/${docRouteId}/`)
      .then((document) => {
        if (!active) return;
        if (document.workspace !== workspaceId) setWorkspaceId(document.workspace);
        setActiveDocument({
          id: document.id,
          title: document.title,
          templateKey: document.item_type,
          workspaceId: document.workspace,
          collectionId: document.collection,
        });
      })
      .catch((error) => {
        if (!active) return;
        const cached: CachedDocumentMeta | null = readDocumentMeta(docRouteId);
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (offline && cached) {
          if (cached.workspaceId && !workspaceId) setWorkspaceId(cached.workspaceId);
          setActiveDocument({
            id: cached.id,
            title: cached.title,
            templateKey: cached.templateKey,
            workspaceId: cached.workspaceId,
            collectionId: cached.collectionId,
          });
          return;
        }
        notify(error instanceof Error ? error.message : 'No se pudo abrir el documento.');
        navigate('/app', { replace: true });
      });
    return () => {
      active = false;
    };
  }, [docRouteId, activeDocument?.id, documents, workspaceId, navigate, notify]);

  // Al volver la conexión, reintentar abrir un documento que se abrió desde caché offline.
  useEffect(() => {
    const onOnline = () => {
      if (!docRouteId) return;
      if (activeDocument?.id === docRouteId) return;
      if (documents.some((item) => item.id === docRouteId)) return;
      const cached = readDocumentMeta(docRouteId);
      if (!cached) return;
      void apiRequest<DocumentRecord>(`/api/v1/documents/${docRouteId}/`)
        .then((document) => {
          if (document.workspace !== workspaceId) setWorkspaceId(document.workspace);
          setActiveDocument({
            id: document.id,
            title: document.title,
            templateKey: document.item_type,
            workspaceId: document.workspace,
            collectionId: document.collection,
          });
        })
        .catch(() => undefined);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [docRouteId, activeDocument?.id, documents, workspaceId]);

  if (adminRoute && user.is_staff) {
    return <AdminPanel onClose={() => navigate('/app')} />;
  }

  if (designerRouteId) {
    if (designer && designer.collection.id === designerRouteId) {
      return (
        <CollectionDesigner
          collection={designer.collection}
          template={designer.template}
          canEdit={workspace?.role === 'owner' || workspace?.role === 'editor'}
          onPublished={(updated) =>
            setDesigner((current) =>
              current ? { ...current, collection: updated } : current,
            )
          }
          onClose={() => {
            setDesigner(null);
            navigate('/app/colecciones');
            void refreshWorkspaces();
          }}
        />
      );
    }
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
        <p className="text-sm text-slate-400">Cargando diseñador…</p>
      </main>
    );
  }

  const routeRecord = docRouteId
    ? documents.find((item) => item.id === docRouteId)
    : undefined;
  const routedActiveDocument = docRouteId
    ? activeDocument?.id === docRouteId
      ? activeDocument
      : routeRecord
        ? {
            id: routeRecord.id,
            title: routeRecord.title,
            templateKey: routeRecord.item_type,
            workspaceId: routeRecord.workspace,
            collectionId: routeRecord.collection,
          }
        : null
    : null;

  if (docRouteId) {
    if (routedActiveDocument) {
      return (
        <CloudEditor
          key={routedActiveDocument.id}
          documentId={routedActiveDocument.id}
          title={routedActiveDocument.title}
          templateKey={routedActiveDocument.templateKey}
          workspaceId={routedActiveDocument.workspaceId}
          collectionId={routedActiveDocument.collectionId}
          workspaceName={workspaces.find((w) => w.id === routedActiveDocument.workspaceId)?.name ?? workspace?.name ?? readDocumentMeta(routedActiveDocument.id)?.workspaceName}
          collectionName={collections.find((c) => c.id === routedActiveDocument.collectionId)?.name ?? readDocumentMeta(routedActiveDocument.id)?.collectionName}
          currentUserId={user.id}
          currentUserName={user.name || user.email}
          initialState={routedActiveDocument.initialState}
          onOpenCopy={(document) => {
            setActiveDocument(document);
            navigate(`/app/doc/${document.id}`, { replace: true });
          }}
          onNavigateToCollection={(targetWorkspaceId, targetCollectionId) => {
            setActiveDocument(null);
            if (targetWorkspaceId && targetWorkspaceId !== workspaceId) {
              setWorkspaceId(targetWorkspaceId);
            }
            if (targetCollectionId) setCollectionId(targetCollectionId);
            navigate('/app/documentos');
          }}
          onClose={() => {
            setActiveDocument(null);
            goBackOr('/app', navigate);
            void refreshWorkspaces();
          }}
        />
      );
    }
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-10">
        <p className="text-sm text-slate-400">Cargando documento…</p>
      </main>
    );
  }

  const requestDeleteDocument = (document: DocumentRecord) => {
    setConfirmDialog({
      title: '¿Enviar a la papelera?',
      message: `"${document.title || 'Sin título'}" se moverá a la papelera. Podrás restaurarlo después.`,
      confirmLabel: 'Enviar a papelera',
      destructive: true,
      onConfirm: () => {
        setConfirmDialog(null);
        void (async () => {
          try {
            await apiRequest(`/api/v1/documents/${document.id}/`, { method: 'DELETE' });
            setDocuments((current) => current.filter((item) => item.id !== document.id));
            setSelectedDocIds((current) => current.filter((id) => id !== document.id));
            notify('Documento enviado a la papelera.');
            await Promise.all([loadTrash(), loadActivity()]);
          } catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo eliminar el documento.');
          }
        })();
      },
    });
  };

  const requestPurgeTrashItem = (item: TrashItem) => {
    setConfirmDialog({
      title: '¿Eliminar definitivamente?',
      message: `"${item.title || 'Sin título'}" se eliminará para siempre. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar definitivamente',
      destructive: true,
      onConfirm: () => {
        setConfirmDialog(null);
        void purgeTrashItem(item.id);
      },
    });
  };

  const handleWorkspaceChange = (value: string) => {
    setWorkspaceId(value);
    setCollections([]);
    setDocuments([]);
    setInvitations([]);
    setSearchResults([]);
    setHasSearched(false);
    setSearchTotal(0);
    setSearchPage(1);
    setTrashItems([]);
    setActivityItems([]);
    setSelectedDocIds([]);
    setDocNextPage(null);
    setBulkMoveCollection('');
  };

  const commandActions: CommandAction[] = [
    { id: 'nav-home', label: 'Ir a Inicio', hint: 'Sección', onSelect: () => navigate('/app') },
    { id: 'nav-docs', label: 'Ir a Documentos', hint: 'Sección', onSelect: () => navigate('/app/documentos') },
    { id: 'nav-search', label: 'Buscar documentos', hint: 'Ctrl+K', onSelect: () => { navigate('/app/documentos'); window.setTimeout(() => searchInputRef.current?.focus(), 50); } },
    { id: 'nav-spaces', label: 'Ir a Espacios', hint: 'Sección', onSelect: () => navigate('/app/espacios') },
    { id: 'nav-activity', label: 'Ir a Actividad', hint: 'Sección', onSelect: () => navigate('/app/actividad') },
    { id: 'nav-profile', label: 'Ir a Mi perfil', hint: 'Sección', onSelect: () => navigate('/app/perfil') },
    { id: 'nav-collections', label: 'Editar colecciones', hint: 'Gestión', onSelect: () => navigate('/app/colecciones') },
    { id: 'shortcuts', label: 'Ver atajos de teclado', hint: 'Ctrl+/', onSelect: () => setShortcutsOpen(true) },
    ...(user.is_staff ? [{ id: 'nav-admin', label: 'Ir a Administración', hint: 'Staff', onSelect: () => navigate('/app/admin') }] : []),
    ...documents.slice(0, 8).map((document) => ({
      id: `doc-${document.id}`,
      label: `Abrir: ${document.title || 'Sin título'}`,
      hint: 'Documento',
      onSelect: () => openDocument(document),
    })),
  ];

  const importLocalFile = async (file: File | undefined) => {
    if (!file) return;
    if (!workspaceId || !collectionId) {
      notify('Selecciona un espacio y una colección.');
      return;
    }
    setImportingFile(true);
    try {
      const imported = await importFileToCloud(file, { workspaceId, collectionId });
      const record: DocumentRecord = {
        id: imported.id,
        workspace: workspaceId,
        collection: collectionId,
        item_type: 'free',
        title: imported.title,
      };
      setDocuments((current) => [record, ...current]);
      trackEvent('import_file_used', { source: 'documents' });
      notify('Archivo importado.');
      openDocument(record);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo importar el archivo.');
    } finally {
      setImportingFile(false);
    }
  };

  const createInviteLink = async () => {
    if (!workspaceId) return;
    try {
      const result = await apiRequest<{ id: string; role: string; createdAt: string; expiresAt: string | null; acceptedCount: number; token: string; url: string }>(
        `/api/v1/workspaces/${workspaceId}/invite-links/`,
        { method: 'POST', body: JSON.stringify({ role: inviteLinkRole, expires_in_days: 7 }) },
      );
      const absoluteUrl = /^https?:/i.test(result.url)
        ? result.url
        : `${window.location.origin}/invite/${result.token}`;
      setInviteLinkUrl(absoluteUrl);
      setInviteLinks([{
        id: result.id,
        role: result.role,
        createdAt: result.createdAt,
        expiresAt: result.expiresAt,
        acceptedCount: result.acceptedCount,
      }]);
      showToast('Enlace de invitación creado.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo crear el enlace de invitación.');
    }
  };

  const revokeInviteLink = async (linkId: string) => {
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/invite-links/${linkId}/`, { method: 'DELETE' });
      setInviteLinks((current) => current.filter((link) => link.id !== linkId));
      setInviteLinkUrl('');
      showToast('Enlace de invitación revocado.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo revocar el enlace.');
    }
  };

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteLinkUrl);
      showToast('Enlace de invitación copiado.', 'success');
    } catch {
      notify('No se pudo copiar el enlace.');
    }
  };

  const updateMemberRole = async (userId: string, role: string) => {
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/members/${userId}/`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setSpaceMembers((current) => current.map((member) => member.user.id === userId ? { ...member, role } : member));
      showToast('Rol actualizado.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo actualizar el rol.');
    }
  };

  const requestRemoveMember = (userId: string, label: string) => {
    setConfirmDialog({
      title: '¿Quitar miembro del espacio?',
      message: `${label} perderá el acceso al espacio y sus documentos.`,
      confirmLabel: 'Quitar miembro',
      destructive: true,
      onConfirm: () => {
        setConfirmDialog(null);
        void (async () => {
          try {
            await apiRequest(`/api/v1/workspaces/${workspaceId}/members/${userId}/`, { method: 'DELETE' });
            setSpaceMembers((current) => current.filter((member) => member.user.id !== userId));
            showToast('Miembro retirado.', 'success');
          } catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo quitar el miembro.');
          }
        })();
      },
    });
  };

  const exportAccountData = async () => {
    try {
      const response = await fetch('/api/v1/auth/export/', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(t('profile.exportFailed'));
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = 'coopedocs-mis-datos.json';
      anchor.click();
      URL.revokeObjectURL(url);
      showToast('Datos exportados.', 'success');
    } catch (error) {
      const text = error instanceof Error ? error.message : t('profile.exportFailed');
      setAccountStatus(text);
      showToast(text, 'error');
    }
  };

  const requestDeleteAccount = () => {
    if (!deleteAccountPassword) {
      setAccountStatus('Escribe tu contraseña actual.');
      return;
    }
    setConfirmDialog({
      title: t('profile.deleteConfirmTitle'),
      message: t('profile.deleteConfirmMessage'),
      confirmLabel: t('profile.deleteConfirm'),
      destructive: true,
      onConfirm: () => {
        setConfirmDialog(null);
        void (async () => {
          try {
            await apiRequest('/api/v1/auth/account/delete/', {
              method: 'POST',
              body: JSON.stringify({ password: deleteAccountPassword }),
            });
            onLogout();
          } catch (error) {
            setAccountStatus(error instanceof Error ? error.message : 'No se pudo eliminar la cuenta.');
          }
        })();
      },
    });
  };

  const requestDeleteCollection = (collection: Collection) => {
    setConfirmDialog({
      title: '¿Eliminar colección?',
      message: `Se eliminará la colección "${collection.name}" si está vacía. Si tiene documentos, primero muévelos.`,
      confirmLabel: 'Eliminar colección',
      destructive: true,
      onConfirm: () => {
        setConfirmDialog(null);
        void (async () => {
          try {
            await apiRequest(`/api/v1/collections/${collection.id}/`, { method: 'DELETE' });
            setCollections((current) => current.filter((item) => item.id !== collection.id));
            setCollectionId((current) => (current === collection.id ? '' : current));
            notify('Colección eliminada.');
          } catch (error) {
            notify(error instanceof Error ? error.message : 'No se pudo eliminar la colección.');
          }
        })();
      },
    });
  };

  const shareCollection = async (collection: Collection) => {
    if (!workspaceId) return;
    try {
      const result = await apiRequest<{ id: string; token: string; url: string }>(
        `/api/v1/workspaces/${workspaceId}/collections/${collection.id}/share-links/`,
        { method: 'POST', body: JSON.stringify({ expires_in_days: 30 }) },
      );
      const absoluteUrl = `${window.location.origin}/c/${result.token}/`;
      setCollectionShareLinks((current) => ({
        ...current,
        [collection.id]: { id: result.id, url: absoluteUrl },
      }));
      trackEvent('share_created', { kind: 'collection' });
      showToast('Enlace de colección creado.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo compartir la colección.');
    }
  };

  const revokeCollectionShare = async (collectionIdToRevoke: string) => {
    const link = collectionShareLinks[collectionIdToRevoke];
    if (!link || !workspaceId) return;
    try {
      await apiRequest(
        `/api/v1/workspaces/${workspaceId}/collections/${collectionIdToRevoke}/share-links/${link.id}/`,
        { method: 'DELETE' },
      );
      setCollectionShareLinks((current) => {
        const next = { ...current };
        delete next[collectionIdToRevoke];
        return next;
      });
      showToast('Enlace de colección revocado.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo revocar el enlace.');
    }
  };

  const copyLinkText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Enlace copiado.', 'success');
    } catch {
      notify('No se pudo copiar el enlace.');
    }
  };

  const moveDocument = async (document: DocumentRecord, targetCollectionId: string) => {
    if (!targetCollectionId || targetCollectionId === document.collection) return;
    try {
      const updated = await apiRequest<DocumentRecord>(`/api/v1/documents/${document.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({ collection: targetCollectionId }),
      });
      setDocuments((current) =>
        current.map((item) => (item.id === document.id ? { ...item, collection: updated.collection } : item)),
      );
      showToast('Documento movido de colección.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo mover el documento.');
    }
  };

  const pendingGuestDocs = getPendingGuestDocuments().length;

  const recentDocuments = [
    ...recentDocIds
      .map((id) => documents.find((document) => document.id === id))
      .filter((document): document is DocumentRecord => Boolean(document)),
    ...documents.filter((document) => !recentDocIds.includes(document.id)),
  ].slice(0, 6);
  const filteredDocuments = favoritesOnly
    ? documents.filter((document) => favoriteDocIds.includes(document.id))
    : documents;
  const visibleDocIds = filteredDocuments.map((document) => document.id);
  const allVisibleSelected =
    visibleDocIds.length > 0 && visibleDocIds.every((id) => selectedDocIds.includes(id));

  const relativeNextPage = (next: string | null | undefined): string | null => {
    if (!next) return null;
    try {
      const url = new URL(next, window.location.origin);
      return `${url.pathname}${url.search}`;
    } catch {
      return null;
    }
  };

  const loadMoreDocuments = async () => {
    const nextUrl = relativeNextPage(docNextPage);
    if (!nextUrl || loadingMoreDocs) return;
    setLoadingMoreDocs(true);
    try {
      const loaded = await apiRequest<{ results: DocumentRecord[]; next?: string | null }>(nextUrl);
      setDocuments((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...loaded.results.filter((item) => !seen.has(item.id))];
      });
      setDocNextPage(loaded.next ?? null);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudieron cargar más documentos.');
    } finally {
      setLoadingMoreDocs(false);
    }
  };

  const toggleDocSelection = (id: string) => {
    setSelectedDocIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const toggleSelectAllVisible = () => {
    setSelectedDocIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleDocIds.includes(id))
        : Array.from(new Set([...current, ...visibleDocIds])),
    );
  };

  const moveSelectedDocuments = async () => {
    if (!bulkMoveCollection || selectedDocIds.length === 0 || bulkWorking) return;
    setBulkWorking(true);
    const target = bulkMoveCollection;
    let moved = 0;
    let failed = 0;
    for (const id of selectedDocIds) {
      const document = documents.find((item) => item.id === id);
      if (!document || document.collection === target) continue;
      try {
        const updated = await apiRequest<DocumentRecord>(`/api/v1/documents/${id}/`, {
          method: 'PATCH',
          body: JSON.stringify({ collection: target }),
        });
        setDocuments((current) =>
          current.map((item) =>
            item.id === id ? { ...item, collection: updated.collection } : item,
          ),
        );
        moved += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkWorking(false);
    setSelectedDocIds([]);
    setBulkMoveCollection('');
    if (moved > 0) showToast(`${moved} documento(s) movido(s) de colección.`, 'success');
    if (failed > 0) notify(`${failed} documento(s) no se pudieron mover.`);
  };

  const deleteSelectedDocuments = async (ids: string[]) => {
    let deleted = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        await apiRequest(`/api/v1/documents/${id}/`, { method: 'DELETE' });
        deleted += 1;
      } catch {
        failed += 1;
      }
    }
    setDocuments((current) => current.filter((item) => !ids.includes(item.id)));
    setSelectedDocIds((current) => current.filter((id) => !ids.includes(id)));
    if (deleted > 0) showToast(`${deleted} documento(s) enviados a la papelera.`, 'success');
    if (failed > 0) notify(`${failed} documento(s) no se pudieron eliminar.`);
    await Promise.all([loadTrash(), loadActivity()]);
  };

  const requestDeleteSelectedDocuments = () => {
    if (selectedDocIds.length === 0) return;
    const ids = [...selectedDocIds];
    setConfirmDialog({
      title: '¿Enviar a la papelera?',
      message: `Se enviarán ${ids.length} documento(s) a la papelera. Podrás restaurarlos después.`,
      confirmLabel: 'Enviar a papelera',
      destructive: true,
      onConfirm: () => {
        setConfirmDialog(null);
        void deleteSelectedDocuments(ids);
      },
    });
  };

  const navClass = () => 'app-nav-item';

  return (
    <>
      <AppShell
        onHome={() => navigate('/app')}
        subtitle={workspace?.name ?? 'Tu espacio'}
        nav={(
          <>
            <button type="button" className={navClass()} aria-current={showHome ? 'page' : undefined} onClick={() => navigate('/app')}>{t('dashboard.home')}</button>
            <button type="button" className={navClass()} aria-current={documentsRoute ? 'page' : undefined} onClick={() => navigate('/app/documentos')}>{t('dashboard.documents')}</button>
            <button type="button" className={navClass()} aria-current={spacesRoute ? 'page' : undefined} onClick={() => navigate('/app/espacios')}>{t('dashboard.spaces')}</button>
            <button type="button" className={navClass()} aria-current={activityRoute ? 'page' : undefined} onClick={() => navigate('/app/actividad')}>{t('dashboard.activity')}</button>
            <button type="button" className={navClass()} aria-current={profileRoute ? 'page' : undefined} onClick={() => navigate('/app/perfil')}>{t('dashboard.profile')}</button>
            <button
              type="button"
              className="ml-auto btn-ghost btn-xs"
              onClick={() => setPaletteOpen(true)}
              title="Abrir paleta de comandos (Ctrl+K)"
            >
              {t('dashboard.shortcuts')}
            </button>
          </>
        )}
        actions={(
          <>
            <NotificationBell onNavigate={(url) => navigate(url)} />
            <div className="hidden items-center gap-2 sm:flex">
              <Avatar name={user.name || user.email} src={user.avatar_url} size={34} />
              <div className="text-right">
                <p className="text-xs text-slate-400">{t('dashboard.sessionActive')}</p>
                <p className="text-sm font-semibold">{user.name || user.email}</p>
              </div>
            </div>
            {user.is_staff ? (
              <button type="button" onClick={() => navigate('/app/admin')} className="btn-ghost btn-sm">{t('dashboard.admin')}</button>
            ) : null}
            <button type="button" onClick={() => void logout()} className="btn-ghost btn-sm">{t('dashboard.logout')}</button>
          </>
        )}
      >
        {pendingGuestDocs > 0 && onImportLocalDocs ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            <span>{t('dashboard.pendingGuest', { count: pendingGuestDocs })}</span>
            <button type="button" onClick={onImportLocalDocs} className="btn-primary btn-sm">{t('dashboard.importNow')}</button>
          </div>
        ) : null}

        {collectionsRoute ? (
          <section className="space-y-6">
            <OnboardingTip id="collections" title="Organiza tus documentos en colecciones">
              <p>Las colecciones agrupan documentos y definen su plantilla. Puedes renombrarlas o crear nuevas; el diseño avanzado se ajusta desde “Diseñar componentes”.</p>
            </OnboardingTip>
            <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-400">Editar colecciones</p>
                  <h2 className="mt-1 text-2xl font-semibold">Colecciones de {workspace?.name ?? 'tu espacio'}</h2>
                  <p className="mt-2 text-sm text-slate-400">Las colecciones agrupan documentos. Puedes renombrarlas o crear una nueva.</p>
                </div>
                <button type="button" onClick={() => navigate('/app/espacios')} className="btn-ghost btn-sm">Volver a Espacios</button>
              </div>
              <div className="mt-5 grid max-w-2xl gap-3 sm:grid-cols-2">
                <label className="block text-sm text-slate-300">
                  <span className="mb-1 block">Espacio</span>
                  <select aria-label="Espacio de colecciones" value={workspaceId} onChange={(event) => handleWorkspaceChange(event.target.value)} className="input-base py-2.5 text-sm">
                    {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <div className="flex items-end gap-2">
                  <label className="block flex-1 text-sm text-slate-300">
                    <span className="mb-1 block">Nueva colección</span>
                    <input aria-label="Nombre de la nueva colección" value={newCollectionName} onChange={(event) => setNewCollectionName(event.target.value)} placeholder="Ej.: Recetas, Proyectos..." className="input-base py-2.5 text-sm" />
                  </label>
                  <button type="button" onClick={() => void createCollection()} className="btn-primary btn-sm">Crear colección</button>
                </div>
              </div>
              <ul className="mt-6 space-y-3">
                {collections.map((collection) => (
                  <li key={collection.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/50 p-3">
                    <input
                      aria-label={`Nombre de la colección ${collection.name}`}
                      value={collectionNames[collection.id] ?? collection.name}
                      onChange={(event) => setCollectionNames((current) => ({ ...current, [collection.id]: event.target.value }))}
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                    />
                    <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-400">plantilla: {collection.template_key}</span>
                    <button type="button" onClick={() => void renameCollection(collection)} className="btn-secondary btn-sm">Renombrar</button>
                    <button type="button" onClick={() => openDesigner(collection.id)} className="btn-ghost btn-sm">Diseñar componentes</button>
                    <button type="button" onClick={() => void shareCollection(collection)} className="btn-secondary btn-sm">
                      {collectionShareLinks[collection.id] ? 'Renovar enlace' : 'Compartir'}
                    </button>
                    <button type="button" onClick={() => requestDeleteCollection(collection)} className="btn-ghost btn-sm text-rose-300">
                      Eliminar
                    </button>
                    {collectionShareLinks[collection.id] ? (
                      <div className="flex w-full flex-wrap items-center gap-2">
                        <input
                          aria-label={`Enlace público de ${collection.name}`}
                          readOnly
                          value={collectionShareLinks[collection.id]?.url ?? ''}
                          onFocus={(event) => event.currentTarget.select()}
                          className="input-base min-w-0 flex-1 py-1.5 text-xs"
                        />
                        <button type="button" className="btn-secondary btn-xs" onClick={() => void copyLinkText(collectionShareLinks[collection.id]?.url ?? '')}>
                          Copiar
                        </button>
                        <button type="button" className="text-xs text-rose-300" onClick={() => void revokeCollectionShare(collection.id)}>
                          Revocar
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
                {collections.length === 0 ? (
                  <li className="text-sm text-slate-400">Todavía no hay colecciones en este espacio.</li>
                ) : null}
              </ul>
            </div>
          </section>
        ) : null}

        {showHome ? (
          <div className="space-y-6">
            <OnboardingTip id="dashboard-home" title="Empieza a crear en segundos">
              <p>Elige una plantilla o crea un documento en blanco. Tus documentos recientes aparecen abajo para abrirlos rápido.</p>
            </OnboardingTip>

            <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">Inicio</p>
              <h2 className="mt-2 text-2xl font-semibold sm:text-3xl">{t('dashboard.whatCreate')}</h2>
              <p className="mt-2 text-sm text-slate-400">{t('dashboard.whatCreateLead')}</p>
              <div className="mt-4 grid max-w-3xl gap-3 sm:grid-cols-2">
                <label className="block text-sm text-slate-300">
                  <span className="mb-1 block">{t('dashboard.space')}</span>
                  <select aria-label={t('dashboard.space')} value={workspaceId} onChange={(event) => handleWorkspaceChange(event.target.value)} className="input-base py-2.5 text-sm">
                    <option value="">Selecciona un espacio</option>
                    {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="block text-sm text-slate-300">
                  <span className="mb-1 block">{t('dashboard.collection')}</span>
                  <select aria-label={t('dashboard.collection')} value={collectionId} onChange={(event) => setCollectionId(event.target.value)} className="input-base py-2.5 text-sm">
                    {collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="mt-3 grid max-w-3xl gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  aria-label={t('dashboard.newDocTitle')}
                  value={newDocument}
                  onChange={(event) => setNewDocument(event.target.value)}
                  placeholder={t('dashboard.newDocTitle')}
                  className="input-base py-2.5 text-sm"
                />
                <button type="button" disabled={!newDocument.trim() || !collectionId} onClick={() => void createDocument()} className="btn-primary btn-sm disabled:opacity-45">{t('dashboard.newDoc')}</button>
                <button type="button" onClick={() => navigate('/app/colecciones')} className="btn-secondary btn-sm">{t('dashboard.editCollections')}</button>
              </div>
            </section>

            <section aria-labelledby="home-templates-title" className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <h2 id="home-templates-title" className="text-lg font-semibold">{t('dashboard.templates')}</h2>
              <p className="mt-1 text-sm text-slate-400">{t('dashboard.templatesLead')}</p>
              <div className="mt-4">
                <TemplateGallery onSelect={(key) => void createTemplateDocument(key)} />
              </div>
            </section>

            <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{t('dashboard.recentDocs')}</h2>
                  <p className="mt-1 text-sm text-slate-400">Los últimos documentos que abriste en este dispositivo.</p>
                </div>
                <button type="button" onClick={() => navigate('/app/documentos')} className="btn-secondary btn-sm">{t('dashboard.viewAllDocs')}</button>
              </div>
              <ul className="mt-4 divide-y divide-slate-800">
                {recentDocuments.map((document) => (
                  <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{document.title || 'Sin título'}</p>
                      <p className="text-xs text-slate-400">
                        {collections.find((item) => item.id === document.collection)?.name ?? 'Sin colección'}
                        {favoriteDocIds.includes(document.id) ? ' · ★ Favorito' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(document.id)}
                        aria-label={favoriteDocIds.includes(document.id) ? `Quitar ${document.title || 'documento'} de favoritos` : `Marcar ${document.title || 'documento'} como favorito`}
                        className="btn-ghost btn-xs"
                        title="Favorito"
                      >
                        {favoriteDocIds.includes(document.id) ? '★' : '☆'}
                      </button>
                      <button type="button" onClick={() => openDocument(document)} className="btn-ghost btn-sm">Abrir</button>
                    </div>
                  </li>
                ))}
                {recentDocuments.length === 0 ? (
                  <li className="py-3 text-sm text-slate-400">Todavía no hay documentos en este espacio. Elige una plantilla para crear el primero.</li>
                ) : null}
              </ul>
            </section>
          </div>
        ) : null}

        {documentsRoute ? (
          <div className="space-y-6">
            <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-400">{t('dashboard.documentsTitle')}</p>
                  <h2 className="mt-1 text-2xl font-semibold">{workspace?.name ?? t('dashboard.documentsTitle')}</h2>
                  <p className="mt-1 text-sm text-slate-400">{t('dashboard.documentsLead')}</p>
                </div>
                {workspace ? <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-400">Rol: {roleLabel(workspace.role)}</span> : null}
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                <input
                  aria-label={t('dashboard.newDocTitle')}
                  value={newDocument}
                  onChange={(event) => setNewDocument(event.target.value)}
                  placeholder={t('dashboard.newDocTitle')}
                  className="input-base py-2 text-sm"
                />
                <select aria-label={t('dashboard.collection')} value={collectionId} onChange={(event) => setCollectionId(event.target.value)} className="input-base py-2 text-sm">
                  {collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <button type="button" disabled={!newDocument.trim() || !collectionId} onClick={() => void createDocument()} className="btn-primary btn-sm disabled:opacity-45">{t('dashboard.newDoc')}</button>
                <button type="button" disabled={!workspaceId} onClick={() => navigate('/app/colecciones')} className="btn-secondary btn-sm disabled:opacity-40">{t('dashboard.editCollections')}</button>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <label className="block text-sm text-slate-300">
                  <span className="sr-only">Espacio</span>
                  <select aria-label={t('dashboard.space')} value={workspaceId} onChange={(event) => handleWorkspaceChange(event.target.value)} className="input-base py-2 text-sm">
                    {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <button
                  type="button"
                  className={favoritesOnly ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}
                  aria-pressed={favoritesOnly}
                  onClick={() => setFavoritesOnly((value) => !value)}
                >
                  ★ {t('dashboard.onlyFavorites')} ({favoriteDocIds.length})
                </button>
                <label className="inline-flex items-center gap-1 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    aria-label={t('dashboard.selectVisible')}
                  />
                  <span>{t('dashboard.visible')}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-300">
                  <span className="sr-only">{t('dashboard.sortBy')}</span>
                  <select
                    aria-label={t('dashboard.sortBy')}
                    value={docOrdering}
                    onChange={(event) => {
                      setDocOrdering(event.target.value);
                      setSelectedDocIds([]);
                    }}
                    className="input-base py-2 text-sm"
                  >
                    <option value="-updated_at">{t('dashboard.recentFirst')}</option>
                    <option value="updated_at">{t('dashboard.oldestFirst')}</option>
                    <option value="title">{t('dashboard.titleAZ')}</option>
                    <option value="-title">{t('dashboard.titleZA')}</option>
                    <option value="-created_at">{t('dashboard.newestCreated')}</option>
                  </select>
                </label>
                <label className="btn-secondary btn-sm cursor-pointer">
                  {importingFile ? t('dashboard.importing') : t('dashboard.importFile')}
                  <input
                    type="file"
                    accept=".md,.markdown,.txt,.html,.htm,.docx"
                    className="sr-only"
                    disabled={importingFile || !workspaceId || !collectionId}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void importLocalFile(file);
                    }}
                  />
                </label>
                <span className="text-xs text-slate-400">{t('dashboard.importHint')}</span>
              </div>
              {selectedDocIds.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/50 p-3 text-sm">
                  <span>{t('dashboard.selectedCount', { count: selectedDocIds.length })}</span>
                  <button type="button" onClick={() => setSelectedDocIds([])} className="btn-ghost btn-xs">{t('dashboard.clearSelection')}</button>
                  <select
                    aria-label={t('dashboard.moveSelectedTo')}
                    value={bulkMoveCollection}
                    onChange={(event) => setBulkMoveCollection(event.target.value)}
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300"
                  >
                    <option value="">{t('dashboard.moveTo')}</option>
                    {collections.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkMoveCollection || bulkWorking}
                    onClick={() => void moveSelectedDocuments()}
                    className="btn-secondary btn-xs disabled:opacity-45"
                  >
                    {bulkWorking ? t('dashboard.moving') : t('dashboard.move')}
                  </button>
                  <button type="button" onClick={requestDeleteSelectedDocuments} className="text-xs text-rose-300">
                    {t('dashboard.deleteSelected')}
                  </button>
                </div>
              ) : null}
              <ul className="mt-5 divide-y divide-slate-800">
                {filteredDocuments.map((document) => (
                  <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar ${document.title || 'documento sin título'}`}
                        checked={selectedDocIds.includes(document.id)}
                        onChange={() => toggleDocSelection(document.id)}
                        className="h-4 w-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="truncate">{document.title || 'Sin título'}</p>
                        <p className="text-xs text-slate-400">{collections.find((item) => item.id === document.collection)?.name ?? 'Sin colección'}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Mover ${document.title || 'documento'} a otra colección`}
                        value={document.collection}
                        onChange={(event) => void moveDocument(document, event.target.value)}
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300"
                      >
                        {collections.map((item) => (
                          <option key={item.id} value={item.id}>{item.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(document.id)}
                        aria-label={favoriteDocIds.includes(document.id) ? `Quitar ${document.title || 'documento'} de favoritos` : `Marcar ${document.title || 'documento'} como favorito`}
                        className="btn-ghost btn-xs"
                        title="Favorito"
                      >
                        {favoriteDocIds.includes(document.id) ? '★' : '☆'}
                      </button>
                      <button type="button" onClick={() => openDocument(document)} className="btn-ghost btn-sm">Abrir</button>
                      <button
                        type="button"
                        onClick={() => requestDeleteDocument(document)}
                        aria-label={`Enviar ${document.title || 'documento sin título'} a la papelera`}
                        className="text-xs text-rose-300"
                      >
                        Papelera
                      </button>
                    </div>
                  </li>
                ))}
                {filteredDocuments.length === 0 ? (
                  <li className="py-3 text-sm text-slate-400">{favoritesOnly ? t('dashboard.noFavorites') : t('dashboard.noDocs')}</li>
                ) : null}
              </ul>
              {docNextPage ? (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void loadMoreDocuments()}
                    disabled={loadingMoreDocs}
                    className="btn-secondary btn-sm disabled:opacity-45"
                  >
                    {loadingMoreDocs ? t('dashboard.loadingMore') : t('dashboard.loadMore')}
                  </button>
                </div>
              ) : null}
            </section>

            <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{t('dashboard.searchAdvanced')}</h2>
                  <p className="mt-1 text-sm text-slate-400">{t('dashboard.searchLead')}</p>
                </div>
                {hasSearched ? <span className="text-xs text-slate-400">{searchTotal} resultado(s)</span> : null}
              </div>
              {savedSearches.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">Búsquedas guardadas:</span>
                  {savedSearches.map((saved) => (
                    <span key={saved.id} className="inline-flex items-center gap-1 rounded-full border border-slate-700 pl-3 pr-1 text-xs text-slate-300">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery(saved.query);
                          setSearchCollection(saved.collection);
                          setSearchAuthor(saved.author);
                          setSearchDateFrom(saved.dateFrom);
                          setSearchOrder(saved.order);
                          void runSearch(1, false, saved);
                        }}
                      >
                        {saved.label}
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar búsqueda guardada ${saved.label}`}
                        onClick={() => setSavedSearches(removeSavedSearch(saved.id))}
                        className="px-1 text-slate-400 hover:text-rose-300"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="mt-4 grid gap-2 md:grid-cols-2 lg:grid-cols-5">
                <input
                  ref={searchInputRef}
                  aria-label="Buscar documentos"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') void runSearch(1); }}
                  placeholder="Buscar por título o contenido"
                  className="input-base py-2 text-sm lg:col-span-2"
                />
                <select aria-label="Filtro colección" value={searchCollection} onChange={(event) => setSearchCollection(event.target.value)} className="input-base py-2 text-sm">
                  <option value="">Todas las colecciones</option>
                  {collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <input aria-label="Filtro autor" value={searchAuthor} onChange={(event) => setSearchAuthor(event.target.value)} placeholder="Autor" className="input-base py-2 text-sm" />
                <select aria-label="Ordenar por" value={searchOrder} onChange={(event) => setSearchOrder(event.target.value as 'relevance' | 'date' | 'name' | 'visits')} className="input-base py-2 text-sm">
                  <option value="relevance">Relevancia</option>
                  <option value="date">Fecha</option>
                  <option value="name">Nombre</option>
                  <option value="visits">Actualización</option>
                </select>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input aria-label="Fecha desde" type="date" value={searchDateFrom} onChange={(event) => setSearchDateFrom(event.target.value)} className="input-base w-auto py-2 text-sm" />
                <button type="button" disabled={!workspaceId || !searchQuery.trim() || searching} onClick={() => void runSearch(1)} className="btn-primary btn-sm disabled:opacity-40">
                  {searching ? 'Buscando…' : 'Buscar'}
                </button>
                <button
                  type="button"
                  disabled={!searchQuery.trim()}
                  onClick={() => {
                    setSavedSearches(saveSearch({ query: searchQuery.trim(), collection: searchCollection, author: searchAuthor.trim(), dateFrom: searchDateFrom, order: searchOrder }));
                    showToast('Búsqueda guardada.', 'success');
                  }}
                  className="btn-secondary btn-sm disabled:opacity-40"
                >
                  Guardar búsqueda
                </button>
                {hasSearched ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery(''); setSearchAuthor(''); setSearchDateFrom(''); setSearchCollection(''); setSearchOrder('relevance'); setSearchResults([]); setSearchTotal(0); setHasSearched(false); setSearchPage(1);
                    }}
                    className="btn-ghost btn-sm"
                  >
                    Limpiar
                  </button>
                ) : null}
              </div>
              {hasSearched ? (
                <div className="mt-4">
                  <ul className="divide-y divide-slate-800">
                    {searchResults.map((result) => (
                      <li key={result.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-medium" dangerouslySetInnerHTML={{ __html: sanitizeHighlightHtml(result.title) }} />
                            <p className="text-xs text-slate-400">
                              {result.collection || 'Sin colección'} <span aria-hidden="true">·</span> {new Date(result.updatedAt).toLocaleString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              markRecentDocument(result.id);
                              setRecentDocIds(loadRecentDocumentIds());
                              setActiveDocument({
                                id: result.id,
                                title: result.plainTitle || result.title.replace(/<[^>]+>/g, ''),
                                templateKey: result.itemType,
                                workspaceId,
                                collectionId: result.collectionId || collectionId,
                              });
                              navigate(`/app/doc/${result.id}`);
                            }}
                            className="btn-ghost btn-sm"
                          >
                            Abrir
                          </button>
                        </div>
                        {result.snippet ? (
                          <p className="mt-1 text-sm text-slate-300" dangerouslySetInnerHTML={{ __html: sanitizeHighlightHtml(result.snippet) }} />
                        ) : null}
                      </li>
                    ))}
                    {searchResults.length === 0 ? (
                      <li className="py-3 text-sm text-slate-400">No hay documentos disponibles.</li>
                    ) : null}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" disabled={searchPage <= 1 || searching} onClick={() => void runSearch(searchPage - 1)} className="btn-ghost btn-xs disabled:opacity-40">Anterior</button>
                    <span className="text-xs text-slate-400">Página {searchPage}</span>
                    <button type="button" disabled={searching || searchPage * 10 >= searchTotal} onClick={() => void runSearch(searchPage + 1)} className="btn-ghost btn-xs disabled:opacity-40">Siguiente</button>
                    <button type="button" disabled={searching || searchResults.length >= searchTotal} onClick={() => void runSearch(Math.floor(searchResults.length / 10) + 1, true)} className="btn-secondary btn-xs disabled:opacity-45">Cargar más</button>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}

        {spacesRoute ? (
          <section className="space-y-6">
            <OnboardingTip id="spaces" title="Gestiona tus espacios y colecciones">
              <p>Cada espacio tiene sus propios documentos y colaboradores. Crea uno nuevo o invita a otras personas para trabajar juntos.</p>
            </OnboardingTip>
            <div className="grid min-w-0 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="font-semibold">Espacios</h2>
                <select aria-label="Espacio" value={workspaceId} onChange={(event) => handleWorkspaceChange(event.target.value)} className="input-base mt-3 py-2 text-sm">
                  <option value="">Selecciona un espacio</option>
                  {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <div className="mt-4 flex min-w-0 gap-2">
                  <input aria-label="Nuevo espacio" value={newWorkspace} onChange={(event) => setNewWorkspace(event.target.value)} placeholder="Nombre del espacio" className="input-base min-w-0 flex-1 py-2 text-sm" />
                  <button type="button" onClick={() => void createWorkspace()} className="btn-primary btn-sm">Crear</button>
                </div>
                <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/40 p-3 text-sm">
                  <p className="font-medium">Colecciones de {workspace?.name ?? 'este espacio'}</p>
                  <ul className="mt-2 space-y-1 text-slate-300">
                    {collections.map((collection) => <li key={collection.id}>· {collection.name}</li>)}
                    {collections.length === 0 ? <li className="text-slate-400">Sin colecciones todavía.</li> : null}
                  </ul>
                  <button type="button" onClick={() => navigate('/app/colecciones')} className="btn-secondary btn-sm mt-3">Editar colecciones</button>
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="font-semibold">Invitar a {workspace?.name ?? 'un espacio'}</h2>
                {workspace?.role === 'owner' ? (
                  <>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input aria-label="Correo de invitación" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="correo@ejemplo.com" className="input-base min-w-0 flex-1 basis-full py-2 text-sm sm:basis-56" />
                      <select aria-label="Rol de invitación" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)} className="input-base w-auto py-2 text-sm">
                        <option value="commenter">Comentarista</option>
                        <option value="viewer">Lector</option>
                        <option value="editor">Editor</option>
                      </select>
                      <button type="button" disabled={!inviteEmail.trim()} onClick={() => void sendInvitation()} className="btn-primary btn-sm disabled:opacity-40">Enviar invitación</button>
                    </div>
                    <p className="mt-2 text-xs text-slate-400">El enlace vence en 7 días y se puede usar una sola vez. El correo se envía si el servidor tiene email configurado.</p>
                    <ul className="mt-4 space-y-2">
                      {invitations.map((invitation) => (
                        <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>{invitation.email} <span aria-hidden="true">·</span> {roleLabel(invitation.role)} <span aria-hidden="true">·</span> {invitationStatusLabel(invitation.status)}</span>
                          {invitation.status === 'pending' ? (
                            <button type="button" onClick={() => setConfirmDialog({ title: '¿Revocar invitación?', message: `Se cancelará la invitación para ${invitation.email}.`, confirmLabel: 'Revocar', destructive: true, onConfirm: () => { setConfirmDialog(null); void revokeInvitation(invitation.id); } })} className="text-xs text-rose-300">Revocar</button>
                          ) : null}
                        </li>
                      ))}
                      {invitations.length === 0 ? <li className="text-sm text-slate-400">Todavía no hay invitaciones enviadas.</li> : null}
                    </ul>

                    <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
                      <h3 className="text-sm font-semibold">Enlace de invitación</h3>
                      <p className="mt-1 text-xs text-slate-400">
                        Comparte un enlace para que otras personas se unan al espacio sin enviar correo. Vence en 7 días.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <select aria-label="Rol del enlace de invitación" value={inviteLinkRole} onChange={(event) => setInviteLinkRole(event.target.value)} className="input-base w-auto py-2 text-sm">
                          <option value="commenter">Comentarista</option>
                          <option value="viewer">Lector</option>
                          <option value="editor">Editor</option>
                        </select>
                        <button type="button" className="btn-primary btn-sm" onClick={() => void createInviteLink()}>
                          {inviteLinks.length > 0 ? 'Renovar enlace' : 'Crear enlace'}
                        </button>
                      </div>
                      {inviteLinkUrl ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <input aria-label="Enlace de invitación" readOnly value={inviteLinkUrl} onFocus={(event) => event.currentTarget.select()} className="input-base min-w-0 flex-1 py-2 text-sm" />
                          <button type="button" className="btn-secondary btn-sm" onClick={() => void copyInviteLink()}>Copiar</button>
                        </div>
                      ) : null}
                      {inviteLinks.length > 0 ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span>Enlace activo ({roleLabel(inviteLinks[0]!.role)})</span>
                          <button type="button" className="text-rose-300" onClick={() => { const link = inviteLinks[0]; if (link) void revokeInviteLink(link.id); }}>Revocar</button>
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
                      <h3 className="text-sm font-semibold">Miembros del espacio</h3>
                      <ul className="mt-3 space-y-2">
                        {spaceMembers.map((member) => {
                          const label = member.user.name || member.user.email;
                          return (
                            <li key={member.user.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                              <span className="min-w-0 truncate">{label} <span className="text-xs text-slate-500">{member.user.email}</span></span>
                              {member.role === 'owner' ? (
                                <span className="text-xs text-slate-400">Propietario</span>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <select aria-label={`Rol de ${label}`} value={member.role} onChange={(event) => void updateMemberRole(member.user.id, event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
                                    <option value="commenter">Comentarista</option>
                                    <option value="viewer">Lector</option>
                                    <option value="editor">Editor</option>
                                  </select>
                                  <button type="button" className="text-xs text-rose-300" onClick={() => requestRemoveMember(member.user.id, label)}>Quitar</button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                        {spaceMembers.length === 0 ? <li className="text-sm text-slate-400">Cargando miembros…</li> : null}
                      </ul>
                    </div>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-slate-400">Solo la persona propietaria del espacio puede invitar a nuevos colaboradores.</p>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {activityRoute ? (
          <section className="space-y-6">
            <OnboardingTip id="activity" title="Revisa la actividad y la papelera">
              <p>Aquí ves quién hizo cambios recientes y puedes restaurar o eliminar definitivamente documentos de la papelera.</p>
            </OnboardingTip>
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold">Actividad reciente</h2>
                  <button type="button" onClick={() => void loadActivity()} className="text-xs text-slate-400 hover:text-slate-200">Actualizar</button>
                </div>
                {loadingActivity ? <p className="mt-3 text-sm text-slate-400">Cargando…</p> : null}
                <ul className="mt-4 space-y-3">
                  {activityItems.map((item) => (
                    <li key={item.id} className="text-sm">
                      <p>
                        <span className="text-slate-200">{item.label}</span>
                        {item.target?.title ? <span className="text-slate-400"> <span aria-hidden="true">·</span> {item.target.title}</span> : null}
                        {item.target?.name ? <span className="text-slate-400"> <span aria-hidden="true">·</span> {item.target.name}</span> : null}
                      </p>
                      <p className="text-xs text-slate-400">
                        {item.actor?.name ?? 'Sistema'} <span aria-hidden="true">·</span> {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </li>
                  ))}
                  {!loadingActivity && activityItems.length === 0 ? (
                    <li className="text-sm text-slate-400">No hay actividad reciente.</li>
                  ) : null}
                </ul>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold">Papelera</h2>
                  <button type="button" onClick={() => void loadTrash()} className="text-xs text-slate-400 hover:text-slate-200">Actualizar</button>
                </div>
                {loadingTrash ? <p className="mt-3 text-sm text-slate-400">Cargando…</p> : null}
                <ul className="mt-4 divide-y divide-slate-800">
                  {trashItems.map((item) => (
                    <li key={item.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{item.title || 'Sin título'}</p>
                          <p className="text-xs text-slate-400">
                            Eliminado {new Date(item.deletedAt).toLocaleString()} {item.deletedBy ? `por ${item.deletedBy}` : ''}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          {item.canRestore ? (
                            <button type="button" aria-label={`Restaurar ${item.title || 'documento sin título'}`} onClick={() => void restoreTrashItem(item.id)} className="text-xs text-[#b7cbbd]">Restaurar</button>
                          ) : null}
                          {item.canPurge ? (
                            <button type="button" aria-label={`Eliminar definitivamente ${item.title || 'documento sin título'}`} onClick={() => requestPurgeTrashItem(item)} className="text-xs text-rose-300">Eliminar definitivo</button>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  ))}
                  {!loadingTrash && trashItems.length === 0 ? (
                    <li className="py-3 text-sm text-slate-400">La papelera está vacía.</li>
                  ) : null}
                </ul>
              </section>
            </div>
          </section>
        ) : null}

        {profileRoute ? (
          <section className="space-y-6">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-4">
                  <Avatar name={profileName || user.name || user.email} src={profileAvatarUrl || user.avatar_url} size={64} />
                  <div className="min-w-0">
                    <p className="text-sm text-slate-400">Mi perfil</p>
                    <h2 className="break-words text-xl font-semibold">{user.name || user.email}</h2>
                    <p className="break-words text-sm text-slate-400">{user.email}</p>
                  </div>
                </div>
                <button type="button" onClick={() => navigate('/app/espacios')} className="btn-secondary btn-sm">Gestionar espacios</button>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm text-slate-300">
                  <span className="mb-1 block">Nombre</span>
                  <input aria-label="Nombre de perfil" value={profileName} onChange={(event) => setProfileName(event.target.value)} className="input-base py-2.5 text-sm" />
                  <span className="mt-1 block text-xs text-slate-400">Se muestra en documentos y comentarios. Puedes cambiarlo cuando quieras.</span>
                </label>
                <div className="block text-sm text-slate-300">
                  <span className="mb-1 block">Foto de perfil (opcional)</span>
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-300">
                    <span>{profileAvatarUrl ? 'Cambiar imagen local' : 'Elegir imagen local'}</span>
                    <input
                      aria-label="Subir foto de perfil"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => {
                        void handleAvatarFile(event.target.files?.[0]);
                        event.target.value = '';
                      }}
                    />
                    <span className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-200">Archivo</span>
                  </label>
                  <p className="mt-1 text-xs text-slate-400">JPG, PNG o WebP. Se recorta al centro como cuadrado y se guarda en tu cuenta; no se usa una URL externa.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" className="btn-primary btn-sm" onClick={() => void saveProfile()}>Guardar perfil</button>
                {profileAvatarUrl ? (
                  <button type="button" className="btn-secondary btn-sm" onClick={() => { setProfileAvatarUrl(''); setProfileStatus('Se quitará la foto al guardar (quedará el avatar con tus iniciales).'); }}>Quitar foto</button>
                ) : null}
                <span className="text-xs text-slate-400">Vista previa actual: avatar {profileAvatarUrl ? 'con foto' : 'con iniciales'}.</span>
              </div>
              {profileStatus ? <p role="status" className="mt-2 text-sm text-slate-300">{profileStatus}</p> : null}
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="text-lg font-semibold">Cambiar contraseña</h2>
                <p className="mt-1 text-xs text-slate-400">Mínimo 8 caracteres, sin parecerse a tu nombre o correo.</p>
                <div className="mt-4 space-y-3">
                  <label className="block text-sm text-slate-300">Contraseña actual
                    <input aria-label="Contraseña actual" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="input-base mt-1 py-2 text-sm" autoComplete="current-password" />
                  </label>
                  <label className="block text-sm text-slate-300">Nueva contraseña
                    <input aria-label="Nueva contraseña" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="input-base mt-1 py-2 text-sm" autoComplete="new-password" />
                  </label>
                  <label className="block text-sm text-slate-300">Repetir nueva contraseña
                    <input aria-label="Repetir nueva contraseña" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="input-base mt-1 py-2 text-sm" autoComplete="new-password" />
                  </label>
                  <button type="button" disabled={!currentPassword || !newPassword || !confirmPassword} onClick={() => void changePassword()} className="btn-primary btn-sm disabled:opacity-45">Actualizar contraseña</button>
                  {passwordStatus ? <p role="status" className="text-sm text-slate-300">{passwordStatus}</p> : null}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="text-lg font-semibold">Cambiar correo</h2>
                <p className="mt-1 text-xs text-slate-400">Te enviaremos un enlace de confirmación al nuevo correo.</p>
                <div className="mt-4 space-y-3">
                  <label className="block text-sm text-slate-300">Correo actual
                    <input aria-label="Correo actual" value={user.email} readOnly className="input-base mt-1 py-2 text-sm opacity-75" />
                  </label>
                  <label className="block text-sm text-slate-300">Nuevo correo
                    <input aria-label="Nuevo correo" type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} className="input-base mt-1 py-2 text-sm" autoComplete="email" />
                  </label>
                  <label className="block text-sm text-slate-300">Contraseña actual
                    <input aria-label="Contraseña para cambiar correo" type="password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} className="input-base mt-1 py-2 text-sm" autoComplete="current-password" />
                  </label>
                  <button type="button" disabled={!newEmail.trim() || !emailPassword} onClick={() => void requestEmailChange()} className="btn-primary btn-sm disabled:opacity-45">Enviar enlace</button>
                  {emailStatus ? <p role="status" className="text-sm text-slate-300">{emailStatus}</p> : null}
                </div>
              </section>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="text-lg font-semibold">{t('profile.exportTitle')}</h2>
                <p className="mt-1 text-xs text-slate-400">{t('profile.exportLead')}</p>
                <button type="button" onClick={() => void exportAccountData()} className="btn-secondary btn-sm mt-4">
                  {t('profile.exportButton')}
                </button>
              </section>
              <section className="rounded-2xl border border-rose-400/30 bg-rose-950/20 p-5">
                <h2 className="text-lg font-semibold">{t('profile.deleteTitle')}</h2>
                <p className="mt-1 text-xs text-slate-400">{t('profile.deleteLead')}</p>
                <label className="mt-3 block text-sm text-slate-300">
                  {t('profile.deletePassword')}
                  <input
                    aria-label={t('profile.deletePassword')}
                    type="password"
                    value={deleteAccountPassword}
                    onChange={(event) => setDeleteAccountPassword(event.target.value)}
                    className="input-base mt-1 py-2 text-sm"
                    autoComplete="current-password"
                  />
                </label>
                <button
                  type="button"
                  disabled={!deleteAccountPassword}
                  onClick={requestDeleteAccount}
                  className="btn-secondary btn-sm mt-3 border-rose-400/40 text-rose-200 disabled:opacity-45"
                >
                  {t('profile.deleteButton')}
                </button>
                {accountStatus ? <p role="status" className="mt-2 text-sm text-slate-300">{accountStatus}</p> : null}
              </section>
            </div>
          </section>
        ) : null}
      </AppShell>

      <ConfirmDialog
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title ?? ''}
        message={confirmDialog?.message ?? ''}
        confirmLabel={confirmDialog?.confirmLabel ?? 'Confirmar'}
        destructive={confirmDialog?.destructive}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => confirmDialog?.onConfirm()}
      />
      {paletteOpen ? <CommandPalette open onClose={() => setPaletteOpen(false)} actions={commandActions} /> : null}
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  );
}

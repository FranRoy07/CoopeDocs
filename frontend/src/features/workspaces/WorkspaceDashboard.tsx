import { useCallback, useEffect, useRef, useState } from 'react';
import CloudEditor from '../collaboration/CloudEditor';
import CollectionDesigner from '../designer/CollectionDesigner';
import type { CollectionDesign, TemplateSpec } from '../designer/designerModel';
import { apiRequest } from '../../lib/api';
import { getPendingGuestDocuments } from '../../lib/importGuestDocuments';
import { TEMPLATE_CARDS } from '../../lib/templateCatalog';
import { goBackOr, navigateTo } from '../../lib/navigation';
import Avatar, { BrandMark } from '../../components/Avatar';
import AdminPanel from '../admin/AdminPanel';
import ThemePicker from '../theme/ThemePicker';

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
          const maxSide = 256;
          const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
          const width = Math.max(1, Math.round(image.naturalWidth * scale));
          const height = Math.max(1, Math.round(image.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext('2d');
          if (!context) {
            resolve(source);
            return;
          }
          context.drawImage(image, 0, 0, width, height);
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
  const adminRoute = path === '/app/admin';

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
  const [activeDocument, setActiveDocument] = useState<ActiveDocument | null>(null);
  const [designer, setDesigner] = useState<DesignerState | null>(null);
  const [message, setMessage] = useState('');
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
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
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
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudieron cargar los workspaces.');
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
          setMessage(
            error instanceof Error ? error.message : 'No se pudieron cargar los workspaces.',
          );
        }
      }
    };
    void loadWorkspaces();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    const loadWorkspace = async () => {
      try {
        const [loadedCollections, loadedDocuments] = await Promise.all([
          apiRequest<Collection[]>(`/api/v1/workspaces/${workspaceId}/collections/`),
          apiRequest<{ results: DocumentRecord[] }>(
            `/api/v1/documents/?workspace=${encodeURIComponent(workspaceId)}`,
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
        setInvitations(loadedInvitations);
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : 'No se pudo cargar el workspace.');
        }
      }
    };
    void loadWorkspace();
    return () => {
      active = false;
    };
  }, [workspaceId, workspaces]);

  const workspace = workspaces.find((item) => item.id === workspaceId);

  const createWorkspace = async () => {
    try {
      const result = await apiRequest<Workspace>('/api/v1/workspaces/', {
        method: 'POST',
        body: JSON.stringify({ name: newWorkspace }),
      });
      setNewWorkspace('');
      await refreshWorkspaces();
      setWorkspaceId(result.id);
      setMessage('Workspace creado.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo crear el workspace.');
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
      setMessage('Documento creado.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo crear el documento.');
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
      setMessage('Invitación enviada por correo.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo enviar la invitación.');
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
      setMessage('Invitación revocada.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo revocar la invitación.');
    }
  };

  const openDesigner = (targetCollectionId = collectionId) => {
    if (!targetCollectionId) return;
    navigate(`/app/colecciones/${targetCollectionId}/diseno`);
  };

  const renameCollection = async (collection: Collection) => {
    const nextName = (collectionNames[collection.id] ?? collection.name).trim();
    if (!nextName) {
      setMessage('El nombre de la colección no puede estar vacío.');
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
      setMessage('Colección renombrada.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo renombrar la colección.');
    }
  };

  const createCollection = async () => {
    if (!workspaceId) return;
    const name = newCollectionName.trim();
    if (!name) {
      setMessage('Escribe un nombre para la nueva colección.');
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
      setMessage('Colección creada.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo crear la colección.');
    }
  };

  const loadTrash = async (wsId = workspaceId) => {
    if (!wsId) { setTrashItems([]); return; }
    setLoadingTrash(true);
    try {
      const res = await apiRequest<{ results: TrashItem[] }>(`/api/v1/workspaces/${wsId}/trash/`);
      setTrashItems(res.results);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo cargar la papelera.');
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
      setMessage(error instanceof Error ? error.message : 'No se pudo cargar la actividad.');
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
      setMessage('Documento restaurado.');
      await Promise.all([loadTrash(), loadActivity(), refreshWorkspaces()]);
      // refresh docs list
      if (workspaceId) {
        const loadedDocuments = await apiRequest<{ results: DocumentRecord[] }>(
          `/api/v1/documents/?workspace=${encodeURIComponent(workspaceId)}`,
        );
        setDocuments(loadedDocuments.results);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo restaurar el documento.');
    }
  };

  const purgeTrashItem = async (documentId: string) => {
    try {
      await apiRequest(`/api/v1/documents/${documentId}/purge/`, { method: 'DELETE' });
      setMessage('Documento eliminado definitivamente.');
      await Promise.all([loadTrash(), loadActivity()]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo eliminar definitivamente.');
    }
  };

  const runSearch = async (page = 1, append = false) => {
    if (!workspaceId || !searchQuery.trim()) {
      setSearchResults([]);
      setSearchTotal(0);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    try {
      const params = new URLSearchParams();
      params.set('q', searchQuery.trim());
      params.set('page', String(page));
      params.set('per_page', '10');
      params.set('order', searchOrder);
      if (searchCollection) params.set('collection_id', searchCollection);
      if (searchAuthor.trim()) params.set('author', searchAuthor.trim());
      if (searchDateFrom) params.set('date_from', searchDateFrom);
      const result = await apiRequest<SearchResponse>(
        `/api/v1/workspaces/${workspaceId}/search/?${params.toString()}`,
      );
      setSearchResults((current) => (append ? [...current, ...result.results] : result.results));
      setSearchTotal(result.total ?? result.results.length);
      setSearchPage(result.page ?? page);
      setHasSearched(true);
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo ejecutar la búsqueda.');
    } finally {
      setSearching(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout/', { method: 'POST', body: '{}' });
      onLogout();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo cerrar sesión.');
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
    } catch (err) {
      setProfileStatus(err instanceof Error ? err.message : 'No se pudo actualizar el perfil.');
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
      setProfileStatus('Foto lista. Guardá el perfil para aplicarla.');
    } catch (err) {
      setProfileStatus(err instanceof Error ? err.message : 'No se pudo preparar la foto.');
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
          setMessage('');
        }
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : 'No se pudo abrir el diseñador.');
          navigate('/app/colecciones', { replace: true });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [designerRouteId, designer?.collection.id, navigate]);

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
        setMessage(error instanceof Error ? error.message : 'No se pudo abrir el documento.');
        navigate('/app', { replace: true });
      });
    return () => {
      active = false;
    };
  }, [docRouteId, activeDocument?.id, documents, workspaceId, navigate]);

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
          workspaceName={workspaces.find((w) => w.id === routedActiveDocument.workspaceId)?.name ?? workspace?.name}
          collectionName={collections.find((c) => c.id === routedActiveDocument.collectionId)?.name}
          currentUserId={user.id}
          initialState={routedActiveDocument.initialState}
          onOpenCopy={(document) => {
            setActiveDocument(document);
            navigate(`/app/doc/${document.id}`, { replace: true });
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

  const pendingGuestDocs = getPendingGuestDocuments().length;

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-8">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => { navigate('/app'); }} className="flex items-center gap-3 text-left" aria-label="Ir al inicio">
            <BrandMark size={40} />
            <div className="hidden sm:block">
              <p className="font-semibold tracking-tight">CoopeDocs</p>
              <p className="text-xs text-slate-400">Inicio</p>
            </div>
          </button>
          <div className="hidden h-8 w-px bg-slate-800 sm:block" aria-hidden="true" />
          <Avatar name={user.name || user.email} src={user.avatar_url} size={36} />
          <div>
            <p className="text-sm text-slate-400">Sesión iniciada</p>
            <h1 className="text-xl font-semibold">{user.name || user.email}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={!profileRoute && !collectionsRoute ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} style={!profileRoute && !collectionsRoute ? undefined : { borderColor: 'var(--app-accent)', color: 'var(--app-text)' }} onClick={() => navigate('/app')}>Inicio</button>
          <button type="button" className={profileRoute ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} style={profileRoute ? undefined : { borderColor: 'var(--app-accent)', color: 'var(--app-text)' }} onClick={() => navigate('/app/perfil')}>Mi perfil</button>
          <ThemePicker compact />
          {user.is_staff ? (
            <button type="button" onClick={() => navigate('/app/admin')} className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--app-accent)', color: 'var(--app-text)', backgroundColor: 'color-mix(in srgb, var(--app-accent) 10%, transparent)' }}>
              Administración
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--app-accent)', color: 'var(--app-text)', backgroundColor: 'color-mix(in srgb, var(--app-accent) 10%, transparent)' }}
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      {collectionsRoute ? (
        <section className="mt-8 space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-slate-400">Editar colecciones</p>
                <h2 className="mt-1 text-2xl font-semibold">Carpetas de {workspace?.name ?? 'tu espacio'}</h2>
                <p className="mt-2 text-sm text-slate-400">Las colecciones agrupan documentos. Podés renombrarlas o crear una nueva.</p>
              </div>
              <button type="button" onClick={() => navigate('/app')} className="btn-ghost btn-sm">← Volver al panel</button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 max-w-2xl">
              <label className="block text-sm text-slate-300">
                <span className="mb-1 block">Espacio</span>
                <select aria-label="Workspace de colecciones" value={workspaceId} onChange={(e) => { setWorkspaceId(e.target.value); setCollections([]); setDocuments([]); setCollectionId(''); }} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
              <div className="flex items-end gap-2">
                <label className="block flex-1 text-sm text-slate-300">
                  <span className="mb-1 block">Nueva colección</span>
                  <input aria-label="Nombre de la nueva colección" value={newCollectionName} onChange={(e) => setNewCollectionName(e.target.value)} placeholder="Ej.: Recetas, Proyectos..." className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm" />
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
                    onChange={(e) => setCollectionNames((current) => ({ ...current, [collection.id]: e.target.value }))}
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                  <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">plantilla: {collection.template_key}</span>
                  <button type="button" onClick={() => void renameCollection(collection)} className="btn-secondary btn-sm">Renombrar</button>
                  <button type="button" onClick={() => openDesigner(collection.id)} className="btn-ghost btn-sm">Diseñar componentes</button>
                </li>
              ))}
              {collections.length === 0 ? (
                <li className="text-sm text-slate-400">Todavía no hay colecciones en este espacio.</li>
              ) : null}
            </ul>
          </div>
        </section>
      ) : !profileRoute ? (
        <section className="mt-8 space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6">
            <p className="text-sm text-slate-400">Inicio</p>
            <h2 className="mt-1 text-2xl font-semibold">¿Qué querés crear hoy?</h2>
            <p className="mt-2 text-sm text-slate-400">Elegí una plantilla y empezá a trabajar en tu espacio.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 max-w-2xl">
              <label className="block text-sm text-slate-300">
                <span className="mb-1 block">Espacio</span>
                <select aria-label="Workspace" value={workspaceId} onChange={(e) => { setWorkspaceId(e.target.value); setCollections([]); setDocuments([]); }} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
              <label className="block text-sm text-slate-300">
                <span className="mb-1 block">Carpeta</span>
                <select aria-label="Colección" value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm">
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => navigate('/app/colecciones')} className="btn-secondary btn-sm">Editar colecciones</button>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {TEMPLATE_CARDS.map((card) => (
                <button key={card.key} type="button" onClick={() => {
                  if (!workspaceId || !collectionId) { setMessage('Selecciona un espacio y una carpeta.'); return; }
                  void (async () => {
                    try {
                      const res = await apiRequest<{ id: string; title: string }>('/api/v1/documents/', { method: 'POST', body: JSON.stringify({ workspace: workspaceId, collection: collectionId, title: card.sampleTitle, item_type: card.key }) });
                      const created: DocumentRecord = { id: res.id, workspace: workspaceId, collection: collectionId, item_type: card.key, title: res.title || card.sampleTitle };
                      setDocuments((current) => [created, ...current]);
                      setMessage('Documento creado.');
                      setActiveDocument({ id: res.id, title: created.title, templateKey: card.key, workspaceId, collectionId });
                      navigate(`/app/doc/${res.id}`);
                    } catch (err) { setMessage(err instanceof Error ? err.message : 'No se pudo crear el documento.'); }
                  })();
                }} className="group rounded-2xl border border-slate-800 bg-slate-950/50 p-4 text-left transition hover:border-[#6f8f77] hover:bg-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-slate-800 text-xl" aria-hidden="true">{card.icon}</span>
                    <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">{card.category}</span>
                  </div>
                  <h3 className="mt-3 font-semibold text-slate-100">{card.name}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-400">{card.description}</p>
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : (
      <>
      <section className="mt-8 rounded-3xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar name={profileName || user.name || user.email} src={profileAvatarUrl || user.avatar_url} size={64} />
            <div>
              <p className="text-sm text-slate-400">Mi perfil</p>
              <h2 className="text-xl font-semibold">{user.name || user.email}</h2>
              <p className="text-sm text-slate-400">{user.email}</p>
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-slate-300">
            <span className="mb-1 block">Nombre</span>
            <input aria-label="Nombre de perfil" value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm" />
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
                onChange={(e) => {
                  void handleAvatarFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <span className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-200">Archivo</span>
            </label>
            <p className="mt-1 text-xs text-slate-400">JPG, PNG o WebP. La imagen se guarda en tu cuenta, no se usa una URL externa.</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary btn-sm" onClick={() => void saveProfile()}>Guardar perfil</button>
          {profileAvatarUrl ? (
            <button type="button" className="btn-secondary btn-sm" onClick={() => { setProfileAvatarUrl(''); setProfileStatus('Se quitará la foto al guardar (quedará el avatar con tus iniciales).'); }}>Quitar foto</button>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-slate-400">Si no cargás una foto, se muestran tus iniciales. El cambio se ve en el encabezado al guardar.</p>
        {profileStatus ? <p role="status" className="mt-2 text-sm text-slate-300">{profileStatus}</p> : null}
      </section>
      {pendingGuestDocs > 0 && onImportLocalDocs ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          <span>Tienes {pendingGuestDocs} documento(s) creado(s) en modo invitado pendiente(s) de importar.</span>
          <button type="button" onClick={onImportLocalDocs} className="rounded-lg bg-amber-300 px-3 py-2 font-semibold text-slate-950">
            Importar ahora
          </button>
        </div>
      ) : null}

      <section className="mt-8 grid gap-6 md:grid-cols-[1fr_2fr]">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="font-semibold">Workspaces</h2>
          <select
            aria-label="Workspace"
            value={workspaceId}
            onChange={(event) => {
              setWorkspaceId(event.target.value);
              setCollections([]);
              setDocuments([]);
              setInvitations([]);
              setSearchResults([]);
              setHasSearched(false);
              setSearchTotal(0);
              setSearchPage(1);
              setTrashItems([]);
              setActivityItems([]);
            }}
            className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
          >
            <option value="">Selecciona un workspace</option>
            {workspaces.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <div className="mt-4 flex gap-2">
            <input
              aria-label="Nuevo workspace"
              value={newWorkspace}
              onChange={(event) => setNewWorkspace(event.target.value)}
              placeholder="Nombre"
              className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <button type="button" onClick={() => void createWorkspace()} className="text-sm text-[#b7cbbd]">
              Crear
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{workspace?.name ?? 'Documentos'}</h2>
            {workspace ? <span className="text-xs text-slate-400">Rol: {workspace.role}</span> : null}
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
            <input
              aria-label="Título del nuevo documento"
              value={newDocument}
              onChange={(event) => setNewDocument(event.target.value)}
              placeholder="Título"
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              aria-label="Colección"
              value={collectionId}
              onChange={(event) => setCollectionId(event.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            >
              {collections.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!newDocument.trim() || !collectionId}
              onClick={() => void createDocument()}
              className="btn-primary btn-sm disabled:opacity-45"
            >
              Nuevo documento
            </button>
            <button
              type="button"
              disabled={!workspaceId}
              onClick={() => navigate('/app/colecciones')}
              className="rounded-lg border border-[#6f8f77]/60 px-3 py-2 text-sm text-[#d7e5da] disabled:opacity-40"
            >
              Editar colecciones
            </button>
          </div>
          <ul className="mt-5 divide-y divide-slate-800">
            {documents.map((document) => (
              <li key={document.id} className="flex items-center justify-between gap-3 py-3">
                <span>{document.title || 'Sin título'}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDocument({
                        id: document.id,
                        title: document.title,
                        templateKey: document.item_type,
                        workspaceId: document.workspace,
                        collectionId: document.collection,
                      });
                      navigate(`/app/doc/${document.id}`);
                    }}
                    className="text-sm text-[#b7cbbd]"
                  >
                    Abrir
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiRequest(`/api/v1/documents/${document.id}/`, { method: 'DELETE' });
                        setDocuments((current) => current.filter((d) => d.id !== document.id));
                        setMessage('Documento enviado a la papelera.');
                        await Promise.all([loadTrash(), loadActivity()]);
                      } catch (error) {
                        setMessage(error instanceof Error ? error.message : 'No se pudo eliminar el documento.');
                      }
                    }}
                    aria-label={`Enviar ${document.title || 'documento sin título'} a la papelera`}
                    className="text-xs text-rose-300"
                  >
                    Papelera
                  </button>
                </div>
              </li>
            ))}
            {documents.length === 0 ? (
              <li className="py-3 text-sm text-slate-400">No hay documentos todavía.</li>
            ) : null}
          </ul>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Búsqueda avanzada</h2>
          {hasSearched ? <span className="text-xs text-slate-400">{searchTotal} resultado(s)</span> : null}
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2 lg:grid-cols-5">
          <input
            ref={searchInputRef}
            aria-label="Buscar documentos"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') void runSearch(1); }}
            placeholder="Buscar por título o contenido (Ctrl+K)"
            className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm lg:col-span-2"
          />
          <select
            aria-label="Filtro colección"
            value={searchCollection}
            onChange={(event) => setSearchCollection(event.target.value)}
            className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">Todas las colecciones</option>
            {collections.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
          <input
            aria-label="Filtro autor"
            value={searchAuthor}
            onChange={(event) => setSearchAuthor(event.target.value)}
            placeholder="Autor"
            className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <select
            aria-label="Ordenar por"
            value={searchOrder}
            onChange={(event) => setSearchOrder(event.target.value as 'relevance' | 'date' | 'name' | 'visits')}
            className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="relevance">Relevancia</option>
            <option value="date">Fecha</option>
            <option value="name">Nombre</option>
            <option value="visits">Actualización</option>
          </select>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            aria-label="Fecha desde"
            type="date"
            value={searchDateFrom}
            onChange={(event) => setSearchDateFrom(event.target.value)}
            className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={!workspaceId || !searchQuery.trim() || searching}
            onClick={() => void runSearch(1)}
            className="rounded-lg bg-[#5f7f67] hover:bg-[#6a8b72] px-3 py-2 text-sm font-semibold text-[#f3f7f4] border border-[#6f8f77] transition-colors disabled:opacity-40"
          >
            {searching ? 'Buscando…' : 'Buscar'}
          </button>
          {hasSearched ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchAuthor('');
                setSearchDateFrom('');
                setSearchCollection('');
                setSearchOrder('relevance');
                setSearchResults([]);
                setSearchTotal(0);
                setHasSearched(false);
                setSearchPage(1);
              }}
              className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300"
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
                      <p className="font-medium" dangerouslySetInnerHTML={{ __html: result.title }} />
                      <p className="text-xs text-slate-400">
                        {result.collection || 'Sin colección'} <span aria-hidden="true">·</span> {new Date(result.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDocument({
                          id: result.id,
                          title: result.plainTitle || result.title.replace(/<[^>]+>/g, ''),
                          templateKey: result.itemType,
                          workspaceId,
                          collectionId: result.collectionId || collectionId,
                        });
                        navigate(`/app/doc/${result.id}`);
                      }}
                      className="text-sm text-[#b7cbbd]"
                    >
                      Abrir
                    </button>
                  </div>
                  {result.snippet ? (
                    <p
                      className="mt-1 text-sm text-slate-300"
                      dangerouslySetInnerHTML={{ __html: result.snippet }}
                    />
                  ) : null}
                </li>
              ))}
              {searchResults.length === 0 ? (
                <li className="py-3 text-sm text-slate-400">No hay documentos disponibles.</li>
              ) : null}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={searchPage <= 1 || searching}
                onClick={() => void runSearch(searchPage - 1)}
                className="rounded border border-slate-700 px-3 py-1 text-sm disabled:opacity-40"
              >
                Anterior
              </button>
              <span className="text-xs text-slate-400">Página {searchPage}</span>
              <button
                type="button"
                disabled={searching || searchPage * 10 >= searchTotal}
                onClick={() => void runSearch(searchPage + 1)}
                className="rounded border border-slate-700 px-3 py-1 text-sm disabled:opacity-40"
              >
                Siguiente
              </button>
              <button
                type="button"
                disabled={searching || searchResults.length >= searchTotal}
                onClick={() => void runSearch(Math.floor(searchResults.length / 10) + 1, true)}
                className="rounded border border-[#6f8f77]/60 px-3 py-1 text-sm text-[#d7e5da] disabled:opacity-45 hover:bg-[#5f7f67]/10"
              >
                Cargar más
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Papelera</h2>
            <button type="button" onClick={() => void loadTrash()} className="text-xs text-slate-400 hover:text-slate-200">
              Actualizar
            </button>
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
                      <button type="button" aria-label={`Restaurar ${item.title || 'documento sin título'}`} onClick={() => void restoreTrashItem(item.id)} className="text-xs text-[#b7cbbd]">
                        Restaurar
                      </button>
                    ) : null}
                    {item.canPurge ? (
                      <button type="button" aria-label={`Eliminar definitivamente ${item.title || 'documento sin título'}`} onClick={() => { if (window.confirm(`¿Eliminar definitivamente "${item.title || 'Sin título'}"? Esta acción no se puede deshacer.`)) void purgeTrashItem(item.id); }} className="text-xs text-rose-300">
                        Eliminar definitivo
                      </button>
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

        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Actividad reciente</h2>
            <button type="button" onClick={() => void loadActivity()} className="text-xs text-slate-400 hover:text-slate-200">
              Actualizar
            </button>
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
      </section>

      {workspace?.role === 'owner' ? (
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="font-semibold">Invitar a un workspace</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              aria-label="Correo de invitación"
              type="email"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              placeholder="correo@ejemplo.com"
              className="min-w-60 flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              aria-label="Rol de invitación"
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="commenter">Commenter</option>
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
            <button
              type="button"
              disabled={!inviteEmail.trim()}
              onClick={() => void sendInvitation()}
              className="rounded-lg bg-[#5f7f67] hover:bg-[#6a8b72] px-3 py-2 text-sm font-semibold text-[#f3f7f4] border border-[#6f8f77] transition-colors disabled:opacity-40"
            >
              Enviar invitación
            </button>
          </div>
          <ul className="mt-4 space-y-2">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{invitation.email} <span aria-hidden="true">·</span> {invitation.role} <span aria-hidden="true">·</span> {invitation.status}</span>
                {invitation.status === 'pending' ? (
                  <button
                    type="button"
                    onClick={() => void revokeInvitation(invitation.id)}
                    className="text-xs text-rose-300"
                  >
                    Revocar
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      </>
      )}
      {message ? <p role="status" className="mt-5 text-sm text-slate-300">{message}</p> : null}
    </main>
  );
}





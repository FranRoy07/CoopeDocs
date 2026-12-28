import { useEffect, useRef, useState } from 'react';
import CloudEditor from '../collaboration/CloudEditor';
import CollectionDesigner from '../designer/CollectionDesigner';
import type { CollectionDesign, TemplateSpec } from '../designer/designerModel';
import { apiRequest } from '../../lib/api';
import { getPendingGuestDocuments } from '../../lib/importGuestDocuments';
import { TEMPLATE_CARDS } from '../../lib/templateCatalog';
import AdminPanel from '../admin/AdminPanel';
import ThemePicker from '../theme/ThemePicker';

interface AuthUser {
  id: string;
  email: string;
  name: string;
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

export default function WorkspaceDashboard({
  user,
  onLogout,
  onImportLocalDocs,
}: {
  user: AuthUser;
  onLogout: () => void;
  onImportLocalDocs?: () => void;
}) {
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
  const [showAdmin, setShowAdmin] = useState(false);
  const [section, setSection] = useState<'home' | 'profile'>('home');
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

  const openDesigner = async () => {
    if (!collectionId) return;
    try {
      const [catalog, collection] = await Promise.all([
        apiRequest<TemplateSpec[]>('/api/v1/templates/'),
        apiRequest<CollectionDesign>(`/api/v1/collections/${collectionId}/`),
      ]);
      const template = catalog.find((item) => item.key === collection.template_key);
      if (!template) throw new Error('La plantilla de esta colección no está registrada.');
      setDesigner({ collection, template });
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo abrir el diseñador.');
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

  if (showAdmin && user.is_staff) {
    return <AdminPanel onClose={() => setShowAdmin(false)} />;
  }

  if (designer) {
    return (
      <CollectionDesigner
        collection={designer.collection}
        template={designer.template}
        canEdit={workspace?.role === 'owner'}
        onPublished={(updated) =>
          setDesigner((current) =>
            current ? { ...current, collection: updated } : current,
          )
        }
        onClose={() => {
          setDesigner(null);
          void refreshWorkspaces();
        }}
      />
    );
  }

  if (activeDocument) {
    return (
      <CloudEditor
        key={activeDocument.id}
        documentId={activeDocument.id}
        title={activeDocument.title}
        templateKey={activeDocument.templateKey}
        workspaceId={activeDocument.workspaceId}
        collectionId={activeDocument.collectionId}
        workspaceName={workspace?.name}
        collectionName={collections.find((c) => c.id === activeDocument.collectionId)?.name}
        currentUserId={user.id}
        initialState={activeDocument.initialState}
        onOpenCopy={setActiveDocument}
        onClose={() => {
          setActiveDocument(null);
          void refreshWorkspaces();
        }}
      />
    );
  }

  const pendingGuestDocs = getPendingGuestDocuments().length;

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-5xl px-6 py-8">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => { setSection('home'); setActiveDocument(null); setShowAdmin(false); }} className="flex items-center gap-3 text-left" aria-label="Ir al inicio">
            <div aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-[#5f966f] text-sm font-bold text-[#f3f7f4]">CD</div>
            <div className="hidden sm:block">
              <p className="font-semibold tracking-tight">CoopeDocs</p>
              <p className="text-xs text-slate-400">Inicio</p>
            </div>
          </button>
          <div className="hidden h-8 w-px bg-slate-800 sm:block" aria-hidden="true" />
          <img
            src={`https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(user.name || user.email)}&backgroundColor=5f966f&textColor=f3f7f4`}
            alt=""
            className="size-9 rounded-xl border border-slate-700 bg-slate-800"
          />
          <div>
            <p className="text-sm text-slate-400">Sesión iniciada</p>
            <h1 className="text-xl font-semibold">{user.name || user.email}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={section === 'home' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setSection('home')}>Inicio</button>
          <button type="button" className={section === 'profile' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setSection('profile')}>Mi perfil</button>
          <ThemePicker compact />
          {user.is_staff ? (
            <button type="button" onClick={() => setShowAdmin(true)} className="rounded-lg border border-[#6f8f77]/60 px-3 py-2 text-sm text-[#d7e5da]">
              Administración
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm"
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      {section === 'home' ? (
        <section className="mt-8 space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6">
            <p className="text-sm text-slate-400">Inicio</p>
            <h2 className="mt-1 text-2xl font-semibold">¿Qué querés crear hoy?</h2>
            <p className="mt-2 text-sm text-slate-400">Elegí una plantilla y empezá a trabajar en tu espacio.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className="text-sm text-slate-300">Espacio
                <select aria-label="Workspace" value={workspaceId} onChange={(e) => { setWorkspaceId(e.target.value); setCollections([]); setDocuments([]); }} className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
              <label className="text-sm text-slate-300">Carpeta
                <select aria-label="Colección" value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2">
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {TEMPLATE_CARDS.map((card) => (
                <button key={card.key} type="button" onClick={() => {
                  if (!workspaceId || !collectionId) { setMessage('Selecciona un espacio y una carpeta.'); return; }
                  void (async () => {
                    try {
                      const res = await apiRequest<{ id: string; title: string }>('/api/v1/documents/', { method: 'POST', body: JSON.stringify({ workspace: workspaceId, collection: collectionId, title: card.sampleTitle, item_type: collections.find((c)=>c.id===collectionId)?.template_key ?? card.key }) });
                      await refreshWorkspaces();
                      setSection('profile');
                      setActiveDocument({ id: res.id, title: res.title || card.sampleTitle, templateKey: collections.find((c)=>c.id===collectionId)?.template_key ?? card.key, workspaceId, collectionId });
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
      {pendingGuestDocs > 0 && onImportLocalDocs ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          <span>Tienes {pendingGuestDocs} documento(s) local(es) pendientes de importar.</span>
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
              disabled={!collectionId}
              onClick={() => void openDesigner()}
              className="rounded-lg border border-[#6f8f77]/60 px-3 py-2 text-sm text-[#d7e5da] disabled:opacity-40"
            >
              Configurar colección (avanzado)
            </button>
          </div>
          <ul className="mt-5 divide-y divide-slate-800">
            {documents.map((document) => (
              <li key={document.id} className="flex items-center justify-between gap-3 py-3">
                <span>{document.title || 'Sin título'}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveDocument({
                        id: document.id,
                        title: document.title,
                        templateKey: document.item_type,
                        workspaceId: document.workspace,
                        collectionId: document.collection,
                      })
                    }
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
            {searching ? 'Buscandoâ€¦' : 'Buscar'}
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
                        {result.collection || 'Sin colección'} ? {new Date(result.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveDocument({
                          id: result.id,
                          title: result.plainTitle || result.title.replace(/<[^>]+>/g, ''),
                          templateKey: result.itemType,
                          workspaceId,
                          collectionId: result.collectionId || collectionId,
                        })
                      }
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
                <li className="py-3 text-sm text-slate-400">No se encontraron resultados.</li>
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
                  {item.target?.title ? <span className="text-slate-400"> ? {item.target.title}</span> : null}
                  {item.target?.name ? <span className="text-slate-400"> ? {item.target.name}</span> : null}
                </p>
                <p className="text-xs text-slate-400">
                  {item.actor?.name ?? 'Sistema'} ? {new Date(item.createdAt).toLocaleString()}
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
                <span>{invitation.email} ? {invitation.role} ? {invitation.status}</span>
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





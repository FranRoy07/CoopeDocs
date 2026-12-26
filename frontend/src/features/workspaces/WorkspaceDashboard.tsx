import { useEffect, useState } from 'react';
import CloudEditor from '../collaboration/CloudEditor';
import CollectionDesigner from '../designer/CollectionDesigner';
import type { CollectionDesign, TemplateSpec } from '../designer/designerModel';
import { apiRequest } from '../../lib/api';

interface AuthUser {
  id: string;
  email: string;
  name: string;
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

export default function WorkspaceDashboard({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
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

  const logout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout/', { method: 'POST', body: '{}' });
      onLogout();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo cerrar sesión.');
    }
  };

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

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-400">Sesión iniciada</p>
          <h1 className="text-2xl font-semibold">{user.name || user.email}</h1>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-lg border border-slate-700 px-3 py-2 text-sm"
        >
          Cerrar sesión
        </button>
      </header>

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
            <button type="button" onClick={() => void createWorkspace()} className="text-sm text-emerald-300">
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
              className="rounded-lg bg-emerald-400 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-40"
            >
              Nuevo documento
            </button>
            <button
              type="button"
              disabled={!collectionId}
              onClick={() => void openDesigner()}
              className="rounded-lg border border-sky-400/40 px-3 py-2 text-sm text-sky-200 disabled:opacity-40"
            >
              Diseñar colección
            </button>
          </div>
          <ul className="mt-5 divide-y divide-slate-800">
            {documents.map((document) => (
              <li key={document.id} className="flex items-center justify-between gap-3 py-3">
                <span>{document.title || 'Sin título'}</span>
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
                  className="text-sm text-sky-300"
                >
                  Abrir
                </button>
              </li>
            ))}
            {documents.length === 0 ? (
              <li className="py-3 text-sm text-slate-400">No hay documentos todavía.</li>
            ) : null}
          </ul>
        </div>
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
              className="rounded-lg bg-sky-400 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-40"
            >
              Enviar invitación
            </button>
          </div>
          <ul className="mt-4 space-y-2">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{invitation.email} · {invitation.role} · {invitation.status}</span>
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
      {message ? <p role="status" className="mt-5 text-sm text-slate-300">{message}</p> : null}
    </main>
  );
}

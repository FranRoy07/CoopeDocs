import { useEffect, useState } from 'react';

import { listGuestDocuments } from '../../lib/guestDocuments';
import { getPendingGuestDocuments, importGuestDocuments } from '../../lib/importGuestDocuments';

interface AuthUser {
  id: string;
  email: string;
  name: string;
}

interface Workspace {
  id: string;
  name: string;
}

interface Collection {
  id: string;
  name: string;
}

export default function RegisterImport({
  onClose,
  initialUser = null,
}: {
  onClose: () => void;
  initialUser?: AuthUser | null;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState(initialUser ? 'Selecciona dónde importar tus documentos locales.' : '');
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState('');
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollection, setSelectedCollection] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const guestDocuments = listGuestDocuments();

  useEffect(() => {
    if (!user) return;
    void (async () => {
      try {
        const workspacesResponse = await fetch('/api/v1/workspaces/', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!workspacesResponse.ok) throw new Error('workspaces');
        const workspaceBody = (await workspacesResponse.json()) as { results: Workspace[] };
        setWorkspaces(workspaceBody.results);
        setSelectedWorkspace(workspaceBody.results[0]?.id ?? '');
        setSelectedIds(getPendingGuestDocuments().map((document) => document.id));
      } catch {
        setStatus('No se pudieron cargar los workspaces.');
      }
    })();
  }, [user]);

  useEffect(() => {
    if (!user || !selectedWorkspace) return;
    void fetch(`/api/v1/workspaces/${selectedWorkspace}/collections/`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data: Collection[]) => {
        setCollections(data);
        setSelectedCollection(data.find((item) => item.name === 'General')?.id ?? data[0]?.id ?? '');
      })
      .catch(() => setStatus('No se pudieron cargar las colecciones.'));
  }, [selectedWorkspace, user]);

  const register = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus('Creando cuenta…');
    try {
      const csrfResponse = await fetch('/api/v1/auth/csrf/', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!csrfResponse.ok) throw new Error('csrf');
      const csrfBody = (await csrfResponse.json()) as { csrf_token: string };

      const response = await fetch('/api/v1/auth/register/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRFToken': csrfBody.csrf_token,
        },
        body: JSON.stringify({ email, password, name }),
      });
      const body = (await response.json()) as
        | { user: AuthUser }
        | { error: { message: string } };
      if (!response.ok || 'error' in body) {
        throw new Error('error' in body ? body.error.message : 'No se pudo crear la cuenta.');
      }
      setUser(body.user);
      setStatus('Cuenta creada. Elige qué documentos locales importar.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo crear la cuenta.');
    }
  };

  const importSelected = async () => {
    if (!selectedWorkspace || !selectedCollection) {
      setStatus('Selecciona un workspace y una colección.');
      return;
    }
    setImporting(true);
    setStatus('Importando documentos…');
    try {
      const selected = guestDocuments.filter((item) => selectedIds.includes(item.id) && !item.imported);
      const result = await importGuestDocuments(selected, {
        workspaceId: selectedWorkspace,
        collectionId: selectedCollection,
      });
      const parts: string[] = [];
      if (result.imported) parts.push(`${result.imported} importado(s)`);
      if (result.skipped) parts.push(`${result.skipped} ya importado(s)`);
      if (result.failed) parts.push(`${result.failed} con error`);
      setStatus(parts.length ? `${parts.join(', ')}. Las copias locales se conservan.` : 'No se seleccionaron documentos.');
    } catch {
      setStatus('La importación se interrumpió; las copias locales se conservaron.');
    } finally {
      setImporting(false);
    }
  };

  const pendingCount = guestDocuments.filter((d) => !d.imported).length;

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <button type="button" onClick={onClose} className="text-sm text-slate-400">
        Volver
      </button>
      <h1 className="mt-6 text-3xl font-semibold">{initialUser ? 'Importar documentos locales' : 'Crear cuenta'}</h1>
      {!user ? (
        <form onSubmit={register} className="mt-8 space-y-4">
          <input
            aria-label="Nombre"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3"
          />
          <input
            aria-label="Correo"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="correo@ejemplo.com"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3"
          />
          <input
            aria-label="Contraseña"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Contraseña"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3"
          />
          <button
            type="submit"
            className="rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950"
          >
            Crear cuenta
          </button>
        </form>
      ) : (
        <section className="mt-8 space-y-5">
          <p className="text-sm text-slate-400">
            {pendingCount > 0
              ? `Tienes ${pendingCount} documento(s) local(es) pendiente(s) de importar.`
              : 'No hay documentos locales pendientes, pero puedes revisar la lista.'}
          </p>
          <div>
            <label className="mb-2 block text-sm text-slate-400">Workspace</label>
            <select
              aria-label="Workspace destino"
              value={selectedWorkspace}
              onChange={(event) => setSelectedWorkspace(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3"
            >
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm text-slate-400">Colección</label>
            <select
              aria-label="Colección destino"
              value={selectedCollection}
              onChange={(event) => setSelectedCollection(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3"
            >
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="mb-3 text-sm text-slate-400">Documentos locales para importar</legend>
            {guestDocuments.length === 0 ? (
              <p className="text-sm text-slate-400">No hay documentos locales.</p>
            ) : null}
            {guestDocuments.map((document) => (
              <label key={document.id} className="flex items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(document.id)}
                  disabled={Boolean(document.imported)}
                  onChange={(event) =>
                    setSelectedIds((current) =>
                      event.target.checked
                        ? [...current, document.id]
                        : current.filter((id) => id !== document.id),
                    )
                  }
                />
                <span>
                  {document.title}
                  {document.imported ? <span className="ml-2 text-xs text-emerald-300">(ya importado)</span> : null}
                </span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            disabled={importing}
            onClick={() => void importSelected()}
            className="rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950 disabled:opacity-40"
          >
            {importing ? 'Importando…' : 'Importar seleccionados'}
          </button>
        </section>
      )}
      {status ? <p role="status" className="mt-6 text-sm text-slate-300">{status}</p> : null}
    </main>
  );
}

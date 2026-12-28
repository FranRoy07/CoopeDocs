import { useEffect, useState } from 'react';

import { listGuestDocuments } from '../../lib/guestDocuments';
import { getPendingGuestDocuments, importGuestDocuments } from '../../lib/importGuestDocuments';

interface AuthUser { id: string; email: string; name: string; }
interface Workspace { id: string; name: string; }
interface Collection { id: string; name: string; }

async function fetchCsrf(): Promise<string> {
  const res = await fetch('/api/v1/auth/csrf/', { credentials: 'include', headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await res.json()) as { csrf_token: string }).csrf_token;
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
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState(initialUser ? 'Configura tu espacio para continuar.' : '');
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState('');
  const [workspaceName, setWorkspaceName] = useState('Mi espacio');
  const [createNew, setCreateNew] = useState(false);
  const [, setCollections] = useState<Collection[]>([]);
  const [selectedCollection, setSelectedCollection] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const guestDocuments = listGuestDocuments();
  const pendingCount = guestDocuments.filter((d) => !d.imported).length;

  useEffect(() => {
    if (!user) return;
    void (async () => {
      try {
        const res = await fetch('/api/v1/workspaces/', { credentials: 'include', headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error('workspaces');
        const body = (await res.json()) as { results: Workspace[] };
        setWorkspaces(body.results);
        const first = body.results[0];
        setSelectedWorkspace(first?.id ?? '');
        setWorkspaceName(first?.name ?? 'Mi espacio');
        setCreateNew(body.results.length === 0);
        setSelectedIds(getPendingGuestDocuments().map((d) => d.id));
      } catch {
        setStatus('No se pudieron cargar tus espacios.');
      }
    })();
  }, [user]);

  useEffect(() => {
    if (!user || !selectedWorkspace || createNew) return;
    void fetch(`/api/v1/workspaces/${selectedWorkspace}/collections/`, { credentials: 'include', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: Collection[]) => {
        setCollections(data);
        setSelectedCollection(data.find((i) => i.name === 'General')?.id ?? data[0]?.id ?? '');
      })
      .catch(() => undefined);
  }, [selectedWorkspace, user, createNew]);

  const register = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus('Creando cuenta...');
    try {
      const csrf = await fetchCsrf();
      const response = await fetch('/api/v1/auth/register/', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
        body: JSON.stringify({ email, password, name }),
      });
      const body = (await response.json()) as
        | { user: AuthUser }
        | { error: { message: string; fields?: Record<string, string[] | string> } };
      if (!response.ok || 'error' in body) {
        const error = 'error' in body ? body.error : null;
        const fields = error?.fields ?? {};
        const detail =
          fields.password?.[0] ??
          fields.password ??
          fields.email?.[0] ??
          fields.email ??
          fields.name?.[0] ??
          fields.name ??
          error?.message;
        throw new Error(typeof detail === 'string' && detail ? detail : 'No se pudo crear la cuenta.');
      }
      setUser(body.user);
      setStatus('Cuenta creada. Configura tu espacio para empezar.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo crear la cuenta.');
    }
  };

  const enterWorkspace = async () => {
    setStatus('Preparando tu espacio...');
    try {
      const csrf = await fetchCsrf();
      let wsId = selectedWorkspace;
      if (createNew || !wsId) {
        const res = await fetch('/api/v1/workspaces/', {
          method: 'POST', credentials: 'include',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
          body: JSON.stringify({ name: workspaceName.trim() || 'Mi espacio' }),
        });
        if (!res.ok) throw new Error('No se pudo crear el espacio.');
        const ws = (await res.json()) as Workspace;
        wsId = ws.id;
      } else {
        const current = workspaces.find((w) => w.id === wsId);
        if (current && workspaceName.trim() && workspaceName.trim() !== current.name) {
          await fetch(`/api/v1/workspaces/${wsId}/`, {
            method: 'PATCH', credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
            body: JSON.stringify({ name: workspaceName.trim() }),
          });
        }
      }
      // ensure we have a collection for optional import
      if (wsId) {
        const colsRes = await fetch(`/api/v1/workspaces/${wsId}/collections/`, { credentials: 'include', headers: { Accept: 'application/json' } });
        if (colsRes.ok) {
          const cols = (await colsRes.json()) as Collection[];
          const general = cols.find((c) => c.name === 'General') ?? cols[0];
          if (general) setSelectedCollection(general.id);
        }
      }
      onClose();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo preparar el espacio.');
    }
  };

  const ensureWorkspaceAndCollection = async (): Promise<{ wsId: string; colId: string }> => {
    const csrf = await fetchCsrf();
    let wsId = selectedWorkspace;
    if (createNew || !wsId) {
      const res = await fetch('/api/v1/workspaces/', {
        method: 'POST', credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
        body: JSON.stringify({ name: workspaceName.trim() || 'Mi espacio' }),
      });
      if (!res.ok) throw new Error('No se pudo crear el espacio.');
      const ws = (await res.json()) as Workspace;
      wsId = ws.id;
      setSelectedWorkspace(wsId);
      setCreateNew(false);
    } else {
      const current = workspaces.find((w) => w.id === wsId);
      if (current && workspaceName.trim() && workspaceName.trim() !== current.name) {
        await fetch(`/api/v1/workspaces/${wsId}/`, {
          method: 'PATCH', credentials: 'include',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
          body: JSON.stringify({ name: workspaceName.trim() }),
        });
      }
    }
    let colId = selectedCollection;
    const colsRes = await fetch(`/api/v1/workspaces/${wsId}/collections/`, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (colsRes.ok) {
      const cols = (await colsRes.json()) as Collection[];
      const general = cols.find((c) => c.name === 'General') ?? cols[0];
      colId = general?.id ?? colId;
    }
    if (!colId) throw new Error('No se encontró una carpeta para importar.');
    setSelectedCollection(colId);
    return { wsId, colId };
  };

  const importSelected = async () => {
    setImporting(true);
    setStatus('Importando documentos...');
    try {
      const { wsId, colId } = await ensureWorkspaceAndCollection();
      const selected = guestDocuments.filter((item) => selectedIds.includes(item.id) && !item.imported);
      const result = await importGuestDocuments(selected, { workspaceId: wsId, collectionId: colId });
      const parts: string[] = [];
      if (result.imported) parts.push(`${result.imported} importado(s)`);
      if (result.skipped) parts.push(`${result.skipped} ya importado(s)`);
      if (result.failed) parts.push(`${result.failed} con error`);
      setStatus(parts.length ? `${parts.join(', ')}. Las copias locales se conservan.` : 'No se seleccionaron documentos.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'La importación se interrumpió; las copias locales se conservaron.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl px-6 py-10">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <button type="button" onClick={onClose} className="text-sm text-slate-400">Volver</button>
      <h1 className="mt-6 text-3xl font-semibold">{user ? 'Tu espacio' : 'Crear cuenta'}</h1>

      {!user ? (
        <form onSubmit={register} className="mt-8 space-y-4">
          <label className="block text-sm text-slate-300">Nombre
            <input aria-label="Nombre" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3" />
          </label>
          <label className="block text-sm text-slate-300">Correo
            <input aria-label="Correo" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3" />
          </label>
          <label className="block text-sm text-slate-300">Contraseña
            <div className="mt-2 flex gap-2">
              <input aria-label="Contraseña" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Contraseña" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3" />
              <button type="button" className="btn-secondary" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>{showPassword ? 'Ocultar' : 'Ver'}</button>
            </div>
          </label>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
            <p className="font-medium text-slate-300">La contraseña debe:</p>
            <ul className="mt-1 list-disc pl-5 space-y-1">
              <li>Tener al menos 8 caracteres.</li>
              <li>No ser demasiado común ni solo números (por ejemplo, “12345678” no se acepta).</li>
              <li>No parecerse a tu nombre ni a tu correo: si te llamás Raúl, no uses “Raul” ni “raulcito”.</li>
              <li>Mezclar mayúsculas, minúsculas, números o símbolos.</li>
            </ul>
          </div>
          <button type="submit" className="btn-primary w-full">Crear cuenta</button>
        </form>
      ) : (
        <section className="mt-8 space-y-5">
          <p className="text-sm text-slate-400">Elegí un nombre para tu espacio. Podés cambiarlo después.</p>

          {workspaces.length > 0 ? (
            <label className="block text-sm text-slate-300">Espacio
              <select aria-label="Espacio" value={createNew ? '__new__' : selectedWorkspace} onChange={(e) => {
                const v = e.target.value;
                if (v === '__new__') { setCreateNew(true); setWorkspaceName('Mi espacio'); return; }
                setCreateNew(false); setSelectedWorkspace(v);
                const ws = workspaces.find((w) => w.id === v);
                if (ws) setWorkspaceName(ws.name);
              }} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3">
                {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                <option value="__new__">+ Crear un espacio nuevo</option>
              </select>
            </label>
          ) : null}

          <label className="block text-sm text-slate-300">Nombre del espacio
            <input aria-label="Nombre del espacio" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} placeholder="Mi espacio" className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3" />
          </label>

          <p className="text-sm text-slate-400">Carpeta inicial: <span className="text-slate-200">General</span> (podés crear más carpetas después).</p>

          <button type="button" onClick={() => void enterWorkspace()} className="btn-primary w-full">Ingresar a mi espacio</button>

          {pendingCount > 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
              <button type="button" className="text-sm font-medium text-slate-200" onClick={() => setShowImport((v) => !v)}>
                {showImport ? 'Ocultar' : 'Importar documentos creados en modo invitado (opcional)'} ({pendingCount})
              </button>
              {showImport ? (
                <div className="mt-3 space-y-3">
                  <p className="text-xs text-slate-400">Estos son documentos guardados solo en este navegador mientras usabas el modo invitado. Si querés, importalos ahora; si no, podés hacerlo después.</p>
                  {guestDocuments.map((document) => (
                    <label key={document.id} className="flex items-center gap-3 py-1 text-sm">
                      <input type="checkbox" checked={selectedIds.includes(document.id)} disabled={Boolean(document.imported)}
                        onChange={(e) => setSelectedIds((current) => e.target.checked ? [...current, document.id] : current.filter((id) => id !== document.id))} />
                      <span>{document.title}{document.imported ? <span className="ml-2 text-xs text-[#b7cbbd]">(ya importado)</span> : null}</span>
                    </label>
                  ))}
                  <button type="button" disabled={importing} onClick={() => void importSelected()} className="btn-secondary btn-sm disabled:opacity-45">
                    {importing ? 'Importando...' : 'Importar seleccionados'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      )}
      {status ? <p role="status" className="mt-6 text-sm text-slate-300">{status}</p> : null}
    </main>
  );
}

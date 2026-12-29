import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import AppShell from '../../components/AppShell';

interface AdminUser { id: string; email: string; name: string; isActive: boolean; isStaff: boolean; dateJoined: string; }
interface AdminLog { id: string; createdAt: string; user: string | null; userName: string | null; verb: string; targetType: string; targetId: string; workspaceId: string; success: boolean; }
interface AdminConfig { trashRetentionDays: number; featureFlags: Record<string, unknown>; anonymousStatsEnabled: boolean; }
interface AdminHealth { database: { ok: boolean; error: string | null }; storage: { configured: boolean }; redis: { configured: boolean; status: string }; time: string; }
interface AdminAnalytics { days: number; totalEvents: number; uniqueSessions: number; funnel: Array<{ name: string; count: number }>; daily: Array<{ date: string; count: number }>; }

export default function AdminPanel({ onClose }: { onClose: () => void }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState('');
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [logUser, setLogUser] = useState('');
  const [logVerb, setLogVerb] = useState('');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [msg, setMsg] = useState('');

  const loadUsers = async () => {
    const res = await apiRequest<{ results: AdminUser[] }>(`/api/v1/admin/users/?q=${encodeURIComponent(q)}`);
    setUsers(res.results);
  };
  const loadLogs = async () => {
    const params = new URLSearchParams();
    if (logUser) params.set('user', logUser);
    if (logVerb) params.set('verb', logVerb);
    if (logDateFrom) params.set('date_from', logDateFrom);
    const res = await apiRequest<{ results: AdminLog[] }>(`/api/v1/admin/logs/?${params.toString()}`);
    setLogs(res.results);
  };
  const loadConfig = async () => setConfig(await apiRequest<AdminConfig>('/api/v1/admin/config/'));
  const loadHealth = async () => setHealth(await apiRequest<AdminHealth>('/api/v1/admin/health/'));
  const loadAnalytics = async () => setAnalytics(await apiRequest<AdminAnalytics>('/api/v1/admin/analytics/?days=14'));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial del panel admin
    void Promise.all([loadUsers(), loadLogs(), loadConfig(), loadHealth(), loadAnalytics()]).catch((e) => setMsg(e instanceof Error ? e.message : 'Error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveUser = async (u: AdminUser, patch: Partial<AdminUser>) => {
    try {
      const updated = await apiRequest<AdminUser>(`/api/v1/admin/users/${u.id}/`, { method: 'PATCH', body: JSON.stringify(patch) });
      setUsers((cur) => cur.map((x) => (x.id === u.id ? updated : x)));
      setMsg('Usuario actualizado.');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo actualizar.'); }
  };

  const saveConfig = async () => {
    if (!config) return;
    try {
      const updated = await apiRequest<AdminConfig>('/api/v1/admin/config/', { method: 'PATCH', body: JSON.stringify(config) });
      setConfig(updated);
      setMsg('Configuración guardada.');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  };

  const exportCsv = () => {
    const params = new URLSearchParams();
    if (logUser) params.set('user', logUser);
    if (logVerb) params.set('verb', logVerb);
    if (logDateFrom) params.set('date_from', logDateFrom);
    params.set('export', 'csv');
    window.open(`/api/v1/admin/logs/?${params.toString()}`, '_blank', 'noopener');
  };

  return (
    <AppShell onHome={onClose} maxWidth="6xl" subtitle="Administración" actions={<button type="button" onClick={onClose} className="btn-ghost btn-sm">Volver al panel</button>}>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Panel de administración</h1>
        </div>
      </div>
      {msg ? <p role="status" className="mb-4 text-sm text-slate-300">{msg}</p> : null}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="font-semibold">Usuarios</h2>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input aria-label="Buscar usuario" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o correo" className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          <button type="button" onClick={() => void loadUsers()} className="rounded bg-[#5f7f67] hover:bg-[#6a8b72] px-3 py-2 text-sm font-semibold text-[#f3f7f4] border border-[#6f8f77] transition-colors">Buscar</button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead><tr className="text-slate-400"><th className="py-2">Correo</th><th>Nombre</th><th>Activo</th><th>Staff</th><th>Acciones</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-slate-800">
                  <td className="py-2">{u.email}</td>
                  <td>{u.name}</td>
                  <td>{u.isActive ? 'Sí' : 'No'}</td>
                  <td>{u.isStaff ? 'Sí' : 'No'}</td>
                  <td className="flex flex-wrap gap-2 py-2">
                    <button type="button" className="text-[#b7cbbd]" onClick={() => void saveUser(u, { isActive: !u.isActive })}>{u.isActive ? 'Desactivar' : 'Activar'}</button>
                    <button type="button" className="text-[#b7cbbd]" onClick={() => void saveUser(u, { isStaff: !u.isStaff })}>{u.isStaff ? 'Quitar admin' : 'Hacer admin'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Logs</h2>
          <button type="button" onClick={exportCsv} className="rounded border border-slate-700 px-3 py-2 text-sm">Exportar CSV</button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input aria-label="Filtrar logs por usuario" value={logUser} onChange={(e) => setLogUser(e.target.value)} placeholder="Usuario/correo" className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          <input aria-label="Filtrar logs por verbo" value={logVerb} onChange={(e) => setLogVerb(e.target.value)} placeholder="Verbo/acción" className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <input aria-label="Fecha desde" type="date" value={logDateFrom} onChange={(e) => setLogDateFrom(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
            <button type="button" onClick={() => void loadLogs()} className="rounded bg-[#5f7f67] hover:bg-[#6a8b72] px-3 py-2 text-sm font-semibold text-[#f3f7f4] border border-[#6f8f77] transition-colors">Filtrar</button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="text-slate-400"><th className="py-2">Fecha</th><th>Usuario</th><th>Verbo</th><th>Target</th><th>Éxito</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-t border-slate-800"><td className="py-2">{new Date(l.createdAt).toLocaleString()}</td><td>{l.userName || l.user || 'Sistema'}</td><td>{l.verb}</td><td>{l.targetType}:{l.targetId.slice(0,8)}</td><td>{l.success ? 'Sí' : 'No'}</td></tr>
              ))}
              {logs.length === 0 ? <tr><td className="py-3 text-slate-400" colSpan={5}>Sin logs.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Embudo y analítica (últimos {analytics?.days ?? 14} días)</h2>
            <p className="mt-1 text-xs text-slate-400">Eventos anónimos agregados; sin contenido de documentos.</p>
          </div>
          <button type="button" onClick={() => void loadAnalytics()} className="rounded border border-slate-700 px-3 py-2 text-sm">Actualizar</button>
        </div>
        {analytics ? (
          <>
            <p className="mt-3 text-sm text-slate-300">
              {analytics.totalEvents} evento(s) · {analytics.uniqueSessions} sesión(es) única(s)
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {analytics.funnel.map((item) => (
                <div key={item.name} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-sm">
                  <span className="text-slate-300">{item.name}</span>
                  <span className="font-semibold text-slate-100">{item.count}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Cargando analítica…</p>
        )}
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="font-semibold">Configuración</h2>
          {config ? (
            <div className="mt-3 space-y-3">
              <label className="block text-sm">Días de retención de papelera
                <input aria-label="Días de retención de papelera" type="number" min={1} max={3650} value={config.trashRetentionDays} onChange={(e) => setConfig({ ...config, trashRetentionDays: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={config.anonymousStatsEnabled} onChange={(e) => setConfig({ ...config, anonymousStatsEnabled: e.target.checked })} />
                Estadísticas anónimas (opt-in)
              </label>
              <label className="block text-sm">Feature flags (JSON)
                <textarea aria-label="Feature flags JSON" value={JSON.stringify(config.featureFlags, null, 2)} onChange={(e) => { try { setConfig({ ...config, featureFlags: JSON.parse(e.target.value) }); setMsg(''); } catch { setMsg('JSON de feature flags inválido.'); } }} className="mt-1 min-h-28 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs" />
              </label>
              <button type="button" onClick={() => void saveConfig()} className="btn-primary btn-sm">Guardar configuración</button>
            </div>
          ) : <p className="text-sm text-slate-400">Cargando…</p>}
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="font-semibold">Salud</h2>
          {health ? (
            <ul className="mt-3 space-y-2 text-sm">
              <li>Base de datos: <span className={health.database.ok ? 'text-[#b7cbbd]' : 'text-rose-300'}>{health.database.ok ? 'OK' : 'Error'}</span>{health.database.error ? ` (${health.database.error})` : ''}</li>
              <li>Storage configurado: {health.storage.configured ? 'Sí' : 'No'}</li>
              <li>Redis: {health.redis.status} ({health.redis.configured ? 'configurado' : 'no configurado'})</li>
              <li>Hora servidor: {new Date(health.time).toLocaleString()}</li>
            </ul>
          ) : <p className="text-sm text-slate-400">Cargando…</p>}
          <button type="button" onClick={() => void loadHealth()} className="mt-4 rounded border border-slate-700 px-3 py-2 text-sm">Actualizar salud</button>
        </div>
      </section>
    </AppShell>
  );
}

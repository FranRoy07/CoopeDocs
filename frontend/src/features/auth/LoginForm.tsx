import { useState } from 'react';

interface AuthUser {
  id: string;
  email: string;
  name: string;
}

async function fetchCsrf(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await response.json()) as { csrf_token: string }).csrf_token;
}

export default function LoginForm({
  onAuthenticated,
  onRegister,
  invitationEmail,
}: {
  onAuthenticated: (user: AuthUser) => void;
  onRegister: () => void;
  invitationEmail?: string;
}) {
  const [email, setEmail] = useState(invitationEmail ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('Iniciando sesión...');
    try {
      const csrf = await fetchCsrf();
      const response = await fetch('/api/v1/auth/login/', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
        body: JSON.stringify({ email, password }),
      });
      const body = (await response.json()) as { user: AuthUser } | { error: { message: string } };
      if (!response.ok || 'error' in body) {
        throw new Error('error' in body ? body.error.message : 'No se pudo iniciar sesión.');
      }
      onAuthenticated(body.user);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo iniciar sesión.');
    }
  };

  const requestReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('Enviando instrucciones...');
    try {
      const csrf = await fetchCsrf();
      const response = await fetch('/api/v1/auth/password-reset/', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
        body: JSON.stringify({ email }),
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error('No se pudo solicitar el restablecimiento.');
      setMessage(body.message || 'Si el correo existe, recibirás instrucciones.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo solicitar el restablecimiento.');
    }
  };

  return (
    <section className="mx-auto mt-8 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
      <h2 className="text-xl font-semibold">{mode === 'login' ? 'Iniciar sesión' : 'Recuperar contraseña'}</h2>
      {invitationEmail ? (
        <p className="mt-2 text-sm text-slate-400">Usa la cuenta de {invitationEmail} para aceptar la invitación.</p>
      ) : null}
      <form onSubmit={mode === 'login' ? login : requestReset} className="mt-5 space-y-4">
        <label className="block text-sm text-slate-300">
          Correo
          <input aria-label="Correo" autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2" />
        </label>
        {mode === 'login' ? (
          <label className="block text-sm text-slate-300">
            Contraseña
            <div className="mt-2 flex gap-2">
              <input aria-label="Contraseña" autoComplete="current-password" type={showPassword ? 'text' : 'password'} required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2" />
              <button type="button" className="btn-secondary" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>{showPassword ? 'Ocultar' : 'Ver'}</button>
            </div>
          </label>
        ) : null}
        <button type="submit" className="btn-primary w-full">{mode === 'login' ? 'Entrar' : 'Enviar instrucciones'}</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={onRegister} className="text-sm text-[#b7cbbd]">Crear una cuenta</button>
        <button type="button" onClick={() => { setMode(mode === 'login' ? 'reset' : 'login'); setMessage(''); }} className="text-sm text-slate-400">
          {mode === 'login' ? '¿Olvidaste tu contraseña?' : 'Volver a iniciar sesión'}
        </button>
      </div>
      {message ? <p role="status" className="mt-4 text-sm text-slate-300">{message}</p> : null}
    </section>
  );
}

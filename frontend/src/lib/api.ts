async function csrfToken(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await response.json()) as { csrf_token: string }).csrf_token;
}

export interface ApiErrorPayload {
  error?: { message?: string; fields?: Record<string, string[] | string> };
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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
    const payload = (await response.json().catch(() => null)) as ApiErrorPayload | null;
    const fields = payload?.error?.fields ?? {};
    const firstField = Object.values(fields)[0];
    const fieldMessage = Array.isArray(firstField) ? firstField[0] : firstField;
    const serverMessage = fieldMessage ?? payload?.error?.message;
    const hasServerMessage = typeof serverMessage === 'string' && serverMessage.trim().length > 0;
    if (response.status === 409 && (!hasServerMessage || /revisi/i.test(serverMessage))) {
      throw new Error('La revisión cambió; vuelve a cargar la colección.');
    }
    if (hasServerMessage) {
      throw new Error(serverMessage);
    }
    throw new Error(`Error ${response.status}.`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

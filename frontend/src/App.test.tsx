import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function mockHealth(ok = true) {
  return vi.fn().mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/v1/health/')) {
      return Promise.resolve({
        ok,
        status: ok ? 200 : 503,
        json: async () => (ok ? { status: 'ok', service: 'api' } : { status: 'down' }),
      });
    }
    if (url.includes('/api/v1/auth/me/')) {
      return Promise.resolve({ ok: false, status: 401, json: async () => ({}) });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  });
}

describe('App', () => {
  it('shows the landing with templates and brand', async () => {
    vi.stubGlobal('fetch', mockHealth(true));
    render(<App />);

    expect(screen.getByText('Coope Docs')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Elige una plantilla y Coope Docs te arma el espacio.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empezar en blanco' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modo invitado' })).toBeInTheDocument();
  });

  it('landing no longer shows intermediate template wizard copy', async () => {
    vi.stubGlobal('fetch', mockHealth(true));
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Modo invitado' })).toBeInTheDocument();
    expect(screen.queryByText('¿Para qué es tu documento?')).not.toBeInTheDocument();
  });

  it('opens register flow from landing', async () => {
    vi.stubGlobal('fetch', mockHealth(true));
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument();
  });
});

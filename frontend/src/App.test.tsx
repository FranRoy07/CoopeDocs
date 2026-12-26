import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('shows the API as available when the health check succeeds', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ok', service: 'api' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(screen.getByText('Coope Docs')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Colaborá en documentos, recetas e ideas desde un mismo espacio.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Comprobando el estado de la API…')).toBeInTheDocument();
    expect(await screen.findByText('API operativa')).toBeInTheDocument();
    expect(
      screen.getByText('La API respondió correctamente. La base está lista para continuar.'),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/health/',
      expect.objectContaining({
        method: 'GET',
        headers: { Accept: 'application/json' },
      }),
    );
  });

  it('shows an error state and allows retrying the health check', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ status: 'ok', service: 'api' }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByText('API no disponible')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(screen.getByText('Comprobando el estado de la API…')).toBeInTheDocument();
    expect(await screen.findByText('API operativa')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('treats an unexpected health payload as an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: 'degraded' }),
      }),
    );

    render(<App />);

    expect(await screen.findByText('API no disponible')).toBeInTheDocument();
  });

  it('opens the guest workspace and warns that data is local', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: 'ok', service: 'api' }),
      }),
    );
    localStorage.clear();

    render(<App />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Abrir modo invitado' }),
    );

    expect(screen.getByRole('heading', { name: 'Mis documentos locales' })).toBeInTheDocument();
    expect(
      screen.getByText(/Estos documentos viven solo en este navegador/),
    ).toBeInTheDocument();
  });
});

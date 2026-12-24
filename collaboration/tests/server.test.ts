import type { AddressInfo } from 'node:net';
import { HocuspocusProvider, type HocuspocusProviderConfiguration } from '@hocuspocus/provider';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createCollaborationServer, type CollaborationServer } from '../src/app.js';

let collaboration: CollaborationServer;
let address: AddressInfo;

function baseUrl(path = ''): string {
  const host = address.address.includes(':') ? `[${address.address}]` : address.address;
  return `http://${host}:${address.port}${path}`;
}

function wsUrl(): string {
  const host = address.address.includes(':') ? `[${address.address}]` : address.address;
  return `ws://${host}:${address.port}`;
}

function syncProvider(name: string, document: Y.Doc): Promise<HocuspocusProvider> {
  const options: HocuspocusProviderConfiguration = {
    url: wsUrl(),
    name,
    document,
    WebSocketPolyfill: WebSocket,
  };

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for provider sync on ${name}`));
    }, 5000);

    const provider = new HocuspocusProvider({
      ...options,
      onSynced() {
        clearTimeout(timeout);
        resolve(provider);
      },
      onAuthenticationFailed() {
        clearTimeout(timeout);
        reject(new Error('Unexpected authentication failure'));
      },
    });
  });
}

beforeEach(async () => {
  collaboration = createCollaborationServer({
    host: '127.0.0.1',
    port: 0,
    quiet: true,
    authenticationEnabled: false,
    persistenceEnabled: false,
  });
  address = await collaboration.listen();
});

afterEach(async () => {
  await collaboration.close();
});

describe('collaboration server', () => {
  it('answers the health endpoint', async () => {
    const response = await fetch(baseUrl('/health/'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok', service: 'collaboration' });
  });

  it('returns JSON 404 for unknown routes', async () => {
    const response = await fetch(baseUrl('/unknown'));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  });

  it('syncs a Yjs document between two Hocuspocus providers', async () => {
    const firstDocument = new Y.Doc();
    const secondDocument = new Y.Doc();
    let firstProvider: HocuspocusProvider | undefined;
    let secondProvider: HocuspocusProvider | undefined;

    try {
      [firstProvider, secondProvider] = await Promise.all([
        syncProvider('etapa-1-test', firstDocument),
        syncProvider('etapa-1-test', secondDocument),
      ]);

      firstDocument.getText('content').insert(0, 'Hola Coope Docs');

      await expect
        .poll(() => secondDocument.getText('content').toString(), { timeout: 5000 })
        .toBe('Hola Coope Docs');
    } finally {
      firstProvider?.destroy();
      secondProvider?.destroy();
      firstDocument.destroy();
      secondDocument.destroy();
    }
  });
});

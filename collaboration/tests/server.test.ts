import type { AddressInfo } from 'node:net';
import { HocuspocusProvider, type HocuspocusProviderConfiguration } from '@hocuspocus/provider';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  createCollaborationServer,
  documentProjection,
  type CollaborationServer,
} from '../src/app.js';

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

  it('projects typed attributes and relations from a wiki Y.Doc', () => {
    const document = new Y.Doc();
    try {
      document.getText('title').insert(0, 'Ficha de personaje');
      const attribute = new Y.Map<unknown>();
      attribute.set('key', 'Nivel');
      attribute.set('type', 'number');
      attribute.set('value', 12);
      document.getMap('attributes').set('a1', attribute);
      const relation = new Y.Map<unknown>();
      relation.set('type', 'aliado');
      relation.set('targetId', '00000000-0000-4000-8000-000000000099');
      document.getMap('relations').set('r1', relation);

      const projection = documentProjection(document);

      expect(projection.data.attributes).toEqual([
        { id: 'a1', key: 'Nivel', type: 'number', value: 12 },
      ]);
      expect(projection.data.relations).toEqual([
        {
          id: 'r1',
          type: 'aliado',
          targetId: '00000000-0000-4000-8000-000000000099',
        },
      ]);
      expect(projection.plainText).toContain('12');
    } finally {
      document.destroy();
    }
  });

  it('renders bodyHtml preserving font-size marks for export', () => {
    const document = new Y.Doc();
    try {
      const fragment = document.getXmlFragment('body');
      const paragraph = new Y.XmlElement('paragraph');
      const text = new Y.XmlText();
      text.insert(0, 'Grande', { fontSize: { fontSize: '24px' } });
      text.insert(6, ' normal');
      paragraph.insert(0, [text]);
      fragment.insert(0, [paragraph]);
      const projection = documentProjection(document);
      const bodyHtml = String(projection.data.bodyHtml);
      expect(bodyHtml).toContain('<p>');
      expect(bodyHtml).toContain('style="font-size: 24px"');
      expect(bodyHtml).toContain('Grande normal');
    } finally {
      document.destroy();
    }
  });

  it('restores a snapshot, advances the epoch, and closes connected clients', async () => {
    await collaboration.close();
    const originalFetch = globalThis.fetch;
    const originalSecret = process.env.INTERNAL_SERVICE_SECRET;
    const originalDjangoUrl = process.env.DJANGO_INTERNAL_API_URL;
    const snapshotDocument = new Y.Doc();
    snapshotDocument.getText('title').insert(0, 'Versión anterior');
    const snapshotAttribute = new Y.Map<unknown>();
    snapshotAttribute.set('key', 'Nivel');
    snapshotAttribute.set('type', 'number');
    snapshotAttribute.set('value', 12);
    snapshotDocument.getMap('attributes').set('a1', snapshotAttribute);
    const snapshotRelation = new Y.Map<unknown>();
    snapshotRelation.set('type', 'aliado');
    snapshotRelation.set('targetId', '00000000-0000-4000-8000-000000000099');
    snapshotDocument.getMap('relations').set('r1', snapshotRelation);
    const snapshotState = Buffer.from(Y.encodeStateAsUpdate(snapshotDocument)).toString(
      'base64',
    );
    const documentId = '00000000-0000-4000-8000-000000000001';
    const internalRequests: Array<{ path: string; body: Record<string, unknown> }> = [];
    process.env.INTERNAL_SERVICE_SECRET = 'restore-test-secret';
    process.env.DJANGO_INTERNAL_API_URL = 'http://django.test';
    globalThis.fetch = async (input, init) => {
      const path = new URL(String(input)).pathname;
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      internalRequests.push({ path, body });
      if (path.endsWith('/restore-context')) {
        return new Response(
          JSON.stringify({ ok: true, snapshotState, currentEpoch: 1 }),
          { status: 200 },
        );
      }
      if (path.endsWith('/restore-commit')) {
        return new Response(
          JSON.stringify({
            ok: true,
            newEpoch: 2,
            revision: 9,
            preRestoreSnapshotId: '00000000-0000-4000-8000-000000000002',
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ revision: 9, contentEpoch: 2 }), {
        status: 200,
      });
    };
    collaboration = createCollaborationServer({
      host: '127.0.0.1',
      port: 0,
      quiet: true,
      authenticationEnabled: false,
      persistenceEnabled: true,
    });
    address = await collaboration.listen();

    const liveDocument = new Y.Doc();
    let provider: HocuspocusProvider | undefined;
    let clientClosed = false;
    const statelessMessages: string[] = [];
    try {
      provider = new HocuspocusProvider({
        url: wsUrl(),
        name: documentId,
        document: liveDocument,
        WebSocketPolyfill: WebSocket,
        onClose: () => {
          clientClosed = true;
        },
        onStateless: ({ payload }) => statelessMessages.push(payload),
      });
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Provider did not sync')), 5000);
        const synchronized = () => {
          clearTimeout(timeout);
          resolve();
        };
        if (provider?.isSynced) synchronized();
        else provider?.on('synced', synchronized);
      });
      liveDocument.getText('title').insert(0, 'Versión actual');

      const response = await originalFetch(
        baseUrl(`/internal/v1/documents/${documentId}/restore`),
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer restore-test-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            eventId: '00000000-0000-4000-8000-000000000003',
            snapshotId: '00000000-0000-4000-8000-000000000004',
            expectedEpoch: 1,
            actorUserId: '00000000-0000-4000-8000-000000000005',
          }),
        },
      );

      expect(response.status).toBe(200);
      const restoreResult = await response.json();
      expect(restoreResult).toEqual(
        expect.objectContaining({ ok: true, newEpoch: 2, revision: 9 }),
      );
      await expect.poll(() => statelessMessages.length).toBeGreaterThanOrEqual(2);
      await expect.poll(() => clientClosed).toBe(true);
      const commit = internalRequests.find(({ path }) => path.endsWith('/restore-commit'));
      expect(commit?.body.preRestoreProjection).toEqual(
        expect.objectContaining({ title: 'Versión actual' }),
      );
      const restoredState = new Y.Doc();
      Y.applyUpdate(
        restoredState,
        Uint8Array.from(Buffer.from(String(commit?.body.yjsState), 'base64')),
      );
      expect(restoredState.getText('title').toString()).toBe('Versión anterior');
      expect(
        (restoredState.getMap('attributes').get('a1') as Y.Map<unknown> | undefined)?.toJSON(),
      ).toEqual({
        key: 'Nivel',
        type: 'number',
        value: 12,
      });
      expect(
        (restoredState.getMap('relations').get('r1') as Y.Map<unknown> | undefined)?.toJSON(),
      ).toEqual({
        type: 'aliado',
        targetId: '00000000-0000-4000-8000-000000000099',
      });
      restoredState.destroy();
      expect(JSON.parse(statelessMessages[0] ?? '{}').type).toBe('restore-started');
      expect(statelessMessages.map((message) => JSON.parse(message).type)).toContain(
        'restored',
      );
    } finally {
      provider?.destroy();
      liveDocument.destroy();
      snapshotDocument.destroy();
      await collaboration.close();
      globalThis.fetch = originalFetch;
      if (originalSecret === undefined) delete process.env.INTERNAL_SERVICE_SECRET;
      else process.env.INTERNAL_SERVICE_SECRET = originalSecret;
      if (originalDjangoUrl === undefined) delete process.env.DJANGO_INTERNAL_API_URL;
      else process.env.DJANGO_INTERNAL_API_URL = originalDjangoUrl;
    }
  });
  it('rejects unauthenticated internal HTTP endpoints', async () => {
    const documentId = '11111111-1111-1111-1111-111111111111';
    const restore = await fetch(baseUrl(`/internal/v1/documents/${documentId}/restore`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(restore.status).toBe(401);

    const comments = await fetch(
      baseUrl(`/internal/v1/documents/${documentId}/comments-changed`),
      { method: 'POST', body: '{}' },
    );
    expect(comments.status).toBe(401);

    const access = await fetch(
      baseUrl(`/internal/v1/users/${documentId}/access-changed`),
      { method: 'POST', headers: { Authorization: 'Bearer wrong' }, body: '{}' },
    );
    expect(access.status).toBe(401);
  });
  it('fails fast in production when collaboration secrets are missing', () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalPublicKey = process.env.COLLAB_JWT_PUBLIC_KEY;
    const originalSecret = process.env.INTERNAL_SERVICE_SECRET;
    process.env.NODE_ENV = 'production';
    delete process.env.COLLAB_JWT_PUBLIC_KEY;
    delete process.env.INTERNAL_SERVICE_SECRET;
    try {
      expect(() => createCollaborationServer({ quiet: true })).toThrow(/required in production/);
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
      if (originalPublicKey === undefined) delete process.env.COLLAB_JWT_PUBLIC_KEY;
      else process.env.COLLAB_JWT_PUBLIC_KEY = originalPublicKey;
      if (originalSecret === undefined) delete process.env.INTERNAL_SERVICE_SECRET;
      else process.env.INTERNAL_SERVICE_SECRET = originalSecret;
    }
  });
});

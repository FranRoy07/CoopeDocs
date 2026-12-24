import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { Hocuspocus, type WebSocketLike } from '@hocuspocus/server';
import crossws, { type NodeAdapter } from 'crossws/adapters/node';
import { jwtVerify, importSPKI } from 'jose';
import * as Y from 'yjs';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 1234;
const DEFAULT_MAX_PAYLOAD_BYTES = 1024 * 1024;

const HTTP_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

export interface CollaborationServerOptions {
  host?: string;
  port?: number;
  maxPayloadBytes?: number;
  quiet?: boolean;
  authenticationEnabled?: boolean;
  persistenceEnabled?: boolean;
}

export interface CollaborationServer {
  readonly hocuspocus: Hocuspocus;
  readonly adapter: NodeAdapter;
  readonly httpServer: HttpServer;
  listen(): Promise<AddressInfo>;
  close(): Promise<void>;
}

function parseInteger(
  value: string | number | undefined,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return parsed;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

function logError(context: string, error: unknown): void {
  console.error(`[collaboration] ${context}: ${errorMessage(error)}`);
}

function writeJson(
  response: ServerResponse,
  statusCode: number,
  body: Record<string, string>,
): void {
  response.writeHead(statusCode, HTTP_HEADERS);
  response.end(JSON.stringify(body));
}

async function readRequestBody(request: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of request) {
    body += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
  }
  return body;
}

export function createCollaborationServer(
  options: CollaborationServerOptions = {},
): CollaborationServer {
  const host = (options.host ?? process.env.COLLAB_HOST)?.trim() || DEFAULT_HOST;
  const port = parseInteger(
    options.port ?? process.env.COLLAB_PORT,
    'COLLAB_PORT',
    DEFAULT_PORT,
    0,
    65535,
  );
  const maxPayloadBytes = parseInteger(
    options.maxPayloadBytes ?? process.env.COLLAB_MAX_PAYLOAD_BYTES,
    'COLLAB_MAX_PAYLOAD_BYTES',
    DEFAULT_MAX_PAYLOAD_BYTES,
    1,
    Number.MAX_SAFE_INTEGER,
  );
  const quiet = options.quiet ?? process.env.NODE_ENV === 'production';
  const authenticationEnabled = options.authenticationEnabled ?? true;
  const persistenceEnabled =
    options.persistenceEnabled ?? Boolean(process.env.INTERNAL_SERVICE_SECRET);

  const djangoInternalUrl = (
    process.env.DJANGO_INTERNAL_API_URL ?? 'http://127.0.0.1:8000'
  ).replace(/\/$/, '');
  const internalSecret = process.env.INTERNAL_SERVICE_SECRET?.trim() ?? '';

  const resolveAccess = async (
    documentId: string,
    userId: string,
  ): Promise<Record<string, unknown> | null> => {
    if (!internalSecret) return null;
    const response = await fetch(`${djangoInternalUrl}/internal/v1/collab/access/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${internalSecret}`,
        'X-Request-Id': crypto.randomUUID(),
      },
      body: JSON.stringify({ documentId, userIds: [userId] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, unknown>;
  };

  let revalidationTimer: NodeJS.Timeout | undefined;

  const hocuspocus = new Hocuspocus({
    name: 'coope-docs-collab',
    quiet,
    timeout: 60000,
    debounce: 2000,
    maxDebounce: 10000,
    onAuthenticate: async ({ token, documentName, connectionConfig, context }) => {
      if (!authenticationEnabled) return;
      if (!token) throw new Error('4401 Unauthorized');
      const publicKeyPem = process.env.COLLAB_JWT_PUBLIC_KEY?.replace(/\\n/g, '\n').trim();
      if (!publicKeyPem) throw new Error('4401 Unauthorized');
      try {
        const key = await importSPKI(publicKeyPem, 'EdDSA');
        const { payload } = await jwtVerify(token, key, {
          issuer: 'coope-docs-api',
          audience: 'coope-docs-collab',
          algorithms: ['EdDSA'],
          clockTolerance: 5,
        });

        if (
          payload.documentId !== documentName ||
          typeof payload.sub !== 'string' ||
          typeof payload.jti !== 'string'
        ) {
          throw new Error('4403 Forbidden');
        }

        const access = await resolveAccess(documentName, payload.sub);
        if (!access?.documentActive) throw new Error('4403 Forbidden');
        const users = Array.isArray(access.users) ? access.users : [];
        const user = users.find(
          (candidate) =>
            typeof candidate === 'object' &&
            candidate !== null &&
            'userId' in candidate &&
            candidate.userId === payload.sub,
        ) as
          | {
              allowed?: boolean;
              role?: string;
              readOnly?: boolean;
            }
          | undefined;
        if (!user?.allowed) throw new Error('4403 Forbidden');

        const readOnly =
          Boolean(user.readOnly) ||
          Boolean(payload.readOnly) ||
          (typeof payload.schemaVersion === 'number' &&
            payload.schemaVersion !== access.schemaVersion);
        connectionConfig.readOnly = readOnly;
        context.userId = payload.sub;
        context.role = user.role;
        context.readOnly = readOnly;
        context.jti = payload.jti;
        context.contentEpoch =
          typeof access.contentEpoch === 'number' ? access.contentEpoch : payload.epoch;
        context.contentSchemaVersion =
          typeof access.schemaVersion === 'number'
            ? access.schemaVersion
            : payload.schemaVersion;
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('4403')) {
          throw error;
        }
        throw new Error('4401 Unauthorized', { cause: error });
      }
    },
    onLoadDocument: async ({ document, documentName, context }) => {
      if (!persistenceEnabled) return;
      const userId = typeof context.userId === 'string' ? context.userId : '';
      if (!userId) return;
      const access = await resolveAccess(documentName, userId);
      if (
        access &&
        typeof access.yjsState === 'string' &&
        access.yjsState.length > 0
      ) {
        Y.applyUpdate(document, Uint8Array.from(Buffer.from(access.yjsState, 'base64')));
      }
    },
    onStoreDocument: async ({ document, documentName, lastContext }) => {
      if (!persistenceEnabled) return;
      if (!internalSecret) throw new Error('COLLAB persistence secret is not configured');
      const title = document.getText('title').toString();
      const body = document.getXmlFragment('body').toString();
      const yjsState = Buffer.from(Y.encodeStateAsUpdate(document)).toString('base64');
      const epoch =
        typeof lastContext.contentEpoch === 'number'
          ? lastContext.contentEpoch
          : 1;
      const response = await fetch(
        `${djangoInternalUrl}/internal/v1/documents/${documentName}/state`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${internalSecret}`,
            'X-Request-Id': crypto.randomUUID(),
          },
          body: JSON.stringify({
            yjsState,
            contentEpoch: epoch,
            title,
            plainText: body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
            data: {
              title,
              body,
            },
          }),
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) {
        throw new Error(`COLLAB persistence failed with status ${response.status}`);
      }
      const result = (await response.json()) as { revision?: number; contentEpoch?: number };
      document.broadcastStateless(
        JSON.stringify({
          v: 1,
          type: 'persisted',
          revision: result.revision ?? 0,
          epoch: result.contentEpoch ?? epoch,
          stateVector: Buffer.from(Y.encodeStateVector(document)).toString('base64'),
        }),
      );
    },
    beforeHandleAwareness: async ({ awareness, context }) => {
      const states = awareness.getStates();
      for (const [clientId, state] of states) {
        if (typeof state !== 'object' || state === null) continue;
        const user =
          typeof context.userId === 'string'
            ? {
                id: context.userId,
                name: typeof state.user === 'object' && state.user !== null &&
                  'name' in state.user && typeof state.user.name === 'string'
                  ? state.user.name.slice(0, 80)
                  : 'Usuario',
                color: '#2563EB',
              }
            : null;
        states.set(clientId, user ? { ...state, user } : state);
      }
    },
  });

  if (internalSecret) {
    const interval = parseInteger(
      process.env.ACCESS_REVALIDATION_INTERVAL_MS,
      'ACCESS_REVALIDATION_INTERVAL_MS',
      30000,
      1000,
      3600000,
    );
    revalidationTimer = setInterval(() => {
      if (hocuspocus.getConnectionsCount() === 0) return;
      for (const [documentId, document] of hocuspocus.documents) {
        for (const connection of document.getConnections()) {
          const userId =
            typeof connection.context.userId === 'string'
              ? connection.context.userId
              : '';
          if (!userId) continue;
          void resolveAccess(documentId, userId).then((access) => {
            const users = Array.isArray(access?.users) ? access.users : [];
            const user = users.find(
              (candidate) =>
                typeof candidate === 'object' &&
                candidate !== null &&
                'userId' in candidate &&
                candidate.userId === userId,
            ) as { allowed?: boolean; readOnly?: boolean } | undefined;
            if (!access?.documentActive || !user?.allowed) {
              connection.close();
              return;
            }
            connection.readOnly = Boolean(user.readOnly);
          });
        }
      }
    }, interval);
    revalidationTimer.unref();
  }

  const clients = new WeakMap<object, ReturnType<Hocuspocus['handleConnection']>>();

  const adapter = crossws({
    serverOptions: { maxPayload: maxPayloadBytes },
    hooks: {
      open(peer) {
        try {
          const client = hocuspocus.handleConnection(
            peer.websocket as unknown as WebSocketLike,
            peer.request,
          );
          clients.set(peer, client);
        } catch (error) {
          logError('failed to open connection', error);
          peer.close(1011, 'Internal server error');
        }
      },
      message(peer, message) {
        const client = clients.get(peer);
        if (!client) return;
        try {
          client.handleMessage(message.uint8Array());
        } catch (error) {
          logError('failed to handle message', error);
        }
      },
      close(peer, details) {
        const client = clients.get(peer);
        clients.delete(peer);
        if (!client) return;
        try {
          client.handleClose({ code: details.code ?? 1000, reason: details.reason ?? '' });
        } catch (error) {
          logError('failed to close connection', error);
        }
      },
      error(_peer, error) {
        logError('websocket error', error);
      },
    },
  });

  const httpServer = createServer((request, response) => {
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      writeJson(response, 400, { error: 'bad_request' });
      return;
    }

    if (request.method === 'GET' && pathname === '/health/') {
      writeJson(response, 200, { status: 'ok', service: 'collaboration' });
      return;
    }

    if (
      request.method === 'POST' &&
      pathname.startsWith('/internal/v1/documents/') &&
      pathname.endsWith('/access-changed')
    ) {
      void readRequestBody(request).then(async (body) => {
        try {
          const segments = pathname.split('/');
          const documentId = segments[4];
          const data = JSON.parse(body) as {
            documentId?: string;
            userIds?: string[];
          };
          const authorization = request.headers.authorization ?? '';
          if (
            !internalSecret ||
            authorization !== `Bearer ${internalSecret}` ||
            !documentId
          ) {
            writeJson(response, 401, { error: 'unauthorized' });
            return;
          }
          const document = hocuspocus.documents.get(documentId);
          let closed = 0;
          if (document) {
            for (const connection of document.getConnections()) {
              const userId =
                typeof connection.context.userId === 'string'
                  ? connection.context.userId
                  : '';
              if (data.userIds && !data.userIds.includes(userId)) continue;
              const access = await resolveAccess(documentId, userId);
              const users = Array.isArray(access?.users) ? access.users : [];
              const user = users.find(
                (candidate) =>
                  typeof candidate === 'object' &&
                  candidate !== null &&
                  'userId' in candidate &&
                  candidate.userId === userId,
              ) as { allowed?: boolean; role?: string; readOnly?: boolean } | undefined;
              if (!access?.documentActive || !user?.allowed) {
                connection.close();
                closed += 1;
              } else {
                connection.readOnly = Boolean(user.readOnly);
                document.broadcastStateless(
                  JSON.stringify({
                    v: 1,
                    type: 'role-changed',
                    role: user.role,
                    readOnly: Boolean(user.readOnly),
                  }),
                );
              }
            }
          }
          writeJson(response, 200, { ok: 'true', closed: String(closed) });
        } catch {
          writeJson(response, 400, { error: 'bad_request' });
        }
      });
      return;
    }

    if (
      request.method === 'POST' &&
      pathname.startsWith('/internal/v1/users/') &&
      pathname.endsWith('/access-changed')
    ) {
      void readRequestBody(request).then(async (body) => {
        try {
          const segments = pathname.split('/');
          const userId = segments[4];
          const authorization = request.headers.authorization ?? '';
          if (!internalSecret || authorization !== `Bearer ${internalSecret}`) {
            writeJson(response, 401, { error: 'unauthorized' });
            return;
          }
          let closed = 0;
          for (const document of hocuspocus.documents.values()) {
            for (const connection of document.getConnections()) {
              if (connection.context.userId !== userId) continue;
              connection.close();
              closed += 1;
            }
          }
          void body;
          writeJson(response, 200, { ok: 'true', closed: String(closed) });
        } catch {
          writeJson(response, 400, { error: 'bad_request' });
        }
      });
      return;
    }

    writeJson(response, 404, { error: 'not_found' });
  });

  httpServer.on('upgrade', (request, socket, head) => {
    void adapter.handleUpgrade(request, socket, head).catch((error: unknown) => {
      logError('failed to upgrade connection', error);
      socket.destroy();
    });
  });

  let closing: Promise<void> | undefined;

  return {
    hocuspocus,
    adapter,
    httpServer,
    async listen() {
      await new Promise<void>((resolve, reject) => {
        const onError = (error: Error) => {
          httpServer.off('listening', onListening);
          reject(error);
        };
        const onListening = () => {
          httpServer.off('error', onError);
          resolve();
        };
        httpServer.once('error', onError);
        httpServer.once('listening', onListening);
        httpServer.listen(port, host);
      });

      const address = httpServer.address();
      if (!address || typeof address === 'string') {
        throw new Error('Collaboration server did not expose a TCP address');
      }
      return address;
    },
    close() {
      if (closing) return closing;

      closing = (async () => {
        if (revalidationTimer) {
          clearInterval(revalidationTimer);
          revalidationTimer = undefined;
        }
        const serverClosed = httpServer.listening
          ? new Promise<void>((resolve, reject) => {
              httpServer.close((error) => (error ? reject(error) : resolve()));
            })
          : Promise.resolve();

        await hocuspocus.destroy();
        await adapter.close(1001, 'server shutting down');
        if (httpServer.listening) {
          httpServer.closeAllConnections();
        }
        await serverClosed;
      })();

      return closing;
    },
  };
}

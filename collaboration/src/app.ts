import {
  createServer,
  type Server as HttpServer,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { Hocuspocus, type WebSocketLike } from '@hocuspocus/server';
import crossws, { type NodeAdapter } from 'crossws/adapters/node';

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

  const hocuspocus = new Hocuspocus({
    name: 'coope-docs-collab',
    quiet,
    timeout: 60000,
    debounce: 2000,
    maxDebounce: 10000,
  });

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

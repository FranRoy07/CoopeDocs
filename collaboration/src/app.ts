import { timingSafeEqual } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { ResetConnection } from '@hocuspocus/common';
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
  body: Record<string, unknown>,
): void {
  response.writeHead(statusCode, HTTP_HEADERS);
  response.end(JSON.stringify(body));
}

const MAX_INTERNAL_BODY_BYTES = 1024 * 1024;

class PayloadTooLargeError extends Error {}

async function readRequestBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buffer.length;
    if (size > MAX_INTERNAL_BODY_BYTES) {
      throw new PayloadTooLargeError('internal request body too large');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function hasValidInternalSecret(request: IncomingMessage, secret: string): boolean {
  const authorization = request.headers.authorization ?? '';
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(authorization);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

async function postInternalJson(
  baseUrl: string,
  secret: string,
  path: string,
  payload: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
      'X-Request-Id': crypto.randomUUID(),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return { status: response.status, body: {} };
  const body: unknown = await response.json();
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('Django internal endpoint returned an invalid response');
  }
  return { status: response.status, body: body as Record<string, unknown> };
}

function cloneXmlNode(
  destination: Y.XmlFragment | Y.XmlElement,
  source: Y.XmlElement | Y.XmlText,
): void {
  if (source instanceof Y.XmlElement) {
    const element = new Y.XmlElement<Record<string, string>>(source.nodeName);
    destination.insert(destination.length, [element]);
    for (const [key, value] of Object.entries(source.getAttributes())) {
      if (typeof value === 'string') element.setAttribute(key, value);
    }
    for (const child of source.toArray()) {
      if (child instanceof Y.XmlHook) {
        throw new Error('Cannot restore a document containing unsupported XML hooks');
      }
      cloneXmlNode(element, child);
    }
    return;
  }

  const text = new Y.XmlText();
  destination.insert(destination.length, [text]);
  let offset = 0;
  const delta = source.toDelta() as Array<{
    insert: unknown;
    attributes?: Record<string, unknown>;
  }>;
  for (const operation of delta) {
    if (typeof operation.insert !== 'string') continue;
    text.insert(offset, operation.insert, operation.attributes);
    offset += operation.insert.length;
  }
}

function assertRestorableBody(document: Y.Doc): void {
  const visit = (node: Y.XmlElement | Y.XmlText | Y.XmlHook): void => {
    if (node instanceof Y.XmlHook) {
      throw new Error('Cannot restore a document containing unsupported XML hooks');
    }
    if (node instanceof Y.XmlElement) {
      node.toArray().forEach(visit);
    }
  };
  document.getXmlFragment('body').toArray().forEach(visit);
}

function replaceMap(source: Y.Map<unknown>, destination: Y.Map<unknown>): void {
  for (const key of Array.from(destination.keys())) destination.delete(key);
  for (const [key, value] of source.entries()) {
    if (value instanceof Y.Map) {
      const nested = new Y.Map<unknown>();
      destination.set(key, nested);
      replaceMap(value, nested);
    } else {
      destination.set(key, value);
    }
  }
}

function replaceDocumentContent(destination: Y.Doc, source: Y.Doc): void {
  assertRestorableBody(destination);
  assertRestorableBody(source);
  destination.transact(() => {
    const destinationTitle = destination.getText('title');
    const sourceTitle = source.getText('title').toString();
    destinationTitle.delete(0, destinationTitle.length);
    if (sourceTitle) destinationTitle.insert(0, sourceTitle);

    const destinationBody = destination.getXmlFragment('body');
    destinationBody.delete(0, destinationBody.length);
    for (const node of source.getXmlFragment('body').toArray()) {
      if (node instanceof Y.XmlHook) {
        throw new Error('Cannot restore a document containing unsupported XML hooks');
      }
      cloneXmlNode(destinationBody, node);
    }

    for (const name of [
      'fields',
      'categories',
      'ingredients',
      'steps',
      'attributes',
      'relations',
    ]) {
      replaceMap(source.getMap(name), destination.getMap(name));
    }
  });
}

function flattenFieldValues(value: unknown): string[] {
  if (value === null || value === undefined || typeof value === 'boolean') return [];
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (typeof value === 'number') return Number.isFinite(value) ? [String(value)] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        return flattenFieldValues(record.text ?? record.label ?? Object.values(record));
      }
      return flattenFieldValues(item);
    });
  }
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).flatMap(flattenFieldValues);
  }
  return [];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const FONT_SIZE_VALUE = /^\d{1,3}(?:\.\d+)?px$/;

function renderTextMarks(text: string, attributes: Record<string, unknown>): string {
  let html = escapeHtml(text);
  for (const [mark, value] of Object.entries(attributes)) {
    if (mark === 'fontSize') {
      const raw = typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>).fontSize
        : value;
      if (typeof raw === 'string' && FONT_SIZE_VALUE.test(raw.trim())) {
        html = `<span style="font-size: ${raw.trim()}">${html}</span>`;
      }
      continue;
    }
    if (mark === 'bold') html = `<strong>${html}</strong>`;
    else if (mark === 'italic') html = `<em>${html}</em>`;
    else if (mark === 'strike') html = `<s>${html}</s>`;
    else if (mark === 'code') html = `<code>${html}</code>`;
    else if (mark === 'underline') html = `<u>${html}</u>`;
    else if (mark === 'link') {
      const href = typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>).href
        : value;
      if (typeof href === 'string' && /^(https?:|mailto:)/i.test(href)) {
        html = `<a href="${escapeHtml(href)}">${html}</a>`;
      }
    }
  }
  return html;
}

function renderYNode(node: Y.XmlElement | Y.XmlText | Y.XmlHook): string {
  if (node instanceof Y.XmlText) {
    return node
      .toDelta()
      .map((operation: { insert?: unknown; attributes?: unknown }) =>
        typeof operation.insert === 'string'
          ? renderTextMarks(operation.insert, (operation.attributes ?? {}) as Record<string, unknown>)
          : '',
      )
      .join('');
  }
  if (!(node instanceof Y.XmlElement)) return '';
  const attributes = node.getAttributes() as Record<string, unknown>;
  const children = () => node.toArray().map(renderYNode).join('');
  switch (node.nodeName) {
    case 'paragraph':
      return `<p>${children() || '<br>'}</p>`;
    case 'heading': {
      const level = Number(attributes.level);
      const tag = level === 2 ? 'h2' : level === 3 ? 'h3' : 'h1';
      return `<${tag}>${children()}</${tag}>`;
    }
    case 'bulletList':
      return `<ul>${children()}</ul>`;
    case 'orderedList':
      return `<ol>${children()}</ol>`;
    case 'listItem':
      return `<li>${children()}</li>`;
    case 'blockquote':
      return `<blockquote>${children()}</blockquote>`;
    case 'codeBlock': {
      const code = node
        .toArray()
        .map((child) => (child instanceof Y.XmlText ? child.toString() : ''))
        .join('');
      return `<pre><code>${escapeHtml(code)}</code></pre>`;
    }
    case 'horizontalRule':
      return '<hr>';
    case 'hardBreak':
      return '<br>';
    case 'image': {
      const src = typeof attributes.src === 'string' ? attributes.src : '';
      const alt = typeof attributes.alt === 'string' ? attributes.alt : '';
      const width = typeof attributes.width === 'number' || typeof attributes.width === 'string' ? String(attributes.width) : '';
      const height = typeof attributes.height === 'number' || typeof attributes.height === 'string' ? String(attributes.height) : '';
      if (src && /^(https?:|data:image\/|\/api\/v1\/assets\/[0-9a-f-]+\/content\/)/i.test(src)) {
        const size = `${/^\d{1,4}$/.test(width) ? ` width="${width}"` : ''}${/^\d{1,4}$/.test(height) ? ` height="${height}"` : ''}`;
        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${size}>`;
      }
      return '';
    }
    default:
      return children();
  }
}

export function renderBodyHtml(fragment: Y.XmlFragment): string {
  return fragment.toArray().map(renderYNode).join('').slice(0, 200000);
}

export function documentProjection(document: Y.Doc): {
  title: string;
  plainText: string;
  data: Record<string, unknown>;
} {
  const title = document.getText('title').toString().slice(0, 240);
  const bodyNodes = document.getXmlFragment('body').toArray();
  const bodyText = bodyNodes
    .map((node) => (node instanceof Y.XmlText ? node.toString() : node.toString().replace(/<[^>]+>/g, ' ')))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50000);
  const categories = Array.from(document.getMap<boolean>('categories').entries())
    .filter(([, enabled]) => enabled === true)
    .map(([category]) => category);
  const ingredients: Array<Record<string, unknown>> = Array.from(
    document.getMap<Y.Map<unknown>>('ingredients').entries(),
  ).map(
    ([id, item]) => {
      const value = item.toJSON() as Record<string, unknown>;
      return { id, ...value };
    },
  );
  const steps = Array.from(document.getMap<Y.Map<unknown>>('steps').entries()).map(
    ([id, item]) => {
      const value = item.toJSON() as Record<string, unknown>;
      return {
        id,
        order: value.order,
        duration: value.duration,
        bodyText: value.body,
      };
    },
  );
  const fields = document.getMap('fields').toJSON() as Record<string, unknown>;
  const attributes: Array<Record<string, unknown>> = Array.from(
    document.getMap<Y.Map<unknown>>('attributes').entries(),
  ).map(([id, item]): Record<string, unknown> => ({
    id,
    ...(item.toJSON() as Record<string, unknown>),
  }));
  const relations: Array<Record<string, unknown>> = Array.from(
    document.getMap<Y.Map<unknown>>('relations').entries(),
  ).map(([id, item]): Record<string, unknown> => ({
    id,
    ...(item.toJSON() as Record<string, unknown>),
  }));
  const plainText = [
    bodyText,
    ...ingredients.map((item) => String(item.name ?? '')),
    ...steps.map((item) => String(item.bodyText ?? '')),
    ...attributes.map((item) => String(item.value ?? '')),
    ...Object.entries(fields).flatMap(([key, value]) => [key, ...flattenFieldValues(value)]),
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 50000);
  return {
    title,
    plainText,
    data: {
      schemaVersion: 1,
      title,
      descriptionText: '',
      fields,
      categories,
      ingredients,
      steps,
      attributes,
      relations,
      bodyText,
      bodyHtml: renderBodyHtml(document.getXmlFragment('body')),
    },
  };
}

export function createCollaborationServer(
  options: CollaborationServerOptions = {},
): CollaborationServer {
  const host = (options.host ?? process.env.COLLAB_HOST)?.trim() || DEFAULT_HOST;
  const port = parseInteger(
    options.port ?? process.env.COLLAB_PORT ?? process.env.PORT,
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
  if (process.env.NODE_ENV === 'production') {
    if (authenticationEnabled && !process.env.COLLAB_JWT_PUBLIC_KEY?.trim()) {
      throw new Error('COLLAB_JWT_PUBLIC_KEY is required in production');
    }
    if (!process.env.INTERNAL_SERVICE_SECRET?.trim()) {
      throw new Error('INTERNAL_SERVICE_SECRET is required in production');
    }
  }

  const djangoInternalUrl = (
    process.env.DJANGO_INTERNAL_API_URL ?? 'http://127.0.0.1:8000'
  ).replace(/\/$/, '');
  const internalSecret = process.env.INTERNAL_SERVICE_SECRET?.trim() ?? '';
  const restoringDocuments = new Set<string>();
  const documentLocks = new Map<string, Promise<void>>();

  const withDocumentLock = async <T>(
    documentId: string,
    action: () => Promise<T>,
  ): Promise<T> => {
    const previous = documentLocks.get(documentId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    documentLocks.set(documentId, current);
    await previous;
    try {
      return await action();
    } finally {
      release();
      if (documentLocks.get(documentId) === current) {
        documentLocks.delete(documentId);
      }
    }
  };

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
        if (
          typeof access.contentEpoch === 'number' &&
          typeof payload.epoch === 'number' &&
          payload.epoch !== access.contentEpoch
        ) {
          throw new Error('4409 Content epoch changed');
        }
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
              name?: string;
              avatarUrl?: string;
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
        context.userName = typeof user.name === 'string' && user.name ? user.name.slice(0, 80) : 'Usuario';
        context.userAvatar =
          typeof user.avatarUrl === 'string' && user.avatarUrl.startsWith('data:image/')
            ? user.avatarUrl.slice(0, 200_000)
            : '';
        context.readOnly = readOnly;
        context.jti = payload.jti;
        context.contentEpoch =
          typeof access.contentEpoch === 'number' ? access.contentEpoch : payload.epoch;
        context.contentSchemaVersion =
          typeof access.schemaVersion === 'number'
            ? access.schemaVersion
            : payload.schemaVersion;
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.startsWith('4403') || error.message.startsWith('4409'))
        ) {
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
      if (restoringDocuments.has(documentName)) return;
      if (!internalSecret) throw new Error('COLLAB persistence secret is not configured');
      const projection = documentProjection(document);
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
            title: projection.title,
            plainText: projection.plainText,
            data: projection.data,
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
      const palette = ['#2563EB', '#0F766E', '#B45309', '#7C3AED', '#BE123C', '#15803D'];
      let hash = 0;
      const userId = typeof context.userId === 'string' ? context.userId : '';
      for (let index = 0; index < userId.length; index += 1) {
        hash = (hash * 31 + userId.charCodeAt(index)) >>> 0;
      }
      const serverColor = palette[hash % palette.length];
      for (const [clientId, state] of states) {
        if (typeof state !== 'object' || state === null) continue;
        const stateUser =
          'user' in state && typeof state.user === 'object' && state.user !== null
            ? (state.user as Record<string, unknown>)
            : {};
        const serverName =
          typeof context.userName === 'string' && context.userName
            ? context.userName
            : typeof stateUser.name === 'string' && stateUser.name
              ? stateUser.name.slice(0, 80)
              : 'Usuario';
        const user = userId
          ? {
              id: userId,
              name: serverName,
              color:
                typeof stateUser.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(stateUser.color)
                  ? stateUser.color
                  : serverColor,
              avatar:
                typeof context.userAvatar === 'string' && context.userAvatar
                  ? context.userAvatar
                  : '',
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
            ) as { allowed?: boolean; role?: string; readOnly?: boolean } | undefined;
            if (!access?.documentActive || !user?.allowed) {
              connection.sendStateless(
                JSON.stringify({ v: 1, type: 'access-revoked', userId }),
              );
              connection.close();
              return;
            }
            const nextReadOnly = Boolean(user.readOnly);
            if (connection.readOnly !== nextReadOnly) {
              connection.readOnly = nextReadOnly;
              connection.sendStateless(
                JSON.stringify({
                  v: 1,
                  type: 'role-changed',
                  role: user.role,
                  readOnly: nextReadOnly,
                  userId,
                }),
              );
            }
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

    const restoreMatch = pathname.match(
      /^\/internal\/v1\/documents\/([0-9a-f-]+)\/restore$/,
    );
    if (request.method === 'POST' && restoreMatch) {
      const documentId = restoreMatch[1];
      if (!documentId) {
        writeJson(response, 400, { error: 'bad_request' });
        return;
      }
      if (!internalSecret || !hasValidInternalSecret(request, internalSecret)) {
        writeJson(response, 401, { error: 'unauthorized' });
        return;
      }
      void readRequestBody(request)
        .then(async (body) => {
          let payload: unknown;
          try {
            payload = JSON.parse(body);
          } catch {
            writeJson(response, 400, { error: 'bad_request' });
            return;
          }
          if (
            typeof payload !== 'object' ||
            payload === null ||
            !('eventId' in payload) ||
            !('snapshotId' in payload) ||
            !('expectedEpoch' in payload) ||
            !('actorUserId' in payload)
          ) {
            writeJson(response, 400, { error: 'bad_request' });
            return;
          }
          const data = payload as {
            eventId: unknown;
            snapshotId: unknown;
            expectedEpoch: unknown;
            actorUserId: unknown;
          };
          if (
            typeof data.eventId !== 'string' ||
            typeof data.snapshotId !== 'string' ||
            typeof data.actorUserId !== 'string' ||
            typeof data.expectedEpoch !== 'number' ||
            !Number.isInteger(data.expectedEpoch)
          ) {
            writeJson(response, 400, { error: 'bad_request' });
            return;
          }

          await withDocumentLock(documentId, async () => {
            const liveDocument = hocuspocus.documents.get(documentId);
            const connections = liveDocument?.getConnections() ?? [];
            const priorReadOnly = connections.map((connection) => connection.readOnly);
            let direct:
              | Awaited<ReturnType<Hocuspocus['openDirectConnection']>>
              | undefined;
            let snapshotDocument: Y.Doc | undefined;
            let beforeDocument: Y.Doc | undefined;
            let liveYDoc: Y.Doc | null = null;
            let committed = false;
            try {
              for (const connection of connections) connection.readOnly = true;
              restoringDocuments.add(documentId);
              const context = await postInternalJson(
                djangoInternalUrl,
                internalSecret,
                `/internal/v1/documents/${documentId}/restore-context`,
                {
                  eventId: data.eventId,
                  snapshotId: data.snapshotId,
                  expectedEpoch: data.expectedEpoch,
                  actorUserId: data.actorUserId,
                },
              );
              if (context.status !== 200) {
                writeJson(
                  response,
                  context.status === 409 ? 409 : context.status === 404 ? 404 : 503,
                  { error: context.status === 409 ? 'epoch_conflict' : 'restore_unavailable' },
                );
                return;
              }
              if (context.body.alreadyRestored === true) {
                const newEpoch = context.body.newEpoch;
                const revision = context.body.revision;
                const preRestoreSnapshotId = context.body.preRestoreSnapshotId;
                if (
                  typeof newEpoch !== 'number' ||
                  typeof revision !== 'number' ||
                  typeof preRestoreSnapshotId !== 'string'
                ) {
                  throw new Error('Django returned an invalid restore result');
                }
                writeJson(response, 200, {
                  ok: true,
                  newEpoch,
                  revision,
                  preRestoreSnapshotId,
                });
                return;
              }
              if (
                context.body.ok !== true ||
                typeof context.body.snapshotState !== 'string' ||
                typeof context.body.currentEpoch !== 'number'
              ) {
                throw new Error('Django returned an invalid restore context');
              }

              direct = await hocuspocus.openDirectConnection(documentId, {
                userId: data.actorUserId,
                contentEpoch: context.body.currentEpoch,
              });
              liveYDoc = direct.document;
              if (!liveYDoc) throw new Error('Document direct connection is unavailable');
              const hocuspocusDocument = hocuspocus.documents.get(documentId);
              if (!hocuspocusDocument) {
                throw new Error('Document is not available in Hocuspocus');
              }
              beforeDocument = new Y.Doc();
              Y.applyUpdate(
                beforeDocument,
                Uint8Array.from(Buffer.from(Y.encodeStateAsUpdate(liveYDoc))),
              );
              const beforeRestore = documentProjection(beforeDocument);
              const beforeState = Buffer.from(Y.encodeStateAsUpdate(liveYDoc)).toString(
                'base64',
              );
              snapshotDocument = new Y.Doc();
              Y.applyUpdate(
                snapshotDocument,
                Uint8Array.from(Buffer.from(context.body.snapshotState, 'base64')),
              );
              hocuspocusDocument.broadcastStateless(
                JSON.stringify({ v: 1, type: 'restore-started' }),
              );
              await direct.transact((document) => {
                replaceDocumentContent(document, snapshotDocument!);
              });

              const restored = documentProjection(liveYDoc);
              const commit = await postInternalJson(
                djangoInternalUrl,
                internalSecret,
                `/internal/v1/documents/${documentId}/restore-commit`,
                {
                  eventId: data.eventId,
                  snapshotId: data.snapshotId,
                  expectedEpoch: data.expectedEpoch,
                  preRestoreState: beforeState,
                  preRestoreProjection: beforeRestore.data,
                  yjsState: Buffer.from(Y.encodeStateAsUpdate(liveYDoc)).toString('base64'),
                  ...restored,
                  data: restored.data,
                },
              );
              if (commit.status !== 200 || commit.body.ok !== true) {
                if (beforeDocument) {
                  await direct.transact((document) =>
                    replaceDocumentContent(document, beforeDocument!),
                  );
                }
                writeJson(
                  response,
                  commit.status === 409 ? 409 : commit.status === 404 ? 404 : 503,
                  { error: commit.status === 409 ? 'epoch_conflict' : 'restore_unavailable' },
                );
                return;
              }
              committed = true;
              const newEpoch = Number(commit.body.newEpoch);
              direct.context.contentEpoch = newEpoch;
              for (const connection of connections) {
                connection.context.contentEpoch = newEpoch;
              }
              hocuspocusDocument.broadcastStateless(
                JSON.stringify({ v: 1, type: 'restored', epoch: newEpoch }),
              );
              for (const connection of connections) {
                connection.close(ResetConnection);
              }
              writeJson(response, 200, {
                ok: true,
                newEpoch: commit.body.newEpoch,
                revision: commit.body.revision,
                preRestoreSnapshotId: String(commit.body.preRestoreSnapshotId),
              });
            } catch (error) {
              if (!committed && liveYDoc && beforeDocument && direct) {
                await direct.transact((document) =>
                  replaceDocumentContent(document, beforeDocument!),
                );
              }
              logError('document restore failed', error);
              if (!response.headersSent) {
                writeJson(response, 503, { error: 'restore_unavailable' });
              }
            } finally {
              snapshotDocument?.destroy();
              beforeDocument?.destroy();
              if (direct) await direct.disconnect();
              restoringDocuments.delete(documentId);
              if (!committed) {
                connections.forEach((connection, index) => {
                  connection.readOnly = priorReadOnly[index] ?? false;
                });
              }
            }
          });
        })
        .catch((error: unknown) => {
          if (error instanceof PayloadTooLargeError) {
            if (!response.headersSent) writeJson(response, 413, { error: 'payload_too_large' });
            return;
          }
          logError('invalid restore request', error);
          if (!response.headersSent) writeJson(response, 400, { error: 'bad_request' });
        });
      return;
    }

    const commentsMatch = pathname.match(
      /^\/internal\/v1\/documents\/([0-9a-f-]+)\/comments-changed$/,
    );
    if (request.method === 'POST' && commentsMatch) {
      const documentId = commentsMatch[1];
      if (!documentId) {
        writeJson(response, 400, { error: 'bad_request' });
        return;
      }
      if (!internalSecret || !hasValidInternalSecret(request, internalSecret)) {
        writeJson(response, 401, { error: 'unauthorized' });
        return;
      }
      void readRequestBody(request)
        .then(() => {
          const document = hocuspocus.documents.get(documentId);
          document?.broadcastStateless(
            JSON.stringify({ v: 1, type: 'comments-changed' }),
          );
          writeJson(response, 200, { ok: 'true' });
        })
        .catch((error: unknown) => {
          if (error instanceof PayloadTooLargeError) {
            if (!response.headersSent) writeJson(response, 413, { error: 'payload_too_large' });
            return;
          }
          logError('comment notification failed', error);
          if (!response.headersSent) writeJson(response, 400, { error: 'bad_request' });
        });
      return;
    }

    if (
      request.method === 'POST' &&
      pathname.startsWith('/internal/v1/documents/') &&
      pathname.endsWith('/access-changed')
    ) {
      if (!internalSecret || !hasValidInternalSecret(request, internalSecret)) {
        writeJson(response, 401, { error: 'unauthorized' });
        return;
      }
      const documentId = pathname.split('/')[4];
      if (!documentId) {
        writeJson(response, 400, { error: 'bad_request' });
        return;
      }
      void readRequestBody(request)
        .then(async (body) => {
          const data = JSON.parse(body) as {
            documentId?: string;
            userIds?: string[];
          };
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
                connection.sendStateless(
                  JSON.stringify({ v: 1, type: 'access-revoked', userId }),
                );
                connection.close();
                closed += 1;
              } else {
                const nextReadOnly = Boolean(user.readOnly);
                connection.readOnly = nextReadOnly;
                connection.sendStateless(
                  JSON.stringify({
                    v: 1,
                    type: 'role-changed',
                    role: user.role,
                    readOnly: nextReadOnly,
                    userId,
                  }),
                );
              }
            }
          }
          writeJson(response, 200, { ok: 'true', closed: String(closed) });
        })
        .catch((error: unknown) => {
          if (error instanceof PayloadTooLargeError) {
            if (!response.headersSent) writeJson(response, 413, { error: 'payload_too_large' });
            return;
          }
          if (!response.headersSent) writeJson(response, 400, { error: 'bad_request' });
        });
      return;
    }

    if (
      request.method === 'POST' &&
      pathname.startsWith('/internal/v1/users/') &&
      pathname.endsWith('/access-changed')
    ) {
      if (!internalSecret || !hasValidInternalSecret(request, internalSecret)) {
        writeJson(response, 401, { error: 'unauthorized' });
        return;
      }
      const userId = pathname.split('/')[4];
      if (!userId) {
        writeJson(response, 400, { error: 'bad_request' });
        return;
      }
      void readRequestBody(request)
        .then(() => {
          let closed = 0;
          for (const document of hocuspocus.documents.values()) {
            for (const connection of document.getConnections()) {
              if (connection.context.userId !== userId) continue;
              connection.sendStateless(
                JSON.stringify({ v: 1, type: 'access-revoked', userId }),
              );
              connection.close();
              closed += 1;
            }
          }
          writeJson(response, 200, { ok: 'true', closed: String(closed) });
        })
        .catch((error: unknown) => {
          if (error instanceof PayloadTooLargeError) {
            if (!response.headersSent) writeJson(response, 413, { error: 'payload_too_large' });
            return;
          }
          if (!response.headersSent) writeJson(response, 400, { error: 'bad_request' });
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

import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { extractXmlText } from './importGuestDocuments';

export type GuestVersionReason = 'initial' | 'auto' | 'manual' | 'pre-restore';

export interface GuestVersion {
  id: number;
  docId: string;
  title: string;
  createdAt: string;
  reason: GuestVersionReason;
  preview: string;
  state: Uint8Array;
}

const DB_NAME = 'coopedocs-guest-history';
const STORE_NAME = 'versions';
const MAX_VERSIONS = 30;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openHistoryDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
        store.createIndex('docId', 'docId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el historial local.'));
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error de IndexedDB.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('No se pudo guardar en IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada.'));
  });
}

function sameBytes(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function docPreview(ydoc: Y.Doc): string {
  try {
    return extractXmlText(ydoc.getXmlFragment('body')).replace(/\n{3,}/g, '\n\n').trim().slice(0, 1200);
  } catch {
    return '';
  }
}

export async function listGuestVersions(docId: string): Promise<GuestVersion[]> {
  const db = await openHistoryDb();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const index = tx.objectStore(STORE_NAME).index('docId');
  const rows = await requestResult(index.getAll(IDBKeyRange.only(docId)) as IDBRequest<GuestVersion[]>);
  return rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function pruneVersions(docId: string): Promise<void> {
  const rows = await listGuestVersions(docId);
  const cutoff = Date.now() - MAX_AGE_MS;
  const excess = rows.filter((row, indexPosition) => indexPosition >= MAX_VERSIONS || (indexPosition > 0 && Date.parse(row.createdAt) < cutoff));
  if (excess.length === 0) return;
  const db = await openHistoryDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  for (const row of excess) tx.objectStore(STORE_NAME).delete(row.id);
  await transactionDone(tx);
}

export async function saveGuestVersion(
  docId: string,
  ydoc: Y.Doc,
  title: string,
  reason: GuestVersionReason,
): Promise<GuestVersion | null> {
  const state = Y.encodeStateAsUpdate(ydoc);
  const previous = await listGuestVersions(docId);
  if (reason !== 'manual' && previous[0] && sameBytes(previous[0].state, state) && previous[0].title === title) {
    return null;
  }
  const versionInput = {
    docId,
    title: title || 'Documento sin título',
    createdAt: new Date().toISOString(),
    reason,
    preview: docPreview(ydoc),
    state,
  };
  const db = await openHistoryDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const addRequest = tx.objectStore(STORE_NAME).add(versionInput);
  const id = await requestResult(addRequest as IDBRequest<number>);
  await transactionDone(tx);
  await pruneVersions(docId);
  return { ...versionInput, id };
}

export async function clearGuestHistory(docId: string): Promise<void> {
  try {
    const rows = await listGuestVersions(docId);
    if (rows.length === 0) return;
    const db = await openHistoryDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    for (const row of rows) tx.objectStore(STORE_NAME).delete(row.id);
    await transactionDone(tx);
  } catch {
    // El historial es opcional; si falla no bloquea la eliminación del documento.
  }
}

export async function restoreGuestVersion(docId: string, version: GuestVersion): Promise<void> {
  const name = `coopedocs.guest.${docId}`;
  const currentDoc = new Y.Doc();
  const currentPersistence = new IndexeddbPersistence(name, currentDoc);
  try {
    await currentPersistence.whenSynced;
    await currentPersistence.clearData();
  } finally {
    currentDoc.destroy();
  }
  const restoredDoc = new Y.Doc();
  Y.applyUpdate(restoredDoc, version.state);
  const restoredPersistence = new IndexeddbPersistence(name, restoredDoc);
  try {
    await restoredPersistence.whenSynced;
  } finally {
    void restoredPersistence.destroy();
    restoredDoc.destroy();
  }
}

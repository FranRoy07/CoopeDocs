/**
 * Buzón IndexedDB compartido entre el service worker (Web Share Target POST)
 * y la página `/open-file`, que recoge los archivos compartidos desde Android.
 */
const DB_NAME = 'coopedocs-share-target';
const DB_VERSION = 1;
const STORE_NAME = 'files';

export interface SharedFileRecord {
  id: string;
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
  createdAt: number;
}

function openShareDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB.'));
  });
}

export async function saveSharedFiles(files: File[]): Promise<void> {
  if (files.length === 0) return;
  const db = await openShareDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const file of files) {
        const record: SharedFileRecord = {
          id: crypto.randomUUID(),
          name: file.name || `compartido-${Date.now()}`,
          type: file.type || 'application/octet-stream',
          lastModified: file.lastModified || Date.now(),
          blob: file,
          createdAt: Date.now(),
        };
        store.put(record);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('No se pudo guardar el archivo compartido.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada.'));
    });
  } finally {
    db.close();
  }
}

/** Devuelve y vacía los archivos compartidos pendientes (orden de llegada). */
export async function takeSharedTargetFiles(): Promise<File[]> {
  const db = await openShareDb();
  try {
    const records = await new Promise<SharedFileRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result as SharedFileRecord[]);
      request.onerror = () => reject(request.error ?? new Error('No se pudieron leer los archivos compartidos.'));
    });
    if (records.length === 0) return [];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const record of records) store.delete(record.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('No se pudo limpiar la cola de compartidos.'));
    });
    return records
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((record) => new File([record.blob], record.name, { type: record.type, lastModified: record.lastModified }));
  } finally {
    db.close();
  }
}

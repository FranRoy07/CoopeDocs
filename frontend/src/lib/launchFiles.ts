type LaunchFilesListener = (files: File[]) => void;

export type LaunchFileEntry =
  | File
  | {
      getFile: () => Promise<File>;
    };

let pendingLaunchFiles: File[] = [];
const listeners = new Set<LaunchFilesListener>();

/** Normaliza File o FileSystemFileHandle que devuelve launchQueue.files. */
export async function resolveLaunchFiles(entries: LaunchFileEntry[]): Promise<File[]> {
  const files: File[] = [];
  for (const entry of entries) {
    try {
      const file = entry instanceof File ? entry : await entry.getFile();
      if (file instanceof File) files.push(file);
    } catch {
      // Un handle revocado/no disponible no debe bloquear al resto.
    }
  }
  return files;
}

/** Guarda los archivos recibidos por File Handling API hasta que la app los procese. */
export function queueLaunchFiles(files: File[]): void {
  if (files.length === 0) return;
  pendingLaunchFiles = [...files];
  for (const listener of Array.from(listeners)) {
    listener(pendingLaunchFiles);
  }
}

/** Devuelve y limpia los archivos pendientes de una apertura desde el sistema operativo. */
export function takePendingLaunchFiles(): File[] {
  const files = pendingLaunchFiles;
  pendingLaunchFiles = [];
  return files;
}

/**
 * Escucha nuevas aperturas de archivos (por ejemplo, si CoopeDocs ya está abierto).
 * No emite archivos ya pendientes al suscribirse: el consumidor inicial los toma
 * explícitamente con takePendingLaunchFiles para evitar carreras de montaje.
 */
export function subscribeLaunchFiles(listener: LaunchFilesListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

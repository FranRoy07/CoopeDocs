export interface CachedDocumentMeta {
  id: string;
  title: string;
  templateKey: string;
  workspaceId: string;
  collectionId: string;
  workspaceName?: string;
  collectionName?: string;
}

const DOC_META_PREFIX = 'coopedocs.doc.meta.';

function isCachedDocumentMeta(value: unknown): value is CachedDocumentMeta {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.templateKey === 'string' &&
    typeof item.workspaceId === 'string' &&
    typeof item.collectionId === 'string'
  );
}

export function rememberDocumentMeta(meta: CachedDocumentMeta): void {
  try {
    window.localStorage.setItem(`${DOC_META_PREFIX}${meta.id}`, JSON.stringify(meta));
  } catch {
    // Sin almacenamiento disponible: no bloquea la edición.
  }
}

export function readDocumentMeta(documentId: string): CachedDocumentMeta | null {
  try {
    const raw = window.localStorage.getItem(`${DOC_META_PREFIX}${documentId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCachedDocumentMeta(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export interface CachedDocumentAccess {
  role: string;
  readOnly: boolean;
}

const DOC_ACCESS_PREFIX = 'coopedocs.doc.access.';

export function rememberDocumentAccess(documentId: string, access: CachedDocumentAccess): void {
  try {
    window.localStorage.setItem(`${DOC_ACCESS_PREFIX}${documentId}`, JSON.stringify(access));
  } catch {
    // Ignorar.
  }
}

export function readDocumentAccess(documentId: string): CachedDocumentAccess | null {
  try {
    const raw = window.localStorage.getItem(`${DOC_ACCESS_PREFIX}${documentId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDocumentAccess> | null;
    if (!parsed || typeof parsed.role !== 'string' || typeof parsed.readOnly !== 'boolean') return null;
    return { role: parsed.role, readOnly: parsed.readOnly };
  } catch {
    return null;
  }
}

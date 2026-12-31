export interface GuestDocumentIndex {
  id: string;
  title: string;
  updatedAt: string;
  imported?: boolean;
  templateKey?: string;
}

const GUEST_INDEX_KEY = 'coopedocs.guest.documents.v1';

function sortByUpdatedAt(documents: GuestDocumentIndex[]): GuestDocumentIndex[] {
  return [...documents].sort((a, b) => {
    const aTime = Date.parse(a.updatedAt || '') || 0;
    const bTime = Date.parse(b.updatedAt || '') || 0;
    return bTime - aTime;
  });
}

export function listGuestDocuments(): GuestDocumentIndex[] {
  const raw = localStorage.getItem(GUEST_INDEX_KEY);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return sortByUpdatedAt(
      value.filter(
        (item): item is GuestDocumentIndex =>
          typeof item === 'object' &&
          item !== null &&
          'id' in item &&
          typeof item.id === 'string',
      ),
    );
  } catch {
    return [];
  }
}

export function touchGuestDocument(id: string): void {
  updateGuestDocument(id, { updatedAt: new Date().toISOString() });
}

export function getRecentGuestDocuments(limit = 4): GuestDocumentIndex[] {
  return listGuestDocuments().slice(0, limit);
}

export function saveGuestDocumentIndex(documents: GuestDocumentIndex[]): void {
  localStorage.setItem(GUEST_INDEX_KEY, JSON.stringify(documents));
}

export function createGuestDocument(title = 'Documento sin título', templateKey = 'free'): GuestDocumentIndex {
  const id =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
  const document = {
    id,
    title,
    updatedAt: new Date().toISOString(),
    templateKey,
  };
  saveGuestDocumentIndex([document, ...listGuestDocuments()]);
  return document;
}

export function updateGuestDocument(
  id: string,
  updates: Partial<Pick<GuestDocumentIndex, 'title' | 'updatedAt' | 'imported'>>,
): void {
  const documents = listGuestDocuments();
  const next = documents.map((document) =>
    document.id === id
      ? { ...document, ...updates, updatedAt: updates.updatedAt ?? new Date().toISOString() }
      : document,
  );
  saveGuestDocumentIndex(next);
}

export function removeGuestDocument(id: string): void {
  saveGuestDocumentIndex(listGuestDocuments().filter((document) => document.id !== id));
  try {
    window.localStorage.removeItem(`coopedocs.pendingContent.${id}`);
  } catch {
    // Ignorar.
  }
}

const PENDING_CONTENT_PREFIX = 'coopedocs.pendingContent.';

export function saveGuestPendingHtml(id: string, html: string): void {
  try {
    window.localStorage.setItem(`${PENDING_CONTENT_PREFIX}${id}`, html);
  } catch {
    // Si no hay espacio, el documento se crea vacío.
  }
}

export function takeGuestPendingHtml(id: string): string | null {
  try {
    const key = `${PENDING_CONTENT_PREFIX}${id}`;
    const value = window.localStorage.getItem(key);
    if (value) window.localStorage.removeItem(key);
    return value;
  } catch {
    return null;
  }
}

export function getPendingGuestDocuments(): GuestDocumentIndex[] {
  return listGuestDocuments().filter((doc) => !doc.imported);
}

export function plainTextToHtml(text: string): string {
  const paragraphs = (text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return '<p></p>';
  const escape = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return paragraphs.map((line) => `<p>${escape(line)}</p>`).join('');
}

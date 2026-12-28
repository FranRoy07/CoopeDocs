export interface GuestDocumentIndex {
  id: string;
  title: string;
  updatedAt: string;
  imported?: boolean;
  templateKey?: string;
}

const GUEST_INDEX_KEY = 'coopedocs.guest.documents.v1';

export function listGuestDocuments(): GuestDocumentIndex[] {
  const raw = localStorage.getItem(GUEST_INDEX_KEY);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is GuestDocumentIndex =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        typeof item.id === 'string',
    );
  } catch {
    return [];
  }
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
}

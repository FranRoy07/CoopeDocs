import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { listGuestDocuments, updateGuestDocument, type GuestDocumentIndex } from './guestDocuments';

export interface GuestImportTarget {
  workspaceId: string;
  collectionId: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function extractXmlText(node: Y.XmlFragment | Y.XmlElement): string {
  const parts: string[] = [];
  for (const child of node.toArray()) {
    if (child instanceof Y.XmlText) {
      parts.push(child.toString());
    } else if (child instanceof Y.XmlElement) {
      const inner = extractXmlText(child);
      const blockNames = new Set(['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'horizontalRule']);
      parts.push(blockNames.has(child.nodeName) ? `${inner}\n` : inner);
    }
  }
  return parts.join('');
}

async function readGuestDocState(documentId: string): Promise<{ yjsState: string; plainText: string }> {
  const ydoc = new Y.Doc();
  const persistence = new IndexeddbPersistence(`coopedocs.guest.${documentId}`, ydoc);
  try {
    await persistence.whenSynced;
    const update = Y.encodeStateAsUpdate(ydoc);
    let plainText = '';
    try {
      plainText = extractXmlText(ydoc.getXmlFragment('body')).replace(/\n{3,}/g, '\n\n').trim();
    } catch {
      plainText = '';
    }
    return { yjsState: bytesToBase64(update), plainText };
  } finally {
    await persistence.destroy();
    ydoc.destroy();
  }
}

async function getCsrf(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await response.json()) as { csrf_token: string }).csrf_token;
}

export async function importGuestDocuments(
  documents: GuestDocumentIndex[],
  target: GuestImportTarget,
): Promise<{ imported: number; skipped: number; failed: number }> {
  const csrf = await getCsrf();
  let imported = 0;
  let skipped = 0;
  let failed = 0;

  for (const document of documents) {
    if (document.imported) {
      skipped += 1;
      continue;
    }
    try {
      const { yjsState, plainText } = await readGuestDocState(document.id);
      const response = await fetch('/api/v1/documents/import/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRFToken': csrf,
        },
        body: JSON.stringify({
          yjsState,
          title: document.title || 'Documento sin título',
          plainText,
          collectionId: target.collectionId,
          workspaceId: target.workspaceId,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message ?? `Error ${response.status}`);
      }
      updateGuestDocument(document.id, { imported: true });
      imported += 1;
    } catch {
      failed += 1;
    }
  }

  return { imported, skipped, failed };
}

export function getPendingGuestDocuments(): GuestDocumentIndex[] {
  return listGuestDocuments().filter((doc) => !doc.imported);
}

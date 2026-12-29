import { generateJSON, getSchema } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { prosemirrorJSONToYDoc } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

export interface ParsedImportFile {
  title: string;
  html: string;
  plainText: string;
  filename: string;
}

export interface ImportedFileDocument {
  id: string;
  title: string;
}

async function getCsrf(): Promise<string> {
  const response = await fetch('/api/v1/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('No se pudo validar la solicitud.');
  return ((await response.json()) as { csrf_token: string }).csrf_token;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function errorMessage(payload: unknown, fallback: string): string {
  if (typeof payload !== 'object' || payload === null) return fallback;
  if ('error' in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === 'string') return error;
    if (Array.isArray(error) && typeof error[0] === 'string') return error[0];
    if (typeof error === 'object' && error !== null) {
      const record = error as { message?: string; fields?: Record<string, string[] | string> };
      const fields = record.fields ?? {};
      const first = Object.values(fields)[0];
      const fieldMessage = Array.isArray(first) ? first[0] : first;
      return fieldMessage ?? record.message ?? fallback;
    }
  }
  return fallback;
}

export async function parseImportFile(file: File): Promise<ParsedImportFile> {
  const csrf = await getCsrf();
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch('/api/v1/documents/parse-file/', {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'X-CSRFToken': csrf },
    body: formData,
  });
  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) throw new Error(errorMessage(payload, 'No se pudo leer el archivo.'));
  return payload as ParsedImportFile;
}

export function htmlToYjsState(html: string): string {
  const extensions = [StarterKit, Image];
  const schema = getSchema(extensions);
  const json = generateJSON(html, extensions);
  const ydoc = prosemirrorJSONToYDoc(schema, json, 'body');
  try {
    return bytesToBase64(Y.encodeStateAsUpdate(ydoc));
  } finally {
    ydoc.destroy();
  }
}

export async function importFileToCloud(
  file: File,
  target: { workspaceId: string; collectionId: string },
): Promise<ImportedFileDocument> {
  const parsed = await parseImportFile(file);
  const csrf = await getCsrf();
  const yjsState = htmlToYjsState(parsed.html || '<p></p>');
  const baseTitle = (parsed.title || file.name.replace(/\.[^.]+$/, '') || 'Documento importado').slice(0, 200);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const title = attempt === 0 ? baseTitle : `${baseTitle} (${attempt + 1})`.slice(0, 240);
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
        title,
        plainText: parsed.plainText,
        workspaceId: target.workspaceId,
        collectionId: target.collectionId,
      }),
    });
    const payload = (await response.json().catch(() => null)) as unknown;
    if (response.ok) return payload as ImportedFileDocument;
    if (response.status === 409) continue;
    throw new Error(errorMessage(payload, 'No se pudo importar el archivo.'));
  }
  throw new Error('Ya existe un documento con ese nombre en la colección.');
}

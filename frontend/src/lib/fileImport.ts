import { generateJSON, getSchema } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { prosemirrorJSONToYDoc } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { plainTextToHtml } from './guestDocuments';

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

const PENDING_PARSED_KEY = 'coopedocs.pendingParsedImport';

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

/**
 * Parseo local para invitados (sin sesión): TXT, MD simple y HTML sanitizado.
 * DOCX requiere iniciar sesión porque se procesa en el backend.
 */
export async function parseClientTextFile(file: File): Promise<ParsedImportFile> {
  const lower = file.name.toLowerCase();
  const extension = lower.slice(lower.lastIndexOf('.'));
  if (!['.txt', '.md', '.markdown', '.html', '.htm'].includes(extension)) {
    throw new Error('Inicia sesión para importar archivos DOCX.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('El archivo supera el máximo de 2 MB.');
  }
  const raw = await file.text();
  const title = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 200) || 'Documento importado';
  if (extension === '.html' || extension === '.htm') {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    doc.querySelectorAll('script, style, iframe, object, embed, link, meta').forEach((node) => node.remove());
    doc.querySelectorAll('*').forEach((element) => {
      for (const attribute of Array.from(element.attributes)) {
        const name = attribute.name.toLowerCase();
        if (name.startsWith('on') || name === 'style' || (name === 'href' && /^\s*javascript:/i.test(attribute.value))) {
          element.removeAttribute(attribute.name);
        }
      }
    });
    const plainText = (doc.body.textContent || '').trim();
    return { title, html: doc.body.innerHTML || '<p></p>', plainText, filename: file.name };
  }
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let html: string;
  if (extension === '.md' || extension === '.markdown') {
    const blocks: string[] = [];
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const escape = (value: string) =>
        value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const inline = (value: string) =>
        escape(value)
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/`([^`]+)`/g, '<code>$1</code>');
      const heading = line.match(/^(#{1,3})\s+(.*)$/);
      if (heading) {
        const level = heading[1]?.length ?? 1;
        blocks.push(`<h${level}>${inline(heading[2] ?? '')}</h${level}>`);
      } else if (/^[-*+]\s+/.test(line)) {
        blocks.push(`<li>${inline(line.replace(/^[-*+]\s+/, ''))}</li>`);
      } else {
        blocks.push(`<p>${inline(line)}</p>`);
      }
    }
    html = blocks.join('') || '<p></p>';
  } else {
    html = plainTextToHtml(raw);
  }
  const plainText = lines.map((line) => line.trim()).filter(Boolean).join('\n');
  return { title, html, plainText, filename: file.name };
}

export function storePendingParsedImport(parsed: ParsedImportFile): void {
  try {
    window.sessionStorage.setItem(PENDING_PARSED_KEY, JSON.stringify(parsed));
  } catch {
    // Sin sessionStorage no se puede diferir la importación.
  }
}

export function takePendingParsedImport(): ParsedImportFile | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_PARSED_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PENDING_PARSED_KEY);
    return JSON.parse(raw) as ParsedImportFile;
  } catch {
    return null;
  }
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

export async function importParsedToCloud(
  parsed: ParsedImportFile,
  target: { workspaceId: string; collectionId: string },
): Promise<ImportedFileDocument> {
  const csrf = await getCsrf();
  const yjsState = htmlToYjsState(parsed.html || '<p></p>');
  const baseTitle = (parsed.title || parsed.filename.replace(/\.[^.]+$/, '') || 'Documento importado').slice(0, 200);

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

export async function importFileToCloud(
  file: File,
  target: { workspaceId: string; collectionId: string },
): Promise<ImportedFileDocument> {
  const parsed = await parseImportFile(file);
  return importParsedToCloud(parsed, target);
}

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
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_PDF_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;

const SUPPORTED_LOCAL_EXTENSIONS = ['.txt', '.md', '.markdown', '.html', '.htm', '.docx', '.pdf'];

function extensionOf(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

function titleFromFilename(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim().slice(0, 200) || 'Documento importado';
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

/** Limpia HTML importado de scripts, estilos, manejadores inline y URLs peligrosas. */
function sanitizeImportedHtml(raw: string, options: { stripImages?: boolean } = {}): {
  html: string;
  plainText: string;
} {
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, link, meta').forEach((node) => node.remove());
  if (options.stripImages) doc.querySelectorAll('img').forEach((node) => node.remove());
  doc.querySelectorAll('*').forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || (name === 'href' && /^\s*javascript:/i.test(attribute.value))) {
        element.removeAttribute(attribute.name);
      }
    }
  });
  return {
    html: doc.body.innerHTML || '<p></p>',
    plainText: (doc.body.textContent || '').trim(),
  };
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

async function parseDocxLocalFile(file: File): Promise<ParsedImportFile> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('El archivo supera el máximo de 2 MB.');
  }
  const mammoth = (await import('mammoth')).default;
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const sanitized = sanitizeImportedHtml(result.value || '<p></p>', { stripImages: true });
  return {
    title: titleFromFilename(file.name),
    html: sanitized.html,
    plainText: sanitized.plainText,
    filename: file.name,
  };
}

function extractPdfPageText(items: unknown[]): string {
  let text = '';
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('str' in item)) continue;
    const str = (item as { str?: unknown }).str;
    if (typeof str !== 'string') continue;
    const hasEol = Boolean((item as { hasEOL?: unknown }).hasEOL);
    text += str;
    if (hasEol) text += '\n';
    else if (str && !str.endsWith(' ')) text += ' ';
  }
  return text;
}

async function parsePdfLocalFile(file: File): Promise<ParsedImportFile> {
  if (file.size > MAX_PDF_FILE_BYTES) {
    throw new Error('El PDF supera el máximo de 10 MB.');
  }
  const pdfjs = await import('pdfjs-dist');
  const workerSource = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerSource;
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch {
    void loadingTask.destroy();
    throw new Error('No se pudo leer el PDF. Verifica que el archivo no esté dañado.');
  }
  const chunks: string[] = [];
  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new Error(`El PDF tiene más de ${MAX_PDF_PAGES} páginas. Divídelo o usa un documento más corto.`);
    }
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      chunks.push(extractPdfPageText(content.items));
    }
  } finally {
    await loadingTask.destroy();
  }
  const paragraphs = chunks
    .join('\n')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (paragraphs.length === 0) {
    throw new Error(
      'No se pudo extraer texto del PDF. Puede ser un documento escaneado (imagen); usa un PDF con texto seleccionable.',
    );
  }
  const plainText = paragraphs.join('\n');
  return {
    title: (paragraphs[0] ?? titleFromFilename(file.name)).slice(0, 200),
    html: plainTextToHtml(plainText),
    plainText,
    filename: file.name,
  };
}

/**
 * Parseo local sin backend: TXT, MD/Markdown, HTML, DOCX (mammoth.js) y PDF con texto
 * (pdfjs-dist). Ambos motores se cargan bajo demanda. Suficiente para invitados y para
 * abrir archivos antes de que la API responda.
 */
export async function parseLocalFile(file: File): Promise<ParsedImportFile> {
  const extension = extensionOf(file.name);
  if (extension === '.doc') {
    throw new Error(
      'El formato .doc (Word antiguo) no está soportado. Conviértelo a .docx e inténtalo de nuevo.',
    );
  }
  if (!SUPPORTED_LOCAL_EXTENSIONS.includes(extension)) {
    throw new Error('Formato no soportado. Usa MD, TXT, HTML, DOCX o PDF.');
  }
  if (extension === '.docx') return parseDocxLocalFile(file);
  if (extension === '.pdf') return parsePdfLocalFile(file);
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('El archivo supera el máximo de 2 MB.');
  }
  const raw = await file.text();
  const title = titleFromFilename(file.name);
  if (extension === '.html' || extension === '.htm') {
    const sanitized = sanitizeImportedHtml(raw);
    return { title, html: sanitized.html, plainText: sanitized.plainText, filename: file.name };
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

/**
 * Convierte HTML a estado Yjs. El motor de TipTap/Yjs se importa dinámicamente para
 * no incluirlo en el bundle inicial de la app.
 */
export async function htmlToYjsState(html: string): Promise<string> {
  const [{ generateJSON, getSchema }, { default: Image }, { default: StarterKit }, { prosemirrorJSONToYDoc }, Y] =
    await Promise.all([
      import('@tiptap/core'),
      import('@tiptap/extension-image'),
      import('@tiptap/starter-kit'),
      import('@tiptap/y-tiptap'),
      import('yjs'),
    ]);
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
  const yjsState = await htmlToYjsState(parsed.html || '<p></p>');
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
  const parsed = await parseLocalFile(file);
  return importParsedToCloud(parsed, target);
}

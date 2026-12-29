import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BASE = process.env.SMOKE_BASE || 'https://coopedocs.onrender.com';
const PASSWORD = 'ClaveSegura#2026';
const suffix = Date.now();
const ownerEmail = `smoke-owner-${suffix}@example.com`;
const editorEmail = `smoke-editor-${suffix}@example.com`;

function loadEnvValue(key) {
  const envPath = path.resolve('..', '.env');
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const index = trimmed.indexOf('=');
    if (trimmed.slice(0, index).trim() === key) {
      return trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return '';
}

async function browserApi(page, method, apiPath, body) {
  return await page.evaluate(
    async ({ method, apiPath, body }) => {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (method !== 'GET') {
        const csrfRes = await fetch('/api/v1/auth/csrf/', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        const csrf = (await csrfRes.json()).csrf_token;
        headers['X-CSRFToken'] = csrf;
      }
      const response = await fetch(apiPath, {
        method,
        credentials: 'include',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      return { status: response.status, text, json };
    },
    { method, apiPath, body },
  );
}

async function register(page, email, name) {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  const result = await browserApi(page, 'POST', '/api/v1/auth/register/', {
    email,
    password: PASSWORD,
    name,
  });
  if (result.status !== 201) throw new Error(`register ${email} HTTP ${result.status}: ${result.text.slice(0, 200)}`);
  console.log('OK register', email.split('@')[0]);
}

function log(step) {
  console.log(`== ${step}`);
}

const browser = await chromium.launch();
const contextA = await browser.newContext();
const contextB = await browser.newContext();
const contextAnon = await browser.newContext();
const pageA = await contextA.newPage();
const pageB = await contextB.newPage();
const pageAnon = await contextAnon.newPage();
for (const page of [pageA, pageB, pageAnon]) {
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(120000);
  page.on('pageerror', (error) => console.log('[pageerror]', error.message.slice(0, 200)));
}

let workspaceId = '';
let docId = '';

try {
  log('registro dueña');
  await register(pageA, ownerEmail, 'Smoke Dueña');
  await pageA.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded' });
  await pageA.getByRole('heading', { name: 'Documentos recientes' }).waitFor({ timeout: 90000 });

  const wsRes = await browserApi(pageA, 'GET', '/api/v1/workspaces/');
  const workspaces = wsRes.json.results;
  const workspace = workspaces.find((w) => w.name === 'Mi espacio') ?? workspaces[0];
  workspaceId = workspace.id;
  const colsRes = await browserApi(pageA, 'GET', `/api/v1/workspaces/${workspaceId}/collections/`);
  const collections = colsRes.json;
  const general = collections.find((c) => c.name === 'General') ?? collections[0];
  if (!general) throw new Error('sin colección General');

  log('crear documento en UI');
  await pageA.goto(`${BASE}/app/documentos`, { waitUntil: 'domcontentloaded' });
  await pageA.waitForFunction(
    () => document.querySelectorAll('select[aria-label="Colección"] option').length > 0,
    null,
    { timeout: 60000 },
  );
  await pageA.getByLabel('Título del nuevo documento').fill('Acta smoke producción');
  await pageA.getByRole('button', { name: 'Nuevo documento' }).click();
  const newDocRow = pageA.locator('li', { hasText: 'Acta smoke producción' }).first();
  await newDocRow.waitFor({ timeout: 30000 });
  await newDocRow.getByRole('button', { name: 'Abrir', exact: true }).click();
  await pageA.waitForURL(/\/app\/doc\//, { timeout: 30000 });
  docId = pageA.url().split('/app/doc/')[1].split(/[/?#]/)[0];
  const docUrl = `${BASE}/app/doc/${docId}`;
  await pageA.locator('.ProseMirror').waitFor({ timeout: 30000 });
  await pageA.getByText('Guardado en la nube').first().waitFor({ timeout: 90000 });
  console.log('OK documento y colaboración montados:', docId);

  log('crear enlace de invitación');
  await pageA.goto(`${BASE}/app/espacios`, { waitUntil: 'domcontentloaded' });
  await pageA.getByRole('heading', { name: /Invitar a Mi espacio/ }).waitFor({ timeout: 60000 });
  await pageA.getByLabel('Rol del enlace de invitación').selectOption('editor');
  await pageA.getByRole('button', { name: /^(Crear|Renovar) enlace$/ }).click();
  const inviteInput = pageA.getByLabel('Enlace de invitación', { exact: true });
  await inviteInput.waitFor({ timeout: 30000 });
  const inviteUrl = await inviteInput.inputValue();
  if (!inviteUrl.startsWith(`${BASE}/invite/`)) throw new Error('invite url inesperada: ' + inviteUrl);

  log('registrar editora y aceptar invitación');
  await register(pageB, editorEmail, 'Smoke Editora');
  await pageB.goto(inviteUrl, { waitUntil: 'domcontentloaded' });
  await pageB.getByRole('heading', { name: 'Invitación a un espacio' }).waitFor({ timeout: 60000 });
  await pageB.getByRole('button', { name: 'Unirme al espacio' }).click();
  await pageB.waitForURL(/\/app$/, { timeout: 60000 });

  log('abrir documento con dos usuarias');
  await pageA.goto(docUrl, { waitUntil: 'domcontentloaded' });
  await pageA.getByText('Guardado en la nube').first().waitFor({ timeout: 90000 });
  await pageB.goto(docUrl, { waitUntil: 'domcontentloaded' });
  await pageB.getByText('Guardado en la nube').first().waitFor({ timeout: 90000 });
  await pageA.getByText('2 conectados').waitFor({ timeout: 90000 });
  console.log('OK presencia 2 conectados (WSS productivo)');

  log('edición en tiempo real');
  await pageA.locator('.ProseMirror').click();
  await pageA.keyboard.type('Hola producción de Ana');
  await pageB.locator('.ProseMirror').getByText('Hola producción de Ana').waitFor({ timeout: 30000 });
  await pageB.locator('.ProseMirror').click();
  await pageB.keyboard.press('Control+End');
  await pageB.keyboard.type(' y respuesta de Bruno');
  await pageA.locator('.ProseMirror').getByText('respuesta de Bruno').waitFor({ timeout: 30000 });
  console.log('OK sync bidireccional');

  log('comentario con mención y notificación');
  await pageB.getByRole('tab', { name: 'Comentarios' }).click();
  await pageB.getByLabel('Nuevo comentario').fill(`Hola @${ownerEmail} revisá esto`);
  await pageB.getByRole('button', { name: 'Comentar', exact: true }).click();
  await pageB.getByText(`Hola @${ownerEmail} revisá esto`).waitFor({ timeout: 30000 });
  await pageA.getByRole('button', { name: 'Abrir notificaciones' }).click();
  const dialogA = pageA.getByRole('dialog', { name: 'Notificaciones' });
  await dialogA.waitFor({ timeout: 30000 });
  await dialogA.getByText(/te mencionó/).waitFor({ timeout: 30000 });
  await pageA.getByRole('button', { name: 'Abrir notificaciones' }).click();
  console.log('OK comentario y notificación');

  log('enlace público con contraseña y comentario anónimo');
  await pageA.getByRole('tab', { name: 'Compartir' }).click();
  await pageA.getByLabel('Contraseña del enlace público').fill('ClavePublica#1');
  await pageA.getByRole('button', { name: 'Crear enlace público' }).click();
  const shareInput = pageA.getByLabel('Enlace público', { exact: true });
  await shareInput.waitFor({ timeout: 30000 });
  const shareUrl = await shareInput.inputValue();
  if (!shareUrl.startsWith(`${BASE}/s/`)) throw new Error('share url inesperada: ' + shareUrl);
  await pageAnon.goto(shareUrl, { waitUntil: 'domcontentloaded' });
  await pageAnon.getByRole('heading', { name: 'Documento protegido' }).waitFor({ timeout: 60000 });
  await pageAnon.getByLabel('Contraseña del documento').fill('ClavePublica#1');
  await pageAnon.getByRole('button', { name: 'Ver documento' }).click();
  await pageAnon.getByRole('heading', { name: 'Comentarios' }).waitFor({ timeout: 60000 });
  await pageAnon.getByLabel('Tu nombre').fill('Visita Smoke');
  await pageAnon.getByLabel('Escribe un comentario').fill('Comentario público en producción');
  await pageAnon.getByRole('button', { name: 'Publicar comentario' }).click();
  await pageAnon.getByText('Comentario público en producción').waitFor({ timeout: 30000 });
  console.log('OK enlace público con contraseña y comentarios');

  const defaultFrom = loadEnvValue('DEFAULT_FROM_EMAIL');
  if (defaultFrom) {
    log('envío de invitación por correo real desde Render (Brevo)');
    const inviteEmail = defaultFrom.replace(/^.*<|>$/g, '').trim();
    const inviteRes = await browserApi(pageA, 'POST', `/api/v1/workspaces/${workspaceId}/invitations/`, {
      email: inviteEmail,
      role: 'viewer',
    });
    if (inviteRes.status !== 201) throw new Error(`invitación email HTTP ${inviteRes.status}: ${inviteRes.text.slice(0, 200)}`);
    console.log('OK email de invitación aceptado por Brevo desde producción (dominio destino:', inviteEmail.split('@').pop(), ')');
  }

  log('subir portada a Neon Object Storage');
  await pageA.goto(`${BASE}/app/documentos`, { waitUntil: 'domcontentloaded' });
  const recipeRow = pageA.locator('li', { hasText: 'Receta de ejemplo (puedes borrarla)' }).first();
  await recipeRow.waitFor({ timeout: 60000 });
  await recipeRow.getByRole('button', { name: 'Abrir', exact: true }).click();
  await pageA.waitForURL(/\/app\/doc\//, { timeout: 30000 });
  await pageA.locator('.ProseMirror').waitFor({ timeout: 30000 });
  await pageA.getByText('Guardado en la nube').first().waitFor({ timeout: 90000 });
  await pageA.waitForSelector('input[type="file"]', { timeout: 30000 });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await pageA.locator('input[type="file"]').first().setInputFiles({
    name: 'portada-smoke.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await pageA.getByText('Portada subida y confirmada.').waitFor({ timeout: 90000 });
  const coverImg = pageA.locator('img[alt^="Portada de"]').first();
  await coverImg.waitFor({ timeout: 30000 });
  const coverSrc = await coverImg.getAttribute('src');
  if (!coverSrc || !coverSrc.includes('/api/v1/assets/')) throw new Error('cover src inesperado: ' + coverSrc);
  const coverRes = await browserApi(pageA, 'GET', coverSrc);
  if (coverRes.status !== 200) throw new Error(`cover content HTTP ${coverRes.status}`);
  console.log('OK portada subida a Neon Object Storage y servida por API');

  console.log('SMOKE PROD COMPLETO OK');
} finally {
  const cleanup = async (page, label, deleteWorkspace = false) => {
    try {
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => undefined);
      if (deleteWorkspace && workspaceId) {
        const delWs = await browserApi(page, 'DELETE', `/api/v1/workspaces/${workspaceId}/`);
        console.log(`cleanup ${label} workspace:`, delWs.status);
      }
      const delAccount = await browserApi(page, 'POST', '/api/v1/auth/account/delete/', { password: PASSWORD });
      console.log(`cleanup ${label} account:`, delAccount.status);
    } catch (error) {
      console.log(`cleanup ${label} error:`, error instanceof Error ? error.message : error);
    }
  };
  await cleanup(pageA, 'owner', true);
  await cleanup(pageB, 'editor', false);
  await contextA.close();
  await contextB.close();
  await contextAnon.close();
  await browser.close();
}

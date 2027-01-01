import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import * as Y from 'yjs';

const PASSWORD = 'ClaveSegura#2026';
const BACKEND_URL = 'http://127.0.0.1:8000';

function rootEnv(key: string): string {
  const envPath = path.resolve(import.meta.dirname, '../../.env');
  if (!fs.existsSync(envPath)) return '';
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (line.startsWith(`${key}=`)) return line.slice(key.length + 1).trim();
  }
  return '';
}

function internalSecret(): string {
  return rootEnv('INTERNAL_SERVICE_SECRET');
}

async function registerViaApi(page: Page, email: string, name = 'E2E'): Promise<string> {
  await page.goto('/');
  const csrfRes = await page.request.get('/api/v1/auth/csrf/');
  expect(csrfRes.ok()).toBeTruthy();
  const { csrf_token } = (await csrfRes.json()) as { csrf_token: string };
  const res = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: PASSWORD, name },
    headers: { 'X-CSRFToken': csrf_token },
  });
  expect(res.status(), await res.text()).toBe(201);
  const body = (await res.json()) as { csrf_token: string };
  return body.csrf_token;
}

async function createWorkspaceAndCollection(page: Page, csrf: string) {
  const wsRes = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Fase2 ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(wsRes.status()).toBe(201);
  const workspace = (await wsRes.json()) as { id: string };
  const colRes = await page.request.get(`/api/v1/workspaces/${workspace.id}/collections/`);
  expect(colRes.ok()).toBeTruthy();
  const collections = (await colRes.json()) as Array<{ id: string }>;
  return { workspaceId: workspace.id, collectionId: collections[0].id };
}

async function createDocument(
  page: Page,
  csrf: string,
  workspaceId: string,
  collectionId: string,
  title: string,
  item_type = 'cooking',
) {
  const res = await page.request.post('/api/v1/documents/', {
    data: { workspace: workspaceId, collection: collectionId, title, item_type },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; title: string };
}

async function persistProjection(
  request: APIRequestContext,
  documentId: string,
  title: string,
  plainText: string,
  epoch = 1,
) {
  const secret = internalSecret();
  expect(secret, 'INTERNAL_SERVICE_SECRET debe estar en .env').toBeTruthy();
  const res = await request.post(`${BACKEND_URL}/internal/v1/documents/${documentId}/state`, {
    data: {
      yjsState: 'AAE=',
      contentEpoch: epoch,
      title,
      plainText,
      data: { schemaVersion: 1 },
    },
    headers: { Authorization: `Bearer ${secret}` },
  });
  expect(res.status(), await res.text()).toBe(200);
}

function makeYjsState(text: string): string {
  const doc = new Y.Doc();
  doc.getText('title').insert(0, 'Receta importada');
  doc.getXmlFragment('body').insert(0, [new Y.XmlText(text)]);
  const bytes = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

test('importación: modo invitado a cuenta y rechazo de payloads inválidos', async ({ page }) => {
  const suffix = Date.now();
  await page.goto('/');
  await page.getByRole('button', { name: 'Modo invitado' }).click();
  await page.getByRole('button', { name: 'Empezar en blanco' }).first().click();
  await page.getByLabel(/t.tulo del documento/i).fill('Receta local Fase 2');
  await expect(page.getByLabel(/t.tulo del documento/i)).toHaveValue('Receta local Fase 2');

  const csrf = await registerViaApi(page, `import-${suffix}@example.com`, 'Importador');
  const { workspaceId, collectionId } = await createWorkspaceAndCollection(page, csrf);

  const payload = {
    yjsState: makeYjsState('Harina, huevos y aceite'),
    title: 'Receta importada',
    workspaceId,
    collectionId,
  };
  const imported = await page.request.post('/api/v1/documents/import/', {
    data: payload,
    headers: { 'X-CSRFToken': csrf },
  });
  expect(imported.status(), await imported.text()).toBe(201);
  const doc = (await imported.json()) as { id: string; title: string };
  expect(doc.title).toBe('Receta importada');

  const detail = await page.request.get(`/api/v1/documents/${doc.id}/`);
  expect(detail.status()).toBe(200);
  expect((await detail.json()).title).toBe('Receta importada');

  // Duplicado en la misma colección -> 409
  const duplicate = await page.request.post('/api/v1/documents/import/', {
    data: payload,
    headers: { 'X-CSRFToken': csrf },
  });
  expect(duplicate.status()).toBe(409);

  // Payload inválido o sobredimensionado -> 400
  const invalid = await page.request.post('/api/v1/documents/import/', {
    data: { ...payload, title: 'Otro', yjsState: '!!!no-base64!!!' },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(invalid.status()).toBe(400);
  const oversized = await page.request.post('/api/v1/documents/import/', {
    data: { ...payload, title: 'Otro', yjsState: 'A'.repeat(1_600_000) },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(oversized.status()).toBe(400);

  await page.reload();
  await expect(page.getByText('Receta importada')).toBeVisible();
});

test('búsqueda avanzada: contenido, resaltado, filtro y paginación', async ({ page }) => {
  const csrf = await registerViaApi(page, `search-${Date.now()}@example.com`);
  const { workspaceId, collectionId } = await createWorkspaceAndCollection(page, csrf);
  const first = await createDocument(page, csrf, workspaceId, collectionId, 'Pan de campo');
  await persistProjection(page.request, first.id, 'Pan de campo', 'Harina integral y levadura madre');
  for (let i = 0; i < 12; i += 1) {
    const doc = await createDocument(page, csrf, workspaceId, collectionId, `Pan extra ${i}`);
    await persistProjection(page.request, doc.id, `Pan extra ${i}`, `Masa número ${i}`);
  }

  await page.reload();
  await expect(page.getByRole('button', { name: 'Documentos', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Documentos', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/documentos$/);
  const query = page.getByPlaceholder('Buscar por título o contenido');
  await query.fill('levadura madre');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.locator('mark').first()).toBeVisible();
  const marks = (await page.locator('mark').allTextContents()).join(' ');
  expect(marks).toContain('levadura');
  expect(marks).toContain('madre');
  await expect(page.getByText('Pan de campo').first()).toBeVisible();

  await query.fill('Pan');
  await page.getByRole('button', { name: 'Buscar' }).click();
  const loadMore = page.getByRole('button', { name: 'Cargar más' });
  await expect(loadMore).toBeVisible();
  await loadMore.click();
  await expect(page.getByText(/Página 2/)).toBeVisible();
});

test('exportación: formatos disponibles y HTML sin scripts ejecutables', async ({ page }) => {
  const csrf = await registerViaApi(page, `export-${Date.now()}@example.com`);
  const { workspaceId, collectionId } = await createWorkspaceAndCollection(page, csrf);
  const doc = await createDocument(page, csrf, workspaceId, collectionId, 'Export <script>alert(1)</script>');
  await persistProjection(
    page.request,
    doc.id,
    'Export <script>alert(1)</script>',
    '<img src=x onerror=alert(2)> Contenido de prueba',
  );

  for (const fmt of ['md', 'html', 'txt', 'json', 'pdf', 'docx']) {
    const res = await page.request.get(`/api/v1/documents/${doc.id}/export/${fmt}/`);
    expect(res.status(), `${fmt}: ${res.status()}`).toBe(200);
    expect(res.headers()['content-disposition']).toContain('attachment');
    if (fmt === 'html') {
      const body = await res.text();
      expect(body.toLowerCase()).not.toContain('<script>');
      expect(body.toLowerCase()).not.toContain('<img');
      expect(body).toContain('&lt;script&gt;');
      expect(res.headers()['content-security-policy']).toContain('sandbox');
      expect(res.headers()['x-content-type-options']).toBe('nosniff');
    }
  }
});

test('descarga desde Archivo no abre pestañas y sugiere el archivo con extensión', async ({ page }) => {
  const csrf = await registerViaApi(page, `descarga-${Date.now()}@example.com`);
  const { workspaceId, collectionId } = await createWorkspaceAndCollection(page, csrf);
  const doc = await createDocument(page, csrf, workspaceId, collectionId, 'Descarga directa');
  await persistProjection(page.request, doc.id, 'Descarga directa', 'Contenido para exportar a PDF.');

  await page.goto(`/app/doc/${doc.id}`);
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('tab', { name: 'Archivo' }).click();
  await page.getByLabel('Formato de exportación').selectOption('pdf');

  const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Descargar', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  expect(page.context().pages(), 'la descarga no debe abrir una pestaña nueva').toHaveLength(1);
});

test('papelera: eliminar, listar, restaurar y purgar con permisos', async ({ page, browser }) => {
  const suffix = Date.now();
  const ownerCsrf = await registerViaApi(page, `trash-owner-${suffix}@example.com`, 'Owner');
  const { workspaceId, collectionId } = await createWorkspaceAndCollection(page, ownerCsrf);
  const doc = await createDocument(page, ownerCsrf, workspaceId, collectionId, 'Borrador papelera');

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const memberCsrf = await registerViaApi(memberPage, `trash-editor-${suffix}@example.com`, 'Editor');
  const add = await page.request.post(`/api/v1/workspaces/${workspaceId}/members/`, {
    data: { email: `trash-editor-${suffix}@example.com`, role: 'editor' },
    headers: { 'X-CSRFToken': ownerCsrf },
  });
  expect(add.status()).toBe(201);

  expect(
    (await memberPage.request.delete(`/api/v1/documents/${doc.id}/`, {
      headers: { 'X-CSRFToken': memberCsrf },
    })).status(),
  ).toBe(204);
  const trash = await memberPage.request.get(`/api/v1/workspaces/${workspaceId}/trash/`);
  expect((await trash.json()).results.some((item: { id: string }) => item.id === doc.id)).toBe(true);
  expect(
    (await memberPage.request.delete(`/api/v1/documents/${doc.id}/purge/`, {
      headers: { 'X-CSRFToken': memberCsrf },
    })).status(),
  ).toBe(403);

  expect(
    (await page.request.post(`/api/v1/documents/${doc.id}/restore/`, {
      headers: { 'X-CSRFToken': ownerCsrf },
    })).status(),
  ).toBe(200);
  expect((await page.request.get(`/api/v1/documents/${doc.id}/`)).status()).toBe(200);

  expect(
    (await page.request.delete(`/api/v1/documents/${doc.id}/`, {
      headers: { 'X-CSRFToken': ownerCsrf },
    })).status(),
  ).toBe(204);
  expect(
    (await page.request.delete(`/api/v1/documents/${doc.id}/purge/`, {
      headers: { 'X-CSRFToken': ownerCsrf },
    })).status(),
  ).toBe(204);
  const emptyTrash = await (await page.request.get(`/api/v1/workspaces/${workspaceId}/trash/`)).json();
  expect(emptyTrash.results).toEqual([]);
  await memberContext.close();
});

test('admin: usuario común no entra por UI ni por API; staff sí', async ({ page }) => {
  const suffix = Date.now();
  const email = `nostaff-${suffix}@example.com`;
  const csrf = await registerViaApi(page, email, 'NoStaff');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Administración' })).toHaveCount(0);
  for (const url of ['/api/v1/admin/users/', '/api/v1/admin/logs/', '/api/v1/admin/config/', '/api/v1/admin/health/']) {
    const res = await page.request.get(url);
    expect(res.status(), url).toBe(403);
  }

  // Promueve a staff usando el ORM sobre la DB de pruebas E2E aislada.
  const root = path.resolve(import.meta.dirname, '../..');
  const python = path.join(root, 'backend', '.venv', 'Scripts', 'python.exe');
  execFileSync(
    python,
    [
      'manage.py',
      'shell',
      '-c',
      `from apps.accounts.models import User; User.objects.filter(email='${email}').update(is_staff=True)`,
      '--settings=config.settings_e2e',
    ],
    { cwd: path.join(root, 'backend') },
  );
  await page.reload();
  await expect(page.getByRole('button', { name: 'Administración' })).toBeVisible();
  await page.getByRole('button', { name: 'Administración' }).click();
  await expect(page.getByRole('heading', { name: 'Panel de administración' })).toBeVisible();
  const res = await page.request.get('/api/v1/admin/health/');
  expect(res.status()).toBe(200);
  expect(csrf).toBeTruthy();
});

test('colaboración real entre dos personas: edición, offline, reconexión, revocación y restauración', async ({
  page,
  browser,
}) => {
  test.skip(!internalSecret(), 'INTERNAL_SERVICE_SECRET requerido para restauración');
  const suffix = Date.now();
  const ownerEmail = `collab-owner-${suffix}@example.com`;
  const memberEmail = `collab-editor-${suffix}@example.com`;
  const ownerCsrf = await registerViaApi(page, ownerEmail, 'Owner');
  const { workspaceId, collectionId } = await createWorkspaceAndCollection(page, ownerCsrf);
  const doc = await createDocument(page, ownerCsrf, workspaceId, collectionId, 'Receta compartida');

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const memberCsrf = await registerViaApi(memberPage, memberEmail, 'Editor');
  const memberUser = (await (await memberPage.request.get('/api/v1/auth/me/')).json()) as {
    user: { id: string };
  };

  const add = await page.request.post(`/api/v1/workspaces/${workspaceId}/members/`, {
    data: { email: memberEmail, role: 'editor' },
    headers: { 'X-CSRFToken': ownerCsrf },
  });
  expect(add.status(), await add.text()).toBe(201);

  await page.goto(`/app/doc/${doc.id}`);
  await memberPage.goto(`/app/doc/${doc.id}`);
  await expect(page.getByText('Guardado en la nube')).toBeVisible();
  await expect(memberPage.getByText('Guardado en la nube')).toBeVisible();

  const ownerEditor = page.locator('.ProseMirror');
  const memberEditor = memberPage.locator('.ProseMirror');
  await ownerEditor.click();
  await ownerEditor.pressSequentially('Aceite de oliva');
  await expect(memberEditor).toContainText('Aceite de oliva');

  // Offline: cada persona escribe sin conexión y reconverge al volver.
  await memberContext.setOffline(true);
  await memberEditor.click();
  await memberEditor.pressSequentially(' y sal');
  await expect(memberPage.getByText('Guardado en este dispositivo')).toBeVisible();
  await ownerEditor.click();
  await ownerEditor.pressSequentially(' + pimentón');
  await memberContext.setOffline(false);
  await expect(memberEditor).toContainText('+ pimentón');
  await expect(ownerEditor).toContainText('y sal');

  // Persiste y restaura una versión anterior (epoch cambia).
  // El servidor de colaboración guarda en Django con debounce de 2 s.
  await page.waitForTimeout(2500);
  const snapshot = await page.request.post(`/api/v1/documents/${doc.id}/snapshots/`, {
    data: { label: 'ANTES_RESTAURAR' },
    headers: { 'X-CSRFToken': ownerCsrf },
  });
  expect(snapshot.status()).toBe(201);
  const snapshotId = (await snapshot.json()).id as string;
  await ownerEditor.click();
  await ownerEditor.pressSequentially(' TEXTO_POST_SNAPSHOT');
  await expect(memberEditor).toContainText('TEXTO_POST_SNAPSHOT');
  const events = await page.request.get(`/api/v1/workspaces/${workspaceId}/activity/`);
  expect(events.status()).toBe(200);

  // Restauración por endpoint público: sube el epoch y avisa a los clientes.
  await page.waitForTimeout(2500);
  const restore = await page.request.post(
    `/api/v1/documents/${doc.id}/snapshots/${snapshotId}/restore/`,
    {
      data: { event_id: crypto.randomUUID(), expected_epoch: 1 },
      headers: { 'X-CSRFToken': ownerCsrf },
    },
  );
  expect(restore.status(), await restore.text()).toBe(200);
  const restored = (await restore.json()) as { newEpoch: number };
  expect(restored.newEpoch).toBeGreaterThan(1);
  await expect(page.getByText('Restauración pendiente')).toBeVisible();
  await expect(memberPage.getByText('Restauración pendiente')).toBeVisible();

  // Revocación: el editor pierde acceso a tokens y a la sesión colaborativa.
  const revoke = await page.request.delete(
    `/api/v1/workspaces/${workspaceId}/members/${memberUser.user.id}/`,
    { headers: { 'X-CSRFToken': ownerCsrf } },
  );
  expect(revoke.status()).toBe(204);
  const denied = await memberPage.request.post(`/api/v1/documents/${doc.id}/collab-token/`, {
    data: { contentSchemaVersion: 1 },
    headers: { 'X-CSRFToken': memberCsrf },
  });
  // El backend oculta el documento (404) y la sesión colaborativa se revoca.
  expect(denied.status()).toBe(404);
  const detailDenied = await memberPage.request.get(`/api/v1/documents/${doc.id}/`);
  expect([403, 404]).toContain(detailDenied.status());
  await memberPage.reload();
  await expect(memberPage.getByText('Receta compartida')).toHaveCount(0);

  await memberContext.close();
});

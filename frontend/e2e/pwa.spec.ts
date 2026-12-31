import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'ClaveSegura#2026';
const PREVIEW_BASE = 'http://127.0.0.1:4173';

async function registerViaApi(page: Page, email: string, name = 'PWA Tester'): Promise<string> {
  await page.goto(`${PREVIEW_BASE}/`);
  const csrfResponse = await page.request.get(`${PREVIEW_BASE}/api/v1/auth/csrf/`);
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  const response = await page.request.post(`${PREVIEW_BASE}/api/v1/auth/register/`, {
    data: { email, password: PASSWORD, name },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(response.status(), await response.text()).toBe(201);
  const body = (await response.json()) as { csrf_token: string };
  return body.csrf_token;
}

async function createWorkspaceDoc(page: Page, csrf: string, title: string) {
  const wsResponse = await page.request.post(`${PREVIEW_BASE}/api/v1/workspaces/`, {
    data: { name: `PWA ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(wsResponse.status(), await wsResponse.text()).toBe(201);
  const workspace = (await wsResponse.json()) as { id: string };
  const collectionsResponse = await page.request.get(
    `${PREVIEW_BASE}/api/v1/workspaces/${workspace.id}/collections/`,
  );
  const collections = (await collectionsResponse.json()) as Array<{ id: string }>;
  const docResponse = await page.request.post(`${PREVIEW_BASE}/api/v1/documents/`, {
    data: {
      workspace: workspace.id,
      collection: collections[0]!.id,
      title,
      item_type: 'free',
    },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(docResponse.status(), await docResponse.text()).toBe(201);
  return (await docResponse.json()) as { id: string };
}

async function ensureServiceWorkerController(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 5000);
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
    }
  });
}

test('PWA: archivo compartido por Web Share Target se recibe y abre en /open-file', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${PREVIEW_BASE}/`);
  await ensureServiceWorkerController(page);
  await page.evaluate(async () => {
    const form = new FormData();
    form.append(
      'files',
      new File(['# Compartido desde Android\n\nTexto recibido por share target.'], 'compartido.md', {
        type: 'text/markdown',
      }),
    );
    await fetch('/share-target', { method: 'POST', body: form, redirect: 'manual' });
  });
  await page.goto(`${PREVIEW_BASE}/open-file?shared=1`);
  await expect(page).toHaveURL(/\/guest\/doc\//, { timeout: 20_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Texto recibido por share target.', { timeout: 20_000 });
});

test('PWA: .txt compartido como application/octet-stream se recibe por Web Share Target', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${PREVIEW_BASE}/`);
  await ensureServiceWorkerController(page);
  await page.evaluate(async () => {
    const form = new FormData();
    form.append(
      'files',
      new File(['Nota compartida como binario.'], 'nota.txt', { type: 'application/octet-stream' }),
    );
    await fetch('/share-target', { method: 'POST', body: form, redirect: 'manual' });
  });
  await page.goto(`${PREVIEW_BASE}/open-file?shared=1`);
  await expect(page).toHaveURL(/\/guest\/doc\//, { timeout: 20_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Nota compartida como binario.', { timeout: 20_000 });
});

test('PWA: documento en la nube y modo invitado funcionan tras recarga sin conexión', async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  const csrf = await registerViaApi(page, `pwa-${Date.now()}@example.com`);
  const doc = await createWorkspaceDoc(page, csrf, 'Documento offline PWA');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${PREVIEW_BASE}/app/doc/${doc.id}`);
  await page.waitForSelector('.ProseMirror');
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 20_000 });
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Contenido guardado online antes de desconectar');
  await expect(page.locator('.ProseMirror')).toContainText('Contenido guardado online antes de desconectar');

  // Esperar persistencia local (IndexedDB) y control del service worker.
  await page.waitForTimeout(1200);
  await ensureServiceWorkerController(page);
  await page.reload();
  await page.waitForSelector('.ProseMirror');
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 20_000 });
  await ensureServiceWorkerController(page);

  // Simular una apertura en frío sin conexión (recarga completa con service worker).
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ProseMirror')).toContainText('Contenido guardado online antes de desconectar', { timeout: 20_000 });
  await expect(page.getByText('Guardado en este dispositivo').first()).toBeVisible({ timeout: 20_000 });
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' y editado sin conexión');
  await expect(page.locator('.ProseMirror')).toContainText('y editado sin conexión');

  // Al volver la conexión se reconecta y sincroniza.
  await context.setOffline(false);
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 40_000 });

  // Modo invitado (contexto limpio, sin sesión): crear documento, recargar sin conexión y seguir editando.
  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  try {
    await guestPage.goto(`${PREVIEW_BASE}/`);
    await ensureServiceWorkerController(guestPage);
    await guestPage.reload();
    await guestPage.getByRole('button', { name: 'Empezar en blanco' }).click();
    await expect(guestPage).toHaveURL(/\/guest\/doc\//);
    await guestPage.getByLabel('Título del documento').fill('Invitado offline');
    await guestPage.locator('.ProseMirror').click();
    await guestPage.keyboard.type('Texto local sin conexión');
    await guestPage.waitForTimeout(600);
    const guestUrl = guestPage.url();
    await ensureServiceWorkerController(guestPage);
    await guestContext.setOffline(true);
    await guestPage.goto(guestUrl, { waitUntil: 'domcontentloaded' });
    await expect(guestPage.getByLabel('Título del documento')).toHaveValue('Invitado offline', { timeout: 20_000 });
    await expect(guestPage.locator('.ProseMirror')).toContainText('Texto local sin conexión');
    await guestPage.locator('.ProseMirror').click();
    await guestPage.keyboard.press('Control+End');
    await guestPage.keyboard.type(' editado offline');
    await expect(guestPage.locator('.ProseMirror')).toContainText('editado offline');
  } finally {
    await guestContext.close();
  }
});

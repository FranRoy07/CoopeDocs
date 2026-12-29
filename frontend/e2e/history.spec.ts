import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'ClaveSegura#2026';

async function registerViaApi(page: Page, email: string, name = 'Historial Tester'): Promise<string> {
  await page.goto('/');
  const csrfResponse = await page.request.get('/api/v1/auth/csrf/');
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  const response = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: PASSWORD, name },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(response.status(), await response.text()).toBe(201);
  const body = (await response.json()) as { csrf_token: string };
  return body.csrf_token;
}

async function createWorkspaceDoc(page: Page, csrf: string, title: string) {
  const wsResponse = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Historial ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(wsResponse.status(), await wsResponse.text()).toBe(201);
  const workspace = (await wsResponse.json()) as { id: string };
  const collectionsResponse = await page.request.get(
    `/api/v1/workspaces/${workspace.id}/collections/`,
  );
  const collections = (await collectionsResponse.json()) as Array<{ id: string }>;
  const docResponse = await page.request.post('/api/v1/documents/', {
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

test('invitado: guarda el documento y lo reabre desde Documentos recientes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  const docUrl = page.url();

  await page.getByLabel('Título del documento').fill('Apunte guardado');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Contenido que debe persistir al salir al inicio.');
  // Salir inmediatamente al inicio (sin esperar guardado manual).
  await page.getByRole('button', { name: 'Volver', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  await expect(page.getByRole('heading', { name: 'Documentos recientes' })).toBeVisible();
  const recentCard = page.locator('.doc-recent-card').filter({ hasText: 'Apunte guardado' });
  await expect(recentCard).toBeVisible();
  await recentCard.click();
  await expect(page).toHaveURL(docUrl);
  await expect(page.getByLabel('Título del documento')).toHaveValue('Apunte guardado');
  await expect(page.locator('.ProseMirror')).toContainText('Contenido que debe persistir al salir al inicio.');
});

test('invitado: historial de versiones local, vista previa y restauración', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await page.getByLabel('Título del documento').fill('Historial local');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Primera versión del documento');
  await expect(page.locator('.ProseMirror')).toContainText('Primera versión del documento');

  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  const historyDialog = page.getByRole('dialog', { name: 'Historial de versiones' });
  await expect(historyDialog).toBeVisible();
  await historyDialog.getByRole('button', { name: 'Guardar versión' }).click();
  await expect(historyDialog.getByText('Versión manual').first()).toBeVisible();
  await expect(historyDialog.locator('.doc-history-item').filter({ hasText: 'Primera versión del documento' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar historial' }).click();
  await expect(historyDialog).toHaveCount(0);
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' con cambios posteriores');

  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await historyDialog.getByRole('button', { name: 'Guardar versión' }).click();
  await expect(historyDialog.locator('.doc-history-item').filter({ hasText: 'Versión manual' })).toHaveCount(2);

  const firstVersion = historyDialog
    .locator('.doc-history-item')
    .filter({ hasText: 'Versión manual' })
    .filter({ hasNotText: 'con cambios posteriores' })
    .first();
  await expect(firstVersion).toBeVisible();
  await firstVersion.getByRole('button', { name: 'Ver' }).click();
  await expect(firstVersion.locator('.doc-history-preview')).toContainText('Primera versión del documento');
  await firstVersion.getByRole('button', { name: 'Restaurar' }).click();
  await page.getByRole('button', { name: 'Restaurar versión' }).click();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.ProseMirror')).toContainText('Primera versión del documento', { timeout: 15_000 });
  await expect(page.locator('.ProseMirror')).not.toContainText('con cambios posteriores');
  await expect(page.getByLabel('Título del documento')).toHaveValue('Historial local');
});

test('nube: historial accesible desde la barra superior con línea de tiempo', async ({ page }) => {
  test.setTimeout(120_000);
  const csrf = await registerViaApi(page, `history-cloud-${Date.now()}@example.com`);
  const doc = await createWorkspaceDoc(page, csrf, 'Documento con historial');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/app/doc/${doc.id}`);
  await page.waitForSelector('.ProseMirror');
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 20_000 });

  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Contenido de la primera versión');
  await page.waitForTimeout(3000);

  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  const drawer = page.getByRole('region', { name: 'Panel: Historial' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Historial', exact: true })).toBeVisible();
  await drawer.getByLabel('Descripción de la versión').fill('Versión inicial');
  await drawer.getByRole('button', { name: 'Guardar versión' }).click();
  await expect(drawer.locator('.doc-history-item').filter({ hasText: 'Versión inicial' })).toBeVisible({ timeout: 15_000 });
  await expect(drawer.locator('.doc-history-day').first()).toBeVisible();
  await expect(drawer.locator('.doc-history-preview').first()).toContainText('Contenido de la primera versión');
});

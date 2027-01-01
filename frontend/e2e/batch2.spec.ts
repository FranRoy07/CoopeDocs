import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'ClaveSegura#2026';

async function registerViaApi(page: Page, email: string): Promise<string> {
  await page.goto('/');
  const csrfRes = await page.request.get('/api/v1/auth/csrf/');
  expect(csrfRes.ok()).toBeTruthy();
  const { csrf_token } = (await csrfRes.json()) as { csrf_token: string };
  const res = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: PASSWORD, name: 'Batch2' },
    headers: { 'X-CSRFToken': csrf_token },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { csrf_token: string }).csrf_token;
}

async function createWorkspaceAndCollections(page: Page, csrf: string) {
  const wsRes = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Batch2 ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(wsRes.status()).toBe(201);
  const workspace = (await wsRes.json()) as { id: string };
  const colsRes = await page.request.get(`/api/v1/workspaces/${workspace.id}/collections/`);
  const cols = (await colsRes.json()) as Array<{ id: string; name: string }>;
  const general = cols[0]!;
  const destRes = await page.request.post(`/api/v1/workspaces/${workspace.id}/collections/`, {
    data: { name: `Destino ${Date.now()}`, template_key: 'free' },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(destRes.status(), await destRes.text()).toBe(201);
  const destino = (await destRes.json()) as { id: string; name: string };
  return { workspaceId: workspace.id, generalId: general.id, destino };
}

async function createDocument(
  page: Page,
  csrf: string,
  workspaceId: string,
  collectionId: string,
  title: string,
) {
  const res = await page.request.post('/api/v1/documents/', {
    data: { workspace: workspaceId, collection: collectionId, title, item_type: 'free' },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; title: string };
}

test('burbuja de selección: seleccionar texto y aplicar negrita en invitado', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await expect(page.locator('.ProseMirror')).toBeVisible();
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Texto para negrita');
  await page.keyboard.press('Control+A');
  const bubble = page.getByRole('toolbar', { name: 'Formato de selección' });
  await expect(bubble).toBeVisible({ timeout: 10_000 });
  await bubble.getByRole('button', { name: 'Negrita' }).click();
  await expect(page.locator('.ProseMirror strong')).toContainText('Texto para negrita');
});

test('documentos: ordenar, cargar más, selección múltiple, mover/eliminar y breadcrumb', async ({ page }) => {
  test.setTimeout(180_000);
  const csrf = await registerViaApi(page, `batch2-docs-${Date.now()}@example.com`);
  const { workspaceId, generalId, destino } = await createWorkspaceAndCollections(page, csrf);
  const docs = new Map<string, string>();
  for (let index = 1; index <= 23; index += 1) {
    const title = `Batch2 doc ${String(index).padStart(2, '0')}`;
    const doc = await createDocument(page, csrf, workspaceId, generalId, title);
    docs.set(title, doc.id);
  }
  const alfa = await createDocument(page, csrf, workspaceId, generalId, 'Batch2 Alfa');
  const zeta = await createDocument(page, csrf, workspaceId, generalId, 'Batch2 Zeta');
  docs.set('Batch2 Alfa', alfa.id);
  docs.set('Batch2 Zeta', zeta.id);

  await page.goto('/app/documentos');
  await expect(page.getByLabel('Ordenar documentos')).toBeVisible({ timeout: 30_000 });
  const docCheckbox = (title: string) =>
    page.getByRole('checkbox', { name: `Seleccionar ${title}` });
  await expect(docCheckbox('Batch2 doc 20')).toBeVisible({ timeout: 30_000 });
  // Primera página de 20; hay 25 en total.
  await expect(page.getByRole('checkbox', { name: /^Seleccionar Batch2/ })).toHaveCount(20);
  await page.getByRole('button', { name: 'Cargar más documentos' }).click();
  await expect(page.getByRole('checkbox', { name: /^Seleccionar Batch2/ })).toHaveCount(25);

  await page.getByLabel('Ordenar documentos').selectOption('title');
  await expect(page.getByRole('checkbox', { name: /^Seleccionar Batch2/ }).first()).toHaveAttribute(
    'aria-label',
    'Seleccionar Batch2 Alfa',
  );

  await docCheckbox('Batch2 Alfa').check();
  await docCheckbox('Batch2 Zeta').check();
  await page.getByLabel('Mover seleccionados a colección').selectOption(destino.id);
  await page.getByRole('button', { name: 'Mover', exact: true }).click();
  await expect(page.getByText(/documento\(s\) movido\(s\) de colección/)).toBeVisible({ timeout: 15_000 });
  for (const id of [alfa.id, zeta.id]) {
    const res = await page.request.get(`/api/v1/documents/${id}/`);
    expect(res.status()).toBe(200);
    expect(((await res.json()) as { collection: string }).collection).toBe(destino.id);
  }

  await docCheckbox('Batch2 Alfa').check();
  await docCheckbox('Batch2 Zeta').check();
  await page.getByRole('button', { name: 'Eliminar seleccionados' }).click();
  await page.getByRole('button', { name: 'Enviar a papelera' }).click();
  await expect(docCheckbox('Batch2 Alfa')).toHaveCount(0, { timeout: 15_000 });
  await expect(docCheckbox('Batch2 Zeta')).toHaveCount(0);

  // Breadcrumb: abrir un documento y volver a su colección.
  await page.goto(`/app/doc/${docs.get('Batch2 doc 01')}`);
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('navigation', { name: 'Ubicación del documento' }).getByRole('button', { name: /Destino|General/ }).click();
  await expect(page).toHaveURL(/\/app\/documentos/);
  await expect(page.getByLabel('Colección', { exact: true })).toHaveValue(generalId);
});

test('buscar y reemplazar: resaltado, navegación, reemplazo y atajo Ctrl+F', async ({ page }) => {
  test.setTimeout(120_000);
  const csrf = await registerViaApi(page, `batch2-find-${Date.now()}@example.com`);
  const { workspaceId, generalId } = await createWorkspaceAndCollections(page, csrf);
  const doc = await createDocument(page, csrf, workspaceId, generalId, 'Buscar y reemplazar');
  await page.goto(`/app/doc/${doc.id}`);
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('hola mundo hola');

  await page.getByRole('tab', { name: 'Editar' }).click();
  const search = page.getByLabel('Buscar en el documento');
  await expect(search).toBeVisible();
  await search.fill('hola');
  await expect(page.locator('.search-highlight')).toHaveCount(2);
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(page.getByText('Coincidencia 1 de 2.')).toBeVisible();
  await page.getByLabel('Reemplazar por').fill('chau');
  await page.getByRole('button', { name: 'Reemplazar todo' }).click();
  await expect(page.locator('.ProseMirror')).toContainText('chau mundo chau');
  await expect(page.locator('.search-highlight')).toHaveCount(0);

  // Escape cierra el drawer y Ctrl+F lo reabre enfocando el buscador.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Ubicación del documento' })).toBeVisible();
  await page.keyboard.press('Control+F');
  await expect(page.getByLabel('Buscar en el documento')).toBeFocused({ timeout: 10_000 });
});

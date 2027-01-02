import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'ClaveSegura#2026';

async function registerViaApi(page: Page, email: string): Promise<string> {
  await page.goto('/');
  const csrfRes = await page.request.get('/api/v1/auth/csrf/');
  expect(csrfRes.ok()).toBeTruthy();
  const { csrf_token } = (await csrfRes.json()) as { csrf_token: string };
  const res = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: PASSWORD, name: 'Batch3' },
    headers: { 'X-CSRFToken': csrf_token },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { csrf_token: string }).csrf_token;
}

async function createWorkspaceDoc(page: Page, csrf: string, title: string) {
  const wsRes = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Batch3 ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(wsRes.status()).toBe(201);
  const workspace = (await wsRes.json()) as { id: string };
  const colsRes = await page.request.get(`/api/v1/workspaces/${workspace.id}/collections/`);
  const cols = (await colsRes.json()) as Array<{ id: string }>;
  const docRes = await page.request.post('/api/v1/documents/', {
    data: {
      workspace: workspace.id,
      collection: cols[0]!.id,
      title,
      item_type: 'free',
    },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(docRes.status(), await docRes.text()).toBe(201);
  return (await docRes.json()) as { id: string };
}

test('atajos de teclado (Ctrl+/) en invitado y zoom persistente en invitado', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await expect(page.locator('.ProseMirror')).toBeVisible();

  await page.keyboard.press('Control+/');
  await expect(page.getByRole('dialog', { name: /Atajos de teclado/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Atajos de teclado/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Aumentar zoom' }).click();
  await expect(page.locator('.doc-zoom-value')).toHaveText('110%');
  await page.reload();
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.doc-zoom-value')).toHaveText('110%');
  const zoom = await page.locator('.doc-paper').evaluate((element) => getComputedStyle(element).zoom);
  expect(Number(zoom)).toBeCloseTo(1.1, 1);
});

test('cloud: Ctrl+/ abre ayuda, TOC clicable, zoom 150% con paginación estable y persistencia', async ({ page }) => {
  test.setTimeout(240_000);
  const csrf = await registerViaApi(page, `batch3-cloud-${Date.now()}@example.com`);
  const doc = await createWorkspaceDoc(page, csrf, 'Batch3 zoom y TOC');

  await page.goto(`/app/doc/${doc.id}`);
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('Control+/');
  await expect(page.getByRole('heading', { name: 'Ayuda', exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Ctrl+/')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('.ProseMirror').click();
  await page.keyboard.type('# Introducción');
  await page.keyboard.press('Enter');
  await page.keyboard.type('# Detalles');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText(
    'Texto largo de prueba para comprobar la paginación con zoom en el documento. '.repeat(120),
  );
  await expect(page.locator('.doc-page-gap-band').first()).toBeVisible({ timeout: 30_000 });

  await page.getByRole('tab', { name: 'Ver' }).click();
  const tocItem = page.getByRole('button', { name: 'Introducción', exact: true });
  await expect(tocItem).toBeVisible();
  await expect(page.getByRole('button', { name: 'Detalles', exact: true })).toBeVisible();
  await tocItem.click();
  await expect(page.locator('.ProseMirror')).toBeFocused();

  const gapsBefore = await page.locator('.doc-page-gap-band').count();
  for (let index = 0; index < 5; index += 1) {
    await page.getByRole('button', { name: 'Aumentar zoom' }).click();
  }
  await expect(page.locator('.doc-zoom-value')).toHaveText('150%');
  await expect(page.locator('.doc-page-badge')).toContainText(new RegExp(`de ${gapsBefore + 1}`));
  await expect(page.locator('.doc-page-gap-band')).toHaveCount(gapsBefore);

  await page.reload();
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => page.locator('.doc-paper').evaluate((element) => Number(getComputedStyle(element).zoom)))
    .toBeCloseTo(1.5, 1);
});

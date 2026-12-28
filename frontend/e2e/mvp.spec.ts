import { expect, test } from '@playwright/test';

async function csrfToken(page: import('@playwright/test').Page): Promise<string> {
  await page.goto('/');
  const response = await page.request.get('/api/v1/auth/csrf/');
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { csrf_token: string };
  return body.csrf_token;
}

test('loads API and guest local editor', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByText('Coope Docs', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Elige una plantilla y Coope Docs te arma el espacio.' }),
  ).toBeVisible();
  await expect(page.getByText('API operativa')).toHaveCount(0);

  await page.getByRole('button', { name: 'Modo invitado' }).click();
  await expect(
    page.getByRole('heading', { name: '¿Para qué es tu documento?' }),
  ).toBeVisible();
  await expect(page.getByText(/Estos documentos viven solo en este navegador/i)).toBeVisible();

  await page.getByRole('button', { name: 'Empezar en blanco' }).first().click();
  await expect(page.getByLabel(/t.tulo del documento/i)).toBeVisible();
  await page.getByLabel(/t.tulo del documento/i).fill('Receta offline');
  await page.reload();
  await expect(page.getByLabel(/t.tulo del documento/i)).toHaveValue('Receta offline');
  await page.getByRole('button', { name: /Volver/i }).click();
  await expect(page.getByText('Receta offline')).toBeVisible();
});


test('admin endpoints require staff', async ({ page }) => {
  const token = await csrfToken(page);
  const email = `nostaff-${Date.now()}@example.com`;
  const register = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: 'ClaveSegura#2026', name: 'No Staff' },
    headers: { 'X-CSRFToken': token },
  });
  expect(register.status()).toBe(201);

  const res = await page.request.get('/api/v1/admin/health/');
  expect(res.status()).toBe(403);
});
test('registers, creates workspace and proves two isolated browser contexts', async ({
  page,
  browser,
}) => {
  const suffix = `${Date.now()}`;
  const ownerEmail = `owner-${suffix}@example.com`;
  const memberEmail = `member-${suffix}@example.com`;

  const ownerToken = await csrfToken(page);
  const register = await page.request.post('/api/v1/auth/register/', {
    data: {
      email: ownerEmail,
      password: 'ClaveSegura#2026',
      name: 'Owner E2E',
    },
    headers: { 'X-CSRFToken': ownerToken },
  });
  expect(register.status()).toBe(201);
  const ownerAuth = (await register.json()) as { csrf_token: string };
  const ownerCsrf = ownerAuth.csrf_token;

  const ownerWorkspace = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Workspace ${suffix}` },
    headers: { 'X-CSRFToken': ownerCsrf },
  });
  expect(ownerWorkspace.status()).toBe(201);
  const workspace = (await ownerWorkspace.json()) as {
    id: string;
  };

  const collections = await page.request.get(
    `/api/v1/workspaces/${workspace.id}/collections/`,
  );
  expect(collections.ok()).toBeTruthy();
  const collection = ((await collections.json()) as Array<{ id: string }>)[0];

  const recipe = await page.request.post('/api/v1/documents/', {
    data: {
      workspace: workspace.id,
      collection: collection.id,
      title: 'Tortilla E2E',
      item_type: 'cooking',
    },
    headers: { 'X-CSRFToken': ownerCsrf },
  });
  expect(recipe.status()).toBe(201);
  const document = (await recipe.json()) as { id: string };

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await memberPage.goto('/');
  const memberCsrfResponse = await memberPage.request.get('/api/v1/auth/csrf/');
  const memberCsrf = (await memberCsrfResponse.json()) as { csrf_token: string };
  const registerMember = await memberPage.request.post('/api/v1/auth/register/', {
    data: {
      email: memberEmail,
      password: 'ClaveSegura#2026',
      name: 'Member E2E',
    },
    headers: { 'X-CSRFToken': memberCsrf.csrf_token },
  });
  expect(registerMember.status()).toBe(201);
  const memberAuth = (await registerMember.json()) as {
    csrf_token: string;
    user: { id: string };
  };
  const memberCsrfToken = memberAuth.csrf_token;

  const addMember = await page.request.post(
    `/api/v1/workspaces/${workspace.id}/members/`,
    {
      data: { email: memberEmail, role: 'editor' },
      headers: { 'X-CSRFToken': ownerCsrf },
    },
  );
  expect(addMember.status()).toBe(201);

  const ownerTokenResponse = await page.request.post(
    `/api/v1/documents/${document.id}/collab-token/`,
    {
      data: { contentSchemaVersion: 1 },
      headers: { 'X-CSRFToken': ownerCsrf },
    },
  );
  expect(ownerTokenResponse.status()).toBe(200);

  const memberTokenResponse = await memberPage.request.post(
    `/api/v1/documents/${document.id}/collab-token/`,
    {
      data: { contentSchemaVersion: 1 },
      headers: { 'X-CSRFToken': memberCsrfToken },
    },
  );
  expect(memberTokenResponse.status()).toBe(200);

  const revoke = await page.request.delete(
    `/api/v1/workspaces/${workspace.id}/members/${
      memberAuth.user.id
    }/`,
    { headers: { 'X-CSRFToken': ownerCsrf } },
  );
  expect(revoke.status()).toBe(204);

  await memberContext.close();
});

test('nuevo flujo UX: registro directo, panel agrupado y secciones', async ({ page }) => {
  const suffix = Date.now();
  await page.goto('/');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('UX Tester');
  await page.getByLabel('Correo', { exact: true }).fill(`ux-${suffix}@example.com`);
  await page.getByLabel('Contraseña', { exact: true }).fill('ClaveSegura#2026');
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).last().click();

  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { name: '¿Qué quieres crear hoy?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Documentos', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Ver todas las plantillas/ }).click();
  await page.getByRole('button', { name: /Presupuesto/ }).first().click();
  await expect(page).toHaveURL(/\/app\/doc\//);
  await expect(page.getByRole('heading', { name: 'Editar', exact: true })).toBeVisible();
  await expect(page.getByText('Datos de la plantilla')).toBeVisible();
  await page.getByLabel('Moneda').fill('ARS');
  await expect(page.getByLabel('Moneda')).toHaveValue('ARS');
  await expect(page.getByRole('tab', { name: 'Ajustes' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Archivo' }).click();
  await page.getByRole('button', { name: 'Guardar como plantilla' }).click();
  await expect(page.getByText(/guardada en Mis plantillas/)).toBeVisible();
  await page.getByRole('button', { name: /Más/ }).click();
  await page.getByRole('tab', { name: 'Ajustes' }).click();
  await expect(page.getByRole('heading', { name: 'Ajustes', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Volver/ }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { name: 'Mis plantillas' })).toBeVisible();

  await page.getByRole('button', { name: 'Documentos', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/documentos$/);
  await page.getByLabel('Buscar documentos').fill('zzzz-no-existe');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByText('No hay documentos disponibles.')).toBeVisible();

  await page.getByRole('button', { name: 'Espacios', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Espacios', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actividad', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Actividad reciente' })).toBeVisible();
  await page.getByRole('button', { name: 'Mi perfil', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cambiar contraseña' })).toBeVisible();
});

test('plantilla nueva en invitado muestra campos estructurados', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Ver todas las plantillas/ }).click();
  await page.getByRole('button', { name: /Presupuesto/ }).first().click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await expect(page.getByLabel('Título del documento')).toBeVisible();
  await expect(page.getByText('Datos de la plantilla')).toBeVisible();
  await expect(page.getByLabel('Moneda')).toBeVisible();
  await expect(page.getByLabel('Ingresos totales')).toBeVisible();
});

import { expect, test } from '@playwright/test';

async function csrfToken(page: import('@playwright/test').Page): Promise<string> {
  await page.goto('/');
  const response = await page.request.get('/api/v1/auth/csrf/');
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { csrf_token: string };
  return body.csrf_token;
}

async function registerViaApi(page: import('@playwright/test').Page, email: string, name = 'E2E') {
  await page.goto('/');
  const csrfResponse = await page.request.get('/api/v1/auth/csrf/');
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  const response = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: 'ClaveSegura#2026', name },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(response.status(), await response.text()).toBe(201);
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
  // Esperar a que carguen espacio y colección: si se clickea una plantilla antes,
  // createTemplateDocument sale con "Selecciona un espacio y una colección".
  await expect(page.getByLabel('Espacio', { exact: true })).not.toHaveValue('');
  await expect(page.getByLabel('Colección', { exact: true })).not.toHaveValue('');
  await expect(page.getByRole('button', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Documentos', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Ver todas las plantillas/ }).click();
  await page.getByRole('button', { name: /Presupuesto/ }).first().click();
  await expect(page).toHaveURL(/\/app\/doc\//);
  await expect(page.getByText('Datos de la plantilla')).toBeVisible();
  await page.getByLabel('Moneda').fill('ARS');
  await expect(page.getByLabel('Moneda')).toHaveValue('ARS');
  await page.getByRole('tab', { name: 'Editar' }).click();
  await expect(page.getByRole('heading', { name: 'Editar', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Archivo' }).click();
  await page.getByRole('button', { name: 'Guardar como plantilla' }).click();
  await expect(page.getByText(/guardada en Mis plantillas/)).toBeVisible();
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

test('importar archivo, enlace público y enlace de invitación', async ({ page, browser }) => {
  const suffix = Date.now();
  await registerViaApi(page, `growth-${suffix}@example.com`, 'Growth Tester');
  await page.goto('/app/documentos');
  await expect(page.getByRole('button', { name: 'Importar archivo' })).toBeVisible();
  await expect(page.getByLabel('Colección', { exact: true }).locator('option')).not.toHaveCount(0);
  await page.getByLabel('Importar archivo').setInputFiles({
    name: 'notas-importadas.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Hola mundo importado desde archivo'),
  });
  await page.waitForURL(/\/app\/doc\//);
  await expect(page.locator('.ProseMirror')).toContainText('Hola mundo importado desde archivo');

  await page.getByRole('tab', { name: 'Compartir' }).click();
  await page.getByRole('button', { name: 'Crear enlace público' }).click();
  const shareInput = page.getByLabel('Enlace público', { exact: true });
  await expect(shareInput).toBeVisible();
  const shareUrl = await shareInput.inputValue();
  expect(shareUrl).toContain('/s/');

  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(shareUrl);
  await expect(publicPage.getByRole('heading', { name: 'notas-importadas' })).toBeVisible();
  await expect(publicPage.getByText('Hola mundo importado desde archivo')).toBeVisible();
  await expect(publicPage.getByText(/Solo lectura/)).toBeVisible();
  await publicContext.close();

  await page.getByRole('button', { name: 'Revocar' }).click();
  await expect(page.getByRole('button', { name: 'Crear enlace público' })).toBeVisible();

  await page.goto('/app/espacios');
  await expect(page.getByRole('heading', { name: /Invitar a/ })).toBeVisible();
  await page.getByRole('button', { name: 'Crear enlace', exact: true }).click();
  const inviteInput = page.getByLabel('Enlace de invitación', { exact: true });
  await expect(inviteInput).toBeVisible();
  const inviteUrl = await inviteInput.inputValue();
  expect(inviteUrl).toContain('/invite/');

  const inviteeContext = await browser.newContext();
  const inviteePage = await inviteeContext.newPage();
  await registerViaApi(inviteePage, `invitee-${suffix}@example.com`, 'Invitado Link');
  await inviteePage.goto(inviteUrl);
  await expect(inviteePage.getByRole('heading', { name: 'Invitación a un espacio' })).toBeVisible();
  await inviteePage.getByRole('button', { name: 'Unirme al espacio' }).click();
  await expect(inviteePage).toHaveURL(/\/app$/);
  await inviteeContext.close();
});

test('invitado puede exportar su documento local', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /En blanco/ }).first().click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await page.getByLabel('Título del documento').fill('Mi documento local');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Contenido local exportable');
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Exportar .md' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.md$/);
});

test('enlace público con contraseña y comentarios, colección compartida y exportar datos', async ({ page, browser }) => {
  const suffix = Date.now();
  await registerViaApi(page, `growth2-${suffix}@example.com`, 'Growth Dos');
  await page.goto('/app/documentos');
  await expect(page.getByLabel('Colección', { exact: true }).locator('option')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir', exact: true }).first().click();
  await page.waitForSelector('.ProseMirror');
  await page.getByRole('tab', { name: 'Compartir' }).click();
  await page.getByLabel('Contraseña del enlace público').fill('ClavePublica#1');
  await page.getByRole('button', { name: 'Crear enlace público' }).click();
  const shareUrl = await page.getByLabel('Enlace público', { exact: true }).inputValue();
  expect(shareUrl).toContain('/s/');

  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto(shareUrl);
  await expect(visitor.getByRole('heading', { name: 'Documento protegido' })).toBeVisible();
  await visitor.getByLabel('Contraseña del documento').fill('ClavePublica#1');
  await visitor.getByRole('button', { name: 'Ver documento' }).click();
  await expect(visitor.getByRole('heading', { name: 'Comentarios' })).toBeVisible();
  await visitor.getByLabel('Tu nombre').fill('Visita');
  await visitor.getByLabel('Escribe un comentario').fill('Comentario público de prueba');
  await visitor.getByRole('button', { name: 'Publicar comentario' }).click();
  await expect(visitor.getByText('Comentario público de prueba')).toBeVisible();
  await visitorContext.close();

  await page.goto('/app/colecciones');
  const shareCollectionButton = page.getByRole('button', { name: 'Compartir' }).first();
  await expect(shareCollectionButton).toBeVisible();
  await shareCollectionButton.click();
  const collectionInput = page.getByLabel(/Enlace público de/).first();
  await expect(collectionInput).toBeVisible();
  const collectionUrl = await collectionInput.inputValue();
  expect(collectionUrl).toContain('/c/');
  const collectionContext = await browser.newContext();
  const collectionPage = await collectionContext.newPage();
  await collectionPage.goto(collectionUrl);
  await expect(collectionPage.getByRole('heading', { name: 'Documentos' })).toBeVisible();
  await collectionContext.close();

  await page.goto('/app/perfil');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar mis datos' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('coopedocs-mis-datos.json');
});

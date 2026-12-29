import { expect, test, type Page } from '@playwright/test';

async function registerViaApi(page: Page, email: string, name: string) {
  await page.goto('/');
  const csrfResponse = await page.request.get('/api/v1/auth/csrf/');
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  const response = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: 'ClaveSegura#2026', name },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(response.status(), await response.text()).toBe(201);
}

async function apiPost(page: Page, path: string, data: Record<string, unknown>) {
  const csrfResponse = await page.request.get('/api/v1/auth/csrf/');
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  return page.request.post(path, {
    data,
    headers: { 'X-CSRFToken': csrf },
  });
}

async function waitForCloudSaved(page: Page) {
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 20_000 });
}

test('ensayo multiusuario: 3 personas comparten, editan y comentan el mismo documento', async ({ browser }) => {
  test.setTimeout(180_000);
  const suffix = Date.now();
  const ownerEmail = `ana-${suffix}@example.com`;
  const editorEmail = `bruno-${suffix}@example.com`;
  const commenterEmail = `carla-${suffix}@example.com`;

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextC = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const pageC = await contextC.newPage();

  try {
    await registerViaApi(pageA, ownerEmail, 'Ana Dueña');
    const workspacesPayload = (await (await pageA.request.get('/api/v1/workspaces/')).json()) as {
      results: Array<{ id: string; name: string }>;
    };
    const workspace = workspacesPayload.results[0]!;
    const collections = (await (
      await pageA.request.get(`/api/v1/workspaces/${workspace.id}/collections/`)
    ).json()) as Array<{ id: string; name: string }>;
    const collection = collections.find((item) => item.name === 'General') ?? collections[0]!;
    const createdDoc = await apiPost(pageA, '/api/v1/documents/', {
      workspace: workspace.id,
      collection: collection.id,
      title: 'Acta ensayo multiusuario',
      item_type: 'free',
    });
    expect(createdDoc.status(), await createdDoc.text()).toBe(201);
    const doc = (await createdDoc.json()) as { id: string };
    const docUrl = `/app/doc/${doc.id}`;

    // Ana crea un enlace de invitación como editora para Bruno.
    await pageA.goto('/app/espacios');
    await expect(pageA.getByRole('heading', { name: /Invitar a Mi espacio/ })).toBeVisible();
    await pageA.getByLabel('Rol del enlace de invitación').selectOption('editor');
    await pageA.getByRole('button', { name: /^(Crear|Renovar) enlace$/ }).click();
    const inviteInput = pageA.getByLabel('Enlace de invitación', { exact: true });
    await expect(inviteInput).toBeVisible();
    const inviteB = await inviteInput.inputValue();
    expect(inviteB).toContain('/invite/');

    await registerViaApi(pageB, editorEmail, 'Bruno Editor');
    await pageB.goto(inviteB);
    await expect(pageB.getByRole('heading', { name: 'Invitación a un espacio' })).toBeVisible();
    await expect(pageB.getByText(/Bruno Editor|Ana Dueña/)).toBeVisible();
    await pageB.getByRole('button', { name: 'Unirme al espacio' }).click();
    await expect(pageB).toHaveURL(/\/app$/);

    // Ana renueva el enlace con rol comentadora para Carla.
    await pageA.getByLabel('Rol del enlace de invitación').selectOption('commenter');
    await pageA.getByRole('button', { name: /^(Crear|Renovar) enlace$/ }).click();
    await expect.poll(async () => inviteInput.inputValue()).not.toBe(inviteB);
    const inviteC = await inviteInput.inputValue();
    expect(inviteC).toContain('/invite/');

    await registerViaApi(pageC, commenterEmail, 'Carla Comenta');
    await pageC.goto(inviteC);
    await expect(pageC.getByRole('heading', { name: 'Invitación a un espacio' })).toBeVisible();
    await pageC.getByRole('button', { name: 'Unirme al espacio' }).click();
    await expect(pageC).toHaveURL(/\/app$/);

    // Ana y Bruno abren el documento: presencia de 2.
    await pageA.goto(docUrl);
    await waitForCloudSaved(pageA);
    await pageB.goto(docUrl);
    await waitForCloudSaved(pageB);
    await expect(pageA.getByText('2 conectados')).toBeVisible({ timeout: 15_000 });
    await expect(pageB.getByText('2 conectados')).toBeVisible({ timeout: 15_000 });

    // Carla se suma en solo lectura: presencia de 3.
    await pageC.goto(docUrl);
    await waitForCloudSaved(pageC);
    await expect(pageC.getByText('Este documento está en solo lectura para tu rol o versión de esquema.')).toBeVisible();
    await expect(pageC.locator('.ProseMirror')).toHaveAttribute('contenteditable', 'false');
    await expect(pageA.getByText('3 conectados')).toBeVisible({ timeout: 15_000 });
    await expect(pageB.getByText('3 conectados')).toBeVisible({ timeout: 15_000 });
    await expect(pageC.getByText('3 conectados')).toBeVisible({ timeout: 15_000 });

    // Edición en tiempo real entre Ana y Bruno.
    await pageA.locator('.ProseMirror').click();
    await pageA.keyboard.type('Hola de Ana');
    await expect(pageB.locator('.ProseMirror')).toContainText('Hola de Ana', { timeout: 15_000 });
    await expect(pageC.locator('.ProseMirror')).toContainText('Hola de Ana', { timeout: 15_000 });

    await pageB.locator('.ProseMirror').click();
    await pageB.keyboard.press('Control+End');
    await pageB.keyboard.type(' y saludo de Bruno');
    await expect(pageA.locator('.ProseMirror')).toContainText('saludo de Bruno', { timeout: 15_000 });

    // Bruno crea un comentario anclado a una selección.
    await pageB.locator('.ProseMirror').click();
    await pageB.keyboard.press('Control+A');
    await pageB.getByRole('tab', { name: 'Comentarios' }).click();
    await pageB.getByRole('button', { name: 'Anclar a selección' }).click();
    await expect(pageB.getByText(/Comentario anclado a:/)).toBeVisible();
    await pageB.getByLabel('Nuevo comentario').fill('Comentario anclado de Bruno');
    await pageB.getByRole('button', { name: 'Comentar', exact: true }).click();
    await expect(pageB.locator('article', { hasText: 'Comentario anclado de Bruno' })).toBeVisible();
    await pageA.getByRole('tab', { name: 'Comentarios' }).click();
    await expect(pageA.getByText('Comentario anclado de Bruno')).toBeVisible({ timeout: 15_000 });

    // Carla comenta mencionando a Ana: Ana recibe la notificación.
    await pageC.getByRole('tab', { name: 'Comentarios' }).click();
    await pageC.getByLabel('Nuevo comentario').fill(`Hola @${ownerEmail} revisá esto`);
    await pageC.getByRole('button', { name: 'Comentar', exact: true }).click();
    await expect(pageC.getByText(`Hola @${ownerEmail} revisá esto`)).toBeVisible();
    await pageA.getByRole('button', { name: 'Abrir notificaciones' }).click();
    const notifications = pageA.getByRole('dialog', { name: 'Notificaciones' });
    await expect(notifications).toBeVisible();
    await expect(notifications).toContainText('te mencionó', { timeout: 15_000 });
    await pageA.getByRole('button', { name: 'Abrir notificaciones' }).click();

    // Ana cambia el rol de Carla en vivo: comentadora -> editora -> lectora.
    await pageA.goto('/app/espacios');
    const carlaRow = pageA.locator('li', { hasText: 'Carla Comenta' });
    const carlaRole = carlaRow.getByLabel('Rol de Carla Comenta');
    await expect(carlaRole).toHaveValue('commenter');
    await carlaRole.selectOption('editor');
    await expect(pageC.getByText('Este documento está en solo lectura para tu rol o versión de esquema.')).not.toBeVisible({ timeout: 15_000 });
    await expect(pageC.locator('.ProseMirror')).toHaveAttribute('contenteditable', 'true', { timeout: 15_000 });
    await pageC.locator('.ProseMirror').click();
    await pageC.keyboard.press('Control+End');
    await pageC.keyboard.type(' Carla ahora edita');
    await expect(pageC.locator('.ProseMirror')).toContainText('Carla ahora edita', { timeout: 5_000 });
    await expect(pageB.locator('.ProseMirror')).toContainText('Carla ahora edita', { timeout: 15_000 });

    await carlaRole.selectOption('viewer');
    await expect(pageC.getByText('Este documento está en solo lectura para tu rol o versión de esquema.')).toBeVisible({ timeout: 15_000 });
    await expect(pageC.locator('.ProseMirror')).toHaveAttribute('contenteditable', 'false', { timeout: 15_000 });

    // Persistencia en backend (la proyección se guarda al pasar el debounce de colaboración).
    await pageB.waitForTimeout(3500);
    const exported = await pageB.request.get(`/api/v1/documents/${doc.id}/export/md/`);
    expect(exported.status(), await exported.text()).toBe(200);
    const markdown = await exported.text();
    expect(markdown).toContain('Hola de Ana');
    expect(markdown).toContain('saludo de Bruno');
    expect(markdown).toContain('Carla ahora edita');

    // Ana quita a Carla: sin recargar, Carla ve el aviso de acceso retirado; al volver/recargar ya no entra.
    await carlaRow.getByRole('button', { name: 'Quitar' }).click();
    await pageA.getByRole('dialog').getByRole('button', { name: 'Quitar miembro' }).click();
    await expect(pageA.getByRole('dialog')).not.toBeVisible();
    await expect(pageC.getByRole('heading', { name: 'Ya no tienes acceso a este documento' })).toBeVisible({ timeout: 15_000 });
    await expect(pageC.locator('.ProseMirror')).toHaveCount(0);
    await pageC.getByRole('button', { name: 'Volver al inicio' }).click();
    await expect(pageC).toHaveURL(/\/app$/, { timeout: 15_000 });
    await expect(pageC.getByRole('heading', { name: 'Documentos recientes' })).toBeVisible({ timeout: 15_000 });
    await pageC.goto(docUrl);
    await expect(pageC).toHaveURL(/\/app$/, { timeout: 20_000 });

    // Bruno recarga el documento y conserva el contenido sincronizado.
    await pageB.reload();
    await waitForCloudSaved(pageB);
    await expect(pageB.locator('.ProseMirror')).toContainText('Hola de Ana', { timeout: 15_000 });
    await expect(pageB.locator('.ProseMirror')).toContainText('Carla ahora edita', { timeout: 15_000 });
  } finally {
    await contextA.close();
    await contextB.close();
    await contextC.close();
  }
});

test('ensayo multiusuario: edición offline y reconexión sincroniza al otro usuario', async ({ browser }) => {
  test.setTimeout(120_000);
  const suffix = Date.now();
  const ownerEmail = `offline-ana-${suffix}@example.com`;
  const editorEmail = `offline-bruno-${suffix}@example.com`;
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  try {
    await registerViaApi(pageA, ownerEmail, 'Ana Offline');
    await registerViaApi(pageB, editorEmail, 'Bruno Offline');
    const workspacesPayload = (await (await pageA.request.get('/api/v1/workspaces/')).json()) as {
      results: Array<{ id: string; name: string }>;
    };
    const workspace = workspacesPayload.results[0]!;
    const collections = (await (
      await pageA.request.get(`/api/v1/workspaces/${workspace.id}/collections/`)
    ).json()) as Array<{ id: string; name: string }>;
    const collection = collections.find((item) => item.name === 'General') ?? collections[0]!;
    const memberResponse = await apiPost(pageA, `/api/v1/workspaces/${workspace.id}/members/`, {
      email: editorEmail,
      role: 'editor',
    });
    expect(memberResponse.status(), await memberResponse.text()).toBe(201);
    const createdDoc = await apiPost(pageA, '/api/v1/documents/', {
      workspace: workspace.id,
      collection: collection.id,
      title: 'Acta offline',
      item_type: 'free',
    });
    expect(createdDoc.status(), await createdDoc.text()).toBe(201);
    const doc = (await createdDoc.json()) as { id: string };
    const docUrl = `/app/doc/${doc.id}`;

    await pageA.goto(docUrl);
    await waitForCloudSaved(pageA);
    await pageB.goto(docUrl);
    await waitForCloudSaved(pageB);
    await expect(pageB.getByText('2 conectados')).toBeVisible({ timeout: 15_000 });

    await contextB.setOffline(true);
    await expect(pageB.getByText('Guardado en este dispositivo')).toBeVisible({ timeout: 15_000 });
    await pageB.locator('.ProseMirror').click();
    await pageB.keyboard.type('Texto escrito sin conexión');
    await expect(pageB.locator('.ProseMirror')).toContainText('Texto escrito sin conexión');
    await pageA.waitForTimeout(800);
    await expect(pageA.locator('.ProseMirror')).not.toContainText('Texto escrito sin conexión');

    await contextB.setOffline(false);
    await waitForCloudSaved(pageB);
    await expect(pageA.locator('.ProseMirror')).toContainText('Texto escrito sin conexión', { timeout: 25_000 });
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

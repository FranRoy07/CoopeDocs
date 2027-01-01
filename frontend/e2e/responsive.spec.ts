import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'ClaveSegura#2026';

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const offenders = Array.from(document.querySelectorAll('*'))
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((item) => item.right > window.innerWidth + 1 || item.left < -1)
      .slice(0, 8);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      offenders,
    };
  });
  expect(
    metrics.scrollWidth,
    `${label}: ${JSON.stringify(metrics)}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function registerViaApi(page: Page, email: string, name = 'Móvil Tester'): Promise<string> {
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

async function createWorkspaceDoc(page: Page, csrf: string, title: string, itemType = 'free') {
  const wsResponse = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Móvil ${Date.now()}` },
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
      item_type: itemType,
    },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(docResponse.status(), await docResponse.text()).toBe(201);
  return (await docResponse.json()) as { id: string };
}

test('móvil 360px: landing, tema, login, registro y modo invitado sin desbordes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expectNoHorizontalOverflow(page, 'landing 360');

  await page.getByRole('button', { name: 'Cambiar tema e interfaz' }).click();
  const dialog = page.getByRole('dialog', { name: 'Personalizar apariencia' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.y).toBeGreaterThanOrEqual(-1);
  expect(box!.width).toBeLessThanOrEqual(361);
  expect(box!.height).toBeLessThanOrEqual(801);
  const swatches = dialog.locator('.theme-swatch');
  await expect(swatches).toHaveCount(16);
  await swatches.last().scrollIntoViewIfNeeded();
  await expect(swatches.last()).toBeVisible();
  const scrollable = await dialog.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrollable).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await page.goto('/login');
  await expectNoHorizontalOverflow(page, 'login 360');
  await page.goto('/register');
  await expectNoHorizontalOverflow(page, 'register 360');
  await page.getByRole('button', { name: 'Cambiar tema e interfaz' }).click();
  const registerDialog = page.getByRole('dialog', { name: 'Personalizar apariencia' });
  await expect(registerDialog).toBeVisible();
  const registerBox = await registerDialog.boundingBox();
  expect(registerBox!.width).toBeLessThanOrEqual(361);
  await page.keyboard.press('Escape');

  await page.goto('/guest');
  await expectNoHorizontalOverflow(page, 'guest workspace 360');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await expect(page.locator('.ProseMirror')).toBeVisible();
  await expectNoHorizontalOverflow(page, 'guest editor 360');
  const paper = await page.locator('.doc-paper').boundingBox();
  expect(paper).not.toBeNull();
  expect(paper!.width).toBeLessThanOrEqual(360);
  await expect(page.getByRole('toolbar', { name: 'Herramientas del documento' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar', exact: true })).toBeVisible();
});

test('móvil 360px y tablet: editor en la nube con panel inferior, tipografía y hojas', async ({ page }) => {
  test.setTimeout(120_000);
  const csrf = await registerViaApi(page, `mobile-${Date.now()}@example.com`);
  const doc = await createWorkspaceDoc(page, csrf, 'Documento móvil');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/app/doc/${doc.id}`);
  await page.waitForSelector('.ProseMirror');
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 20_000 });
  await expectNoHorizontalOverflow(page, 'cloud editor 360');

  const paper = await page.locator('.doc-paper').boundingBox();
  expect(paper).not.toBeNull();
  expect(paper!.width).toBeLessThanOrEqual(360);

  const headingButton = page.getByRole('button', { name: 'Estilo de párrafo' });
  const boldButton = page.getByRole('button', { name: 'Negrita' });
  await expect(headingButton).toBeVisible();
  await expect(boldButton).toBeVisible();
  const headingClass = (await headingButton.getAttribute('class')) ?? '';
  const boldClass = (await boldButton.getAttribute('class')) ?? '';
  expect(headingClass).toContain('toolbar-btn');
  expect(boldClass).toContain('toolbar-btn');
  const headingStyle = await headingButton.evaluate((el) => {
    const style = getComputedStyle(el);
    return { height: style.height, borderRadius: style.borderRadius, fontFamily: style.fontFamily, fontSize: style.fontSize };
  });
  const boldStyle = await boldButton.evaluate((el) => {
    const style = getComputedStyle(el);
    return { height: style.height, borderRadius: style.borderRadius, fontFamily: style.fontFamily, fontSize: style.fontSize };
  });
  expect(headingStyle).toEqual(boldStyle);

  // Panel inferior en móvil con pestañas horizontales.
  await page.getByRole('button', { name: 'Panel del documento' }).click();
  const drawer = page.getByRole('region', { name: /Panel:/ });
  await expect(drawer).toBeVisible();
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox).not.toBeNull();
  expect(drawerBox!.width).toBeLessThanOrEqual(361);
  expect(drawerBox!.height).toBeLessThanOrEqual(801);
  await expect(drawer.getByRole('tab', { name: 'Comentarios' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar panel' }).click();
  await expect(drawer).toHaveCount(0);

  // Separadores de hoja al superar una página A4.
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Inicio del documento largo');
  for (let index = 0; index < 46; index += 1) {
    await page.keyboard.press('Enter');
  }
  await page.keyboard.type('Fin del documento largo');
  await expect(page.locator('.doc-page-gap').first()).toBeVisible();
  await expect(page.locator('.doc-page-gap').first()).toHaveAttribute('contenteditable', 'false');
  const pageBadge = page.locator('.doc-page-badge');
  await expect(pageBadge).toContainText(/Página \d+ de \d+/);
  await expect(page.locator('.doc-page-gap-band').first()).toContainText('Página 2');
  await expectNoHorizontalOverflow(page, 'cloud editor 360 con hojas');

  // Tablet 768px: sin desbordes y panel lateral.
  await page.setViewportSize({ width: 768, height: 1024 });
  await expectNoHorizontalOverflow(page, 'cloud editor 768');
});

test('editor: títulos con tamaños reales, tamaño de letra y panel lateral en escritorio', async ({ page }) => {
  const csrf = await registerViaApi(page, `type-${Date.now()}@example.com`);
  const doc = await createWorkspaceDoc(page, csrf, 'Tipografía');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/app/doc/${doc.id}`);
  await page.waitForSelector('.ProseMirror');
  await expect(page.getByText('Guardado en la nube').first()).toBeVisible({ timeout: 20_000 });
  await expectNoHorizontalOverflow(page, 'cloud editor 1280');

  const editor = page.locator('.ProseMirror');
  await editor.click();

  for (const [style, text] of [
    ['Título 1', 'Encabezado uno'],
    ['Título 2', 'Encabezado dos'],
    ['Título 3', 'Encabezado tres'],
    ['Párrafo', 'Texto normal'],
  ] as const) {
    await page.getByRole('button', { name: 'Estilo de párrafo' }).click();
    await page.getByRole('option', { name: style }).click();
    await editor.pressSequentially(text);
    await editor.press('Enter');
  }

  const sizes = await editor.evaluate((root) => ({
    h1: getComputedStyle(root.querySelector('h1')!).fontSize,
    h2: getComputedStyle(root.querySelector('h2')!).fontSize,
    h3: getComputedStyle(root.querySelector('h3')!).fontSize,
    p: getComputedStyle(root.querySelector('p')!).fontSize,
  }));
  expect(new Set([sizes.h1, sizes.h2, sizes.h3, sizes.p]).size).toBe(4);
  expect(parseFloat(sizes.h1)).toBeGreaterThan(parseFloat(sizes.h2));
  expect(parseFloat(sizes.h2)).toBeGreaterThan(parseFloat(sizes.h3));
  expect(parseFloat(sizes.h3)).toBeGreaterThan(parseFloat(sizes.p));

  // Tamaño de letra: aplicar 24 al texto que se escribe a continuación.
  await page.getByRole('button', { name: /^Tamaño de letra/ }).click();
  await page.getByRole('option', { name: '24', exact: true }).click();
  await editor.pressSequentially('Texto grande');
  await expect(editor.locator('span[style*="font-size: 24px"]')).toContainText('Texto grande');

  await page.getByRole('button', { name: 'Reducir tamaño de letra' }).click();
  await editor.pressSequentially(' Mediano');
  await expect(editor.locator('span[style*="font-size: 18px"]')).toContainText('Mediano');

  await page.getByRole('button', { name: 'Aumentar tamaño de letra' }).click();
  await editor.pressSequentially(' Grande otra vez');
  await expect(editor.locator('span[style*="font-size: 24px"]').last()).toContainText('Grande otra vez');

  // Panel lateral derecho: rail de iconos y drawer.
  await expect(page.getByRole('tablist', { name: 'Herramientas del documento' })).toBeVisible();
  await page.getByRole('tab', { name: 'Archivo' }).click();
  const drawer = page.getByRole('region', { name: 'Panel: Archivo' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Archivo', exact: true })).toBeVisible();
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox!.width).toBeLessThanOrEqual(380);
  await page.getByRole('button', { name: 'Cerrar panel' }).click();
  await expect(drawer).toHaveCount(0);
});

test('WikiFields sin solapamiento en invitado y escritorio/tablet', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: /Ver todas las plantillas/ }).click();
  await page.getByRole('button', { name: /Wiki \/ ficha/ }).first().click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await expect(page.locator('.ProseMirror')).toBeVisible();
  await expectNoHorizontalOverflow(page, 'guest wiki 1024');
  const attributesHeading = page.getByRole('heading', { name: 'Atributos tipados' });
  const relationsHeading = page.getByRole('heading', { name: 'Relaciones entre fichas' });
  await attributesHeading.scrollIntoViewIfNeeded();
  await expect(attributesHeading).toBeVisible();
  await expect(relationsHeading).toBeVisible();
  const a = await attributesHeading.boundingBox();
  const r = await relationsHeading.boundingBox();
  expect(a).not.toBeNull();
  expect(r).not.toBeNull();
  // Apiladas (sin solaparse) en tablet/escritorio medio.
  expect(r!.y).toBeGreaterThanOrEqual(a!.y + a!.height - 1);

  await page.setViewportSize({ width: 360, height: 800 });
  await expectNoHorizontalOverflow(page, 'guest wiki 360');
  const aMobile = await attributesHeading.boundingBox();
  const rMobile = await relationsHeading.boundingBox();
  expect(rMobile!.y).toBeGreaterThanOrEqual(aMobile!.y + aMobile!.height - 1);
});

test('móvil y tablet: panel autenticado y páginas públicas sin desbordes', async ({ page }) => {
  test.setTimeout(120_000);
  const csrf = await registerViaApi(page, `audit-${Date.now()}@example.com`, 'Auditoría Móvil');
  const wsResponse = await page.request.post('/api/v1/workspaces/', {
    data: { name: `Auditoría ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(wsResponse.status(), await wsResponse.text()).toBe(201);
  const workspace = (await wsResponse.json()) as { id: string };
  const collectionsResponse = await page.request.get(
    `/api/v1/workspaces/${workspace.id}/collections/`,
  );
  const collections = (await collectionsResponse.json()) as Array<{ id: string }>;
  const collectionId = collections[0]!.id;
  const docResponse = await page.request.post('/api/v1/documents/', {
    data: { workspace: workspace.id, collection: collectionId, title: 'Documento público móvil', item_type: 'free' },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(docResponse.status(), await docResponse.text()).toBe(201);
  const doc = (await docResponse.json()) as { id: string };

  await page.setViewportSize({ width: 320, height: 568 });
  for (const route of ['/app', '/app/espacios', '/app/perfil']) {
    await page.goto(route);
    await page.waitForSelector('main');
    await page.waitForTimeout(350);
    await expectNoHorizontalOverflow(page, `${route} 320`);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  for (const route of ['/app', '/app/documentos', '/app/colecciones', '/app/espacios', '/app/actividad', '/app/perfil']) {
    await page.goto(route);
    await page.waitForSelector('main');
    await page.waitForTimeout(350);
    await expectNoHorizontalOverflow(page, `${route} 360`);
  }
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const route of ['/app', '/app/documentos', '/app/espacios']) {
    await page.goto(route);
    await page.waitForSelector('main');
    await page.waitForTimeout(350);
    await expectNoHorizontalOverflow(page, `${route} 768`);
  }

  // Páginas públicas de documento y colección en móvil.
  const shareResponse = await page.request.post(`/api/v1/documents/${doc.id}/share-links/`, {
    data: { expires_in_days: 30, allow_comments: true },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(shareResponse.status(), await shareResponse.text()).toBe(201);
  const share = (await shareResponse.json()) as { url: string };
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(share.url);
  await page.waitForSelector('main');
  await expectNoHorizontalOverflow(page, 'public share 360');

  const collectionShare = await page.request.post(
    `/api/v1/workspaces/${workspace.id}/collections/${collectionId}/share-links/`,
    {
      data: { expires_in_days: 30 },
      headers: { 'X-CSRFToken': csrf },
    },
  );
  if (collectionShare.ok()) {
    const collectionLink = (await collectionShare.json()) as { url: string };
    await page.goto(collectionLink.url);
    await page.waitForSelector('main');
    await expectNoHorizontalOverflow(page, 'public collection 360');
  }
});

test('cabecera unificada del editor invitado: sin solapamiento al hacer scroll y estado alineado', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await page.getByLabel('Título del documento').fill('Cabecera unificada');
  const editor = page.locator('.ProseMirror');
  await editor.click();
  await page.keyboard.type('Inicio del documento');
  const readBoxes = () => page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: box.height };
    };
    return {
      header: rect('.doc-header'),
      topbar: rect('.doc-header .doc-topbar'),
      toolbar: rect('.doc-toolbar-bar'),
      paper: rect('.doc-paper'),
      title: rect('.doc-title-input'),
      status: rect('.doc-status'),
    };
  });
  const initial = await readBoxes();
  expect(initial.paper!.top).toBeGreaterThanOrEqual(initial.header!.bottom + 8);
  for (let index = 0; index < 45; index += 1) {
    await page.keyboard.press('Enter');
  }
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.waitForTimeout(250);

  const boxes = await readBoxes();
  expect(boxes.header).not.toBeNull();
  expect(boxes.topbar).not.toBeNull();
  expect(boxes.toolbar).not.toBeNull();
  expect(boxes.status).not.toBeNull();
  expect(boxes.title).not.toBeNull();
  // La cabecera queda fija arriba y contiene topbar + toolbar sin solaparse.
  expect(Math.abs(boxes.header!.top)).toBeLessThanOrEqual(1);
  expect(boxes.topbar!.bottom).toBeLessThanOrEqual(boxes.toolbar!.top + 1);
  expect(boxes.toolbar!.bottom).toBeLessThanOrEqual(boxes.header!.bottom + 1);
  // El estado "Guardado en el dispositivo" queda alineado con el título.
  const titleCenter = boxes.title!.top + boxes.title!.height / 2;
  const statusCenter = boxes.status!.top + boxes.status!.height / 2;
  expect(Math.abs(titleCenter - statusCenter)).toBeLessThanOrEqual(4);
});

test('overlays críticos: notificaciones y vista previa de plantilla dentro del viewport', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const csrf = await registerViaApi(page, `overlays-${Date.now()}@example.com`, 'Overlays');
  await page.request.post('/api/v1/workspaces/', {
    data: { name: `Overlays ${Date.now()}` },
    headers: { 'X-CSRFToken': csrf },
  });
  const longText = 'Una persona con un nombre muy largo te mencionó en un documento de prueba. '.repeat(4);
  await page.route('**/api/v1/notifications/', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        results: [1, 2, 3, 4, 5, 6].map((index) => ({
          id: `n-${index}`,
          verb: 'mentioned',
          message: `Notificación ${index}: ${longText}`,
          url: '/app',
          read: index === 2,
          createdAt: new Date(Date.now() - index * 3600_000).toISOString(),
          actor: { id: `u-${index}`, name: 'Persona con nombre extremadamente largo' },
        })),
        unreadCount: 5,
      }),
    }),
  );

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 360, height: 800 },
    { width: 800, height: 360 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/app');
    await page.waitForSelector('main');
    await page.getByRole('button', { name: 'Abrir notificaciones' }).click();
    const panel = page.getByRole('dialog', { name: 'Notificaciones' });
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box, `panel sin caja en ${viewport.width}x${viewport.height}`).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    const scrollable = await panel.locator('.notif-list').evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(scrollable, `lista no desplazable en ${viewport.width}x${viewport.height}`).toBeTruthy();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expectNoHorizontalOverflow(page, `/app con notificaciones ${viewport.width}`);
  }

  // Backdrop cierra el bottom sheet en móvil.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/app');
  await page.waitForSelector('main');
  await page.getByRole('button', { name: 'Abrir notificaciones' }).click();
  await expect(page.getByRole('dialog', { name: 'Notificaciones' })).toBeVisible();
  await page.locator('.notif-backdrop').click({ position: { x: 6, y: 6 } });
  await expect(page.getByRole('dialog', { name: 'Notificaciones' })).toHaveCount(0);

  // Vista previa de plantilla: modal portal centrado y cerrable con Escape.
  // Sin sesión: con cookie activa '/' redirige a /app al resolver /auth/me y el modal se desmonta.
  await page.context().clearCookies();
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 800, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: /Vista previa de/ }).first().click();
    const preview = page.locator('[role="dialog"][aria-labelledby="template-preview-title"]');
    await expect(preview).toBeVisible();
    const box = await preview.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
  }
});

test('táctil: controles principales cumplen objetivo mínimo de 44px', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page.locator('.ProseMirror')).toBeVisible();
  const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
  expect(coarse).toBeTruthy();
  const headerButton = page.locator('.doc-header .doc-icon-btn').first();
  const headerBox = await headerButton.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(headerBox!.height).toBeGreaterThanOrEqual(44);
  const actionBox = await page.locator('.doc-toolbar-bar .toolbar-btn').first().boundingBox();
  expect(actionBox).not.toBeNull();
  expect(actionBox!.height).toBeGreaterThanOrEqual(44);
  await context.close();
});

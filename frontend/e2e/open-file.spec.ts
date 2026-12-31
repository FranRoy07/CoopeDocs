import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface FakeLaunchWindow extends Window {
  __coopedocsLaunchConsumer?: (params: { files?: File[] }) => void;
  __coopedocsMarker?: string;
  launchQueue?: {
    setConsumer: (consumer: (params: { files?: File[] }) => void) => void;
  };
}

async function installFakeLaunchQueue(page: Page) {
  await page.addInitScript(() => {
    const fakeWindow = window as unknown as FakeLaunchWindow;
    Object.defineProperty(fakeWindow, 'launchQueue', {
      configurable: true,
      value: {
        setConsumer(consumer: (params: { files?: File[] }) => void) {
          fakeWindow.__coopedocsLaunchConsumer = consumer;
        },
      },
    });
  });
}

async function launchFile(
  page: Page,
  name: string,
  content: string,
  type = 'text/markdown',
  asFileSystemHandle = false,
) {
  await page.evaluate(
    ({ fileName, fileContent, fileType, useHandle }) => {
      const fakeWindow = window as unknown as FakeLaunchWindow;
      const file = new File([fileContent], fileName, { type: fileType });
      const entry = useHandle ? { getFile: async () => file } : file;
      fakeWindow.__coopedocsLaunchConsumer?.({ files: [entry] as unknown as File[] });
    },
    { fileName: name, fileContent: content, fileType: type, useHandle: asFileSystemHandle },
  );
}

test('abrir un .md desde el sistema operativo con la app ya abierta lo importa directo', async ({ page }) => {
  test.setTimeout(120_000);
  await installFakeLaunchQueue(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Empezar en blanco' })).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as FakeLaunchWindow).__coopedocsMarker = 'sin-recarga';
  });

  await page.waitForFunction(() => Boolean((window as unknown as FakeLaunchWindow).__coopedocsLaunchConsumer));
  await launchFile(
    page,
    'notas-escritorio.md',
    '# Notas del escritorio\n\nPrimer contenido importado sin elegir archivo de nuevo.',
  );
  await expect(page).toHaveURL(/\/guest\/doc\//, { timeout: 15_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Primer contenido importado sin elegir archivo de nuevo.');
  expect(await page.evaluate(() => (window as unknown as FakeLaunchWindow).__coopedocsMarker)).toBe('sin-recarga');
  const firstUrl = page.url();

  // Una segunda apertura desde el sistema con la app ya abierta en el editor.
  await launchFile(page, 'segundo-archivo.md', '# Segundo archivo\n\nSegundo contenido directo.');
  await expect
    .poll(() => page.url(), { timeout: 15_000 })
    .not.toBe(firstUrl);
  await expect(page.locator('.ProseMirror')).toContainText('Segundo contenido directo.', { timeout: 15_000 });
  expect(await page.evaluate(() => (window as unknown as FakeLaunchWindow).__coopedocsMarker)).toBe('sin-recarga');
});

test('abrir en frío con /open-file procesa el archivo aunque launchQueue llegue después del montaje', async ({ page }) => {
  test.setTimeout(120_000);
  await installFakeLaunchQueue(page);
  await page.goto('/open-file');
  await expect(page.getByRole('heading', { name: 'Abrir un archivo con Coope Docs' })).toBeVisible();
  await page.waitForTimeout(300);
  await page.waitForFunction(() => Boolean((window as unknown as FakeLaunchWindow).__coopedocsLaunchConsumer));
  await launchFile(
    page,
    'frio.md',
    '# Archivo en frío\n\nContenido recibido tras montar la página.',
    'text/markdown',
    true,
  );
  await expect(page).toHaveURL(/\/guest\/doc\//, { timeout: 15_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Contenido recibido tras montar la página.');
});

test('abrir un DOCX local sin sesión lo parsea en el cliente', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/open-file');
  await expect(page.getByRole('heading', { name: 'Abrir un archivo con Coope Docs' })).toBeVisible();
  await page
    .locator('input[type=file]')
    .setInputFiles(path.resolve(import.meta.dirname, 'fixtures/ejemplo.docx'));
  await expect(page).toHaveURL(/\/guest\/doc\//, { timeout: 20_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Informe importado DOCX', { timeout: 20_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Contenido de prueba para apertura local sin servidor.');
});

test('abrir un PDF local sin sesión extrae el texto en el cliente', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/open-file');
  await expect(page.getByRole('heading', { name: 'Abrir un archivo con Coope Docs' })).toBeVisible();
  await page
    .locator('input[type=file]')
    .setInputFiles(path.resolve(import.meta.dirname, 'fixtures/ejemplo.pdf'));
  await expect(page).toHaveURL(/\/guest\/doc\//, { timeout: 30_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Informe importado PDF', { timeout: 30_000 });
  await expect(page.locator('.ProseMirror')).toContainText(
    'Contenido de prueba extraido sin servidor desde un PDF.',
  );
});

test('abrir un .doc legado muestra un error claro', async ({ page }) => {
  await page.goto('/open-file');
  await page.locator('input[type=file]').setInputFiles({
    name: 'antiguo.doc',
    mimeType: 'application/msword',
    buffer: Buffer.from('documento binario legado'),
  });
  await expect(page.getByRole('alert')).toContainText('Conviértelo a .docx');
});

test('abrir un .md desde el sistema con sesión activa lo importa directo a la nube', async ({ page }) => {
  test.setTimeout(120_000);
  await installFakeLaunchQueue(page);
  await page.goto('/');
  const csrfResponse = await page.request.get('/api/v1/auth/csrf/');
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  const email = `openfile-${Date.now()}@example.com`;
  const registerResponse = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: 'ClaveSegura#2026', name: 'Apertura Directa' },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(registerResponse.status(), await registerResponse.text()).toBe(201);

  await page.goto('/app');
  await page.waitForSelector('main');
  await page.waitForFunction(() => Boolean((window as unknown as FakeLaunchWindow).__coopedocsLaunchConsumer));
  await launchFile(page, 'nube.md', '# Documento en la nube\n\nContenido importado directo al espacio.');
  await expect(page).toHaveURL(/\/app\/doc\//, { timeout: 30_000 });
  await expect(page.locator('.ProseMirror')).toContainText('Contenido importado directo al espacio.', { timeout: 30_000 });
});

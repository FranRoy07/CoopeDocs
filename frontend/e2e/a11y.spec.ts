import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

async function expectNoSeriousViolations(page: import('@playwright/test').Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter((violation) =>
    ['serious', 'critical'].includes(violation.impact ?? ''),
  );
  const summary = serious.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
  }));
  expect(serious, `${label}: ${JSON.stringify(summary, null, 2)}`).toEqual([]);
}

async function registerViaApi(page: import('@playwright/test').Page, email: string) {
  await page.goto('/');
  const csrfResponse = await page.request.get('/api/v1/auth/csrf/');
  const csrf = ((await csrfResponse.json()) as { csrf_token: string }).csrf_token;
  const response = await page.request.post('/api/v1/auth/register/', {
    data: { email, password: 'ClaveSegura#2026', name: 'A11y Tester' },
    headers: { 'X-CSRFToken': csrf },
  });
  expect(response.status(), await response.text()).toBe(201);
}

test('páginas públicas y editor invitado sin violaciones graves de accesibilidad', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(250);
  await expectNoSeriousViolations(page, 'landing');
  await page.goto('/login');
  await page.waitForTimeout(250);
  await expectNoSeriousViolations(page, 'login');
  await page.goto('/');
  await page.getByRole('button', { name: /En blanco/ }).first().click();
  await page.waitForSelector('.ProseMirror');
  await page.waitForTimeout(250);
  await expectNoSeriousViolations(page, 'guest editor');
});

test('panel autenticado sin violaciones graves de accesibilidad', async ({ page }) => {
  const suffix = Date.now();
  await registerViaApi(page, `a11y-${suffix}@example.com`);
  await page.goto('/app');
  await page.waitForSelector('text=Documentos recientes');
  await expectNoSeriousViolations(page, 'dashboard home');
  await page.goto('/app/documentos');
  await page.waitForSelector('text=Búsqueda avanzada');
  await expectNoSeriousViolations(page, 'dashboard documents');
  await page.goto('/app/perfil');
  await page.waitForSelector('text=Cambiar contraseña');
  await expectNoSeriousViolations(page, 'profile');
});

test('temas claros: contraste legible en inicio y editor invitado', async ({ page }) => {
  test.setTimeout(90_000);
  for (const theme of ['menta', 'rosa']) {
    await page.goto('/');
    await page.evaluate((id) => {
      window.localStorage.setItem(
        'coopedocs.themePrefs',
        JSON.stringify({ theme: id, fontSize: 'lg', density: 'comfortable' }),
      );
    }, theme);
    await page.reload();
    await page.waitForTimeout(250);
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt');
      Object.assign(event, {
        prompt: async () => undefined,
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      });
      window.dispatchEvent(event);
    });
    await expect(page.getByRole('button', { name: 'Instalar app' })).toBeVisible();
    await expectNoSeriousViolations(page, `landing ${theme}`);
    await page.goto('/guest');
    await page.waitForTimeout(500);
    await expectNoSeriousViolations(page, `guest workspace ${theme}`);
    await page.getByRole('button', { name: 'Empezar en blanco' }).click();
    await page.waitForSelector('.ProseMirror');
    await page.waitForTimeout(400);
    await expectNoSeriousViolations(page, `guest editor ${theme}`);
  }
});

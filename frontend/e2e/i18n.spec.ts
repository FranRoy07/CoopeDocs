import { expect, test } from '@playwright/test';

test('cambio de idioma ES/EN persiste y traduce la interfaz principal', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Elige una plantilla y Coope Docs/ })).toBeVisible();
  const picker = page.getByLabel('Idioma').first();
  await picker.selectOption('en');
  await expect(page.getByRole('heading', { name: /Pick a template and Coope Docs/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start blank' }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /Pick a template and Coope Docs/ })).toBeVisible();
  await page.goto('/login');
  await expect(page.getByLabel('Email').first()).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'Start blank' }).first().click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  await expect(page.locator('.ProseMirror')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bold' }).first()).toBeVisible();

  await page.goto('/');
  await page.getByLabel('Language').first().selectOption('es');
  await expect(page.getByRole('heading', { name: /Elige una plantilla y Coope Docs/ })).toBeVisible();
});

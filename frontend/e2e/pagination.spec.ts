import { expect, test } from '@playwright/test';
import { Buffer } from 'node:buffer';

const CHUNK = 'Texto largo de prueba para comprobar que la paginación avanza de página correctamente. ';

test('paginación: un párrafo largo se divide en varias páginas al pegar/escribir repetidamente', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  const editor = page.locator('.ProseMirror');
  await editor.click();

  // Simula pegar el mismo texto muchas veces en un único párrafo (el bug reportado).
  for (let index = 0; index < 80; index += 1) {
    await page.keyboard.insertText(CHUNK);
  }

  const badge = page.locator('.doc-page-badge');
  await expect(page.locator('.doc-page-gap').first()).toBeVisible({ timeout: 15_000 });
  const gapCount = await page.locator('.doc-page-gap').count();
  expect(gapCount).toBeGreaterThanOrEqual(2);
  await expect(badge).toContainText(new RegExp(`Página \\d+ de ${gapCount + 1}`));

  // Los huecos dentro del párrafo son no editables y ocupan el ancho de la hoja.
  const inlineGap = page.locator('.doc-page-gap-inline').first();
  await expect(inlineGap).toBeVisible();
  await expect(inlineGap).toHaveAttribute('contenteditable', 'false');
  const geometry = await page.evaluate(() => {
    const paper = document.querySelector('.doc-paper')!.getBoundingClientRect();
    const gap = document.querySelector('.doc-page-gap-inline')!.getBoundingClientRect();
    return { paperWidth: paper.width, gapWidth: gap.width, gapHeight: gap.height };
  });
  expect(Math.abs(geometry.gapWidth - geometry.paperWidth)).toBeLessThanOrEqual(4);
  expect(geometry.gapHeight).toBeGreaterThan(20);

  // No se pierde ni duplica texto al insertar los saltos de página.
  const cleanText = () =>
    page.evaluate(() => {
      const clone = document.querySelector('.ProseMirror')!.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('.doc-page-gap').forEach((node) => node.remove());
      return clone.textContent ?? '';
    });
  const before = await cleanText();
  expect(before.split(CHUNK.trim()).length - 1).toBe(80);

  // Seguir escribiendo después de que aparecieron los saltos mantiene el texto y la página.
  await page.keyboard.insertText(' FINAL DEL DOCUMENTO LARGO');
  await expect(editor).toContainText('FINAL DEL DOCUMENTO LARGO');
  const after = await cleanText();
  expect(after).toContain('FINAL DEL DOCUMENTO LARGO');
  expect(after.split(CHUNK.trim()).length - 1).toBe(80);
  await expect(page.locator('.doc-page-gap').first()).toBeVisible();
});

test('paginación: párrafos normales y texto con Enter siguen avanzando de página', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar en blanco' }).click();
  await expect(page).toHaveURL(/\/guest\/doc\//);
  const editor = page.locator('.ProseMirror');
  await editor.click();

  for (let index = 0; index < 40; index += 1) {
    await page.keyboard.insertText(`Párrafo ${index + 1}: contenido de prueba con varias palabras para ocupar líneas.`);
    await page.keyboard.press('Enter');
  }

  await expect(page.locator('.doc-page-gap').first()).toBeVisible({ timeout: 15_000 });
  const gapCount = await page.locator('.doc-page-gap').count();
  await expect(page.locator('.doc-page-badge')).toContainText(new RegExp(`Página \\d+ de ${gapCount + 1}`));
  await expect(editor).toContainText('Párrafo 1: contenido de prueba');
  await expect(editor).toContainText('Párrafo 40: contenido de prueba');
});

test('paginación móvil: documento importado largo queda estable y no oscila', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/open-file');
  const paragraph = CHUNK.repeat(4);
  const markdown = Array.from(
    { length: 45 },
    (_, index) => `## Sección ${index + 1}\n\n${paragraph}\n\n${paragraph}`,
  ).join('\n\n');
  await page.locator('input[type=file]').setInputFiles({
    name: 'largo.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(markdown, 'utf-8'),
  });
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.doc-page-gap').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000);
  const measure = () =>
    page.evaluate(() => {
      const paper = document.querySelector('.doc-paper')?.getBoundingClientRect();
      const gaps = Array.from(document.querySelectorAll('.doc-page-gap')).map((element) =>
        Math.round(element.getBoundingClientRect().top * 100) / 100,
      );
      return {
        paperHeight: Math.round((paper?.height ?? 0) * 100) / 100,
        paperTop: Math.round((paper?.top ?? 0) * 100) / 100,
        gaps,
        badge: document.querySelector('.doc-page-badge')?.textContent ?? '',
      };
    });
  const first = await measure();
  expect(first.gaps.length).toBeGreaterThanOrEqual(5);
  await page.waitForTimeout(1500);
  const second = await measure();
  expect(second).toEqual(first);
});

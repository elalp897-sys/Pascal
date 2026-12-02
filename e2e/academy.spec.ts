import { test, expect } from '@playwright/test';

test('dashboard and lesson progress persist after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Программирование/ })).toBeVisible();
  await page.getByRole('button', { name: 'Обучение' }).click();
  await page.getByRole('button', { name: /Первая программа/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Первая программа' })).toBeVisible();
  await page.getByRole('button', { name: /Завершить урок/ }).click();
  await expect(page.getByText('Урок завершён')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Обучение' }).click();
  await page.getByRole('button', { name: /Первая программа/ }).first().click();
  await expect(page.getByText('Урок завершён')).toBeVisible();
});

test('direct nested routes resolve through the application shell', async ({ page }) => {
  await page.goto('/learn');
  await expect(page.getByRole('heading', { name: 'Обучение Pascal' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Обучение Pascal' })).toBeVisible();
});

test('local compiler compiles and runs a Pascal hello-world program', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.getByRole('heading', { name: 'Редактор Pascal' })).toBeVisible();
  await expect(page.locator('.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill("program Hello; begin Writeln('E2E_OK'); end.");
  await page.getByRole('button', { name: /Запустить код/ }).click();
  await expect(page.locator('.output-line').filter({ hasText: 'E2E_OK' })).toBeVisible({ timeout: 15_000 });
});

test('runtime worker can be terminated after the execution deadline', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.locator('.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill('program Endless; begin while true do begin end; end.');
  await page.getByRole('button', { name: /Запустить код/ }).click();
  await expect(page.getByText(/Worker остановлен/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Редактор Pascal' })).toBeVisible();
});

test('settings allow exporting the local backup', async ({ page }) => {
  await page.goto('/#/settings');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Экспорт JSON/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/pascal-academy-backup-.*\.json/);
});


test('PWA serves the application shell after the network is disconnected', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.goto('/#/learn');
  await expect(page.getByRole('heading', { name: 'Обучение Pascal' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Обучение Pascal' })).toBeVisible();
  await context.setOffline(false);
});

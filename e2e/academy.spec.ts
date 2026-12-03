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
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill("program Hello; begin Writeln('E2E_OK'); end.");
  await page.getByRole('button', { name: /Запустить код/ }).click();
  await expect(page.locator('.output-line').filter({ hasText: 'E2E_OK' })).toBeVisible({ timeout: 15_000 });
});

test('runtime worker can be terminated after the execution deadline', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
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
  // A page is controlled on a navigation after registration, not necessarily
  // on the page that registered the service worker.
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15_000 });
  await page.goto('/#/learn');
  await expect(page.getByRole('heading', { name: 'Обучение Pascal' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Обучение Pascal' })).toBeVisible();
  await context.setOffline(false);
});


test('editor runs a second changed program without reloading the page', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  const runButton = page.getByRole('button', { name: /Запустить код/ });
  await editor.fill("program FirstRun; begin Writeln('FIRST_RUN_OK'); end.");
  await runButton.click();
  await expect(page.locator('.output-line').filter({ hasText: 'FIRST_RUN_OK' })).toBeVisible({ timeout: 15_000 });
  await editor.fill("program SecondRun; begin Writeln('SECOND_RUN_OK'); end.");
  await runButton.click();
  await expect(page.locator('.output-line').filter({ hasText: 'SECOND_RUN_OK' })).toBeVisible({ timeout: 15_000 });
});

test('editor autocomplete supports keyboard selection and automatic indentation', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill('beg');
  await editor.press('ArrowDown');
  await editor.press('Enter');
  await expect(editor).toHaveValue('begin');
  await editor.press('Enter');
  await expect(editor).toHaveValue('begin\n  ');
});

test('five invalid ReadLn inputs highlight the line and suggest the lesson', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill('program InputDemo;\nvar\n  age: integer;\nbegin\n  ReadLn(age);\n  Writeln(age);\nend.');
  await page.getByLabel('Входные данные').fill('not-a-number');
  const apply = page.getByRole('button', { name: /Применить ввод/ });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await apply.click();
  }
  await expect(page.locator('.line-numbers .error-line')).toHaveText('5');
  await expect(page.locator('.editor-study-hint')).toBeVisible();
  await expect(page.getByRole('button', { name: /Перечитать урок/ })).toBeVisible();
});

test('ReadLn accepts a scalar variable after applying console input', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill("program InputDemo;\nvar\n  age: integer;\nbegin\n  ReadLn(age);\n  Writeln(age);\nend.");
  await page.getByLabel('Входные данные').fill('23');
  await page.getByRole('button', { name: /Применить ввод/ }).click();
  await page.getByRole('button', { name: /Запустить код/ }).click();
  await expect(page.locator('.output-line').filter({ hasText: '23' })).toBeVisible({ timeout: 15_000 });
});

test('ReadLn rejects expressions instead of simple scalar identifiers', async ({ page }) => {
  await page.goto('/#/editor');
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill("program InvalidInput;\nvar\n  age: integer;\nbegin\n  ReadLn(age + 1);\nend.");
  await page.getByLabel('Входные данные').fill('20');
  await page.getByRole('button', { name: /Применить ввод/ }).click();
  await expect(page.getByText(/должны получать простые имена скалярных переменных/)).toBeVisible();
});

test('all 30 lesson code examples compile with the browser WASM compiler', async ({ page }) => {
  test.setTimeout(180_000);
  const { allLessons } = await import('../src/data/courses');
  await page.goto('/');
  const failures = await page.evaluate(async (lessonCodes) => {
    const compilerUrl = new URL('/src/lib/compiler.ts', window.location.origin).href;
    const adapterUrl = new URL('/src/lib/input-adapter.ts', window.location.origin).href;
    const { Pas2JsWasmProvider } = await import(compilerUrl);
    const { adaptConsoleInput, hasConsoleInput } = await import(adapterUrl);
    const compileGroup = async (indexes: number[]) => {
      const provider = new Pas2JsWasmProvider();
      const errors: string[] = [];
      try {
        for (const index of indexes) {
          const original = lessonCodes[index];
          const source = hasConsoleInput(original) ? adaptConsoleInput(original, '18').source : original;
          const result = await provider.compile(source);
          const fatal = (result.parsedDiagnostics ?? []).filter((item) => item.severity === 'error' || item.severity === 'fatal');
          if (!result.js || fatal.length > 0 || (typeof result.exitCode === 'number' && result.exitCode !== 0)) {
            errors.push('Урок ' + (index + 1) + ': ' + (result.diagnostics.trim().slice(0, 240) || 'ошибка компиляции'));
          }
        }
      } finally {
        provider.dispose();
      }
      return errors;
    };
    const groups = [
      lessonCodes.map((_, index) => index).filter((index) => index % 2 === 0),
      lessonCodes.map((_, index) => index).filter((index) => index % 2 === 1),
    ];
    return (await Promise.all(groups.map(compileGroup))).flat();
  }, allLessons.map((lesson) => lesson.code));
  expect(failures).toEqual([]);
});

test('practice task prompt loads in the editor and expected output marks it as solved', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/practice');
  const taskCard = page.locator('.practice-card').filter({ hasText: 'Приветствие' }).first();
  await taskCard.getByRole('button', { name: /Решить/ }).click();
  await expect(page.getByRole('heading', { name: 'Редактор Pascal' })).toBeVisible();
  await expect(page.locator('.editor-task-brief')).toContainText('Hello, Pascal!');
  await expect(page.locator('.compiler-status.compiler-ready')).toBeVisible({ timeout: 90_000 });
  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  await editor.fill("program Greeting;\nbegin\n  Writeln('Hello, Pascal!');\nend.");
  await page.getByRole('button', { name: /Запустить код/ }).click();
  await expect(page.getByText(/Задача выполнена/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Практика' }).click();
  const solvedCard = page.locator('.practice-card').filter({ hasText: 'Приветствие' }).first();
  await expect(solvedCard.locator('.task-solved-tag')).toContainText('Решено');
});

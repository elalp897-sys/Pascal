import { test, expect } from '@playwright/test';

test('dashboard and learning navigation persist after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Программирование/ })).toBeVisible({ timeout: 15_000 });
  const routeErrors: string[] = [];
  page.on('pageerror', (error) => routeErrors.push(error.message));
  await page.locator('.sidebar-nav .nav-item').filter({ hasText: 'Обучение' }).click();
  const info = await page.evaluate(() => ({
    url: location.href,
    hash: location.hash,
    breadcrumb: document.querySelector('.breadcrumbs strong')?.textContent,
    rootText: document.querySelector('#root')?.textContent?.slice(0, 1400),
    rootHtml: document.querySelector('#root')?.innerHTML.slice(0, 700),
  }));
  if (info.breadcrumb !== 'Обучение' || !info.rootText?.includes('От первых строк')) {
    throw new Error('Навигация в обучение не отрисовала экран: ' + JSON.stringify({ ...info, routeErrors }));
  }
  await page.getByRole('button', { name: /Первая программа/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Первая программа' })).toBeVisible();
  await page.getByRole('button', { name: /Завершить урок/ }).click();
  await expect(page.locator('.toast')).toContainText('Урок отмечен как пройденный.', { timeout: 5_000 });
  await expect(page.locator('.complete-label')).toContainText('Урок завершён', { timeout: 15_000 });
  await expect(page.locator('.lesson-complete-row .btn-completed')).toBeDisabled({ timeout: 15_000 });
  await page.reload();
  await expect(page.locator('.breadcrumbs strong')).toHaveText('Обучение', { timeout: 15_000 });
  await page.getByRole('button', { name: /Первая программа/ }).first().click();
  await expect(page.getByRole('button', { name: 'Пройдено' })).toBeDisabled({ timeout: 15_000 });
  await expect(page.locator('.complete-label')).toContainText('Урок завершён', { timeout: 15_000 });
});


test('community navigation and demo features are removed from the curriculum', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Программирование/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.sidebar-nav .nav-item').filter({ hasText: 'Политех' })).toHaveCount(0);
  await expect(page.locator('.sidebar-nav')).not.toContainText('СООБЩЕСТВО');
  await page.goto('/#/polytech');
  await expect(page.locator('.breadcrumbs strong')).toHaveText('Главная');
  await expect(page.getByRole('heading', { name: /Программирование/ })).toBeVisible();
});

test('Turbo Pascal 5.0 WASM compiles procedures, arrays, units and true ReadLn input', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/editor');
  await expect(page.getByRole('heading', { name: 'Редактор Pascal' })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Выбор компилятора').selectOption('tp5');

  const files = page.locator('input[type="file"][accept=".pas,.inc,.txt,.dat"]');
  await files.setInputFiles({
    name: 'MATHUTIL.PAS',
    mimeType: 'text/plain',
    buffer: Buffer.from(`unit MathUtil;
interface
function ScaleValue(Value: Integer): Integer;
implementation
function ScaleValue(Value: Integer): Integer;
begin
  ScaleValue := Value * 2;
end;
end.`),
  });
  await expect(page.locator('.project-files-bar')).toContainText('MATHUTIL.PAS');

  await page.getByLabel('Редактор Pascal').fill(`program MultiFileInput;
uses MathUtil;
var
  values: array[1..3] of Integer;
  i, total: Integer;

procedure SumValues;
var
  j: Integer;
begin
  total := 0;
  for j := 1 to 3 do
    total := total + values[j];
end;

begin
  for i := 1 to 3 do
    ReadLn(values[i]);
  SumValues;
  Writeln(ScaleValue(total));
end.`);
  await page.locator('#pascal-stdin').fill('4\\n5\\n6');
  await page.getByRole('button', { name: 'Запустить код' }).click();
  await expect(page.locator('.output-content')).toContainText('30', { timeout: 90_000 });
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
  await expect(page.getByRole('heading', { name: /Программирование/ })).toBeVisible({ timeout: 15_000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Программирование/ })).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
});

test('editor, input, grading, autocomplete and all lesson examples', async ({ page }) => {
  test.setTimeout(300_000);
  const { allLessons } = await import('../src/data/courses');
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => pageErrors.push(`Request failed: ${request.url()} · ${request.failure()?.errorText || 'unknown'}`));
  await page.goto('/#/practice');
  const taskCard = page.locator('.practice-card').filter({ hasText: 'Приветствие' }).first();
  await taskCard.getByRole('button', { name: /Решить/ }).click();
  await expect(page.getByRole('heading', { name: 'Редактор Pascal' })).toBeVisible();
  await expect(page.getByLabel('Выбор компилятора')).toHaveValue('tp5');
  await page.getByLabel('Выбор компилятора').selectOption('pas2js');
  await expect(page.locator('.editor-task-brief')).toContainText('Hello, Pascal!');
  const assetDiagnostics = await page.evaluate(async () => {
    const timeout = (ms: number) => AbortSignal.timeout(ms);
    const manifestResponse = await fetch('/pascal-compiler/rtl/manifest.json', { signal: timeout(20_000) });
    const manifestText = await manifestResponse.text();
    if (!manifestResponse.ok) return { manifestStatus: manifestResponse.status, error: manifestText.slice(0, 300) };
    const manifest = JSON.parse(manifestText) as { units: Array<{ filename: string }> };
    const unitResults = await Promise.all(manifest.units.map(async (unit) => {
      const response = await fetch('/pascal-compiler/rtl/' + unit.filename, { signal: timeout(20_000) });
      return response.ok ? null : unit.filename + ' (' + response.status + ')';
    }));
    const wasm = await fetch('/pascal-compiler/pas2js.wasm', { signal: timeout(30_000) });
    const bytes = wasm.ok ? (await wasm.arrayBuffer()).byteLength : 0;
    return {
      manifestStatus: manifestResponse.status,
      rtlUnits: manifest.units.length,
      missingUnits: unitResults.filter(Boolean),
      wasmStatus: wasm.status,
      wasmType: wasm.headers.get('content-type'),
      wasmBytes: bytes,
    };
  });
  if (assetDiagnostics.manifestStatus !== 200 || assetDiagnostics.missingUnits?.length || assetDiagnostics.wasmStatus !== 200 || assetDiagnostics.wasmBytes < 8_000_000) {
    throw new Error('Проверка локальных файлов компилятора не пройдена: ' + JSON.stringify(assetDiagnostics));
  }
  const compilerStatus = page.locator('.compiler-status');
  await expect(compilerStatus).toHaveClass(/compiler-(ready|error)/, { timeout: 90_000 });
  const compilerState = await compilerStatus.getAttribute('class') || '';
  if (!compilerState.includes('compiler-ready')) {
    const statusText = await compilerStatus.innerText().catch(() => 'Статус не прочитан');
    const outputText = (await page.locator('.output-line').allTextContents()).join('\\n');
    throw new Error(['Компилятор не запустился: ' + statusText, outputText, pageErrors.join('\\n')].filter(Boolean).join('\\n'));
  }

  const editor = page.getByRole('textbox', { name: 'Редактор Pascal' });
  const runButton = page.getByRole('button', { name: /Запустить код/ });
  const stdin = page.getByLabel('Входные данные');
  const applyInput = page.locator('.input-apply-btn');

  await editor.fill("program Greeting;\nbegin\n  Writeln('Hello, Pascal!');\nend.");
  await runButton.click();
  try {
    await expect(page.locator('.output-line').filter({ hasText: 'Hello, Pascal!' })).toBeVisible({ timeout: 20_000 });
  } catch {
    const diagnostic = {
      compiler: await page.locator('.compiler-status').innerText().catch(() => 'unknown'),
      output: await page.locator('.output-line').allTextContents(),
      pageErrors,
    };
    throw new Error('Greeting program did not print the expected output: ' + JSON.stringify(diagnostic));
  }
  await expect(page.locator('.editor-task-brief')).toHaveCount(0, { timeout: 15_000 });

  await editor.fill("program FirstRun; begin Writeln('FIRST_RUN_OK'); end.");
  await runButton.click();
  await expect(page.locator('.output-line').filter({ hasText: 'FIRST_RUN_OK' })).toBeVisible({ timeout: 15_000 });
  await editor.fill("program SecondRun; begin Writeln('SECOND_RUN_OK'); end.");
  await runButton.click();
  await expect(page.locator('.output-line').filter({ hasText: 'SECOND_RUN_OK' })).toBeVisible({ timeout: 15_000 });

  await editor.fill('program Endless; begin while true do begin end; end.');
  await runButton.click();
  await expect(page.getByText(/Worker остановлен/)).toBeVisible({ timeout: 15_000 });

  await editor.fill("program InputDemo;\nvar\n  age: integer;\nbegin\n  ReadLn(age);\n  Writeln(age);\nend.");
  await stdin.fill('23');
  await applyInput.click();
  await expect(page.getByText(/Ввод проверен/)).toBeVisible();
  await runButton.click();
  await expect(page.locator('.output-line').filter({ hasText: '23' })).toBeVisible({ timeout: 15_000 });

  await editor.fill("program InvalidInput;\nvar\n  age: integer;\nbegin\n  ReadLn(age + 1);\nend.");
  await stdin.fill('20');
  await applyInput.click();
  await expect(page.locator('.toast')).toContainText(/элементы одномерных массивов/);

  await editor.fill("program InputDemo;\nvar\n  age: integer;\nbegin\n  ReadLn(age);\n  Writeln(age);\nend.");
  await stdin.fill('not-a-number');
  for (let attempt = 0; attempt < 5; attempt += 1) await applyInput.click();
  await expect(page.locator('.line-numbers .error-line')).toHaveText('5');
  await expect(page.locator('.editor-study-hint')).toBeVisible();
  await expect(page.getByRole('button', { name: /Перечитать урок/ })).toBeVisible();

  await editor.fill('beg');
  await editor.press('ArrowDown');
  await editor.press('Enter');
  await expect(editor).toHaveValue('begin');
  await editor.press('Enter');
  await expect(editor).toHaveValue('begin\n  ');

  const failures = await page.evaluate(async (lessonCodes) => {
    const { Pas2JsWasmProvider } = await import(new URL('/src/lib/compiler.ts', window.location.origin).href);
    const { adaptConsoleInput, hasConsoleInput } = await import(new URL('/src/lib/input-adapter.ts', window.location.origin).href);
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
      } finally { provider.dispose(); }
      return errors;
    };
    const even = lessonCodes.map((_, index) => index).filter((index) => index % 2 === 0);
    const odd = lessonCodes.map((_, index) => index).filter((index) => index % 2 === 1);
    return (await Promise.all([compileGroup(even), compileGroup(odd)])).flat();
  }, allLessons.map((lesson) => lesson.code));
  expect(failures).toEqual([]);

  await page.getByRole('button', { name: 'Практика' }).click();
  await expect(page.locator('.breadcrumbs strong')).toHaveText('Практика');
  const solvedCard = page.locator('.practice-card[data-task-id="task-output"]');
  await expect(solvedCard).toHaveAttribute('data-solved', 'true', { timeout: 15_000 });
  await expect(solvedCard.locator('.task-solved-tag')).toContainText('Решено');
});

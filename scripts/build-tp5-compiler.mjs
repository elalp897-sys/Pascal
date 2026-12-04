import { spawnSync } from 'node:child_process';
import { access, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REVISION = '2b89f352dfa77edf5e536a8e94cb8c0060ceef95';
const VENDOR = path.join(ROOT, '.vendor', 'tpc');
const ARCHIVE = path.join(ROOT, '.vendor', 'tpc-source.tar.gz');
const OUTPUT = path.join(ROOT, 'public', 'tp5');
const STAMP = path.join(OUTPUT, 'SOURCE_REVISION.txt');
const TARGET = 'wasm32-unknown-unknown';
const HOST_FILES = ['compiler.js', 'runtime.js', 'error.js', 'fmt_real.js', 'screen.js', 'vfs.js', 'terminal.js'];

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

function run(command, args, label, cwd = ROOT) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${label}: команда завершилась с кодом ${result.status ?? 'unknown'}.`);
}

async function main() {
  const required = ['tp5c.wasm', 'TP5-WASM-LICENSE.txt', ...HOST_FILES, 'SOURCE_REVISION.txt'];
  const currentStamp = await exists(STAMP) ? (await readFile(STAMP, 'utf8')).trim() : '';
  if (currentStamp === REVISION && (await Promise.all(required.map(name => exists(path.join(OUTPUT, name))))).every(Boolean)) {
    console.log(`TP5-WASM уже собран (${REVISION.slice(0, 8)}).`);
    return;
  }

  const rustup = spawnSync('rustup', ['--version'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
  const cargo = spawnSync('cargo', ['--version'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
  if (rustup.error || rustup.status !== 0 || cargo.error || cargo.status !== 0) {
    throw new Error('Для локальной сборки TP5-WASM нужен Rust toolchain (rustup + cargo). Установи Rust с https://rustup.rs/, открой новый терминал и повтори команду. На опубликованном сайте Rust не требуется.');
  }

  await mkdir(path.dirname(VENDOR), { recursive: true });
  const sourceUrl = `https://codeload.github.com/xpqz/tpc/tar.gz/${REVISION}`;
  console.log(`Загрузка закреплённой версии TP5-WASM: ${REVISION.slice(0, 8)}…`);
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`Не удалось получить исходники TP5-WASM: HTTP ${response.status}.`);
  await writeFile(ARCHIVE, Buffer.from(await response.arrayBuffer()));

  await rm(VENDOR, { recursive: true, force: true });
  await mkdir(VENDOR, { recursive: true });
  run('tar', ['-xzf', ARCHIVE, '--strip-components=1', '-C', VENDOR], 'Распаковка исходников TP5-WASM');
  run('rustup', ['target', 'add', TARGET], 'Установка Rust target wasm32-unknown-unknown');
  run('cargo', ['build', '--release', '--lib', '--target', TARGET, '--manifest-path', path.join(VENDOR, 'Cargo.toml')], 'Сборка TP5-WASM');

  const builtWasm = path.join(VENDOR, 'target', TARGET, 'release', 'tp5c.wasm');
  if (!await exists(builtWasm)) throw new Error('Cargo завершился без ошибки, но файл tp5c.wasm не найден.');
  await rm(OUTPUT, { recursive: true, force: true });
  await mkdir(OUTPUT, { recursive: true });
  await copyFile(builtWasm, path.join(OUTPUT, 'tp5c.wasm'));
  for (const name of HOST_FILES) {
    const source = path.join(VENDOR, 'host', name);
    if (!await exists(source)) throw new Error(`В закреплённой версии отсутствует host-файл ${name}.`);
    await copyFile(source, path.join(OUTPUT, name));
  }
  await copyFile(path.join(VENDOR, 'LICENSE'), path.join(OUTPUT, 'TP5-WASM-LICENSE.txt'));
  await writeFile(STAMP, `${REVISION}\n`, 'utf8');
  console.log(`TP5-WASM готов: ${path.join('public', 'tp5')}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

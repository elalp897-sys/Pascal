import { access, cp, copyFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', '@live-codes', 'pascal-wasm', 'assets');
const target = path.join(root, 'public', 'pascal-compiler');

await access(path.join(source, 'pas2js.wasm'));
await access(path.join(source, 'rtl', 'manifest.json'));

// Keep the compiler and every RTL source on the same origin as the static app.
// This is required for offline mode and avoids a runtime CDN dependency.
await rm(target, { recursive: true, force: true });
await mkdir(path.dirname(target), { recursive: true });
await cp(source, target, { recursive: true });
// Retain the compiler package's own license and notices in the published site.
await copyFile(path.join(root, 'node_modules', '@live-codes', 'pascal-wasm', 'LICENSE'), path.join(target, 'LICENSE'));
await copyFile(path.join(root, 'node_modules', '@live-codes', 'pascal-wasm', 'THIRD-PARTY-NOTICES.md'), path.join(target, 'THIRD-PARTY-NOTICES.md'));

const rtlManifest = JSON.parse(await readFile(path.join(target, 'rtl', 'manifest.json'), 'utf8'));
if (!Array.isArray(rtlManifest.units) || rtlManifest.units.length === 0) {
  throw new Error('The pas2js RTL manifest is missing its unit list.');
}
for (const unit of rtlManifest.units) {
  if (!unit || typeof unit.filename !== 'string') throw new Error('Invalid RTL manifest entry.');
  await access(path.join(target, 'rtl', unit.filename));
}

async function countFiles(directory) {
  let count = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) count += await countFiles(fullPath);
    else if (entry.isFile()) count += 1;
  }
  return count;
}

const wasm = await stat(path.join(target, 'pas2js.wasm'));
const files = await countFiles(target);
console.log(`Copied local pas2js assets: ${files} files, ${(wasm.size / (1024 * 1024)).toFixed(1)} MB WASM, ${rtlManifest.units.length} RTL units.`);

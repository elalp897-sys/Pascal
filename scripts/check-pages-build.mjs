import { access, readFile } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');
const base = (process.env.VITE_BASE_PATH || '/').startsWith('/')
  ? (process.env.VITE_BASE_PATH || '/').replace(/\/?$/, '/')
  : `/${process.env.VITE_BASE_PATH.replace(/\/?$/, '/')}`;

async function exists(relativePath) {
  try { await access(path.join(dist, relativePath)); return true; }
  catch { return false; }
}

const html = await readFile(path.join(dist, 'index.html'), 'utf8');
const fallback = await readFile(path.join(dist, '404.html'), 'utf8');
if (html !== fallback) throw new Error('404.html must be an exact copy of the built application shell.');
if (!html.includes(`${base}assets/`)) throw new Error(`Built HTML does not reference assets beneath ${base}`);
if (!html.includes(`${base}manifest.webmanifest`)) throw new Error('PWA manifest path is missing or does not use the GitHub Pages base.');

const manifest = JSON.parse(await readFile(path.join(dist, '.vite/manifest.json'), 'utf8'));
for (const entry of Object.values(manifest)) {
  if (!entry || typeof entry !== 'object') continue;
  if (typeof entry.file === 'string' && !(await exists(entry.file))) throw new Error(`Missing Vite output: ${entry.file}`);
  for (const file of [...(entry.css || []), ...(entry.assets || [])]) {
    if (typeof file === 'string' && !(await exists(file))) throw new Error(`Missing Vite asset: ${file}`);
  }
}

const sw = await readFile(path.join(dist, 'sw.js'), 'utf8');
if (sw.includes('/*__PRECACHE_ASSETS__*/') || sw.includes('/*__CACHE_VERSION__*/')) {
  throw new Error('Service Worker build placeholders were not replaced.');
}
const precacheMatch = sw.match(/const PRECACHE_ASSETS = (\[[\s\S]*?\]);/);
if (!precacheMatch) throw new Error('Could not read the generated offline precache list.');
const precache = JSON.parse(precacheMatch[1]);
if (precache.length === 0) throw new Error('Offline precache list is empty.');
for (const asset of precache) {
  if (!(await exists(asset))) throw new Error(`Offline asset is missing: ${asset}`);
}
for (const icon of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon.svg', 'pascal-compiler/pas2js.wasm', 'pascal-compiler/rtl/manifest.json', 'tp5/tp5c.wasm', 'tp5/TP5-WASM-LICENSE.txt']) {
  if (!(await exists(icon))) throw new Error(`PWA icon missing: ${icon}`);
}
if (!precache.includes('pascal-compiler/pas2js.wasm')) throw new Error('The WebAssembly compiler is not in the offline precache.');
if (!precache.includes('tp5/tp5c.wasm')) throw new Error('The TP5-WASM compiler is not in the offline precache.');
const rtlManifest = JSON.parse(await readFile(path.join(dist, 'pascal-compiler/rtl/manifest.json'), 'utf8'));
for (const unit of rtlManifest.units || []) {
  const file = `pascal-compiler/rtl/${unit.filename}`;
  if (!precache.includes(file)) throw new Error(`RTL source is not in the offline precache: ${file}`);
  if (!(await exists(file))) throw new Error(`RTL source missing from build: ${file}`);
}

const cacheVersion = sw.match(/const CACHE_VERSION = ['\"](v[0-9a-f]{12})['\"];?/);
if (!cacheVersion) throw new Error('Service Worker cache version was not generated from the Vite manifest.');

console.log(`GitHub Pages artifact OK: base=${base}, ${precache.length} offline assets, cache=${cacheVersion[1]}.`);

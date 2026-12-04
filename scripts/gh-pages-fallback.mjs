import { copyFile, access, readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const dist = new URL('../dist/', import.meta.url);
const source = new URL('../dist/index.html', import.meta.url);
const fallback = new URL('../dist/404.html', import.meta.url);
const manifestPath = new URL('../dist/.vite/manifest.json', import.meta.url);
await access(source);
await copyFile(source, fallback);

// Precache the built JS/CSS/worker/WASM graph so the first successful online
// visit downloads everything needed for offline use, including the compiler.
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const assets = new Set();
for (const item of Object.values(manifest)) {
  if (!item || typeof item !== 'object') continue;
  const entry = item;
  if (typeof entry.file === 'string') assets.add(entry.file);
  for (const file of [...(entry.css || []), ...(entry.assets || []), ...(entry.imports || [])]) {
    if (typeof file === 'string') {
      const imported = manifest[file];
      if (imported?.file) assets.add(imported.file);
      else if (/\.(css|js|wasm|svg|png|woff2?|webmanifest)$/i.test(file)) assets.add(file);
    }
  }
}
// The compiler package stores its RTL as many .pas files. Vite does not see
// these dynamic fetches as imported assets, so add the complete copied tree.
async function addDirectoryFiles(directory, assetRoot, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await addDirectoryFiles(new URL(`${entry.name}/`, directory), assetRoot, relative);
    else if (entry.isFile()) assets.add(`${assetRoot}/${relative}`);
  }
}
const compilerDirectory = new URL('../dist/pascal-compiler/', import.meta.url);
await access(new URL('pas2js.wasm', compilerDirectory));
await addDirectoryFiles(compilerDirectory, 'pascal-compiler');

const tp5Directory = new URL('../dist/tp5/', import.meta.url);
await access(new URL('tp5c.wasm', tp5Directory));
await addDirectoryFiles(tp5Directory, 'tp5');
const precache = [...assets].filter((file) => !file.endsWith('.map')).sort();
const swPath = new URL('../dist/sw.js', import.meta.url);
let sw = await readFile(swPath, 'utf8');
const cacheHash = createHash('sha256').update(JSON.stringify(manifest));
for (const file of precache) cacheHash.update(file).update(await readFile(new URL(file, dist)));
const cacheVersion = `v${cacheHash.digest('hex').slice(0, 12)}`;
sw = sw.replace('/*__PRECACHE_ASSETS__*/ []', JSON.stringify(precache));
sw = sw.replace("const CACHE_VERSION = 'v1'; // replaced with a manifest hash during production build", `const CACHE_VERSION = ${JSON.stringify(cacheVersion)};`);
await writeFile(swPath, sw);
console.log(`GitHub Pages fallback created. ${precache.length} assets added to offline precache (${cacheVersion}).`);

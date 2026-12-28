// A page that was opened before an update still asks for the scripts of its own version, so they stay on the site for
// a few days after they have been replaced.
// Usage: node deploy/pages/keepOldFiles.mjs dist https://site/

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const OLD_FILE = 'oldFiles.json';
const KEPT_FOR = 3 * 24 * 60 * 60 * 1000;
const MAX_SIZE = 250 * 1024 * 1024;
const PARALLEL = 16;
// Only the names that change together with the content
const HASHED = /-[\w-]{8}\.(?:js|css|wasm)$/;

const [, , root, site] = process.argv;
const now = Date.now();

const current = await loadJson('files.json');
const old = await loadJson(OLD_FILE);
// When each file was replaced, with the size of it
const candidates = { ...old };
Object.entries(current?.files || {}).forEach(([name, [, size]]) => {
  if (HASHED.test(name)) candidates[name] ||= [now, size];
});

const kept = {};
let total = 0;
const names = Object.keys(candidates)
  .filter((name) => HASHED.test(name) && !name.includes('..') && !existsSync(join(root, name)))
  .filter((name) => now - candidates[name][0] < KEPT_FOR)
  .sort((a, b) => candidates[b][0] - candidates[a][0])
  .filter((name) => (total += candidates[name][1]) <= MAX_SIZE);

for (let i = 0; i < names.length; i += PARALLEL) {
  await Promise.all(names.slice(i, i + PARALLEL).map(async (name) => {
    const response = await fetch(new URL(name, site)).catch(() => undefined);
    if (!response?.ok) return;
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
    kept[name] = candidates[name];
  }));
}
writeFileSync(join(root, OLD_FILE), JSON.stringify(kept));
// eslint-disable-next-line no-console
console.log(`${Object.keys(kept).length} of ${names.length} old files kept`);

async function loadJson(name) {
  const response = await fetch(new URL(`${name}?${now}`, site)).catch(() => undefined);
  return response?.ok ? response.json() : undefined;
}

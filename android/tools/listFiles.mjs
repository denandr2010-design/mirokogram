// Writes down the files of a build, so that the Android application can load only what has changed in them.
// Usage: node android/tools/listFiles.mjs dist

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const LIST_FILE = 'files.json';
// Pictures of emoji never change and are far too many, the rest is of no use inside the application
const SKIPPED = /^(img-apple-|get\/|files\.json$|android\.json$|CNAME$)|\.(map|apk)$/;

const root = process.argv[2];
const files = {};
readdirSync(root, { recursive: true, withFileTypes: true }).forEach((item) => {
  if (!item.isFile()) return;
  const path = join(item.parentPath, item.name);
  const name = relative(root, path).split('\\').join('/');
  if (SKIPPED.test(name)) return;
  files[name] = [createHash('sha256').update(readFileSync(path)).digest('hex'), statSync(path).size];
});

const build = readFileSync(join(root, 'build.txt'), 'utf8').trim();
writeFileSync(join(root, LIST_FILE), JSON.stringify({ build, time: Date.now(), files }));
// eslint-disable-next-line no-console
console.log(`${Object.keys(files).length} files, ${Object.values(files).reduce((sum, [, size]) => sum + size, 0)} bytes`);

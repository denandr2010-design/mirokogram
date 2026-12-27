// Puts the web part into the application: from a build folder or from the published site.
// Usage: node android/tools/fetchWeb.mjs <folder or address>

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EMOJI = 'img-apple-64';
const THREADS = 12;

const source = process.argv[2];
const isSite = /^https?:/.test(source);
const tools = dirname(fileURLToPath(import.meta.url));
const target = join(tools, '../app/src/main/assets/web');

async function read(name) {
  if (!isSite) return readFileSync(join(source, name));
  const response = await fetch(`${source.replace(/\/$/, '')}/${name}?${Date.now()}`);
  if (!response.ok) throw new Error(`${response.status} ${name}`);
  return Buffer.from(await response.arrayBuffer());
}

function write(name, content) {
  const path = join(target, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const list = await read('files.json');
const { build, files } = JSON.parse(list);
const queue = Object.entries(files);
await Promise.all(Array.from({ length: THREADS }, async () => {
  while (queue.length) {
    const [name, [hash]] = queue.pop();
    const content = await read(name);
    if (createHash('sha256').update(content).digest('hex') !== hash) throw new Error(`Another content of ${name}`);
    write(name, content);
  }
}));
write('files.json', list);

const emoji = isSite ? join(tools, '../../node_modules/emoji-data-ios', EMOJI) : join(source, EMOJI);
if (!existsSync(emoji)) throw new Error('No pictures of emoji: run `npm install` first');
cpSync(emoji, join(target, EMOJI), { recursive: true });
// eslint-disable-next-line no-console
console.log(`Build ${build}, emoji: ${readdirSync(join(target, EMOJI)).length}`);

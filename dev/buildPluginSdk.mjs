// Packs the Python plugin SDK into one file: twenty small requests on every start are slow on mobile networks.
// Runs before every build, and by hand after editing `public/pysdk`: node dev/buildPluginSdk.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'public/pysdk';

const files = fs.readdirSync(ROOT, { recursive: true }).filter((file) => file.endsWith('.py')).sort();
const bundle = Object.fromEntries(files.map((file) => (
  [file.split(path.sep).join('/'), fs.readFileSync(path.join(ROOT, file), 'utf8')]
)));
fs.writeFileSync(path.join(ROOT, 'bundle.json'), JSON.stringify(bundle));

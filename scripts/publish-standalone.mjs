import { copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'dist/index.html');
const out = resolve(root, 'share/3-e-ponderosa-drive.html');

if (!existsSync(src)) throw new Error('dist/index.html not found - run vite build first');
mkdirSync(dirname(out), { recursive: true });
copyFileSync(src, out);
console.log(`Shareable build: share/3-e-ponderosa-drive.html (${(statSync(out).size / 1024).toFixed(0)} KB)`);

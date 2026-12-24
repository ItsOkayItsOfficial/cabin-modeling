import { copyFileSync, cpSync, mkdirSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const src = resolve(root, 'dist/index.html');
const textures = resolve(root, 'public/textures');
const share = resolve(root, 'share');
const kb = (f) => `${(statSync(f).size / 1024).toFixed(0)} KB`;

if (!existsSync(src)) throw new Error('dist/index.html not found - run vite build first');
mkdirSync(share, { recursive: true });
copyFileSync(src, resolve(share, '3-e-ponderosa-drive.html'));
console.log(`Shareable build: share/3-e-ponderosa-drive.html (${kb(src)})`);

// The web version reads these after opening; without them it stays on the light look.
rmSync(resolve(share, 'textures'), { recursive: true, force: true });
cpSync(textures, resolve(share, 'textures'), { recursive: true });
const files = readdirSync(textures).filter((f) => f.endsWith('.webp'));
console.log(`Photo textures: share/textures/ (${files.length} files, ${(files.reduce((n, f) => n + statSync(resolve(textures, f)).size, 0) / 1024).toFixed(0)} KB)`);

// One larger file with the photos inside, for opening from disk. Not committed, as it only repeats the two above.
const data = JSON.stringify(Object.fromEntries(files.map((f) => [f, readFileSync(resolve(textures, f)).toString('base64')])));
const page = readFileSync(src, 'utf8');
const at = page.lastIndexOf('</body>');
const detailed = resolve(root, 'dist/3-e-ponderosa-drive-detailed.html');
writeFileSync(detailed, `${page.slice(0, at)}<script type="application/json" id="photo-textures">${data}</script>\n${page.slice(at)}`);
console.log(`Detailed single file: dist/3-e-ponderosa-drive-detailed.html (${kb(detailed)})`);

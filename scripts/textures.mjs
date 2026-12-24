// Downloads the CC0 source maps listed in src/viewer/photo-textures.json, prepares them for the web and records their
// average colour. Only needed when a texture changes; the results are committed. Needs ImageMagick 7 and unzip.
//   node scripts/textures.mjs [pixels] [output folder]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const manifestFile = join(root, 'src/viewer/photo-textures.json');
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
const px = Number(process.argv[2] ?? 1024);
const out = resolve(process.argv[3] ?? join(root, 'public/textures'));
const res = px > 1024 ? '2k' : '1k';
const tmp = process.env.TEXTURE_CACHE ?? mkdtempSync(join(tmpdir(), 'textures-'));
mkdirSync(out, { recursive: true });
mkdirSync(tmp, { recursive: true });

const magick = (...a) => execFileSync('magick', a.map(String)).toString();
async function download(url, file) {
  if (existsSync(file)) return file;
  const r = await fetch(url, { headers: { 'User-Agent': 'cabin-modeling texture build' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return file;
}

async function sources({ id, from }) {
  const at = (n) => join(tmp, `${id}-${res}-${n}`);
  if (from === 'polyhaven') {
    const files = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: { 'User-Agent': 'cabin-modeling texture build' } })).json();
    const get = (k, n) => download(files[k][res].jpg.url, at(`${n}.jpg`));
    return { color: await get('Diffuse', 'color'), normal: await get('nor_gl', 'normal'), ao: await get('AO', 'ao') };
  }
  const zip = await download(`https://ambientcg.com/get?file=${id}_${res.toUpperCase()}-JPG.zip`, at('maps.zip'));
  execFileSync('unzip', ['-oq', zip, '-d', at('maps')]);
  const find = (n) => readdirSync(at('maps')).filter((f) => f.endsWith(`_${n}.jpg`)).map((f) => join(at('maps'), f))[0];
  return { color: find('Color'), normal: find('NormalGL'), ao: find('AmbientOcclusion') };
}

let total = 0;
for (const [name, t] of Object.entries(manifest.textures)) {
  const src = await sources(t);
  const color = join(out, `${name}.webp`);
  const normal = join(out, `${name}-normal.webp`);
  const size = ['-resize', `${px}x${px}!`];
  const args = [src.color];
  // Crevice shading goes into the colour, which saves a third map in graphics memory.
  if (src.ao && t.ao) args.push('(', src.ao, '-colorspace', 'sRGB', '-fill', 'white', '-colorize', `${100 - t.ao}%`, ')', '-compose', 'multiply', '-composite');
  // Large blotches would show as a repeating pattern over a big area, so the broad light and dark is divided out.
  if (t.flatten) args.push('(', '+clone', '-virtual-pixel', 'tile', '-resize', '64x64', '-blur', '0x7', '-resize', `${px}x${px}!`, ')', '-compose', 'DivideSrc', '-composite', '-evaluate', 'multiply', '0.6');
  if (t.contrast) args.push('-brightness-contrast', `0x${t.contrast}`);
  // The gaps between boards are deepened, or they vanish a few steps back.
  if (t.grooves) {
    const [w] = magick(src.color, '-format', '%w %h', 'info:').split(' ').map(Number);
    const at = Array.from({ length: t.grooves + 1 }, (_, i) => (i * w) / t.grooves);
    args.push('-fill', 'rgba(0,0,0,0.6)', '-draw', at.map((x) => `rectangle ${Math.round(x - w / 200)},0 ${Math.round(x + w / 200)},${w}`).join(' '));
  }
  magick(...args, ...size, '-strip', '-quality', 80, '-define', 'webp:method=6', '-define', 'webp:use-sharp-yuv=1', color);
  magick(src.normal, ...size, '-strip', '-quality', 84, '-define', 'webp:method=6', '-define', 'webp:use-sharp-yuv=1', normal);
  t.mean = magick(color, '-colorspace', 'RGB', '-scale', '1x1!', '-format', '%[fx:mean.r] %[fx:mean.g] %[fx:mean.b]', 'info:').split(' ').map((v) => +(+v).toFixed(4));
  t.mean = t.mean.slice(0, 3);
  const kb = [color, normal].map((f) => statSync(f).size / 1024);
  total += kb[0] + kb[1];
  console.log(name.padEnd(10), kb.map((k) => `${k.toFixed(0)} KB`).join(' + '), t.mean.join(' '));
}
console.log(`${(total / 1024).toFixed(2)} MB at ${px} px in ${out}`);
if (out.startsWith(root)) writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

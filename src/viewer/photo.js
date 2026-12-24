import * as THREE from 'three';
import manifest from './photo-textures.json';

const SETS = manifest.textures;
const setFor = (surface) => Object.keys(SETS).find((k) => SETS[k].surfaces.some((s) => (s.endsWith('*') ? new RegExp(`^${s.slice(0, -1)}[A-Z]`).test(surface) : s === surface)));

/** Average linear colour of one of the drawn textures. */
const means = new WeakMap();
function meanOf(texture) {
  if (!means.has(texture)) {
    const c = texture.image;
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < data.length; i += 4 * 7, n++) for (let k = 0; k < 3; k++) sum[k] += (data[i + k] / 255) ** 2.2;
    means.set(texture, sum.map((s) => s / n));
  }
  return means.get(texture);
}

/** What a material looked like before a photo was put on it. Kept out of `userData`, which three.js copies as JSON. */
const drawn = new WeakMap();

/** Where the image files come from: inside this file in the detailed single-file build, otherwise next to the page. */
const embedded = () => document.getElementById('photo-textures');
async function blobOf(file, signal) {
  const box = embedded();
  if (box) {
    blobOf.files ??= JSON.parse(box.textContent);
    return new Blob([Uint8Array.from(atob(blobOf.files[file]), (c) => c.charCodeAt(0))], { type: 'image/webp' });
  }
  const r = await fetch(new URL(`textures/${file}`, document.baseURI), { signal });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r.blob();
}

/**
 * Photo textures for the large surfaces. They are loaded after the app has opened, and replace the drawn textures on
 * the existing materials, keeping each surface's real-world scale and average colour.
 */
export class PhotoTextures {
  constructor() {
    this.sets = null;
    this.loading = null;
  }

  /** Browsers do not let a page opened from disk read the files next to it. */
  static get available() {
    return !!embedded() || /^https?:$/.test(location.protocol);
  }

  /** All or nothing, so a broken connection never leaves a mix of the two looks. */
  load() {
    this.loading ??= this.fetchAll().then((s) => { this.sets = s; }).finally(() => { this.loading = null; });
    return this.sets ? Promise.resolve() : this.loading;
  }

  async fetchAll() {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 60000);
    try {
      const image = async (file, color) => {
        const bitmap = await createImageBitmap(await blobOf(file, stop.signal), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const t = new THREE.Texture(bitmap);
        t.flipY = false;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (color) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      return Object.fromEntries(await Promise.all(Object.entries(SETS).map(async ([name, s]) => {
        const [map, normalMap] = await Promise.all([image(`${name}.webp`, true), image(`${name}-normal.webp`)]);
        return [name, { ...s, map, normalMap, scaled: new Map() }];
      })));
    } catch (err) {
      stop.abort();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The maps for a material, repeating at their real size, or null when it keeps its drawn texture. */
  mapsFor({ surface, kind, tile }) {
    const set = this.sets?.[setFor(surface)];
    if (!set || !tile || (kind && !set.finishes?.includes(kind))) return null;
    const id = tile.join();
    if (!set.scaled.has(id)) {
      const scaled = (t) => {
        const c = t.clone();
        c.repeat.set(tile[0] / set.feet[0], tile[1] / set.feet[1]);
        return c;
      };
      set.scaled.set(id, { map: scaled(set.map), normalMap: scaled(set.normalMap), bump: set.bump, mean: set.mean });
    }
    return set.scaled.get(id);
  }

  /** Shows the photo or the drawn texture on one material. Neither needs a new shader, so switching is immediate. */
  apply(m, on) {
    const u = m.userData;
    if (!drawn.has(m)) drawn.set(m, { map: m.map, normalMap: m.normalMap, normalScale: m.normalScale.clone() });
    const light = drawn.get(m);
    const photo = on ? this.mapsFor(u) : null;
    if (!!photo === !!u.gain) return;
    if (u.gain) m.color.multiply(new THREE.Color(...u.gain.map((g) => 1 / g)));
    // The photo is tinted so that the surface keeps the average colour it was measured to have.
    u.gain = photo && meanOf(light.map).map((v, i) => v / photo.mean[i]);
    if (u.gain) m.color.multiply(new THREE.Color(...u.gain));
    m.map = (photo ?? light).map;
    m.normalMap = (photo ?? light).normalMap;
    if (photo) m.normalScale.setScalar(photo.bump);
    else m.normalScale.copy(light.normalScale);
  }
}

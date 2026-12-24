import * as THREE from 'three';
import { fbm, mulberry32, noise2 } from './units.js';

// Procedural textures. No photographs are used or embedded.

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
export const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

function tex(canvas, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/**
 * Per-pixel surface: fn(u, v) returns [r, g, b, height]. Builds a colour map and a matching normal map.
 * `relief` is the height difference in texels, so it stays independent of tile size.
 */
export function surface(w, h, relief, fn) {
  const [c, g] = canvas(w, h);
  const img = g.createImageData(w, h);
  const H = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const p = fn(x / w, 1 - (y + 0.5) / h);
      img.data[i * 4] = clamp(p[0]);
      img.data[i * 4 + 1] = clamp(p[1]);
      img.data[i * 4 + 2] = clamp(p[2]);
      img.data[i * 4 + 3] = 255;
      H[i] = p[3] ?? 0;
    }
  }
  g.putImageData(img, 0, 0);
  const [cn, gn] = canvas(w, h);
  const nim = gn.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    const yu = ((y + h - 1) % h) * w;
    const yd = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++, i++) {
      const dx = (H[y * w + ((x + w - 1) % w)] - H[y * w + ((x + 1) % w)]) * relief;
      const dy = (H[yd + x] - H[yu + x]) * relief;
      const l = Math.hypot(dx, dy, 1);
      nim.data[i * 4] = (dx / l) * 127 + 128;
      nim.data[i * 4 + 1] = (dy / l) * 127 + 128;
      nim.data[i * 4 + 2] = (1 / l) * 127 + 128;
      nim.data[i * 4 + 3] = 255;
    }
  }
  gn.putImageData(nim, 0, 0);
  return { map: tex(c, true), normalMap: tex(cn, false) };
}

const shade = (c, k, h) => [c[0] * k, c[1] * k, c[2] * k, h];

/** Vertical channel-groove plywood siding, grooves 12 in apart. Tile 4 x 8 ft. */
export function siding(hex) {
  const c = rgb(hex);
  return surface(512, 512, 5, (u, v) => {
    const f = (u * 4) % 1;
    const d = Math.min(f, 1 - f);
    const groove = d < 0.026 ? 1 : d < 0.036 ? 0.5 : 0;
    const grain = fbm(u * 64, v * 4, 3, 64);
    const wear = fbm(u * 4, v * 4, 3, 4);
    return shade(c, (0.84 + grain * 0.2 + wear * 0.16) * (1 - groove * 0.55), -groove + grain * 0.16);
  });
}

/** Running-bond masonry. `bw`/`bh` are bricks per tile across and up. */
export function masonry(hexes, mortar, bw, bh, relief = 3, vary = 0.25) {
  const cols = hexes.map(rgb);
  const m = rgb(mortar);
  const r = mulberry32(9);
  const pick = Array.from({ length: (bw + 1) * bh }, () => [Math.floor(r() * cols.length), 1 - vary / 2 + r() * vary, r()]);
  return surface(512, 512, relief, (u, v) => {
    const row = Math.floor(v * bh) % bh;
    const x = u * bw + (row % 2) * 0.5;
    const col = Math.floor(x) % bw;
    const fx = x % 1;
    const fy = (v * bh) % 1;
    const n = fbm(u * 32, v * 32, 3, 32);
    const jx = 0.45 / (512 / bw) * 9;
    const jy = 0.45 / (512 / bh) * 9;
    const e = Math.min(Math.min(fx, 1 - fx) / jx, Math.min(fy, 1 - fy) / jy) + (n - 0.5) * 0.7;
    if (e < 0.75) return shade(m, 0.78 + n * 0.3, -0.7 + n * 0.2);
    const p = pick[row * bw + col];
    return shade(cols[p[0]], p[1] * (0.8 + n * 0.38), n * 0.4 + p[2] * 0.25);
  });
}

/** Wood planks running along u. Tile holds `rows` boards. */
export function planks(hexes, rows, { gap = 0.018, relief = 2.5, contrast = 0.35, seed = 5, ends = 2 } = {}) {
  const cols = hexes.map(rgb);
  const r = mulberry32(seed);
  const rowsD = Array.from({ length: rows }, () => ({ off: r(), b: Array.from({ length: ends }, () => [Math.floor(r() * cols.length), 0.86 + r() * 0.26, r() * 40]) }));
  return surface(768, 384, relief, (u, v) => {
    const row = Math.floor(v * rows) % rows;
    const fy = (v * rows) % 1;
    const x = ((u + rowsD[row].off) % 1) * ends;
    const b = rowsD[row].b[Math.floor(x) % ends];
    const fx = x % 1;
    const edge = Math.min(fy, 1 - fy) < gap || Math.min(fx, 1 - fx) < gap * 0.12 * ends ? 1 : 0;
    const g1 = fbm(u * 8 + b[2], v * rows * 5 + b[2], 4, 512);
    const g2 = noise2(u * 24 + b[2], v * rows * 22 + b[2], 512, 512);
    const k = b[1] * (1 - contrast / 2 + g1 * contrast + (g2 - 0.5) * contrast * 0.45);
    return shade(cols[b[0]], edge ? k * 0.45 : k, edge ? -1 : g2 * 0.12);
  });
}

/** Figured veneer with vertical grain. */
export function veneer(hex, figure = 0.3) {
  const c = rgb(hex);
  return surface(256, 384, 0.6, (u, v) => {
    const w = fbm(u * 4, v * 2, 3, 4);
    const g = noise2(u * 64 + w * 6, v * 4, 64, 4);
    const f = fbm(u * 8, v * 16 + w * 3, 3, 16);
    return shade(c, 0.86 + g * 0.14 + (f - 0.5) * figure, g * 0.2);
  });
}

export function plaster(hex, k = 0.05, relief = 1.2) {
  const c = rgb(hex);
  return surface(256, 256, relief, (u, v) => {
    const n = fbm(u * 16, v * 16, 4, 16);
    return shade(c, 1 - k / 2 + n * k, n);
  });
}

export function ground(hex, { k = 0.2, f = 8, relief = 2, spots } = {}) {
  const c = rgb(hex);
  const s = spots ? rgb(spots[0]) : null;
  return surface(384, 384, relief, (u, v) => {
    const n = fbm(u * f, v * f, 4, f);
    const n2 = noise2(u * f * 12, v * f * 12, f * 12, f * 12);
    const a = shade(c, 1 - k / 2 + n * k + (n2 - 0.5) * k * 0.5, n + n2 * 0.25);
    if (s && n > spots[1]) {
      const t = Math.min(1, (n - spots[1]) * 14);
      for (let i = 0; i < 3; i++) a[i] += (s[i] - a[i]) * t;
      a[3] += t * 0.4;
    }
    return a;
  });
}

/** Weathered blacktop: aggregate, alligator cracks and leftover packed snow. */
export function asphalt(hex) {
  const c = rgb(hex);
  const r = mulberry32(3);
  const N = 7;
  const cell = Array.from({ length: N * N }, () => [r(), r()]);
  return surface(512, 512, 2, (u, v) => {
    const wob = fbm(u * 8, v * 8, 3, 8) * 0.5;
    const x = u * N + wob;
    const y = v * N + wob;
    let d1 = 9;
    let d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(x) + i;
      const cy = Math.floor(y) + j;
      const p = cell[(((cy % N) + N) % N) * N + (((cx % N) + N) % N)];
      const d = Math.hypot(cx + p[0] - x, cy + p[1] - y);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const crack = d2 - d1 < 0.04 ? 1 : 0;
    const n = noise2(u * 256, v * 256, 256, 256);
    const m = fbm(u * 4, v * 4, 4, 4);
    const k = (0.72 + n * 0.3 + m * 0.36) * (crack ? 0.45 : 1);
    return shade(c, k, crack ? -1 : n * 0.5);
  });
}

/** Furrowed ponderosa bark: long vertical plates split by dark fissures. */
export function bark(hexA, hexB) {
  const a = rgb(hexA);
  const b = rgb(hexB);
  return surface(256, 512, 4, (u, v) => {
    const w = fbm(u * 6, v * 5, 3, 1) + fbm(u * 8, v * 8, 3, 8);
    const f1 = Math.abs(noise2(u * 14 + w * 1.6, v * 5 + w, 14, 5) - 0.5) * 2;
    const f2 = Math.abs(noise2(u * 9 + w, v * 13 + w * 1.4, 9, 13) - 0.5) * 2;
    const n = fbm(u * 32, v * 32, 3, 32);
    const depth = Math.min(1, Math.min(f1 * 2.6, f2 * 4 + 0.25));
    const t = noise2(u * 8, v * 12, 8, 12) * 0.7 + n * 0.3;
    const k = 0.4 + depth * 0.5 + n * 0.3;
    return [(a[0] + (b[0] - a[0]) * t) * k, (a[1] + (b[1] - a[1]) * t) * k, (a[2] + (b[2] - a[2]) * t) * k, depth + n * 0.3];
  });
}

export function shingles(hex) {
  const c = rgb(hex);
  const r = mulberry32(4);
  const k = Array.from({ length: 96 }, () => 0.75 + r() * 0.45);
  return surface(512, 512, 3, (u, v) => {
    const row = Math.floor(v * 8);
    const x = u * 12 + (row % 2) * 0.5;
    const f = (v * 8) % 1;
    const n = noise2(u * 128, v * 128, 128, 128);
    return shade(c, k[(row * 12 + (Math.floor(x) % 12)) % 96] * (0.8 + n * 0.35) * (f < 0.06 || x % 1 < 0.03 ? 0.55 : 1), -f + n * 0.2);
  });
}

/** Standing-seam metal: three pans to the tile. */
export function seam(hex) {
  const c = rgb(hex);
  return surface(384, 256, 4, (u, v) => {
    const f = (u * 3) % 1;
    const d = Math.min(f, 1 - f);
    const rib = d < 0.035 ? 1 : 0;
    const n = fbm(u * 6, v * 6, 3, 6);
    return shade(c, (0.92 + n * 0.14) * (rib ? 1.12 : d < 0.06 ? 0.7 : 1), rib * 1.2);
  });
}

export function fabric(hex, { stripes, weave = 40 } = {}) {
  const c = rgb(hex);
  const s = stripes ? rgb(stripes) : null;
  return surface(256, 256, 1.2, (u, v) => {
    const w = (Math.sin(u * weave * Math.PI * 2) * Math.sin(v * weave * Math.PI * 2) + 1) / 2;
    const n = fbm(u * 8, v * 8, 3, 8);
    const base = s && Math.floor(u * 8) % 2 ? s : c;
    return shade(base, 0.88 + w * 0.12 + (n - 0.5) * 0.12, w);
  });
}

export function leather(hex) {
  const c = rgb(hex);
  return surface(256, 256, 1.5, (u, v) => {
    const n = fbm(u * 6, v * 6, 4, 6);
    const g = noise2(u * 48, v * 48, 48, 48);
    return shade(c, 0.72 + n * 0.5 + (g - 0.5) * 0.08, g * 0.5 + n);
  });
}

export function hammered(hex) {
  const c = rgb(hex);
  return surface(256, 256, 4, (u, v) => {
    const x = u * 14 + (Math.floor(v * 14) % 2) * 0.5;
    const d = Math.hypot((x % 1) - 0.5, ((v * 14) % 1) - 0.5);
    return shade(c, 0.75 + d * 0.6, -Math.cos(Math.min(1, d * 2) * Math.PI) * 0.6);
  });
}

// ---------- drawn (2-D canvas) textures ----------
function drawn(w, h, fn, repeat = false) {
  const [c, g] = canvas(w, h);
  fn(g, w, h);
  return tex(c, true, repeat);
}

function speckle(g, w, h, a = 0.09, seed = 2) {
  const r = mulberry32(seed);
  for (let i = 0; i < (w * h) / 26; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * a})` : `rgba(0,0,0,${r() * a})`;
    g.fillRect(r() * w, r() * h, 2, 1.5);
  }
}

const RUGS = {
  bokhara: ['#5c1220', '#1d1a2c', '#a8654c', '#d8c3a2', 'gul'],
  heriz: ['#6e3b37', '#2f3646', '#8f6f5a', '#a08a70', 'medallion'],
  runnerRed: ['#4a1522', '#1b1830', '#9b6a3a', '#b5a183', 'medallion'],
  runnerBlue: ['#33506a', '#6b1f28', '#b98a5a', '#d8c9ab', 'gul'],
  kilim: ['#79857c', '#5a3038', '#41566a', '#a9a58c', 'kilim'],
  faded: ['#93857a', '#6f6a6c', '#a99a8c', '#beb2a2', 'medallion'],
  jute: ['#a58e6c', '#2d2a28', '#8a7454', '#b8a482', 'dash'],
  trellis: ['#8d2131', '#8d2131', '#c39a8a', '#c9aa9a', 'trellis'],
  grey: ['#8f9094', '#74757a', '#a6a7ab', '#b9babd', 'dash']
};

/** Rug patterns: long side along u. */
export function rug(style) {
  const [f, b, m, l, kind] = RUGS[style] ?? RUGS.bokhara;
  return drawn(1024, 640, (g, w, h) => {
    g.fillStyle = kind === 'dash' || kind === 'trellis' ? f : b;
    g.fillRect(0, 0, w, h);
    const star = (x, y, r, col, n = 8) => {
      g.fillStyle = col;
      g.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2;
        const q = i % 2 ? r * 0.55 : r;
        g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      g.fill();
    };
    const dia = (x, y, rx, ry, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x - rx, y);
      g.lineTo(x, y - ry);
      g.lineTo(x + rx, y);
      g.lineTo(x, y + ry);
      g.fill();
    };
    if (kind === 'dash') {
      for (let y = 14; y < h; y += 26) for (let x = (y % 52) / 2; x < w; x += 44) {
        g.fillStyle = style === 'grey' ? m : b;
        g.fillRect(x, y, 24, 7);
      }
    } else if (kind === 'trellis') {
      g.strokeStyle = l;
      g.lineWidth = 5;
      for (let y = -40; y < h + 40; y += 40) for (let x = -40; x < w + 40; x += 62) {
        g.beginPath();
        g.ellipse(x + (y % 80 ? 31 : 0), y, 25, 17, 0, 0, 7);
        g.stroke();
        dia(x + (y % 80 ? 31 : 0), y, 9, 6, m);
      }
    } else {
      const B = 96;
      const border = (o, t, col, dot) => {
        g.fillStyle = col;
        g.fillRect(o, o, w - 2 * o, h - 2 * o);
        if (!dot) return;
        const s = t * 1.15;
        for (let x = o + t / 2; x < w - o; x += s) for (const y of [o + t / 2, h - o - t / 2]) star(x, y, t * 0.38, dot, 4);
        for (let y = o + t / 2; y < h - o; y += s) for (const x of [o + t / 2, w - o - t / 2]) star(x, y, t * 0.38, dot, 4);
      };
      border(6, 14, l, b);
      border(20, 44, kind === 'kilim' ? l : b, kind === 'kilim' ? m : m);
      border(66, 14, m, l);
      border(82, 14, l, f);
      g.fillStyle = f;
      g.fillRect(B, B, w - 2 * B, h - 2 * B);
      if (kind === 'gul') {
        for (let y = B + 34, j = 0; y < h - B; y += 48, j++) for (let x = B + 34 + (j % 2) * 36; x < w - B - 10; x += 72) {
          star(x, y, 23, b, 8);
          star(x, y, 15, m, 6);
          star(x, y, 7, l, 4);
        }
      } else if (kind === 'medallion') {
        for (const [k, col] of [[1, b], [0.94, l], [0.91, m], [0.66, b], [0.62, f], [0.36, l], [0.33, b]]) dia(w / 2, h / 2, w * 0.37 * k, h * 0.34 * k, col);
        star(w / 2, h / 2, 40, m, 8);
        star(w / 2, h / 2, 20, l, 6);
        const r = mulberry32(8);
        g.globalAlpha = 0.5;
        for (let y = B + 12; y < h - B - 6; y += 15) for (let x = B + 12; x < w - B - 6; x += 17) {
          if (r() < 0.25) continue;
          star(x + r() * 4, y + r() * 4, 3 + r() * 5, [b, m, l, m][Math.floor(r() * 4)], 4);
        }
        g.globalAlpha = 1;
      } else {
        for (let i = 0; i < 3; i++) {
          const x = w * (0.26 + i * 0.24);
          dia(x, h / 2, 118, 150, i % 2 ? b : m);
          dia(x, h / 2, 86, 112, l);
          dia(x, h / 2, 62, 82, i % 2 ? m : b);
          star(x, h / 2, 34, l, 4);
        }
        for (let x = B + 30; x < w - B; x += 58) for (const y of [B + 24, h - B - 24]) star(x, y, 18, b, 4);
      }
    }
    // Age the pile: uneven fading and a soft neutral wash.
    const wash = mulberry32(5);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = wash() > 0.5 ? 'rgba(190,175,155,.06)' : 'rgba(30,22,24,.07)';
      g.beginPath();
      g.ellipse(wash() * w, wash() * h, 40 + wash() * 130, 25 + wash() * 60, 0, 0, 7);
      g.fill();
    }
    speckle(g, w, h, 0.2);
    g.globalAlpha = 0.1;
    g.fillStyle = '#000';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.4);
  });
}

function hills(g, w, h, y, amp, col, seed) {
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) g.lineTo(x, y - fbm(x / 130 + seed, seed, 4) * amp);
  g.lineTo(w, h);
  g.fill();
}

const pine = (g, x, y, s, col) => {
  g.fillStyle = col;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(x, y - s * (1 - i * 0.2));
    g.lineTo(x - s * (0.12 + i * 0.06), y - s * (0.6 - i * 0.18));
    g.lineTo(x + s * (0.12 + i * 0.06), y - s * (0.6 - i * 0.18));
    g.fill();
  }
};

/** Generic painted scenes that stand in for the framed art; not reproductions. */
export function art(kind) {
  return drawn(384, 288, (g, w, h) => {
    const r = mulberry32(kind.length * 31 + kind.charCodeAt(0));
    const sky = (a, b) => {
      const q = g.createLinearGradient(0, 0, 0, h);
      q.addColorStop(0, a);
      q.addColorStop(1, b);
      g.fillStyle = q;
      g.fillRect(0, 0, w, h);
    };
    const dabs = (n, cols, y0, y1, s = 8) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.globalAlpha = 0.55;
        g.beginPath();
        g.ellipse(r() * w, y0 + r() * (y1 - y0), s * (0.6 + r()), s * 0.45 * (0.5 + r()), r() * 0.6, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    };
    const mat = (c = '#ece9df', m = 44) => {
      g.strokeStyle = c;
      g.lineWidth = m * 2;
      g.strokeRect(0, 0, w, h);
    };
    switch (kind) {
      case 'lake':
        sky('#1f3a35', '#35564a');
        for (let i = 0; i < 26; i++) pine(g, r() * w, 130 + r() * 26, 70 + r() * 70, ['#16302a', '#1d3b30', '#28483a'][i % 3]);
        g.fillStyle = '#2f5553';
        g.fillRect(0, 150, w, h);
        dabs(260, ['#3c6a66', '#274a49', '#5d8a80'], 150, h, 14);
        break;
      case 'meadow': sky('#7ea4c4', '#dfe6dc'); hills(g, w, h, 120, 60, '#5d7f9a', 1); hills(g, w, h, 170, 40, '#6f9b3e', 5); dabs(220, ['#a8c23c', '#5e8f33', '#d3cf4d'], 160, h); break;
      case 'winter': sky('#b7cfe0', '#e9eef0'); hills(g, w, h, 140, 40, '#93b1c4', 2); hills(g, w, h, 190, 30, '#eef2f3', 7); for (let i = 0; i < 7; i++) pine(g, 60 + r() * 270, 200, 50, '#54707c'); mat(); break;
      case 'autumn': sky('#d4a24a', '#e5c37a'); hills(g, w, h, 130, 50, '#6f7d3a', 3); dabs(300, ['#c9702a', '#d99a33', '#7d8a3a', '#4e6a35'], 120, h); mat(); break;
      case 'farm': sky('#8ea2a5', '#b8a77c'); hills(g, w, h, 170, 70, '#5a5233', 4); dabs(160, ['#7a6a3a', '#463f28', '#8a7d4c'], 150, h); break;
      case 'village': sky('#9db7c9', '#c9b98d'); g.fillStyle = '#a9835a'; g.fillRect(40, 110, 280, 80); g.fillStyle = '#7c4328'; g.fillRect(30, 90, 300, 28); dabs(180, ['#8b7a3a', '#6b6436', '#a79048'], 185, h); break;
      case 'dusk': sky('#3b4a4a', '#8a7a4c'); hills(g, w, h, 170, 80, '#222d24', 6); dabs(120, ['#34402c', '#56562f'], 180, h); break;
      case 'harbor': sky('#93a9b5', '#c9bfa4'); hills(g, w, h, 120, 50, '#6d7d86', 2); dabs(420, ['#5d6f7a', '#3d4650', '#b9a987', '#86543a', '#c9c4b4'], 110, h, 9); break;
      case 'coast': sky('#cfe0e6', '#eef0ea'); g.fillStyle = '#5ea3b4'; g.fillRect(0, 140, w, 50); dabs(120, ['#2f7c95', '#d9b48a', '#e7e1cf', '#8fb7bd'], 130, 230, 10); mat('#f1eee6', 30); break;
      case 'figures': sky('#e4dccb', '#cbbfa4'); dabs(120, ['#a53b2c', '#2f4a66', '#d0a23b', '#3a3632'], 60, 240, 14); mat('#efe9dc', 24); break;
      case 'winterwoods': sky('#c8ccd0', '#eceded'); for (let i = 0; i < 16; i++) { g.fillStyle = '#3f4448'; g.fillRect(r() * w, 20, 4 + r() * 8, 190); } dabs(90, ['#f3f4f5', '#aeb4b8'], 190, h, 18); mat('#eceae4', 26); break;
      case 'map': g.fillStyle = '#d8d0b4'; g.fillRect(0, 0, w, h); hills(g, w, h, 90, 70, '#e6dfc4', 9); g.strokeStyle = '#8a7a55'; for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo(r() * w, r() * h); g.lineTo(r() * w, r() * h); g.globalAlpha = 0.25; g.stroke(); } g.globalAlpha = 1; mat('#48597a', 14); break;
      default: g.fillStyle = '#d9cfae'; g.fillRect(0, 0, w, h); hills(g, w, h, 130, 40, '#b5a57e', 3); dabs(420, ['#6e6246', '#8f8159', '#4a4231'], 130, 210, 4); mat('#e6dfc8', 26);
    }
    speckle(g, w, h, 0.08);
  });
}

export function quilt(style) {
  return drawn(768, 768, (g, w, h) => {
    const r = mulberry32(6);
    if (style === 'tan') {
      g.fillStyle = '#ddd7cc';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#b48f5e';
      g.fillRect(0, 0, w, h * 0.32);
      const c = ['#c9a873', '#8a6a48', '#dcc498', '#a5835a', '#e6dcc6'];
      for (let y = 20; y < h * 0.3; y += 56) for (let x = 0; x < w; x += 64) { g.fillStyle = c[Math.floor(r() * 5)]; g.fillRect(x + 3, y, 58, 50); }
      g.strokeStyle = 'rgba(120,110,95,.16)';
      g.lineWidth = 3;
      for (let y = h * 0.36; y < h; y += 58) for (let x = 0; x < w + 60; x += 64) for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
    } else {
      g.fillStyle = '#b8b2a8';
      g.fillRect(0, 0, w, h);
      const c = ['#26324f', '#7a2438', '#c9b48a', '#3f5f7c', '#d9d2c2', '#5b7a86', '#8c6a4a', '#1c2233', '#b86a7a', '#a5a08c'];
      const S = 96;
      for (let y = 0; y < h * 0.55; y += S) for (let x = 0; x < w; x += S) for (let i = 0; i < 6; i++) {
        const q = i * 8;
        g.fillStyle = c[Math.floor(r() * 10)];
        g.fillRect(x + q, y + q, S - 2 * q, S - 2 * q);
        g.fillStyle = c[Math.floor(r() * 10)];
        g.fillRect(x + q, y + q, S - 2 * q, 8);
      }
      g.fillStyle = '#6d1f30';
      g.fillRect(0, h * 0.55 - 14, w, 14);
    }
    speckle(g, w, h, 0.1);
  });
}

export const cane = () => drawn(128, 128, (g) => {
  g.fillStyle = '#c9a565';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#5c4523';
  for (let y = 4; y < 128; y += 16) for (let x = 4; x < 128; x += 16) { g.beginPath(); g.arc(x + 4, y + 4, 4, 0, 7); g.fill(); }
}, true);

export const lace = () => drawn(512, 512, (g, w, h) => {
  g.fillStyle = '#e9e9e6';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#c3c6c8';
  for (let y = 0; y < h; y += 128) for (let x = (y / 128) % 2 ? 0 : 128; x < w; x += 256) g.fillRect(x, y, 128, 128);
  g.fillStyle = '#f7f7f5';
  for (let y = 16; y < h; y += 32) for (let x = 16; x < w; x += 32) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
  g.fillStyle = '#b32232';
  for (const [x, y] of [[64, 64], [320, 192], [192, 320], [448, 448]]) for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(x + Math.cos(i) * 11, y + Math.sin(i) * 11, 11, 5, i, 0, 7); g.fill(); }
}, true);

export const tartan = () => drawn(256, 256, (g) => {
  g.fillStyle = '#27466b';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#dfe5ea';
  for (let y = 16; y < 256; y += 40) for (let x = 14; x < 256; x += 32) { g.fillRect(x, y, 14, 3); g.fillRect(x + 5.5, y - 6, 3, 14); }
}, true);

/** Needle spray for one conifer bough, with optional snow lying on its upper side. */
export function bough(snowy, dense) {
  const [c, g] = canvas(512, 256);
  const r = mulberry32(dense ? 21 : 12);
  const twig = (x, y, len, ang, w) => {
    g.strokeStyle = '#3b2a20';
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  };
  const tuft = (x, y, R) => {
    const n = dense ? 60 : 78;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const L = R * (0.55 + r() * 0.5);
      const t = r();
      g.strokeStyle = `rgb(${26 + t * 46},${36 + t * 42},${20 + t * 22})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * L * 0.6, y + Math.sin(a) * L * 0.6, x + Math.cos(a) * L, y + Math.sin(a) * L + 5);
      g.stroke();
    }
    if (snowy && r() > (dense ? 0.35 : 0.68)) {
      g.fillStyle = `rgba(238,243,250,${0.72 + r() * 0.25})`;
      for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(x + (r() - 0.5) * R * 1.1, y - R * (0.18 + r() * 0.35), R * (0.12 + r() * 0.2), R * (0.07 + r() * 0.09), 0, 0, 7); g.fill(); }
    }
  };
  twig(0, 140, 440, -0.04, 7);
  const pts = [];
  for (let i = 0; i < (dense ? 11 : 8); i++) {
    const x = 60 + i * (dense ? 38 : 50);
    for (const s of [-1, 1]) {
      const L = (dense ? 76 : 66) * (1 - i * 0.06) * (0.75 + r() * 0.5);
      const a = s * (0.75 + r() * 0.35);
      twig(x, 138, L, a, 3);
      pts.push([x + Math.cos(a) * L, 138 + Math.sin(a) * L]);
      if (dense) pts.push([x + Math.cos(a) * L * 0.5, 138 + Math.sin(a) * L * 0.5]);
    }
    pts.push([x + 20, 136]);
  }
  pts.push([456, 124]);
  for (const [x, y] of pts) tuft(x, y, dense ? 30 : 38);
  // Bleed colour under transparent texels so mip levels do not get dark halos.
  const img = g.getImageData(0, 0, 512, 256);
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] < 8) { img.data[i] = snowy ? 62 : 40; img.data[i + 1] = snowy ? 70 : 52; img.data[i + 2] = snowy ? 58 : 32; }
  g.putImageData(img, 0, 0);
  return tex(c, true, false);
}

/** Distant forest strip used around the horizon. */
export function forestBand(snowy) {
  const [c, g] = canvas(2048, 256);
  const r = mulberry32(77);
  for (let L = 0; L < 3; L++) {
    const col = snowy ? ['#8f979b', '#646e6c', '#3f4943'][L] : ['#7c9088', '#5a7264', '#3d5444'][L];
    for (let i = 0; i < 230; i++) {
      const x = r() * 2048;
      const s = 90 + r() * 90 + L * 14;
      for (const q of [x, x - 2048, x + 2048]) {
        g.fillStyle = col;
        g.fillRect(q - 1.6, 256 - s * 0.7, 3.2, s);
        g.beginPath();
        g.moveTo(q, 256 - s);
        for (let k = 0; k <= 8; k++) { const y = 256 - s + (k / 8) * s * 0.78; const wd = 2 + k * (1.5 + (k % 2) * 1.3); g.lineTo(q + wd, y + 5); g.lineTo(q + wd * 0.5, y + 6); }
        for (let k = 8; k >= 0; k--) { const y = 256 - s + (k / 8) * s * 0.78; const wd = 2 + k * (1.5 + (k % 2) * 1.3); g.lineTo(q - wd * 0.5, y + 6); g.lineTo(q - wd, y + 5); }
        g.fill();
      }
    }
  }
  const t = tex(c, true);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export const firewood = () => drawn(512, 256, (g, w, h) => {
  g.fillStyle = '#1d130c';
  g.fillRect(0, 0, w, h);
  const r = mulberry32(17);
  for (let y = 14; y < h; y += 34) for (let x = 8 + ((y / 34) % 2) * 18; x < w; x += 38) {
    g.save();
    g.translate(x + r() * 6, y + r() * 5);
    g.rotate(r() * 6);
    g.fillStyle = ['#c99a62', '#b98552', '#d8b07c', '#a87747'][Math.floor(r() * 4)];
    g.beginPath();
    if (r() > 0.4) { g.moveTo(-19, -12); g.lineTo(17, -10); g.lineTo(4, 17); } else g.arc(0, 0, 16, 0, 7);
    g.closePath();
    g.fill();
    g.strokeStyle = '#5a3a20';
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  }
}, true);

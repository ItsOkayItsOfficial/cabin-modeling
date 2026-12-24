import * as THREE from 'three';
import { box, cyl, extrude, lathe, plane, scaleUV, sph, tube } from './kit.js';
import { mulberry32, noise2 } from './units.js';
import { crownMesh } from './trees.js';

// Each builder receives (group, item, materials). Local frame in feet: +z is the front, y = 0 the floor.
const PI = Math.PI;
const legs = (g, m, w, d, h, r = 0.08, inset = 0.12) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, m, r * 0.75, r, h, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), { seg: 10 });
};
/** Soft drape hanging from a table edge with gentle folds. */
function drape(g, mat, rx, rz, top, drop, square = 0) {
  const N = 96;
  const p = [];
  const ix = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = square ? 1 / Math.pow(Math.abs(c) ** square + Math.abs(s) ** square, 1 / square) : 1;
    const f = 1 + Math.sin(a * 14) * 0.022 + Math.sin(a * 23) * 0.012;
    p.push(c * k * rx, top, s * k * rz, c * k * (rx + 0.1) * f, top - drop * (0.97 + 0.03 * Math.sin(a * 8)), s * k * (rz + 0.1) * f, 0, top + 0.004, 0);
    if (i < N) ix.push(i * 3, i * 3 + 3, i * 3 + 1, i * 3 + 3, i * 3 + 4, i * 3 + 1, i * 3 + 2, i * 3 + 3, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  const t = mat.userData.tile ?? [2, 2];
  const uv = [];
  for (let i = 0; i < p.length; i += 3) uv.push(p[i] / t[0], (p[i + 2] + (top - p[i + 1])) / t[1]);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(geo, mat);
  m.material.side = THREE.DoubleSide;
  m.castShadow = m.receiveShadow = true;
  g.add(m);
}
export function leafMesh(g, mat, p, n) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
const books = (g, M, x0, x1, y, z, seed, h = 0.75) => {
  const r = mulberry32(seed);
  const col = ['#5b2b22', '#2c3f52', '#7a6a4a', '#3b4a38', '#a3937a', '#6f2030', '#20262c', '#b8a888'];
  let x = x0;
  while (x < x1 - 0.1) {
    const w = 0.09 + r() * 0.12;
    const k = h * (0.72 + r() * 0.28);
    box(g, M.c(col[Math.floor(r() * 8)], 0.8), w, k, 0.55, x + w / 2, y, z);
    x += w + 0.005;
  }
};
const shaker = (g, M, mat, w, h, x, y, z, o = {}) => {
  const s = Math.min(0.2, w * 0.2, h * 0.3);
  const m = M.get(mat);
  box(g, m, w - 0.02, h - 0.02, 0.06, x, y + 0.01, z);
  box(g, m, s, h - 0.02, 0.03, x - w / 2 + s / 2 + 0.01, y + 0.01, z + 0.045);
  box(g, m, s, h - 0.02, 0.03, x + w / 2 - s / 2 - 0.01, y + 0.01, z + 0.045);
  box(g, m, w - 0.02, s, 0.03, x, y + h - s - 0.01, z + 0.045);
  box(g, m, w - 0.02, s, 0.03, x, y + 0.01, z + 0.045);
  const k = M.get('iron');
  if (o.pull === 'h') { box(g, k, Math.min(0.55, w * 0.5), 0.05, 0.05, x, y + h / 2, z + 0.16); for (const e of [-0.18, 0.18]) box(g, k, 0.04, 0.04, 0.1, x + e, y + h / 2, z + 0.11); }
  if (o.pull === 'l' || o.pull === 'r') { const px = x + (o.pull === 'l' ? -1 : 1) * (w / 2 - 0.13); const py = o.top ? y + h - 0.85 : y + 0.22; box(g, k, 0.05, 0.6, 0.05, px, py, z + 0.16); for (const e of [0.08, 0.5]) box(g, k, 0.04, 0.04, 0.1, px, py + e, z + 0.11); }
};
export const pillow = (g, mat, w, h, d, x, y, z, rx, ry = 0, rz = 0) => {
  const geo = new THREE.SphereGeometry(0.5, 24, 16);
  const p = geo.attributes.position;
  const sq = (v) => Math.sign(v) * Math.pow(Math.abs(v) * 2, 0.45) / 2;
  for (let i = 0; i < p.count; i++) {
    const X = sq(p.getX(i));
    const Y = sq(p.getY(i));
    const e = 1 - 0.55 * Math.pow(Math.max(Math.abs(X), Math.abs(Y)) * 2, 5);
    p.setXYZ(i, X * w, Y * h, p.getZ(i) * d * e);
  }
  geo.computeVertexNormals();
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
};
const shade = (g, M, r0, r1, h, y, mat = 'shade') => { cyl(g, M.get(mat), r0, r1, h, 0, y, 0, { open: true, seg: 28 }); sph(g, M.get('glow'), 0.13, 0, y + h * 0.4, 0, { cast: false }); };
const crystalStem = (g, M, y0, h) => { const m = M.c('#c9d2d6', 0.08, 0.35); sph(g, m, 0.13, 0, y0 + 0.14, 0); sph(g, m, 0.1, 0, y0 + 0.34, 0); cyl(g, m, 0.045, 0.045, h - 0.5, 0, y0 + 0.42, 0, { seg: 10 }); sph(g, M.get('chrome'), 0.07, 0, y0 + h - 0.05, 0); };
const twoSided = new Map();
export const leaves = (g, base, n, R, x, y, z, seed, up = 0.7) => {
  if (!twoSided.has(base)) twoSided.set(base, Object.assign(base.clone(), { side: THREE.DoubleSide }));
  const mat = twoSided.get(base);
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const a = r() * PI * 2;
    const l = R * (0.6 + r() * 0.5);
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.09, l * 0.5, 0, l);
    s.quadraticCurveTo(-0.09, l * 0.5, 0, 0);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 4), mat);
    m.position.set(x, y, z);
    m.rotation.set((1 - up) * 1.6 + r() * 0.7, a, 0, 'YXZ');
    m.castShadow = true;
    g.add(m);
  }
};
export const snowCap = (g, M, w, d, x, y, z) => { const b = box(g, M.get('snowTop'), w, 0.26, d, x, y, z, { r: 0.12 }); b.userData.snow = true; };

/** Glass at the end of a shower or tub whose end wall has been taken out. `openEnds` holds -1 and/or 1, for its left and right. */
const endPanels = (g, i, M, top) => {
  const [w, d] = i.size;
  for (const e of i.openEnds ?? []) {
    const x = e * (w / 2 - 0.05);
    box(g, M.get('glass'), 0.04, top - 0.2, d - 0.1, x, 0.1, 0);
    for (const y of [0, top - 0.1]) box(g, M.get('steel'), 0.1, 0.1, d, x, y, 0);
    for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) box(g, M.get('steel'), 0.1, top, 0.1, x, 0, z);
  }
};

export const BUILDERS = {
  // ---------- soft seating ----------
  sofa(g, i, M) {
    const [w, d] = i.size;
    const f = M.get(`fabric:${i.color}`);
    box(g, f, w - 0.3, 0.8, d - 0.3, 0, 0.42, 0, { r: 0.12 });
    legs(g, M.get('wood:#3a1f14'), w - 0.3, d - 0.3, 0.45, 0.11);
    const seat = (w - 1.5) / 2;
    for (const s of [-1, 1]) {
      box(g, f, seat, 0.55, d - 1.15, s * seat * 0.5, 1.15, 0.3, { r: 0.2, seg: 5 });
      pillow(g, f, seat * 1.02, 1.6, 0.85, s * seat * 0.5, 2.3, -d / 2 + 1.05, -0.2);
      const x = s * (w / 2 - 0.4);
      box(g, f, 0.72, 1.4, d - 0.2, x, 0.42, 0, { r: 0.12 });
      cyl(g, f, 0.45, 0.45, d - 0.15, x + s * 0.05, 1.92 - (d - 0.15) / 2, 0, { rx: PI / 2 });
      for (let k = 0; k < 14; k++) sph(g, M.get('brass'), 0.028, x + s * 0.05 + Math.cos((k / 13) * PI) * 0.34, 1.9 + Math.sin((k / 13) * PI) * 0.34, d / 2 - 0.06, { seg: 6, seg2: 4 });
    }
    box(g, f, w - 0.7, 2.35, 0.6, 0, 0.6, -d / 2 + 0.4, { r: 0.22, rx: -0.1 });
    pillow(g, M.get('fabric:#c5b68f'), 1.7, 1.6, 0.6, w / 2 - 1.3, 2.25, 0.05, -0.35, -0.35, 0.1);
    box(g, M.get('fabric:#cdb890'), 1.3, 0.09, 2.6, -w / 2 + 1.35, 1.72, 0.2, { r: 0.04, rx: 0.06 });
    box(g, M.get('fabric:#cdb890'), 1.25, 1.5, 0.12, -w / 2 + 1.35, 1.9, -d / 2 + 0.95, { r: 0.05, rx: -0.2 });
    box(g, M.get('wood:#5b3420'), 1.5, 0.3, 0.95, 0.2, 1.7, 0.35, { ry: 0.25 });
    box(g, M.c('#c5252d', 0.6), 0.6, 0.1, 0.45, 0.45, 2, 0.35, { ry: 0.6 });
  },
  tubChair(g, i, M) {
    const L = M.get(`leather:${i.color}`);
    const R = 1.4;
    const arc = new THREE.Shape();
    arc.absarc(0, 0, R, PI * 1.0 + 0.5, PI * 2 - 0.5 + PI, false);
    const out = [];
    const inn = [];
    for (let k = 0; k <= 26; k++) {
      const a = -0.62 + (k / 26) * (PI + 1.24);
      out.push([Math.cos(a) * R, Math.sin(a) * R]);
      inn.push([Math.cos(a) * (R - 0.38), Math.sin(a) * (R - 0.38)]);
    }
    extrude(g, L, [...out, ...inn.reverse()], 2.0, 0, 1.25, 0, { rx: -PI / 2, bevel: 0.1 });
    const back = out.slice(6, 21).concat(inn.slice(6, 21));
    extrude(g, L, back, 0.75, 0, 2.45, -0.02, { rx: -PI / 2, bevel: 0.12 });
    cyl(g, L, 1.18, 1.15, 0.5, 0, 0.95, 0.12, { seg: 32 });
    cyl(g, L, 1.12, 1.18, 0.12, 0, 1.43, 0.12, { seg: 32 });
    cyl(g, L, 1.22, 1.22, 0.9, 0, 0.15, 0, { seg: 32 });
    for (let k = 0; k < 40; k++) { const a = -0.55 + (k / 39) * (PI + 1.1); sph(g, M.get('brass'), 0.03, Math.cos(a) * (R + 0.01), 2.12, -Math.sin(a) * (R + 0.01), { seg: 6, seg2: 4 }); }
    if (i.throw) { box(g, M.get('fabric:#b59a72'), 1.5, 0.1, 0.8, 0, 2.86, -1.15, { r: 0.05 }); box(g, M.get('fabric:#b59a72'), 1.5, 1.0, 0.1, 0, 1.9, -0.85, { r: 0.05 }); }
  },
  carvedChair(g, i, M) {
    const f = M.get(i.stripes ? 'fabric:#a99a80' : 'fabric:#b8ac94');
    const f2 = i.stripes ? M.get('fabric:#8a7b63') : f;
    const w = M.get('wood:#40200f');
    box(g, f, 2.0, 0.55, 2.0, 0, 0.75, 0.1, { r: 0.14 });
    box(g, f, 1.6, 0.4, 1.75, 0, 1.22, 0.2, { r: 0.16 });
    extrude(g, f, [[-1.05, 0], [1.05, 0], [1.15, 1.5], [0.8, 2.15], [0, 2.35], [-0.8, 2.15], [-1.15, 1.5]], 0.45, 0, 1.2, -0.85, { bevel: 0.1, rx: -0.14 });
    if (i.stripes) for (let k = -2; k <= 2; k++) box(g, f2, 0.16, 2.0, 0.05, k * 0.4, 1.35, -0.62, { rx: -0.14 });
    extrude(g, w, [[-0.75, 0], [-0.4, 0.32], [0, 0.45], [0.4, 0.32], [0.75, 0], [0.4, 0.12], [0, 0.2], [-0.4, 0.12]], 0.16, 0, 3.38, -1.18, { bevel: 0.04 });
    for (const s of [-1, 1]) {
      box(g, f, 0.42, 0.85, 1.95, s * 1.1, 1.0, 0.05, { r: 0.18 });
      tube(g, w, [[s * 1.15, 2.0, 1.05], [s * 1.2, 1.7, 1.2], [s * 1.12, 1.0, 1.08], [s * 1.2, 0.4, 1.15], [s * 1.1, 0.04, 1.25]], 0.085);
      cyl(g, w, 0.05, 0.08, 0.75, s * 0.85, 0, -0.85, { seg: 8 });
    }
    box(g, w, 2.1, 0.2, 0.12, 0, 0.65, 1.1, { r: 0.05 });
  },
  ottoman(g, i, M) {
    const [d, h] = i.size;
    const m = M.get(i.style === 2 ? 'fabric:#5d4034' : 'fabric:#6b4a38');
    lathe(g, m, [[0, h], [d * 0.36, h], [d * 0.47, h * 0.86], [d * 0.5, h * 0.5], [d * 0.46, h * 0.16], [d * 0.36, 0.08], [0, 0.08]], 0, 0, 0, { seg: 32 });
  },
  cushion(g, i, M) { const [w, d] = i.size; box(g, M.get(`fabric:${i.color}`), w, 0.45, d, 0, 0, 0, { r: 0.2, seg: 5 }); box(g, M.get('fabric:#c9c6c2'), w - 0.7, 0.2, d - 0.7, 0, 0.32, 0, { r: 0.1 }); },
  // ---------- tables ----------
  drumTable(g, i, M) {
    const [d, h] = i.size;
    lathe(g, M.get('hammered'), [[d * 0.34, 0], [d * 0.44, h * 0.18], [d * 0.49, h * 0.5], [d * 0.45, h * 0.82], [d * 0.38, h * 0.96], [0, h * 0.96]], 0, 0, 0, { seg: 40 });
    cyl(g, M.get('hammered'), d * 0.42, d * 0.42, 0.06, 0, h * 0.95, 0, { seg: 40 });
    if (i.cloth) drape(g, M.get('fabric:#dcdcd8'), d * 0.49, d * 0.49, h + 0.03, d > 2 ? 0.7 : 0.2);
    if (d > 2) { cyl(g, M.get('fabric:#8f7f63'), 0.28, 0.02, 1.35, 0.15, h + 0.03, 0.1); cyl(g, M.c('#cfd8d8', 0.4), 0.12, 0.01, 0.5, -0.45, h + 0.03, 0.2, { seg: 12 }); }
    else box(g, M.c('#1b1b1c', 0.4), 0.16, 0.05, 0.6, 0.2, h + 0.05, 0.1, { ry: 0.5 });
  },
  diningTable(g, i, M) {
    const [w, d] = i.size;
    const wd = M.get('wood:#4a2614');
    box(g, wd, w, 0.12, d, 0, 2.38, 0, { r: 0.04 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lathe(g, wd, [[0.06, 0], [0.13, 0.12], [0.09, 0.5], [0.15, 1.1], [0.1, 1.6], [0.16, 2.0], [0.16, 2.4], [0, 2.4]], sx * (w / 2 - 0.45), 0, sz * (d / 2 - 0.45), { seg: 12 });
    drape(g, M.get('lace'), w / 2 + 0.06, d / 2 + 0.06, 2.53, 0.95, 16);
    for (const [x, z] of [[-1.7, 0.9], [-1.7, -0.9], [1.4, 1.0], [1.4, -1.0]]) { box(g, M.get('tartan'), 1.05, 0.02, 1.45, x, 2.54, z); cyl(g, M.get('porcelain'), 0.34, 0.42, 0.06, x, 2.56, z, { seg: 28 }); }
    const r = mulberry32(4);
    for (let k = 0; k < 9; k++) {
      const x = -1.05 + k * 0.28;
      const z = (r() - 0.5) * 0.4;
      leaves(g, M.c('#7d1220', 0.8), 7, 0.24, x, 2.6, z, k + 50, 0.25);
      leaves(g, M.c('#33502f', 0.85), 6, 0.34, x, 2.57, z, k + 70, 0.1);
    }
    for (const x of [-0.6, 0.9]) cyl(g, M.c('#6d1020', 0.6), 0.045, 0.045, 1.0, x, 2.6, 0, { seg: 10 });
  },
  caneChair(g, i, M) {
    const ch = M.get('chrome');
    const wd = M.get('wood:#c08f4e');
    for (const s of [-1, 1]) tube(g, ch, [[s * 0.72, 2.75, -0.78], [s * 0.72, 1.5, -0.62], [s * 0.72, 1.48, 0.72], [s * 0.72, 0.06, 0.8], [s * 0.72, 0.05, -0.75]], 0.04, { tension: 0.12, n: 60 });
    tube(g, ch, [[-0.72, 0.05, -0.75], [0.72, 0.05, -0.75]], 0.04);
    box(g, wd, 1.5, 0.12, 1.45, 0, 1.46, 0.05, { r: 0.05 });
    box(g, M.get('fabric:#b5852c'), 1.3, 0.12, 1.25, 0, 1.55, 0.05, { r: 0.05 });
    const b = new THREE.Group();
    for (const s of [-1, 1]) { box(b, wd, 0.13, 1.0, 0.1, s * 0.7, 0, 0, { r: 0.04 }); box(b, wd, 1.5, 0.13, 0.1, 0, s > 0 ? 0.9 : -0.02, 0, { r: 0.04 }); }
    plane(b, M.get('cane'), 1.3, 0.8, 0, 0.5, 0.0);
    b.position.set(0, 1.98, -0.72);
    b.rotation.x = -0.12;
    g.add(b);
  },
  stool(g, i, M) {
    const wd = M.get('wood:#75421d');
    const seat = new THREE.Shape();
    seat.moveTo(-0.78, 0.1);
    seat.quadraticCurveTo(0, -0.06, 0.78, 0.1);
    seat.lineTo(0.78, -0.05);
    seat.quadraticCurveTo(0, -0.2, -0.78, -0.05);
    extrude(g, wd, seat, 0.85, 0, 2.2, 0, { bevel: 0.03 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tube(g, wd, [[sx * 0.55, 2.1, sz * 0.28], [sx * 0.74, 0, sz * 0.46]], 0.085, { seg: 4 });
    for (const sz of [-1, 1]) box(g, wd, 1.3, 0.14, 0.09, 0, 0.62, sz * 0.41);
    for (const sx of [-1, 1]) box(g, wd, 0.09, 0.14, 0.75, sx * 0.66, 0.95, 0);
  },
  lampTable(g, i, M) {
    const k = M.get('iron');
    lathe(g, k, [[0.62, 0], [0.55, 0.08], [0.14, 0.16], [0.07, 0.5], [0.11, 0.62], [0.05, 0.8], [0.05, 1.85], [0.16, 1.95], [0, 1.95]]);
    cyl(g, k, 0.8, 0.8, 0.06, 0, 1.95, 0, { seg: 36 });
    crystalStem(g, M, 2.0, 1.75);
    shade(g, M, 0.68, 0.58, 0.85, 3.65);
  },
  shelfConsole(g, i, M) {
    const [w, d, h] = i.size;
    const t = M.get('wood:#4b4038');
    const k = M.get('iron');
    box(g, t, w, 0.12, d, 0, h - 0.12, 0);
    for (const y of [0.25, h * 0.52]) box(g, t, w - 0.1, 0.08, d - 0.1, 0, y, 0);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) box(g, k, 0.12, h - 0.1, 0.12, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08));
    for (const [a, b, y, s] of [[-w / 2 + 0.3, -0.3, 0.33, 2], [0.4, w / 2 - 0.5, 0.33, 5], [-w / 2 + 0.3, -1.0, h * 0.52 + 0.08, 7], [0.3, w / 2 - 0.9, h * 0.52 + 0.08, 9]]) books(g, M, a, b, y, 0, s, 0.7);
    if (!i.village) return;
    const r = mulberry32(12);
    for (let j = 0; j < 5; j++) {
      const x = -w / 2 + 0.7 + j * 1.2;
      const hh = 0.36 + r() * 0.22;
      box(g, M.c(['#8f6d4b', '#b59a72', '#3b3542', '#8a4e36', '#a3947a'][j], 0.8), 0.52, hh, 0.36, x, h, 0);
      extrude(g, M.c(['#6e4a2c', '#e8edf2', '#2a2d38', '#d9dfe5', '#54402f'][j], 0.8), [[-0.32, 0], [0.32, 0], [0, 0.26]], 0.42, x, h + hh, 0);
      for (const q of [-0.13, 0.13]) box(g, M.get('glow'), 0.08, 0.11, 0.01, x + q, h + 0.13, 0.185, { cast: false });
      cyl(g, M.c('#23452f', 0.9), 0.12, 0.01, 0.42, x + 0.55, h, 0.1, { seg: 8 });
    }
  },
  bookcase(g, i, M) {
    const [w, d, h] = i.size;
    const t = M.get('wood:#76573a');
    const k = M.get('iron');
    const n = 5;
    box(g, t, w + 0.35, 0.22, d + 0.3, 0, h - 0.22, 0);
    for (let j = 0; j < n; j++) box(g, t, w, 0.1, d, 0, 0.35 + (j * (h - 1.2)) / (n - 1) * 0.92, 0);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) cyl(g, k, 0.055, 0.055, h - 0.2, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1), { seg: 10 });
    for (const s of [-1, 1]) for (const y of [0.4, 3.0]) tube(g, k, [[s * 0.1, y, -d / 2 + 0.05], [s * (w / 2 - 0.1), y + 2.55, -d / 2 + 0.05]], 0.03);
    for (let j = 0; j < n; j++) {
      const y = 0.45 + (j * (h - 1.2)) / (n - 1) * 0.92;
      books(g, M, -w / 2 + 0.25, -w / 2 + 1.1 + (j % 2) * 0.7, y, 0, 20 + j, 0.72);
      books(g, M, 0.3 + (j % 3) * 0.3, 1.5 + (j % 2) * 0.5, y, 0, 30 + j, 0.7);
    }
    lathe(g, M.c('#a8662f', 0.35), [[0, 0], [0.28, 0.02], [0.36, 0.4], [0.3, 0.75], [0.16, 0.86], [0, 0.88]], w / 2 - 0.65, 2.95, 0.05);
    extrude(g, M.get('wood:#6b4526'), [[-0.55, 0], [0.55, 0], [0.5, 0.4], [0, 0.72], [-0.5, 0.4]], 0.5, -w / 2 + 1.55, 2.95, 0);
    leaves(g, M.c('#2d4a2b', 0.8), 22, 0.6, -0.55, 4.35, 0.05, 3);
  },
  cabinet(g, i, M) {
    const [w, d, h] = i.size;
    const wood = !i.color.startsWith('#d') && !i.color.startsWith('#e');
    const m = wood ? M.get(`wood:${i.color}`) : M.c(i.color, 0.45);
    box(g, m, w, h - 0.12, d, 0, 0.08, 0, { r: wood ? 0.1 : 0.03 });
    box(g, m, w + 0.12, 0.1, d + 0.1, 0, h - 0.1, 0, { r: 0.04 });
    const n = i.doors ?? 2;
    for (let j = 0; j < n; j++) {
      const x = -w / 2 + (w / n) * (j + 0.5);
      box(g, m, w / n - 0.12, h - 0.75, 0.05, x, 0.2, d / 2, { r: 0.02 });
      box(g, M.get(wood ? 'brass' : 'iron'), 0.06, wood ? 0.08 : 0.5, 0.07, x + (j < n / 2 ? 1 : -1) * (w / n / 2 - 0.16), h * 0.48, d / 2 + 0.05);
    }
    if (i.tray) {
      lathe(g, M.get('chrome'), [[0, 0.02], [0.72, 0.02], [0.8, 0.1], [0.78, 0.1], [0.7, 0.05], [0, 0.05]], 0, h, 0, { s: [1.1, 1, 0.8] });
      const gl = M.c('#dfe6e8', 0.05, 0.1);
      for (let k = 0; k < 6; k++) cyl(g, gl, 0.1, 0.13, 0.32, -0.45 + (k % 3) * 0.32, h + 0.05, k < 3 ? 0.22 : -0.15, { seg: 12 });
      box(g, M.c('#a8662a', 0.1), 0.3, 0.4, 0.3, 0.5, h + 0.05, 0); cyl(g, gl, 0.06, 0.06, 0.4, 0.5, h + 0.45, 0, { seg: 10 });
    }
  },
  dresser(g, i, M) {
    const [w, d, h] = i.size;
    const m = M.get('wood:#6e4020');
    box(g, m, w, h - 0.75, d, 0, 0.65, 0, { r: 0.06 });
    box(g, m, w + 0.15, 0.1, d + 0.12, 0, h - 0.1, 0, { r: 0.04 });
    legs(g, m, w, d, 0.7, 0.12);
    for (let y = 0; y < 3; y++) { box(g, m, w - 0.3, 0.62, 0.06, 0, 0.78 + y * 0.7, d / 2, { r: 0.03 }); for (const s of [-1, 1]) { cyl(g, M.get('brass'), 0.09, 0.09, 0.05, s * w * 0.28, 1.07 + y * 0.7, d / 2 + 0.05, { rx: PI / 2 }); } }
    lathe(g, M.c('#a9782c', 0.2), [[0, 0], [0.22, 0], [0.26, 0.4], [0.14, 0.75], [0.19, 0.85], [0, 0.85]], -1.6, h, 0);
    lathe(g, M.c('#1c3a7c', 0.1), [[0, 0], [0.13, 0], [0.13, 0.5], [0.05, 0.7], [0.06, 0.9], [0, 0.9]], -1.1, h, 0.1);
    const r = mulberry32(8);
    for (let k = 0; k < 30; k++) { const a = r() * 6; const l = 0.5 + r() * 0.75; const p = [-1.6 + Math.cos(a) * l * 0.7, h + 0.8 + l, Math.sin(a) * l * 0.4]; tube(g, M.c('#56663a', 0.9), [[-1.6, h + 0.8, 0], p], 0.012, { seg: 4, cast: false }); sph(g, M.c(['#d1a932', '#c46a4a', '#e6dfc0'][k % 3], 0.9), 0.055, ...p, { seg: 6, seg2: 4 }); }
    box(g, m, 0.8, 0.3, 0.55, 1.5, h, 0, { r: 0.03 });
  },
  nightstand(g, i, M) {
    const [w, d] = i.size;
    const m = M.get('wood:#4d2213');
    if (i.round) {
      cyl(g, m, w / 2, w / 2, 0.1, 0, 2.2, 0, { seg: 40, s: [1, 1, d / w] });
      lathe(g, m, [[0.55, 0], [0.12, 0.25], [0.16, 0.9], [0.09, 1.5], [0.3, 2.2], [0, 2.2]]);
      leaves(g, M.c('#355c33', 0.8), 26, 0.55, 0.65, 2.4, 0.1, 6);
      cyl(g, M.get('porcelain'), 0.16, 0.2, 0.3, 0.65, 2.3, 0.1);
    } else {
      box(g, m, w, 0.95, d, 0, 1.3, 0, { r: 0.04 });
      box(g, m, w + 0.12, 0.08, d + 0.1, 0, 2.24, 0, { r: 0.03 });
      legs(g, m, w, d, 1.35, 0.075);
      for (const y of [1.36, 1.8]) for (const s of [-1, 1]) { box(g, M.c('#1a1210', 0.5), w / 2 - 0.12, 0.38, 0.05, (s * w) / 4, y, d / 2); sph(g, M.get('brass'), 0.035, (s * w) / 4, y + 0.19, d / 2 + 0.05, { seg: 8 }); }
    }
    const L = new THREE.Group();
    L.position.set(i.round ? -0.35 : 0, 2.3, 0);
    if (i.lamp === 'white') { crystalStem(L, M, 0, 1.15); shade(L, M, 0.42, 0.4, 0.75, 1.1, 'shadeWhite'); } else {
      lathe(L, M.get('brass'), [[0.26, 0], [0.24, 0.08], [0.08, 0.14], [0.07, 0.4], [0.12, 0.5], [0.05, 0.65], [0.05, 1.05], [0, 1.05]]);
      cyl(L, M.c('#14161a', 0.8), 0.5, 0.3, 0.68, 0, 1.05, 0, { open: true, seg: 28 }).material.side = THREE.DoubleSide;
    }
    g.add(L);
  },
  desk(g, i, M) {
    const [w, d] = i.size;
    box(g, M.get('wood:#6b4022'), w, 0.1, d, 0, 2.35, 0, { r: 0.03 });
    legs(g, M.get('iron'), w, d, 2.35, 0.06);
    box(g, M.get('screen'), 1.9, 1.15, 0.08, 0, 2.95, -0.35, { r: 0.03 });
    cyl(g, M.get('iron'), 0.05, 0.05, 0.6, 0, 2.45, -0.4);
    box(g, M.get('iron'), 0.8, 0.03, 0.5, 0, 2.45, -0.35);
  },
  officeChair(g, i, M) {
    const k = M.c('#17181a', 0.7);
    box(g, k, 1.55, 0.28, 1.5, 0, 1.45, 0, { r: 0.12 });
    box(g, k, 1.5, 1.7, 0.14, 0, 1.95, -0.78, { r: 0.07, rx: -0.12 });
    box(g, k, 0.95, 0.45, 0.16, 0, 3.75, -0.98, { r: 0.08 });
    cyl(g, M.get('steel'), 0.07, 0.07, 1.1, 0, 0.35, 0);
    for (let a = 0; a < 5; a++) { const t = (a * PI * 2) / 5; tube(g, k, [[0, 0.4, 0], [Math.cos(t), 0.2, Math.sin(t)]], 0.06); sph(g, k, 0.1, Math.cos(t), 0.1, Math.sin(t), { seg: 8 }); }
    for (const s of [-1, 1]) { box(g, k, 0.22, 0.1, 0.9, s * 0.86, 2.15, -0.05, { r: 0.04 }); box(g, k, 0.08, 0.65, 0.14, s * 0.86, 1.5, -0.1); }
  },
  // ---------- beds ----------
  ironBed(g, i, M) {
    const [w, L] = i.size;
    const k = M.get('iron');
    const sheet = M.get(i.style === 'tan' ? 'fabric:#dcd7cc' : 'fabric:#aeaaa2');
    const q = M.get(`quilt:${i.style}`);
    box(g, M.c('#d9d4c8', 1), w - 0.25, 1.1, L - 0.35, 0, 0.35, 0);
    box(g, sheet, w - 0.05, 1.05, L - 0.4, 0, 1.4, 0, { r: 0.22, seg: 5 });
    // One continuous cover: flat on the mattress, folding down both sides.
    const fall = 1.45;
    const geo = new THREE.PlaneGeometry(w + 2 * fall, L - 1.9, 80, 30);
    geo.rotateX(-PI / 2);
    const p = geo.attributes.position;
    for (let n = 0; n < p.count; n++) {
      const x = p.getX(n);
      const z = p.getZ(n);
      const o = Math.max(0, Math.abs(x) - w / 2);
      const puff = noise2(x * 1.7 + 20, z * 1.7 + 20) * 0.09;
      if (o > 0) p.setXYZ(n, Math.sign(x) * (w / 2 + 0.06 + Math.sin(z * 5) * 0.035 * o), 2.5 + puff * (1 - Math.min(1, o)) - o, z);
      else p.setY(n, 2.5 + puff);
    }
    geo.computeVertexNormals();
    const uv = geo.attributes.uv;
    for (let n = 0; n < uv.count; n++) uv.setY(n, 1 - uv.getY(n));
    const top = new THREE.Mesh(geo, q);
    q.side = THREE.DoubleSide;
    top.position.set(0, 0, 0.72);
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    for (const s of [-1, 1]) {
      pillow(g, sheet, w * 0.47, 1.45, 0.7, s * w * 0.24, 2.95, -L / 2 + 0.75, -0.75);
      pillow(g, i.style === 'tan' ? M.get('fabric:#e4dfd4') : M.get('fabric:#54697a'), w * 0.45, 1.35, 0.65, s * w * 0.24, 2.98, -L / 2 + 1.35, -0.85);
    }
    pillow(g, M.get(i.style === 'tan' ? 'fabric:#a99c86' : 'fabric:#1f2740'), 1.6, 0.95, 0.5, 0, 2.95, -L / 2 + 2.0, -0.8);
    if (i.ornate) {
      box(g, q, w - 0.1, 1.35, 0.12, 0, 1.15, L / 2 - 0.2, { r: 0.05 });
      for (let k = 0; k < 40; k++) cyl(g, M.c('#d5cfc2', 1), 0.1, 0.07, 1.1, -w / 2 + 0.1 + (k * (w - 0.2)) / 39, 0.06, L / 2 - 0.2, { seg: 6 });
      for (const [z, h, n] of [[-L / 2, 4.6, 6], [L / 2, 3.35, 7]]) {
        for (const s of [-1, 1]) { cyl(g, k, 0.09, 0.09, h, (s * w) / 2, 0, z, { seg: 10 }); lathe(g, k, [[0.09, 0], [0.16, 0.1], [0.08, 0.2], [0.17, 0.35], [0.03, 0.75], [0, 0.8]], (s * w) / 2, h, z, { seg: 10 }); }
        const y0 = z < 0 ? 2.6 : 2.55;
        for (const y of [0.95, y0]) tube(g, k, [[-w / 2, y, z], [w / 2, y, z]], 0.05);
        for (let a = 1; a < 20; a++) cyl(g, k, 0.026, 0.026, y0 - 0.95, -w / 2 + (a * w) / 20, 0.95, z, { seg: 6 });
        for (let a = 0; a < n; a++) {
          const x = -w / 2 + (w * (a + 0.5)) / n;
          const rise = (z < 0 ? 0.75 : 0.4) + (z < 0 ? 0.9 : 0.1) * Math.cos(((x / w) * PI));
          const e = (w / n) * 0.78;
          tube(g, k, [[x - e, y0, z], [x - e * 0.9, y0 + rise * 0.7, z], [x, y0 + rise, z], [x + e * 0.9, y0 + rise * 0.7, z], [x + e, y0, z]], 0.035);
          lathe(g, k, [[0.03, 0], [0.09, 0.12], [0.02, 0.35], [0, 0.4]], x, y0 + rise - 0.4, z, { seg: 8 });
        }
      }
    } else {
      for (const [z, h] of [[-L / 2, 4.15], [L / 2, 3.25]]) {
        tube(g, k, [[-w / 2, 0, z], [-w / 2, h - 0.4, z], [-w / 2 + 0.12, h - 0.1, z], [-w / 2 + 0.45, h, z], [w / 2 - 0.45, h, z], [w / 2 - 0.12, h - 0.1, z], [w / 2, h - 0.4, z], [w / 2, 0, z]], 0.085, { tension: 0.1, n: 90 });
        tube(g, k, [[-w / 2, h - 0.35, z], [w / 2, h - 0.35, z]], 0.045);
        for (const s of [-0.28, 0, 0.28]) cyl(g, k, 0.06, 0.06, 0.4, s * w, h - 0.38, z, { seg: 8 });
        box(g, k, w - 0.1, h - 1.55, 0.07, 0, 1.0, z);
        for (const s of [-1, 1]) sph(g, k, 0.15, (s * w) / 2, h - 0.62, z);
      }
    }
  },
  bench(g, i, M) {
    const [w, d, h] = i.size;
    box(g, M.get(`wood:${i.color}`), w, h - 0.35, d, 0, 0.35, 0, { r: 0.03 });
    legs(g, M.get('iron'), w, d, 0.4, 0.05);
    if (i.throw) { box(g, M.get(`fabric:${i.throw}`), 1.6, 0.08, d + 0.12, 0.3, h, 0, { r: 0.04 }); box(g, M.get(`fabric:${i.throw}`), 1.3, 0.85, 0.07, 0.3, h - 0.8, d / 2 + 0.05, { r: 0.03 }); }
  },
  hutch(g, i, M) {
    const [w, d, h] = i.size;
    const m = M.get('wood:#2e160d');
    const low = 3.35;
    box(g, m, w, low - 0.2, d, 0, 0.1, 0, { r: 0.05 });
    box(g, m, w + 0.3, 0.18, d + 0.22, 0, low - 0.18, 0.02, { r: 0.07 });
    box(g, m, w + 0.2, 0.3, d + 0.15, 0, 0, 0, { r: 0.05 });
    const top = h - low;
    const z = -d / 2 + 0.6;
    box(g, m, w - 0.55, top - 0.4, 0.1, 0, low, z - 0.5);
    for (const s of [-1, 0, 1]) box(g, m, s ? 0.3 : 0.2, top - 0.4, 1.1, s * (w / 2 - 0.42), low, z);
    for (const y of [low, low + 0.75, low + 1.6, low + 2.45, h - 0.5]) box(g, m, w - 0.6, 0.1, 1.05, 0, y, z);
    box(g, m, w - 0.6, 0.55, 1.1, 0, low, z);
    box(g, m, w - 0.1, 0.18, 1.45, 0, h - 0.5, z + 0.05, { r: 0.05 });
    box(g, m, w + 0.25, 0.32, 1.65, 0, h - 0.32, z + 0.08, { r: 0.1 });
    for (const s of [-1, 1]) {
      box(g, M.get('glass'), w / 2 - 0.7, 2.6, 0.03, s * (w / 4 - 0.1), low + 0.6, z + 0.52);
      for (const y of [0.85, 1.7, 2.55]) books(g, M, s > 0 ? 0.15 : -w / 2 + 0.6, s > 0 ? w / 2 - 0.65 : -0.2, low + y - 0.02, z - 0.1, 40 + s * 3 + Math.floor(y * 4), 0.6);
      box(g, m, w / 2 - 0.3, 1.9, 0.1, (s * w) / 4, 0.5, d / 2, { r: 0.05 });
      lathe(g, m, [[0, 0], [0.42, 0.02], [0.36, 0.1], [0.18, 0.14], [0.12, 0.22], [0, 0.24]], (s * w) / 4, 1.45, d / 2 + 0.04, { rx: PI / 2 });
      box(g, m, w / 2 - 0.35, 0.42, 0.12, (s * w) / 4, 2.58, d / 2, { r: 0.05 });
      lathe(g, m, [[0.12, 0], [0.16, 0.2], [0.09, 0.4], [0.13, 1.2], [0.1, 2.3], [0.17, 2.6]], s * (w / 2 - 0.05), 0.35, d / 2 - 0.05, { seg: 12 });
      lathe(g, m, [[0.13, 0], [0.09, 0.3], [0.11, 1.6], [0.09, 2.5], [0.14, 2.8]], s * (w / 2 - 0.42), low + 0.5, z + 0.55, { seg: 12 });
    }
    extrude(g, m, [[-0.8, 0], [-0.4, 0.18], [0, 0.3], [0.4, 0.18], [0.8, 0]], 0.2, 0, h, z + 0.7, { bevel: 0.03 });
    lathe(g, M.c('#a3202f', 0.35), [[0, 0], [0.18, 0.02], [0.24, 0.16], [0.14, 0.3], [0, 0.3]], 0.2, low, 0.35);
  },
  bookTower(g, i, M) {
    const r = mulberry32(i.id.charCodeAt(i.id.length - 1));
    box(g, M.get('iron'), 0.9, 0.08, 0.9, 0, 0, 0);
    box(g, M.get('iron'), 0.12, 4.4, 0.06, 0, 0, -0.35);
    let y = 0.5;
    while (y < 4.3) { const h = 0.08 + r() * 0.09; box(g, M.c(['#6a2a22', '#e2ddcf', '#2b3f57', '#a88d4a', '#40534a', '#8a8a86'][Math.floor(r() * 6)], 0.8), 0.72 + r() * 0.2, h, 0.6, (r() - 0.5) * 0.08, y, 0); y += h + (r() > 0.86 ? 0.22 : 0.004); }
  },
  globe(g, i, M) { lathe(g, M.get('hammered'), [[0.5, 0], [0.56, 0.4], [0.56, 1.2], [0.48, 1.6], [0, 1.6]]); cyl(g, M.get('wood:#6b4526'), 0.35, 0.12, 0.25, 0, 1.6, 0); sph(g, M.c('#2f7f94', 0.45), 0.5, 0, 2.4, 0); for (const [a, b] of [[0.3, 0.2], [2, -0.1], [3.6, 0.3], [5, -0.3]]) sph(g, M.c('#b7a56b', 0.6), 0.2, Math.cos(a) * 0.36, 2.4 + b, Math.sin(a) * 0.36, { seg: 10 }); },
  archLamp(g, i, M) { const b = M.get('brass'); cyl(g, b, 0.42, 0.42, 0.07, 0, 0, 0); tube(g, b, [[0, 0, 0], [0, 4.4, 0], [0.12, 4.95, 0], [0.45, 5.1, 0], [0.68, 4.85, 0], [0.7, 4.5, 0]], 0.035, { tension: 0.4, n: 40 }); cyl(g, M.get('shadeWhite'), 0.2, 0.24, 0.6, 0.7, 3.95, 0); },
  zither(g, i, M) { extrude(g, M.c('#141313', 0.25), [[-0.5, 0], [0.5, 0], [0.55, 0.9], [0.3, 1.6], [-0.45, 1.75]], 0.16, 0, 0, 0.1, { bevel: 0.02 }); cyl(g, M.get('brass'), 0.16, 0.16, 0.02, 0, 1.05, 0.2, { rx: PI / 2 }); for (let k = -3; k <= 3; k++) box(g, M.get('brass'), 0.01, 1.3, 0.01, k * 0.09, 0.2, 0.19, { cast: false }); },
  plant(g, i, M) { if (i.stand) box(g, M.get('wood:#4a2414'), 1.1, 1.2, 1.0, 0, 0, 0, { r: 0.03 }); const y = i.stand ? 1.2 : 0; cyl(g, M.get('porcelain'), 0.3, 0.38, 0.5, 0, y, 0); leaves(g, M.c('#3f6b35', 0.75), 34, 1.05, 0, y + 0.45, 0, 9, 0.75); },
  curtains(g, i, M) {
    const w = i.size[0];
    const h = i.h;
    const rod = M.c(i.rod, 0.35, 0.8);
    tube(g, rod, [[-w / 2 - 0.35, h - 0.12, 0.12], [w / 2 + 0.35, h - 0.12, 0.12]], 0.035);
    for (const s of [-1, 1]) {
      sph(g, rod, 0.09, s * (w / 2 + 0.38), h - 0.12, 0.12);
      const pw = 1.15;
      const geo = new THREE.PlaneGeometry(pw, h - 0.25, 40, 10);
      const p = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let n = 0; n < p.count; n++) {
        const x = p.getX(n);
        const k = 0.75 + 0.25 * (0.5 - p.getY(n) / h);
        p.setZ(n, Math.sin((x / pw) * PI * 11) * 0.11 * k);
        p.setX(n, x * (0.9 + 0.16 * (0.5 - p.getY(n) / h)));
        uv.setXY(n, uv.getX(n) * 2.6, uv.getY(n) * 6);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, M.get('curtain'));
      m.position.set(s * (w / 2 - pw / 2), (h - 0.25) / 2 + 0.05, 0.14);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
  },
  // ---------- wall decor ----------
  frame(g, i, M) {
    const [w, h] = i.size;
    const t = i.frame === 'none' ? 0 : Math.min(0.2, w * 0.09);
    if (t) {
      const f = M.c(i.frame, 0.45, 0.15);
      for (const s of [-1, 1]) { box(g, f, t, h, 0.12, s * (w / 2 - t / 2), 0, 0.06, { r: 0.03 }); box(g, f, w, t, 0.12, 0, s > 0 ? h - t : 0, 0.06, { r: 0.03 }); }
    } else box(g, M.c('#d8d4c8'), w, h, 0.1, 0, 0, 0.05);
    plane(g, M.get(`art:${i.art}`), w - 2 * t + 0.02, h - 2 * t + 0.02, 0, h / 2, i.frame === 'none' ? 0.105 : 0.05);
  },
  duck(g, i, M) {
    const m = M.c('#eceae2', 0.5);
    box(g, m, 0.42, 0.55, 0.06, 0, -0.1, 0.03);
    sph(g, m, 0.26, 0, 0.12, 0.26, { s: [0.75, 1, 1] });
    tube(g, m, [[0, 0.2, 0.25], [0.02, 0.48, 0.32], [0.05, 0.62, 0.42]], 0.11);
    sph(g, m, 0.14, 0.05, 0.66, 0.46);
    cyl(g, M.c('#d8b060', 0.5), 0.05, 0.02, 0.24, 0.05, 0.53, 0.68, { rx: PI / 2 + 0.2 });
  },
  star(g, i, M) { const p = []; for (let k = 0; k < 10; k++) { const a = PI / 2 + (k * PI) / 5; const R = k % 2 ? 0.14 : 0.36; p.push([Math.cos(a) * R, Math.sin(a) * R]); } extrude(g, M.c('#8e1a26', 0.8), p, 0.09, 0, 0, 0.08, { bevel: 0.03 }); },
  stringOrnaments(g, i, M) { tube(g, M.get('iron'), [[0, 0, 0.06], [0, 3.2, 0.06]], 0.012); for (let k = 0; k < 5; k++) { sph(g, M.c(k % 2 ? '#234a30' : '#a3202c', 0.7), 0.11, 0, 0.25 + k * 0.68, 0.08, { s: [1, 1.3, 0.5], seg: 10 }); sph(g, M.c('#eee8dd', 0.9), 0.06, 0, 0.42 + k * 0.68, 0.1, { seg: 8 }); } },
  garland(g, i, M) { const w = i.size[0] * 0.5; tube(g, M.get('iron'), [[-w, 0.25, 0.1], [-w * 0.5, -0.22, 0.1], [0, -0.38, 0.1], [w * 0.5, -0.22, 0.1], [w, 0.25, 0.1]], 0.02); for (let k = 0; k < 12; k++) { const t = -1 + (k + 0.5) / 6; box(g, M.c('#2a1f1c', 0.7), 0.16, 0.26, 0.04, t * w * 0.94, -0.62 + t * t * 0.62, 0.1); } },
  stocking(g, i, M) { extrude(g, M.get(`fabric:${i.color ?? '#a8202e'}`), [[-0.18, 0.9], [0.2, 0.9], [0.18, 0.3], [0.55, 0.05], [0.5, -0.18], [0.1, -0.2], [-0.16, 0.08]], 0.14, 0, -0.6, 0.12, { bevel: 0.04, rz: 0.15 }); box(g, M.get('fabric:#e6e2da'), 0.44, 0.2, 0.18, -0.08, 0.2, 0.12, { r: 0.05, rz: 0.15 }); },
  // ---------- ceiling (y = 0 is the ceiling, hanging down) ----------
  ceilingFan(g, i, M) {
    const b = M.get(i.body === 'nickel' ? 'nickel' : 'iron');
    const drop = i.hugger ? 0.4 : 0.7;
    lathe(g, b, [[0, 0], [0.3, 0], [0.26, -0.18], [0.1, -0.24], [0, -0.24]]);
    cyl(g, b, 0.05, 0.05, drop, 0, -drop, 0);
    lathe(g, b, [[0, 0], [0.42, -0.04], [0.55, -0.22], [0.46, -0.4], [0, -0.42]], 0, -drop, 0, { seg: 36 });
    for (let k = 0; k < i.blades; k++) {
      const a = (k * PI * 2) / i.blades;
      const s = new THREE.Shape();
      s.moveTo(0.4, -0.13);
      s.lineTo(2.1, -0.27);
      s.quadraticCurveTo(2.35, 0, 2.1, 0.27);
      s.lineTo(0.4, 0.13);
      extrude(g, M.c(i.color, 0.45), s, 0.04, 0, -drop - 0.2, 0, { rx: -PI / 2 + 0.16, rz: a, order: 'YXZ', ry: 0 }).rotation.set(-PI / 2 + 0.0, 0, a);
    }
    if (i.crystal) { for (let r = 0; r < 6; r++) for (let k = 0; k < 16; k++) { const R = [0.34, 0.4, 0.42, 0.4, 0.34, 0.24][r]; const a = (k * PI) / 8 + r * 0.2; sph(g, M.get('glow'), 0.055, Math.cos(a) * R, -drop - 0.5 - r * 0.13, Math.sin(a) * R, { seg: 6, seg2: 5, cast: false }); } } else lathe(g, M.get('glow'), [[0, -0.2], [0.24, -0.17], [0.38, -0.06], [0.42, 0], [0, 0]], 0, -drop - 0.4, 0, { cast: false });
  },
  flushLight(g, i, M) {
    if (i.style === 'dome') { lathe(g, M.get('glow'), [[0, -0.42], [0.45, -0.38], [0.66, -0.2], [0.62, 0], [0, 0]], 0, 0, 0, { seg: 36, cast: false }); return; }
    lathe(g, M.get('glow'), [[0, -0.36], [0.4, -0.33], [0.58, -0.22], [0.6, 0], [0, 0]], 0, 0, 0, { seg: 36, cast: false });
    for (const y of [-0.1, -0.24]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.028, 8, 48), M.get('nickel')); t.position.y = y; t.rotation.x = PI / 2; g.add(t); }
  },
  barLight(g, i, M) { const w = i.size[0]; box(g, M.get('nickel'), 0.35, 0.35, 0.12, 0, 0, 0.06, { r: 0.04 }); cyl(g, M.get('glow'), 0.13, 0.13, w - 0.3, 0, 0.17 - (w - 0.3) / 2, 0.24, { rz: PI / 2, cast: false }); for (const s of [-1, 1]) cyl(g, M.get('nickel'), 0.14, 0.14, 0.16, s * (w / 2 - 0.08), 0.09, 0.24, { rz: PI / 2 }); },
  // ---------- floor coverings ----------
  rug(g, i, M) {
    const [w, d] = i.size;
    const m = plane(g, M.get(`rug:${i.style}`), w, d, 0, 0.035, 0, { rx: -PI / 2 });
    m.receiveShadow = true;
    if (!/bokhara|runner|kilim|heriz/.test(i.style)) return;
    const f = M.c('#cbb893', 1);
    for (const s of [-1, 1]) for (let z = -d / 2; z < d / 2; z += 0.09) box(g, f, 0.26, 0.012, 0.035, s * (w / 2 + 0.12), 0.015, z, { ry: Math.sin(z * 40) * 0.3, cast: false });
  },
  // ---------- living-room technology and hearth ----------
  tv(g, i, M) { const [w, h] = i.size; box(g, M.get('iron'), 0.7, 0.9, 0.35, 0, h * 0.3, -0.2); box(g, M.get('iron'), w, h, 0.14, 0, 0, 0.05, { r: 0.03 }); plane(g, M.get('screen'), w - 0.1, h - 0.1, 0, h / 2, 0.123); },
  kindling(g, i, M) { const r = mulberry32(2); for (let k = 0; k < 14; k++) box(g, M.get('wood:#b98a55'), 0.12, 1.2 + r() * 0.5, 0.12, (r() - 0.5) * 0.9, 0, (r() - 0.5) * 0.4, { rz: (r() - 0.5) * 0.2, rx: -0.1 }); for (let k = 0; k < 14; k++) tube(g, M.c('#4c3524', 0.9), [[0.8, 0, 0], [0.8 + (r() - 0.5) * 0.7, 2.4 + r(), (r() - 0.5) * 0.7]], 0.012, { seg: 4 }); },
  bucket(g, i, M) { lathe(g, M.c('#4a5054', 0.5, 0.6), [[0, 0], [0.42, 0], [0.55, 0.8], [0.58, 0.82], [0.5, 0.78], [0, 0.7]]); tube(g, M.get('wood:#8a623b'), [[0.1, 0.5, 0], [-0.7, 1.6, 0.1]], 0.05); },
  // ---------- kitchen ----------
  baseRun(g, i, M) {
    const [w, d] = i.size;
    const m = 'cabinetLow';
    box(g, M.c('#6f6c62', 0.9), w, 0.33, d - 0.3, 0, 0, -0.15);
    box(g, M.c(m, 0.55), w, 2.55, d - 0.08, 0, 0.33, -0.04);
    box(g, M.get('quartz'), w + 0.02, 0.13, d + 0.1, 0, 2.88, 0.05, { r: 0.02 });
    box(g, M.get('quartz'), w, 0.33, 0.06, 0, 3.0, -d / 2 + 0.03);
    const z = d / 2 - 0.05;
    let x = i.start != null ? w / 2 - i.start : w / 2;
    const ws = i.widths ?? i.layout.map(() => (w - (i.start ?? 0)) / i.layout.length);
    i.layout.forEach((k, n) => {
      const q = ws[n];
      const c = x - q / 2;
      if (k === 'dw') { box(g, M.get('steelDark'), q - 0.04, 2.5, 0.1, c, 0.35, z); box(g, M.get('steel'), q - 0.4, 0.07, 0.09, c, 2.5, z + 0.1); } else if (k === 'dr') for (const [y, h] of [[0.36, 0.95], [1.33, 0.75], [2.1, 0.72]]) shaker(g, M, M.c(m, 0.55), q, h, c, y, z, { pull: 'h' });
      else { shaker(g, M, M.c(m, 0.55), q, 1.75, c, 0.36, z, { pull: n % 2 ? 'r' : 'l', top: true }); shaker(g, M, M.c(m, 0.55), q, 0.68, c, 2.14, z, { pull: k === 'sink' ? '' : 'h' }); }
      if (k === 'sink' && i.layout[n - 1] !== 'sink') {
        const sx = c - q / 2;
        box(g, M.get('steel'), 2.7, 0.03, 1.55, sx, 3.0, 0);
        for (const s of [-1, 1]) box(g, M.c('#6d7073', 0.3, 0.8), 1.18, 0.02, 1.25, sx + s * 0.65, 3.035, 0.05);
        tube(g, M.get('chrome'), [[sx, 3.0, -0.6], [sx, 3.95, -0.6], [sx, 4.15, -0.35], [sx, 4.05, 0.0], [sx, 3.85, 0.05]], 0.05, { n: 30 });
        sph(g, M.c('#d8b21f', 0.4), 0.17, sx + 0.8, 3.2, 0.2); cyl(g, M.c('#2b6fb0', 0.3), 0.09, 0.08, 0.6, sx - 1.0, 3.05, -0.5);
      }
      x -= q;
    });
  },
  peninsula(g, i, M) {
    const [w, d] = i.size;
    // Local +z faces east (into the kitchen); seating overhang is on the west side.
    const m = M.c('cabinetLow', 0.55);
    box(g, m, w - 0.35, 2.85, 2.0, 0.17, 0.02, d / 2 - 1.05);
    box(g, m, w - 0.35, 0.42, 0.08, 0.17, 0, d / 2 - 2.08);
    box(g, M.get('quartz'), w, 0.13, d, 0, 2.88, 0, { r: 0.025 });
    const z = d / 2 - 0.04;
    for (const [x, q] of [[-2.27, 1.3], [0.5, 1.2]]) for (const [y, h] of [[0.36, 0.95], [1.33, 0.75], [2.1, 0.72]]) shaker(g, M, m, q, h, x, y, z, { pull: 'h' });
    shaker(g, M, m, 1.45, 2.46, -0.87, 0.36, z);
    box(g, M.get('iron'), 0.55, 0.05, 0.05, -0.87, 2.68, z + 0.16);
    box(g, M.c('#8f9896', 0.5), 1.5, 0.05, 1.0, -0.9, 3.01, 0.5, { r: 0.02 });
    if (i.bar) {
      box(g, m, w - 0.35, 0.62, 0.3, 0.17, 3.0, d / 2 - 2.0);
      box(g, M.get('quartz'), w, 0.13, 1.3, 0, 3.6, d / 2 - 2.35, { r: 0.025 });
    }
  },
  /** Island: drawers and doors on the +z side, seating overhang on the other. */
  island(g, i, M) {
    const [w, d] = i.size;
    const m = M.c(i.color ?? '#3d5254', 0.55);
    const over = 1.0;
    const depth = d - over;
    const z0 = d / 2 - depth / 2;
    box(g, M.c('#4a4a46', 0.9), w - 0.3, 0.33, depth - 0.3, 0, 0, z0);
    box(g, m, w - 0.12, 2.55, depth - 0.1, 0, 0.33, z0);
    box(g, M.get(i.top ?? 'wood:#a5713f'), w + 0.1, 0.16, d + 0.05, 0, 2.88, 0, { r: 0.025 });
    const n = Math.max(2, Math.round(w / 1.7));
    const q = (w - 0.2) / n;
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + 0.1 + q * (k + 0.5);
      if (k === n - 1) for (const [y, h] of [[0.36, 0.95], [1.33, 0.75], [2.1, 0.72]]) shaker(g, M, m, q, h, x, y, d / 2 - 0.05, { pull: 'h' });
      else shaker(g, M, m, q, 2.46, x, 0.36, d / 2 - 0.05, { pull: k % 2 ? 'r' : 'l', top: true });
    }
    lathe(g, M.c('#d8d2c2', 0.4), [[0, 0], [0.3, 0], [0.55, 0.3], [0.52, 0.3], [0.28, 0.05], [0, 0.05]], 0.4, 3.04, 0.1, { seg: 24 });
    for (const [x, z] of [[0.25, 0.1], [0.5, 0.25], [0.5, -0.05]]) sph(g, M.c('#8c9a3a', 0.5), 0.15, x, 3.24, z);
  },
  pendant(g, i, M) {
    const h = i.hang ?? 2.4;
    cyl(g, M.get('iron'), 0.18, 0.18, 0.08, 0, -0.08, 0, { seg: 16 });
    cyl(g, M.get('iron'), 0.018, 0.018, h - 0.6, 0, -h + 0.6, 0, { seg: 6, cast: false });
    lathe(g, M.c('#26292a', 0.45, 0.4), [[0.06, 0.7], [0.1, 0.55], [0.42, 0.2], [0.5, 0], [0.47, 0], [0.38, 0.2], [0.08, 0.5]], 0, -h, 0, { seg: 28, cast: false });
    sph(g, M.get('glow'), 0.15, 0, -h + 0.14, 0, { cast: false });
  },
  openShelf(g, i, M) {
    const [w, d] = i.size;
    const r = mulberry32(4);
    for (const y of [0, 1.25]) {
      box(g, M.get('wood:#a5713f'), w, 0.12, d, 0, y, 0);
      for (const s of [-1, 1]) box(g, M.get('iron'), 0.06, 0.5, 0.06, s * (w / 2 - 0.4), y - 0.42, -d / 2 + 0.05);
      for (let x = -w / 2 + 0.45; x < w / 2 - 0.3; x += 0.62 + r() * 0.3) {
        const c = M.c(['#e6e3d8', '#5e7a78', '#c9b48c', '#8a5a44'][Math.floor(r() * 4)], 0.4);
        if (r() < 0.5) for (let k = 0; k < 4; k++) cyl(g, c, 0.27, 0.16, 0.08, x, y + 0.12 + k * 0.085, 0, { seg: 16 });
        else cyl(g, c, 0.17, 0.14, 0.42 + r() * 0.25, x, y + 0.12, 0, { seg: 16 });
      }
    }
  },
  /** Lean-to roof over the deck. Local +z points away from the house; y = 0 is grade. */
  porchRoof(g, i, M) {
    const [w, d] = i.size;
    const { hi, lo, beamAt } = i;
    const L = Math.hypot(d, hi - lo);
    const a = Math.atan2(hi - lo, d);
    const mid = (hi + lo) / 2;
    const under = (z) => mid - (z / d) * (hi - lo);
    box(g, M.get('roof'), w, 0.1, L, 0, mid + 0.16, 0, { rx: a });
    box(g, M.get('roofBoards'), w - 0.1, 0.14, L - 0.05, 0, mid, 0, { rx: a });
    const s = box(g, M.get('snowTop'), w + 0.1, 0.42, L, 0, mid + 0.25, 0, { rx: a, r: 0.16 });
    s.userData.snow = true;
    const t = M.c('trim', 0.7);
    for (const k of [-1, 1]) box(g, t, 0.14, 0.62, L, k * (w / 2), mid - 0.34, 0, { rx: a });
    box(g, t, w + 0.14, 0.62, 0.14, 0, lo - 0.36, d / 2);
    for (let x = -w / 2 + 1.1; x < w / 2 - 0.4; x += 1.95) box(g, M.get('rafter'), 0.16, 0.5, L - 0.1, x, mid - 0.5, 0, { rx: a });
    box(g, M.get('rafter'), w - 0.3, 0.75, 0.4, 0, under(beamAt) - 1.2, beamAt);
  },
  firePit(g, i, M) {
    const r = mulberry32(12);
    const cols = ['#7d7a73', '#928b7e', '#6a6965', '#a09885'];
    for (let c = 0; c < 3; c++) for (let k = 0; k < 14; k++) {
      const a = ((k + (c % 2) / 2) / 14) * PI * 2;
      box(g, M.c(cols[Math.floor(r() * 4)], 0.95), 0.9 + r() * 0.08, 0.44, 0.6, Math.sin(a) * 2, -0.12 + c * 0.45, Math.cos(a) * 2, { ry: a, r: 0.08 });
    }
    cyl(g, M.c('#191614', 1), 1.72, 1.72, 0.05, 0, 0.45, 0, { seg: 24 });
    for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; tube(g, M.get('barkDark'), [[Math.cos(a) * 1.1, 0.55, Math.sin(a) * 1.1], [0, 1.25, 0]], 0.15, { seg: 7 }); }
    for (let k = 0; k < 9; k++) {
      const a = r() * 6.28;
      const q = r() * 0.6;
      const h = 0.7 + r() * 0.9;
      lathe(g, M.get('flame'), [[0, 0], [0.24, 0.2], [0.17, h * 0.5], [0, h]], Math.cos(a) * q, 0.65, Math.sin(a) * q, { seg: 7, cast: false });
    }
  },
  adirondack(g, i, M) {
    const m = M.get('wood:#8a6a48');
    for (let k = 0; k < 5; k++) box(g, m, 0.36, 2.5, 0.08, (k - 2) * 0.39, 0.7, -0.75, { rx: -0.4 });
    for (let k = 0; k < 5; k++) box(g, m, 1.9, 0.08, 0.33, 0, 1.28 - k * 0.07, 0.75 - k * 0.36);
    for (const s of [-1, 1]) {
      box(g, m, 0.5, 0.08, 2.3, s * 1.12, 1.95, -0.05);
      box(g, m, 0.12, 2.35, 0.36, s * 1.05, -0.4, 0.85);
      box(g, m, 0.12, 2.35, 0.3, s * 1.05, -0.4, -0.75);
    }
    snowCap(g, M, 1.7, 1.4, 0, 1.3, 0.1);
  },
  /** Low native shrub: a shell of small leaves that shades as one soft clump. */
  shrub(g, i, M) {
    const r = mulberry32(i.seed ?? 3);
    const s = i.s ?? 1;
    const p = [];
    const n = [];
    for (let k = 0; k < 520; k++) {
      const a = r() * PI * 2;
      const u = r();
      const q = 0.62 + r() * 0.42;
      const v = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - u * u), u, Math.sin(a) * Math.sqrt(1 - u * u));
      const c = v.clone().multiply(new THREE.Vector3(1.55 * s * q, 1.7 * s * q, 1.45 * s * q));
      const l = 0.1 + r() * 0.13;
      for (let j = 0; j < 3; j++) { p.push(c.x + (r() - 0.5) * l * 2.6, c.y - 0.2 + (r() - 0.5) * l * 2.6, c.z + (r() - 0.5) * l * 2.6); n.push(v.x, v.y + 0.35, v.z); }
    }
    leafMesh(g, M.get('leafShrub'), p, n);
    sph(g, M.c('#3a3b2a', 1), 0.8 * s, 0, 0, 0, { s: [1.45, 1.35, 1.35] });
    snowCap(g, M, 1.9 * s, 1.7 * s, 0, 1.2 * s, 0);
  },
  grassClump(g, i, M) {
    const r = mulberry32(i.seed ?? 5);
    const p = [];
    const n = [];
    for (let k = 0; k < 110; k++) {
      const a = r() * PI * 2;
      const h = (1.5 + r() * 1.4) * (i.s ?? 1);
      const o = 0.3 + r() * 1.0;
      const w = 0.035;
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.push(c * 0.2 - s * w, -0.3, s * 0.2 + c * w, c * 0.2 + s * w, -0.3, s * 0.2 - c * w, c * o, h, s * o);
      for (let j = 0; j < 3; j++) n.push(c * 0.5, 0.8, s * 0.5);
    }
    leafMesh(g, M.get('grassTuft'), p, n);
  },
  /** Quaking aspen. Leaves only show while there is no snow. */
  aspen(g, i, M) {
    const r = mulberry32(i.seed ?? 8);
    const h = i.h;
    const m = M.c('#d9d6c8', 0.85);
    tube(g, m, [[0, -0.5, 0], [0.15, h * 0.4, 0.1], [0.05, h * 0.95, 0]], 0.2 + h * 0.008, { seg: 9, n: 12 });
    for (let k = 0; k < 9; k++) box(g, M.c('#2d2a26', 0.95), 0.32, 0.08, 0.1, 0.05 + k * 0.01, 1 + (k * h) / 16, 0.24, { cast: false });
    const p = [];
    const n = [];
    for (let k = 0; k < 13; k++) {
      const t = 0.38 + (k / 13) * 0.56;
      const a = k * 2.4;
      const L = (1 - t) * h * 0.28 + 1.1;
      const e = [Math.cos(a) * L, t * h + L * 0.75, Math.sin(a) * L];
      tube(g, m, [[0.08, t * h, 0.04], e], 0.05, { seg: 4 });
      for (let q = 0; q < 95; q++) {
        const f = 0.35 + r() * 0.75;
        const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(2.6);
        const c = [e[0] * f + v.x, t * h + (e[1] - t * h) * f + v.y, e[2] * f + v.z];
        const d = new THREE.Vector3(c[0], 1.2, c[2]).normalize();
        for (let j = 0; j < 3; j++) { p.push(c[0] + (r() - 0.5) * 0.55, c[1] + (r() - 0.5) * 0.55, c[2] + (r() - 0.5) * 0.55); n.push(d.x, d.y, d.z); }
      }
    }
    leafMesh(g, M.get('leafAspen'), p, n).userData.dry = true;
  },
  upperRun(g, i, M) {
    const [w, d, h] = i.size;
    const top = 7.98;
    const y = top - 0.5 - h;
    const m = M.c('cabinet', 0.5);
    box(g, m, w, h, d, 0, y, 0);
    box(g, m, w + 0.05, 0.5, d + 0.05, 0, top - 0.5, 0);
    extrude(g, m, [[0, 0], [0.22, 0.24], [0.22, 0.3], [0, 0.3]], w, d / 2, top - 0.3, 0, { ry: -PI / 2 }).position.set(0, top - 0.3, d / 2 + 0.02);
    for (let k = 0; k < i.doors; k++) shaker(g, M, m, w / i.doors, h, -w / 2 + (w / i.doors) * (k + 0.5), y, d / 2 + 0.01, { pull: k % 2 ? 'l' : 'r' });
  },
  valance(g, i, M) {
    const [w, t] = i.size;
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 1.0);
    s.lineTo(-w / 2, 0);
    s.quadraticCurveTo(-w * 0.42, -0.05, -w * 0.38, 0.22);
    s.quadraticCurveTo(-w * 0.2, 0.36, 0, 0.24);
    s.quadraticCurveTo(w * 0.2, 0.36, w * 0.38, 0.22);
    s.quadraticCurveTo(w * 0.42, -0.05, w / 2, 0);
    s.lineTo(w / 2, 1.0);
    extrude(g, M.c('cabinet', 0.5), s, t, 0, 6.98, 0);
    box(g, M.c('cabinet', 0.5), w, 0.5, 1.0, 0, 7.48, -0.55);
  },
  hood(g, i, M) {
    const [w, d, h] = i.size;
    const m = M.c('cabinet', 0.5);
    const y = 7.48 - h;
    box(g, m, w, h - 0.95, d, 0, y + 0.95, 0);
    box(g, m, w, 0.5, d + 0.05, 0, 7.48, 0);
    for (const s of [-1, 1]) shaker(g, M, m, w / 2, h - 0.95, (s * w) / 4, y + 0.95, d / 2 + 0.01, { pull: s < 0 ? 'r' : 'l' });
    box(g, M.get('steel'), w, 0.38, d + 0.5, 0, y + 0.55, 0.25);
    box(g, M.get('steel'), w, y + 0.55 - 3.1, 0.04, 0, 3.1, -d / 2 + 0.02);
    box(g, M.get('steel'), w - 0.3, 0.05, 0.35, 0, 4.75, -d / 2 + 0.2);
    for (let k = 0; k < 5; k++) cyl(g, M.c('#2c2523', 0.5), 0.08, 0.08, 0.28, -0.6 + k * 0.28, 4.8, -d / 2 + 0.2, { seg: 10 });
  },
  range(g, i, M) {
    const [w, d] = i.size;
    const s = M.get('steel');
    box(g, M.get('steelDark'), w - 0.03, 2.9, d, 0, 0.08, 0);
    box(g, s, w - 0.05, 0.6, 0.08, 0, 0.2, d / 2);
    box(g, s, w - 0.05, 1.6, 0.1, 0, 0.88, d / 2);
    box(g, M.get('glassDark'), w - 0.55, 0.95, 0.03, 0, 1.12, d / 2 + 0.06);
    for (const y of [0.68, 2.3]) box(g, M.get('chrome'), w - 0.4, 0.07, 0.07, 0, y, d / 2 + 0.18, { r: 0.03 });
    box(g, s, w - 0.03, 0.4, 0.2, 0, 2.55, d / 2, { rx: -0.25 });
    for (let k = 0; k < 5; k++) cyl(g, M.get('chrome'), 0.09, 0.08, 0.13, -0.95 + k * 0.475, 2.68, d / 2 + 0.17, { rx: PI / 2, seg: 14 });
    box(g, M.get('iron'), w - 0.1, 0.05, d - 0.2, 0, 2.98, -0.05);
    for (const x of [-0.8, 0, 0.8]) { for (const z of [-0.5, 0, 0.5]) box(g, M.get('iron'), 0.7, 0.06, 0.05, x, 3.05, z); for (const e of [-0.33, 0.33]) box(g, M.get('iron'), 0.05, 0.06, 1.5, x + e, 3.05, 0); }
    box(g, M.get('fabric:#d9d8d2'), 0.55, 1.0, 0.05, 0.25, 1.35, d / 2 + 0.24);
  },
  fridge(g, i, M) {
    const [w, d] = i.size;
    const wh = M.c('cabinet', 0.5);
    const s = M.get('steel');
    for (const q of [-1, 1]) box(g, wh, 0.12, 7.95, 2.45, q * (w / 2 + 0.1), 0, -d / 2 + 1.23);
    box(g, wh, w + 0.3, 1.75, 2.4, 0, 6.2, -d / 2 + 1.2);
    if (i.backed) box(g, wh, w + 0.32, 7.95, 0.08, 0, 0, -d / 2 - 0.03);
    for (const q of [-1, 1]) shaker(g, M, wh, w / 2, 1.3, (q * w) / 4, 6.22, -d / 2 + 2.42, { pull: q < 0 ? 'r' : 'l' });
    box(g, M.get('steelDark'), w - 0.1, 5.7, d - 0.35, 0, 0.08, -0.17);
    // Side-by-side doors; the narrower freezer door (viewer's left) carries the dispenser.
    const split = -w * 0.06;
    for (const [x0, x1] of [[-w / 2 + 0.03, split - 0.015], [split + 0.015, w / 2 - 0.03]]) box(g, s, x1 - x0, 5.62, 0.22, (x0 + x1) / 2, 0.16, d / 2 - 0.22, { r: 0.05 });
    for (const q of [-1, 1]) tube(g, M.get('chrome'), [[split + q * 0.12, 1.5, d / 2 - 0.08], [split + q * 0.13, 1.85, d / 2 + 0.12], [split + q * 0.14, 3.2, d / 2 + 0.2], [split + q * 0.13, 4.6, d / 2 + 0.12], [split + q * 0.12, 4.95, d / 2 - 0.08]], 0.05);
    const cx = (-w / 2 + split) / 2;
    box(g, M.get('glassDark'), 0.86, 1.65, 0.04, cx, 2.5, d / 2 - 0.1);
    box(g, M.get('steelDark'), 0.6, 1.05, 0.03, cx + 0.1, 2.6, d / 2 - 0.07);
  },
  coffeeNook(g, i, M) {
    const [w, d] = i.size;
    const wh = M.c('cabinet', 0.5);
    const lo = M.c('cabinetLow', 0.55);
    box(g, lo, w, 2.85, d - 0.25, 0, 0.05, -0.12);
    for (const [y, h] of [[0.36, 1.0], [1.38, 0.8], [2.2, 0.62]]) shaker(g, M, lo, w - 0.04, h, 0, y, d / 2 - 0.22, { pull: 'h' });
    box(g, M.get('granite'), w, 0.12, d - 0.05, 0, 2.9, 0);
    box(g, wh, w, 0.1, d - 0.4, 0, 4.55, -0.15);
    box(g, M.get('steel'), 1.75, 0.95, 1.2, 0, 4.66, 0.1, { r: 0.03 });
    box(g, M.get('glassDark'), 1.25, 0.72, 0.03, -0.18, 4.78, 0.72);
    box(g, wh, w, 2.25, d - 0.3, 0, 5.72, -0.1);
    for (const s of [-1, 1]) shaker(g, M, wh, w / 2, 1.6, (s * w) / 4, 5.75, d / 2 - 0.24, { pull: s < 0 ? 'r' : 'l' });
    cyl(g, M.get('chrome'), 0.26, 0.17, 0.75, 0.1, 3.02, 0.2); cyl(g, M.get('iron'), 0.3, 0.26, 1.0, -0.7, 3.02, 0); cyl(g, M.get('iron'), 0.2, 0.2, 0.75, 0.6, 3.02, -0.1); cyl(g, M.get('chrome'), 0.06, 0.06, 0.8, 0.95, 3.02, 0.3);
  },
  counterItems(g, i, M) {
    const c = M.c('#d9cba8', 0.35);
    for (const [x, z, r, h] of [[1.7, 0.2, 0.24, 0.62], [1.5, 0.65, 0.16, 0.42], [1.9, 0.75, 0.16, 0.32]]) { cyl(g, c, r, r * 0.9, h, x, 0, z); cyl(g, M.c('#8a4a34', 0.5), r * 1.01, r * 1.01, 0.05, x, h * 0.6, z); }
    for (let k = 0; k < 7; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 6), M.get('iron')); t.position.set(0.7 + (k % 3) * 0.3 + (k > 2 ? 0.15 : 0), 0.18 + Math.floor(k / 3) * 0.28, 0.1); g.add(t); }
    leaves(g, M.c('#5a3a4a', 0.9), 24, 0.5, 1.2, 0.75, 0.1, 5, 0.5); cyl(g, M.c('#7a3a1c', 0.2), 0.1, 0.05, 0.75, -0.1, 0, 0.1); cyl(g, M.get('iron'), 0.15, 0.15, 0.55, -9.4, 0, 0.3);
    box(g, M.c('#b9bcbd', 0.4), 0.42, 0.5, 0.08, 2.4, 0, 0.8, { rx: -0.2 });
  },
  basketRack(g, i, M) { const k = M.get('iron'); for (const s of [-1, 1]) tube(g, k, [[s * 0.55, 0, 0], [s * 0.55, 3.8, 0], [s * 0.4, 4.05, 0], [0, 4.1, 0]], 0.03, { tension: 0.2 }); for (const y of [0.45, 1.5, 2.55, 3.3]) { lathe(g, M.c('#26272a', 0.6, 0.4), [[0.2, 0], [0.48, 0.12], [0.52, 0.4]], 0, y, 0.1).material.side = THREE.DoubleSide; for (let n = 0; n < 4; n++) sph(g, M.c(y > 2 ? '#d08a22' : '#8d3a2c', 0.6), 0.14, Math.cos(n * 1.6) * 0.22, y + 0.25, 0.1 + Math.sin(n * 1.6) * 0.2, { seg: 10 }); } box(g, M.get('fabric:#5f9c93'), 0.7, 0.85, 0.12, 0, 3.4, 0.18, { r: 0.05 }); },
  bin(g, i, M) { const [w, d, h] = i.size; box(g, i.steel ? M.get('steel') : M.c(i.color, 0.5), w, h - 0.1, d, 0, 0, 0, { r: 0.12 }); box(g, M.get('iron'), w + 0.02, 0.12, d + 0.02, 0, h - 0.14, 0, { r: 0.05 }); },
  // ---------- bathrooms ----------
  toilet(g, i, M) {
    const p = M.get('porcelain');
    lathe(g, p, [[0, 0], [0.42, 0], [0.36, 0.3], [0.4, 0.75], [0.62, 1.2], [0.64, 1.32], [0, 1.32]], 0, 0, 0.3, { s: [0.95, 1, 1.25], seg: 32 });
    cyl(g, p, 0.62, 0.6, 0.1, 0, 1.32, 0.32, { s: [0.98, 1, 1.22], seg: 36 });
    box(g, p, 0.9, 1.25, 0.6, 0, 0.1, -0.55, { r: 0.1 });
    box(g, p, 1.5, 1.2, 0.62, 0, 1.25, -0.72, { r: 0.08 });
    box(g, p, 1.6, 0.12, 0.72, 0, 2.44, -0.72, { r: 0.05 });
    if (i.shelf) {
      const k = M.get('iron');
      for (const s of [-1, 1]) tube(g, k, [[s * 1.05, 0, -0.4], [s * 0.98, 5.2, -1.0]], 0.05, { seg: 4 });
      for (const y of [2.95, 3.75, 4.6]) box(g, M.get('wood:#3a1d12'), 2.0, 0.08, 0.75 - (y - 2.95) * 0.12, 0, y, -0.72 - (y - 3) * 0.05);
      for (const y of [3.03, 3.83]) box(g, M.get('fabric:#3a3632'), 1.0, 0.5, 0.5, 0.1, y, -0.72, { r: 0.03 });
      cyl(g, M.get('porcelain'), 0.18, 0.27, 0.5, 0.25, 4.68, -0.8); leaves(g, M.c('#35592f', 0.8), 40, 0.8, 0.25, 5.1, -0.8, 14, 0.5);
    }
  },
  consoleSink(g, i, M) {
    const [w, d] = i.size;
    box(g, M.get('porcelain'), w, 0.42, d, 0, 2.55, 0, { r: 0.05 });
    box(g, M.c('#dcdcd8', 0.2), w - 0.5, 0.03, d - 0.55, 0, 2.955, 0.08, { r: 0.01 });
    const k = M.get('iron');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, k, 0.12, 2.55, 0.12, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1));
    for (const y of [0.35, 1.9]) for (const sz of [-1, 1]) box(g, k, w - 0.2, 0.1, 0.08, 0, y, sz * (d / 2 - 0.1));
    box(g, k, w - 0.2, 0.05, d - 0.2, 0, 0.4, 0);
    for (const s of [-1, 1]) box(g, M.get('fabric:#5b554c'), 1.05, 0.7, 1.1, s * 0.6, 0.46, 0, { r: 0.04 });
    box(g, k, 0.14, 0.6, 0.14, 0, 2.97, -d / 2 + 0.25); box(g, k, 0.13, 0.1, 0.55, 0, 3.4, -d / 2 + 0.45);
  },
  vanity(g, i, M) {
    const [w, d] = i.size;
    const m = M.c('#a8a08d', 0.55);
    box(g, m, w, 2.35, d - 0.1, 0, 0.2, -0.05);
    for (let k = 0; k < 4; k++) { const q = w / 4; shaker(g, M, m, q, 1.5, -w / 2 + q * (k + 0.5), 0.25, d / 2 - 0.1); shaker(g, M, m, q, 0.65, -w / 2 + q * (k + 0.5), 1.82, d / 2 - 0.1); }
    box(g, M.c('#dcdad3', 0.4), w + 0.05, 0.12, d + 0.08, 0, 2.55, 0.03, { r: 0.02 });
    box(g, M.c('#dcdad3', 0.4), w, 0.33, 0.07, 0, 2.66, -d / 2 + 0.05);
    lathe(g, M.get('porcelain'), [[0, 0.02], [0.4, 0.03], [0.62, 0.07], [0.68, 0.06], [0.68, 0]], -w * 0.18, 2.67, 0.05, { s: [1.05, 1, 0.85], seg: 36 });
    tube(g, M.get('chrome'), [[-w * 0.18, 2.67, -0.62], [-w * 0.18, 3.05, -0.6], [-w * 0.18, 3.0, -0.25]], 0.045);
    for (const s of [-1, 1]) sph(g, M.get('chrome'), 0.09, -w * 0.18 + s * 0.3, 2.8, -0.6);
  },
  tub(g, i, M) {
    const [w, d] = i.size;
    const p = M.get('porcelain');
    box(g, p, w, 1.35, 0.22, 0, 0, d / 2 - 0.11, { r: 0.05 }); box(g, p, w, 1.35, 0.2, 0, 0, -d / 2 + 0.1); for (const s of [-1, 1]) box(g, p, 0.25, 1.35, d, s * (w / 2 - 0.12), 0, 0);
    box(g, p, w, 0.4, d, 0, 0, 0);
    for (const [ww, x, z, ry] of [[w, 0, -d / 2 + 0.02, 0], [d, -w / 2 + 0.02, 0, PI / 2], [d, w / 2 - 0.02, 0, -PI / 2]]) plane(g, M.c('#ecebe6', 0.3), ww, 5.2, x, 3.95, z, { ry });
    endPanels(g, i, M, 6.55);
    if (!i.curtain) return;
    tube(g, M.get('chrome'), [[-w / 2, 6.6, d / 2], [w / 2, 6.6, d / 2]], 0.04);
    const geo = new THREE.PlaneGeometry(w - 0.1, 6.2, 90, 1);
    const q = geo.attributes.position;
    for (let n = 0; n < q.count; n++) q.setZ(n, Math.sin(q.getX(n) * 8) * 0.09 + Math.sin(q.getX(n) * 13) * 0.03);
    geo.computeVertexNormals();
    const c = new THREE.Mesh(geo, M.get('fabric:#e5e6e6'));
    c.material.side = THREE.DoubleSide;
    scaleUV(geo, c.material, w, 6.2);
    c.position.set(0, 3.45, d / 2 + 0.18);
    c.castShadow = c.receiveShadow = true;
    g.add(c);
  },
  shower(g, i, M) {
    const [w, d] = i.size;
    const p = M.get('porcelain');
    box(g, p, w, 0.45, d, 0, 0, 0, { r: 0.04 });
    for (const [ww, x, z, ry] of [[w, 0, -d / 2 + 0.03, 0], [d, -w / 2 + 0.03, 0, PI / 2], [d, w / 2 - 0.03, 0, -PI / 2]]) plane(g, p, ww, 6.6, x, 3.7, z, { ry });
    for (const s of [-1, 1]) box(g, p, 0.35, 7.0, 0.3, s * (w / 2 - 0.17), 0, d / 2 - 0.12, { r: 0.06 });
    endPanels(g, i, M, 7);
    box(g, M.get('glassShower'), w - 0.7, 5.6, 0.04, 0, 0.55, d / 2 - 0.1);
    for (const y of [0.45, 6.1]) box(g, M.get('chrome'), w - 0.65, 0.08, 0.1, 0, y, d / 2 - 0.1);
    for (const s of [-1, 0, 1]) box(g, M.get('chrome'), 0.07, 5.7, 0.09, s * (w / 2 - 0.36), 0.5, d / 2 - 0.1);
    box(g, M.get('fabric:#6f6f6d'), 1.5, 1.7, 0.14, 0.7, 4.3, d / 2 + 0.02, { r: 0.06 });
    tube(g, M.get('chrome'), [[-w / 2 + 0.1, 6.3, 0], [-w / 2 + 0.6, 6.4, 0], [-w / 2 + 0.75, 6.2, 0]], 0.04);
  },
  /** Walk-in tiled shower open at the front. `window` = [x, width, sill, head] leaves a gap in the back tiling. */
  tileShower(g, i, M) {
    const [w, d] = i.size;
    const t = M.get('showerTile');
    const chrome = M.get('chrome');
    const top = 7.4;
    box(g, M.get('floorTile'), w, 0.12, d, 0, 0, 0);
    box(g, M.c('#dcdad3', 0.4), w, 0.38, 0.35, 0, 0, d / 2 - 0.17);
    for (const s of [-1, 1]) box(g, t, 0.05, top, d, s * (w / 2 - 0.025), 0, 0);
    const back = (x0, x1, y0, y1) => box(g, t, x1 - x0, y1 - y0, 0.05, (x0 + x1) / 2, y0, -d / 2 + 0.025);
    if (i.window) {
      const [c, ww, sill, head] = i.window;
      back(-w / 2, c - ww / 2, 0, top); back(c + ww / 2, w / 2, 0, top);
      back(c - ww / 2, c + ww / 2, 0, sill); back(c - ww / 2, c + ww / 2, head, top);
    } else back(-w / 2, w / 2, 0, top);
    endPanels(g, i, M, 7);
    const gw = w * 0.55;
    box(g, M.get('glass'), gw, 6.2, 0.04, -w / 2 + gw / 2, 0.38, d / 2 - 0.17);
    box(g, chrome, 0.06, 6.2, 0.08, -w / 2 + gw, 0.38, d / 2 - 0.17);
    box(g, chrome, gw, 0.06, 0.08, -w / 2 + gw / 2, 6.55, d / 2 - 0.17);
    tube(g, chrome, [[-w / 2 + 0.05, 6.5, -0.2], [-w / 2 + 0.7, 6.65, -0.2], [-w / 2 + 0.95, 6.4, -0.2]], 0.045);
    cyl(g, chrome, 0.32, 0.12, 0.12, -w / 2 + 0.95, 6.25, -0.2);
    cyl(g, chrome, 0.2, 0.2, 0.08, -w / 2 + 0.09, 3.7, -0.2, { rz: PI / 2 });
  },
  /** Shelf over a hanging rail with clothes. Backs onto a wall. */
  closetRod(g, i, M) {
    const [w, d] = i.size;
    const r = mulberry32(Math.round(w * 10));
    box(g, M.c('doorWhite', 0.6), w, 0.08, d, 0, 5.8, 0);
    tube(g, M.get('steel'), [[-w / 2, 5.4, 0], [w / 2, 5.4, 0]], 0.05);
    const cloth = ['#3d4a5c', '#8c8478', '#6b2f36', '#d6d1c6', '#4f5b46', '#2b2c30', '#a58d6d'];
    for (let x = -w / 2 + 0.3; x < w / 2 - 0.3; x += 0.2 + r() * 0.12) {
      if (r() < 0.22) continue;
      const h = 2.3 + r() * 1.7;
      box(g, M.get(`fabric:${cloth[Math.floor(r() * 7)]}`), 0.13, h, d * 0.72, x, 5.25 - h, 0, { r: 0.05 });
    }
    for (let x = -w / 2 + 0.8; x < w / 2 - 0.7; x += 1.7) box(g, M.get(`fabric:${cloth[Math.floor(r() * 7)]}`), 1.1, 0.35 + r() * 0.4, d * 0.7, x, 5.88, 0, { r: 0.08 });
  },
  /** Flat porch ceiling with a beam along its open front (y = 0 is the underside). */
  entrySoffit(g, i, M) {
    const [w, d] = i.size;
    box(g, M.get('soffit'), w, 0.08, d, 0, 0, 0);
    box(g, M.c('trim', 0.7), w, 0.75, 0.4, 0, -0.67, d / 2 - 0.2);
  },
  washerDryer(g, i, M) {
    const [w, d] = i.size;
    const m = M.c('#2f3035', 0.32, 0.65);
    for (const y of [0.05, 3.3]) {
      box(g, m, w, 3.2, d, 0, y, 0, { r: 0.06 });
      const z = d / 2;
      const py = y > 1 ? y + 2.62 : y + 2.62;
      box(g, M.get('glassDark'), w - 0.1, 0.42, 0.03, 0, py, z + 0.005);
      cyl(g, M.get('chrome'), 0.13, 0.12, 0.1, 0.05, py + 0.08, z + 0.05, { rx: PI / 2 });
      const cy = y + 1.45;
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.08, 14, 56), M.get('steelDark'));
      t.position.set(0, cy, z + 0.05);
      g.add(t);
      sph(g, M.get('glassDark'), 0.84, 0, cy, z - 0.02, { s: [1, 1, 0.24], seg: 32 });
    }
    box(g, M.get('fabric:#6d655a'), 1.5, 0.7, 1.1, -0.1, 6.52, 0.1, { r: 0.04 });
  },
  coatBench(g, i, M) {
    const [w, d] = i.size;
    const m = M.c('cabinetLow', 0.55);
    box(g, m, w, 1.4, d, 0, 0.12, 0);
    for (const s of [-1, 1]) shaker(g, M, m, w / 2 - 0.05, 1.15, (s * w) / 4, 0.25, d / 2 + 0.01, { pull: s < 0 ? 'r' : 'l', top: true });
    box(g, M.get('fabric:#6c6250'), w, 0.24, d, 0, 1.52, 0, { r: 0.08 });
    const k = M.c('#1c1b1b', 0.6);
    const z = -d / 2 + 0.25;
    box(g, k, w, 0.09, 0.62, 0, 5.4, z + 0.05); box(g, k, w, 0.6, 0.08, 0, 5.0, -d / 2 + 0.05); box(g, k, w, 0.3, 0.05, 0, 5.45, z + 0.35);
    ['#15161c', '#7d1f33', '#4b4a38', '#5a5b41', '#182539', '#1a2436'].forEach((c, n) => {
      const x = -w / 2 + 0.3 + n * 0.55;
      const cg = new THREE.CylinderGeometry(0.1, 0.34, 2.5, 22, 12);
      const cp = cg.attributes.position;
      for (let q = 0; q < cp.count; q++) {
        const a = Math.atan2(cp.getZ(q), cp.getX(q));
        const t = 0.5 - cp.getY(q) / 2.5;
        const k = Math.min(1, 0.45 + Math.sqrt(t) * 1.1) * (1 + Math.sin(a * 5 + n * 2 + t * 2) * 0.13 * t);
        cp.setXYZ(q, Math.cos(a) * 0.34 * k, cp.getY(q), Math.sin(a) * 0.24 * k);
      }
      cg.computeVertexNormals();
      const coat = new THREE.Mesh(cg, M.get(`fabric:${c}`));
      coat.position.set(x, 3.75 + (n % 3) * 0.12, -d / 2 + 0.36);
      coat.castShadow = true;
      g.add(coat);
    });
    for (const [x, c] of [[-1.35, '#16202e'], [-1.05, '#16202e'], [-0.5, '#51493a'], [-0.2, '#51493a']]) { cyl(g, M.c(c, 0.8), 0.15, 0.18, 0.85, x, 0, d / 2 + 0.35, { seg: 14 }); box(g, M.c(c, 0.8), 0.3, 0.25, 0.75, x, 0, d / 2 + 0.55, { r: 0.1 }); }
    box(g, M.get('fabric:#e8e8e6'), 1.4, 0.3, 0.8, 0.85, 1.76, 0, { r: 0.13 });
  },
  towelBar(g, i, M) { const w = i.size[0]; tube(g, M.get('chrome'), [[-w / 2, 0, 0.25], [w / 2, 0, 0.25]], 0.035); for (const s of [-1, 1]) box(g, M.get('chrome'), 0.15, 0.15, 0.28, (s * w) / 2, -0.07, 0.13); for (const [x, q] of [[-0.45, 1.1], [0.65, 0.8]]) box(g, M.get('fabric:#d6d1c6'), q, 1.9, 0.16, x, -1.85, 0.25, { r: 0.07 }); },
  doorLeaf(g, i, M) { const w = i.size[0]; box(g, M.c('doorWhite', 0.5), w, 6.6, 0.12, w / 2, 0.03, 0); box(g, M.c('#d8d7d0', 0.5), w - 0.75, 5.5, 0.02, w / 2, 0.65, 0.06); box(g, M.get('steelDark'), 0.42, 0.06, 0.06, 0.4, 3.0, 0.17, { r: 0.02 }); box(g, M.get('steelDark'), 0.16, 0.2, 0.06, 0.22, 2.93, 0.08); },
  // ---------- garage ----------
  firewood(g, i, M) {
    const [w, d, h] = i.size;
    const r = mulberry32(3);
    const m = M.get('firewood');
    box(g, m, w - 0.2, h * 0.86, d - 0.25, 0, 0.35, 0);
    const c = ['#c49a63', '#a87b48', '#d6b37f', '#8e6237'];
    for (let k = 0; k < 150; k++) {
      const x = (r() - 0.5) * (w - 0.4);
      const y = 0.35 + r() * (h * (0.8 + 0.2 * Math.sin(x)));
      const R = 0.17 + r() * 0.13;
      cyl(g, M.c(c[k % 4], 0.95), R, R, d + r() * 0.3, x, y - d / 2, 0, { rx: PI / 2, seg: 3 + (k % 3), ry: r() * 3 });
    }
    for (const s of [-1, 1]) { tube(g, M.get('iron'), [[(s * w) / 2, 0, -d / 2], [(s * w) / 2, h + 0.5, 0], [(s * w) / 2, 0, d / 2]], 0.05, { straight: true, n: 12 }); }
    leaves(g, M.c('#5c6e4c', 1), 70, 0.85, -w / 2 + 1.7, h * 0.95, 0, 22, 0.5);
  },
  kayak(g, i, M) {
    const geo = new THREE.SphereGeometry(1, 40, 20);
    geo.scale(1.12, 4.75, 0.55);
    const p = geo.attributes.position;
    for (let n = 0; n < p.count; n++) { const t = p.getY(n) / 4.75; p.setX(n, p.getX(n) * (1 - 0.35 * t ** 4)); p.setZ(n, p.getZ(n) - t * t * 0.25); }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, M.c('#d9531c', 0.38));
    m.position.set(0, 4.8, 0);
    m.rotation.x = -0.07;
    m.castShadow = true;
    g.add(m);
    sph(g, M.c('#1a1512', 0.8), 1, 0, 4.6, 0.38, { s: [0.68, 1.5, 0.24], seg: 28 });
    sph(g, M.c('#c04512', 0.5), 1, 0, 3.6, 0.42, { s: [0.45, 0.5, 0.25] });
    for (const y of [7.2, 8.0]) tube(g, M.get('iron'), [[-0.6, y, 0.35], [0.6, y - 0.6, 0.35]], 0.02);
  },
  cartBin(g, i, M) {
    const m = M.c(i.color, 0.6);
    if (i.round) { cyl(g, m, 0.75, 0.95, 2.6, 0, 0, 0, { seg: 28 }); cyl(g, m, 1.05, 0.9, 0.3, 0, 2.6, 0, { seg: 28 }); const s = cyl(g, M.get('snowTop'), 0.85, 0.7, 0.12, 0, 2.9, 0); s.userData.snow = true; return; }
    extrude(g, m, [[-0.95, 0.2], [0.75, 0.2], [1.15, 3.3], [-1.1, 3.3]], 1.95, 0, 0, 0, { ry: -PI / 2, bevel: 0.05 });
    box(g, m, 2.15, 0.2, 2.5, 0, 3.3, 0.05, { r: 0.07 });
    for (const s of [-1, 1]) cyl(g, M.get('tire'), 0.45, 0.45, 0.2, s * 0.95, 0.35, -0.85, { rz: PI / 2 });
  },
  tote(g, i, M) { box(g, M.c('#17181a', 0.6), 2.5, 1.05, 1.6, 0, 0, 0, { r: 0.08 }); box(g, M.c('#d8b318', 0.5), 2.7, 0.18, 1.8, 0, 1.05, 0, { r: 0.05 }); },
  wireShelf(g, i, M) { const [w, d, h] = i.size; const k = M.c('#1b1c1e', 0.6); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, k, 0.12, h, 0.12, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06)); for (let n = 0; n < 5; n++) box(g, k, w, 0.1, d, 0, 0.3 + (n * (h - 0.4)) / 4, 0); box(g, M.get('fabric:#bdb6a2'), w - 0.4, 0.4, d + 0.4, 0, 3.15, 0.1, { r: 0.12 }); box(g, M.get('fabric:#1f6a76'), w - 0.6, 0.55, d - 0.2, 0, h, 0, { r: 0.2 }); box(g, M.c('#a39a86'), 1.6, 0.9, 1.1, -0.5, 1.75, 0); },
  wallShelf(g, i, M) { const [w, d] = i.size; box(g, M.get('stud'), w, 0.1, d, 0, 0, 0); const r = mulberry32(6); for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.42) { const h = 0.4 + r() * 0.5; const c = M.c(['#e8e6df', '#2f57a0', '#c9a12c', '#d8d3c4', '#7f1f2a', '#8a8d90'][Math.floor(r() * 6)], 0.5); if (r() > 0.5) cyl(g, c, 0.15, 0.13, h, x, 0.1, 0); else box(g, c, 0.32, h, 0.4, x, 0.1, 0); } },
  landing(g, i, M) { const [w, d, h] = i.size; box(g, M.get('stud'), w, h - 0.08, d, 0, 0, 0); box(g, M.c('#8d9296', 0.4, 0.8), w + 0.05, 0.08, d + 0.05, 0, h - 0.08, 0); },
  opener(g, i, M) { box(g, M.get('iron'), 1.1, 0.55, 1.5, 0, 0, 0, { r: 0.08 }); for (const s of [-1, 1]) sph(g, M.get('glow'), 0.28, s * 0.42, -0.02, 0.35, { s: [1, 0.6, 1.2], cast: false }); box(g, M.get('iron'), 0.12, 0.1, 9, 0, 0.42, 5); for (const s of [-1, 1]) box(g, M.get('steel'), 0.05, 1.1, 0.05, s * 0.5, 0.5, -0.4); },
  // ---------- yard and exterior ----------
  propaneTank(g, i, M) {
    const w = M.c('#e9ebec', 0.38);
    lathe(g, w, [[0, 0.15], [0.9, 0.18], [1.18, 0.45], [1.24, 0.8], [1.24, 3.5], [1.14, 3.9], [0.8, 4.2], [0.3, 4.32], [0, 4.32]], 0, -0.4, 0, { seg: 40 });
    cyl(g, w, 1.05, 1.05, 0.35, 0, -0.45, 0, { seg: 36 });
    cyl(g, w, 0.66, 0.66, 0.7, 0, 3.75, 0, { open: true, seg: 32 }).material.side = THREE.DoubleSide;
    cyl(g, M.get('brass'), 0.12, 0.12, 0.4, 0, 3.85, 0);
    const s = cyl(g, M.get('snowTop'), 0.72, 0.6, 0.16, 0, 4.4, 0);
    s.userData.snow = true;
  },
  snowyCedar(g, i, M) {
    const h = i.h;
    cyl(g, M.get('bark'), 0.3, 0.2, h * 0.55, 0, -0.5, 0, { seg: 12 });
    const c = crownMesh(M, { seed: 5, whorls: 26, per: 8, bare: 0, radius: 0.32, droop: 0.35, card: 0.22 }, h * 0.7, 1);
    c.position.y = h * 0.29;
    g.add(c);
  },
  bareTree(g, i, M) {
    const r = mulberry32(19);
    const m = M.get('barkDark');
    const sn = [];
    const grow = (x, y, z, dx, dy, dz, l, rad, n) => {
      const e = [x + dx * l, y + dy * l, z + dz * l];
      tube(g, m, [[x, y, z], e], rad, { seg: 5 });
      if (n < 3) sn.push([[x, y + rad * 1.3, z], [e[0], e[1] + rad * 1.3, e[2]], rad * 1.15]);
      if (n) for (let k = 0; k < 3; k++) { const a = r() * 6.28; const s = 0.8; const v = new THREE.Vector3(dx + Math.cos(a) * s, dy * 0.75 + 0.12 + r() * 0.2, dz + Math.sin(a) * s).normalize(); grow(...e, v.x, v.y, v.z, l * (0.62 + r() * 0.18), rad * 0.62, n - 1); }
    };
    grow(0, -0.3, 0, 0.06, 1, 0, i.h * 0.44, 0.27, 4);
    for (const [a, b, q] of sn) tube(g, M.get('snowTop'), [a, b], q, { seg: 5 }).userData.snow = true;
  },
  stump(g, i, M) { cyl(g, M.get('bark'), 0.85, 0.78, 1.35, 0, -0.4, 0, { seg: 18 }); cyl(g, M.c('#a9814f', 0.9), 0.76, 0.76, 0.03, 0, 0.95, 0); snowCap(g, M, 1.5, 1.2, 0.1, 0.92, -0.2); },
  spikyPlant(g, i, M) { for (let k = 0; k < 22; k++) { const a = (k / 22) * PI * 2; extrude(g, M.c('#1f5a4c', 0.7), [[-0.07, 0], [0.07, 0], [0, 1.3]], 0.03, 0, 0.12, 0, { ry: a, rx: 1.2, order: 'YXZ' }); } const s = sph(g, M.get('snowTop'), 0.6, 0, 0, 0, { s: [1.3, 0.45, 1.3] }); s.userData.snow = true; },
  post(g, i, M) { box(g, M.c(i.color ?? '#e4e6e6', 0.6), 0.36, i.h, 0.36, 0, -0.4, 0); },
  birdhouse(g, i, M) { const c = M.c(i.color ?? '#a5531e', 0.8); box(g, c, 0.75, 0.75, 0.65, 0, 0, 0); extrude(g, M.c('#6b3b1c', 0.8), [[-0.6, 0], [0.6, 0], [0, 0.42]], 0.85, 0, 0.75, 0); cyl(g, M.c('#120c08'), 0.12, 0.12, 0.03, 0, 0.3, 0.33, { rx: PI / 2 }); },
  sunflower(g, i, M) { const s = i.s ?? 1; const p = M.c('#c98a12', 0.6); for (let k = 0; k < 16; k++) { const a = (k / 16) * PI * 2; extrude(g, p, [[-0.08, 0.2], [0.08, 0.2], [0.1, 0.42], [0, 0.62], [-0.1, 0.42]].map(([x, y]) => [x * s, y * s]), 0.03, 0, 0, 0.09 + (k % 2) * 0.02, { rz: a }); } cyl(g, M.c('#4a2c12', 0.8), 0.25 * s, 0.22 * s, 0.1, 0, -0.05, 0.12, { rx: PI / 2 }); tube(g, M.c('#4b4a2c', 0.8), [[0, -0.2 * s, 0.06], [0.06, -1.6, 0.06]], 0.03); },
  sign(g, i, M) { const m = M.c('#d9d6c8', 0.6); const w = 0.09; const glyphs = (t, x, y, s) => { const F = { M: [[0, 0, 0, 1], [0, 1, 0.35, 0.4], [0.35, 0.4, 0.7, 1], [0.7, 1, 0.7, 0]], E: [[0, 0, 0, 1], [0, 1, 0.5, 1], [0, 0.5, 0.4, 0.5], [0, 0, 0.5, 0]], R: [[0, 0, 0, 1], [0, 1, 0.5, 0.85], [0.5, 0.85, 0.5, 0.6], [0.5, 0.6, 0, 0.5], [0.15, 0.5, 0.55, 0]], Y: [[0, 1, 0.3, 0.5], [0.6, 1, 0.3, 0.5], [0.3, 0.5, 0.3, 0]], C: [[0.55, 1, 0, 0.75], [0, 0.75, 0, 0.25], [0, 0.25, 0.55, 0]], H: [[0, 0, 0, 1], [0.5, 0, 0.5, 1], [0, 0.5, 0.5, 0.5]], I: [[0.1, 0, 0.1, 1]], S: [[0.5, 1, 0, 0.75], [0, 0.75, 0.5, 0.3], [0.5, 0.3, 0, 0]], T: [[0, 1, 0.55, 1], [0.27, 1, 0.27, 0]], A: [[0, 0, 0.3, 1], [0.3, 1, 0.6, 0], [0.12, 0.4, 0.48, 0.4]] }; for (const ch of t) { for (const [a, b, c, d] of F[ch]) tube(g, m, [[x + a * s, y + b * s, 0.08], [x + c * s, y + d * s, 0.08]], w * s * 0.62, { seg: 5 }); x += (ch === 'I' ? 0.32 : ch === 'M' ? 0.86 : 0.7) * s; } }; glyphs('MERRY', -1.35, 0.95, 0.72); glyphs('CHRISTMAS', -1.85, 0, 0.66); },
  wreath(g, i, M) { const r = mulberry32(3); for (let k = 0; k < 60; k++) { const a = r() * 6.28; sph(g, M.c(k % 5 ? '#4a2228' : '#7e1826', 0.9), 0.09 + r() * 0.06, Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.14 + r() * 0.08, { seg: 6, seg2: 5 }); } },
  lantern(g, i, M) { const k = M.c('#4b3a2e', 0.5, 0.5); box(g, k, 0.3, 0.5, 0.1, 0, 0.6, 0.05); box(g, k, 0.1, 0.1, 0.5, 0, 0.95, 0.3); cyl(g, M.c('#d9d3c4', 0.3), 0.26, 0.26, 0.75, 0, 0.1, 0.5, { seg: 16 }); for (const y of [0, 0.42, 0.84]) cyl(g, k, 0.34, y > 0.8 ? 0.2 : 0.34, 0.09, 0, y, 0.5, { seg: 16 }); for (let a = 0; a < 6; a++) cyl(g, k, 0.02, 0.02, 0.85, Math.cos(a * 1.05) * 0.3, 0.02, 0.5 + Math.sin(a * 1.05) * 0.3, { seg: 6 }); },
  barnLight(g, i, M) { const k = M.c('#2b2d2e', 0.45, 0.5); box(g, k, 0.3, 0.3, 0.08, 0, 0.35, 0.04); tube(g, k, [[0, 0.5, 0.05], [0, 0.65, 0.35], [0, 0.5, 0.62], [0, 0.25, 0.65]], 0.035); lathe(g, k, [[0.46, 0], [0.3, 0.17], [0.12, 0.3], [0, 0.32]], 0, -0.06, 0.65).material.side = THREE.DoubleSide; },
  plaque(g, i, M) { extrude(g, M.c('#243c46', 0.5, 0.5), [[-0.45, 0.5], [-0.1, 0.55], [0.15, 1.05], [0.2, 0.55], [0.32, 0.1], [0.1, 0.15], [-0.02, 0.42]], 0.04, 0, 0, 0.08); },
  meter(g, i, M) { const s = M.get('siding'); box(g, s, 0.95, 2.6, 0.4, 0, 2.4, 0.2, { r: 0.02 }); cyl(g, M.get('glass'), 0.28, 0.28, 0.3, 0, 4.25, 0.5, { rx: PI / 2 }); cyl(g, M.get('chrome'), 0.3, 0.3, 0.08, 0, 4.35, 0.42, { rx: PI / 2 }); cyl(g, s, 0.09, 0.09, 4.5, 0, 5, 0.12); box(g, s, 0.65, 0.95, 0.35, -1.1, 1.5, 0.18); },
  brickStep(g, i, M) { const [w, d, h] = i.size; const m = M.get('brickInt'); box(g, m, w, h, d * 0.58, 0, -0.1, -d * 0.21); box(g, m, w, h * 0.52, d, 0, -0.35, 0); snowCap(g, M, w - 0.3, 0.6, 0, h * 0.13, d * 0.3); },
  hoseReel(g, i, M) { for (let k = 0; k < 5; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.62 - k * 0.05, 0.05, 8, 36), M.c('#1d2422', 0.7)); t.position.set(0, 2.0, 0.12 + k * 0.05); t.scale.y = 1.25; t.castShadow = true; g.add(t); } },
  planter(g, i, M) { lathe(g, M.get('wood:#6e5238'), [[0, 0], [0.75, 0], [0.98, 0.7], [0.95, 1.4], [0.85, 1.4], [0, 1.2]], 0, -0.3, 0, { seg: 20 }); for (const y of [0.15, 0.85]) cyl(g, M.get('iron'), 0.96, 0.98, 0.09, 0, y, 0, { seg: 24 }); const s = sph(g, M.get('snowTop'), 0.86, 0, 1.0, 0, { s: [1, 0.35, 1] }); s.userData.snow = true; },
  gasGrill(g, i, M) { const k = M.c('#141516', 0.35, 0.4); box(g, k, 2.4, 2.2, 1.6, 0, 0.35, 0, { r: 0.05 }); cyl(g, k, 0.95, 0.95, 2.6, 0, 1.55, 0, { rz: PI / 2, seg: 28 }); for (const s of [-1, 1]) box(g, k, 1.1, 0.1, 1.5, s * 1.85, 2.65, 0); tube(g, M.get('chrome'), [[-0.9, 3.1, 0.95], [0.9, 3.1, 0.95]], 0.05); snowCap(g, M, 2.3, 1.1, 0, 3.7, 0); },
  umbrella(g, i, M) { box(g, M.c('#25282b', 0.7), 3.4, 0.45, 3.4, 0, 0, 0, { r: 0.08 }); snowCap(g, M, 3.3, 3.3, 0, 0.42, 0); box(g, M.c('#5c6266', 0.45, 0.6), 0.26, 8.6, 0.36, 0.5, 0.3, 0); lathe(g, M.get('fabric:#bdb2a2'), [[0.75, 2.5], [0.98, 2.7], [0.88, 4.2], [0.62, 7], [0.35, 9.4], [0.1, 10], [0, 10]], -0.35, 0, 0, { seg: 14 }).material.side = THREE.DoubleSide; tube(g, M.c('#5c6266', 0.45, 0.6), [[0.5, 8.6, 0], [-0.35, 9.7, 0]], 0.09); const s = sph(g, M.get('snowTop'), 0.42, -0.35, 9.9, 0, { s: [1, 0.6, 1] }); s.userData.snow = true; },
  coveredShape(g, i, M) {
    const [w, d, h] = i.size;
    const geo = new THREE.BoxGeometry(w, h, d, 26, 16, 26);
    const p = geo.attributes.position;
    for (let n = 0; n < p.count; n++) {
      const x = p.getX(n);
      const y = p.getY(n) / h + 0.5;
      const z = p.getZ(n);
      const a = Math.atan2(z, x);
      const f = 1 + Math.sin(a * 11 + y * 3) * 0.03 * (1 - y) + (noise2(x * 1.6 + 7, y * 4 + z) - 0.5) * 0.12;
      p.setXYZ(n, x * f * (1.03 - y * 0.12), p.getY(n) + (y > 0.95 ? (noise2(x + 5, z + 5) - 0.6) * 0.45 : 0), z * f * (1.03 - y * 0.12));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(scaleUV(geo, M.get(`fabric:${i.color}`), w, h), M.get(`fabric:${i.color}`));
    m.position.y = h / 2;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    snowCap(g, M, w * 0.86, d * 0.86, 0, h - 0.1, 0);
    if (i.snow) snowCap(g, M, w * 0.6, d * 0.6, 0.1, h + 0.08, 0);
  },
  patioChair(g, i, M) { const k = M.c('#23211f', 0.8); box(g, k, 1.8, 0.2, 1.7, 0, 1.2, 0, { r: 0.05 }); box(g, k, 1.7, 1.75, 0.14, 0, 1.4, -0.85, { r: 0.05, rx: -0.2 }); for (const s of [-1, 1]) { box(g, k, 0.2, 0.12, 1.8, s * 0.95, 2.0, 0); for (const z of [-0.75, 0.75]) box(g, k, 0.12, 2.0, 0.12, s * 0.95, 0, z); } snowCap(g, M, 1.5, 0.7, 0, 1.36, 0.4); },
  patioHeater(g, i, M) { const s = M.get('steel'); cyl(g, s, 0.72, 0.68, 2.3, 0, 0, 0, { seg: 28 }); cyl(g, s, 0.09, 0.09, 3.3, 0, 2.3, 0); cyl(g, M.c('#7b6a50', 0.5, 0.6), 0.28, 0.33, 1.3, 0, 5.4, 0); lathe(g, s, [[1.35, 0], [0.7, 0.22], [0, 0.3]], 0, 6.8, 0, { seg: 36 }).material.side = THREE.DoubleSide; const c = sph(g, M.get('snowTop'), 1.05, 0, 7.02, 0, { s: [1, 0.24, 1] }); c.userData.snow = true; },
  storageBox(g, i, M) { box(g, M.c('#24272a', 0.85), 2.8, 1.9, 2.1, 0, -0.4, 0, { r: 0.06 }); snowCap(g, M, 2.8, 2.1, 0, 1.46, 0); },
  trayFeeder(g, i, M) { box(g, M.c('#6a625a', 0.8), 1.6, 0.12, 1.1, 0, 0, 0.4); box(g, M.c('#6a625a', 0.8), 1.3, 0.3, 0.08, 0, 0.1, 0.1); snowCap(g, M, 1.5, 1.0, 0, 0.1, 0.4); box(g, M.c('#d8d6c8', 0.7), 0.14, 0.45, 0.05, 1.0, -0.9, 0); },
  shepherdHook(g, i, M) { tube(g, M.get('iron'), [[0, 0, 0], [0, 5.6, 0], [0.2, 6.1, 0], [0.5, 6.0, 0], [0.55, 5.75, 0]], 0.03, { tension: 0.3, n: 40 }); cyl(g, M.c('#b3202a', 0.5), 0.13, 0.13, 0.7, 0.55, 5.0, 0); }
};

import * as THREE from 'three';
import { box, cyl, extrude, lathe, sph, tube } from './kit.js';
import { leafMesh, leaves, pillow, snowCap } from './furniture.js';
import { crownMesh } from './trees.js';
import { mulberry32 } from './units.js';

const PI = Math.PI;
const slats = (g, m, n, w, d, h, x, y, z, gap = 0.04) => {
  const s = (d + gap) / n;
  for (let k = 0; k < n; k++) box(g, m, w, h, s - gap, x, y, z - d / 2 + s * (k + 0.5) - gap / 2, { r: 0.015 });
};

/** Pieces that only the catalog uses (see catalog.js). Same conventions as furniture.js. */
export const EXTRAS = {
  coffeeTable(g, i, M) {
    const [w, d] = i.size;
    const wd = M.get(`wood:${i.color}`);
    box(g, wd, w, 0.14, d, 0, 1.28, 0, { r: 0.04 });
    box(g, wd, w - 0.35, 0.08, d - 0.35, 0, 0.42, 0, { r: 0.02 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, wd, 0.2, 1.3, 0.2, sx * (w / 2 - 0.16), 0, sz * (d / 2 - 0.16), { r: 0.02 });
    box(g, M.c('#2f4a55', 0.8), 0.85, 0.1, 0.62, -w * 0.2, 1.42, 0.05, { ry: 0.25 });
    box(g, M.c('#b9a98c', 0.8), 0.75, 0.09, 0.55, -w * 0.2, 1.52, 0.05, { ry: 0.05 });
    lathe(g, M.get('porcelain'), [[0, 0], [0.16, 0], [0.34, 0.2], [0.31, 0.2], [0, 0.05]], w * 0.22, 1.42, 0, { seg: 24 });
  },
  roundTable(g, i, M) {
    const r = i.size[0] / 2;
    const wd = M.get(`wood:${i.color}`);
    cyl(g, wd, r, r, 0.13, 0, 2.37, 0, { seg: 48 });
    lathe(g, wd, [[0.3, 0], [0.24, 0.25], [0.13, 0.5], [0.2, 1.1], [0.13, 1.8], [0.32, 2.37], [0, 2.37]], 0, 0.1, 0, { seg: 20 });
    for (let k = 0; k < 4; k++) { const a = (k / 4) * PI * 2 + PI / 4; tube(g, wd, [[Math.cos(a) * 0.15, 0.5, Math.sin(a) * 0.15], [Math.cos(a) * r * 0.35, 0.3, Math.sin(a) * r * 0.35], [Math.cos(a) * r * 0.62, 0.07, Math.sin(a) * r * 0.62]], 0.09); }
    lathe(g, M.get('porcelain'), [[0, 0], [0.2, 0], [0.42, 0.26], [0.38, 0.26], [0, 0.06]], 0, 2.5, 0, { seg: 28 });
    for (const [x, z, c] of [[-0.12, 0.05, '#9c3a24'], [0.13, 0.08, '#b98a2a'], [0, -0.13, '#7f8f3a']]) sph(g, M.c(c, 0.5), 0.13, x, 2.68, z, { seg: 12, seg2: 8 });
  },
  wardrobe(g, i, M) {
    const [w, d, h] = i.size;
    const m = M.get(`wood:${i.color}`);
    box(g, m, w, h - 0.45, d, 0, 0.2, 0, { r: 0.02 });
    box(g, m, w - 0.15, 0.2, d - 0.15, 0, 0, 0);
    box(g, m, w + 0.22, 0.22, d + 0.14, 0, h - 0.25, 0.04, { r: 0.04 });
    const n = Math.max(2, Math.round(w / 1.8));
    const dw = (w - 0.12) / n;
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + 0.06 + dw * (k + 0.5);
      for (const [y, dh] of [[0.32, 1.1], [1.48, h - 1.85]]) {
        box(g, m, dw - 0.05, dh, 0.07, x, y, d / 2 + 0.01, { r: 0.01 });
        for (const s of [-1, 1]) box(g, m, 0.2, dh, 0.05, x + s * (dw / 2 - 0.125), y, d / 2 + 0.06);
        for (const v of [y, y + dh - 0.2]) box(g, m, dw - 0.05, 0.2, 0.05, x, v, d / 2 + 0.06);
      }
      sph(g, M.get('brass'), 0.06, x + (k % 2 ? -1 : 1) * (dw / 2 - 0.13), 3.4, d / 2 + 0.13, { seg: 10, seg2: 8 });
      sph(g, M.get('brass'), 0.06, x, 0.86, d / 2 + 0.13, { seg: 10, seg2: 8 });
    }
  },
  bunkBed(g, i, M) {
    const [w, L] = i.size;
    const m = M.get(`wood:${i.color}`);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, m, 0.3, 5.7, 0.3, sx * (w / 2 - 0.15), 0, sz * (L / 2 - 0.15), { r: 0.04 });
    for (const [y, q, s] of [[0.95, '#7b2f28', '#e2ddd0'], [3.85, '#2f4a55', '#e2ddd0']]) {
      for (const sx of [-1, 1]) box(g, m, 0.12, 0.5, L - 0.3, sx * (w / 2 - 0.13), y, 0);
      for (const sz of [-1, 1]) { box(g, m, w - 0.3, 0.5, 0.12, 0, y, sz * (L / 2 - 0.13)); box(g, m, w - 0.3, 0.22, 0.1, 0, y + 1.25, sz * (L / 2 - 0.13)); }
      box(g, M.get(`fabric:${s}`), w - 0.36, 0.55, L - 0.4, 0, y + 0.25, 0, { r: 0.1 });
      box(g, M.get(`fabric:${q}`), w - 0.24, 0.22, L * 0.68, 0, y + 0.66, L * 0.14, { r: 0.08 });
      pillow(g, M.get('fabric:#ece8dd'), w * 0.62, 1.1, 0.45, 0, y + 1.0, -L / 2 + 0.85, -1.25);
    }
    for (const sx of [-1, 1]) box(g, m, 0.1, 0.22, sx < 0 ? L - 0.3 : L * 0.6, sx * (w / 2 - 0.13), 5.15, sx < 0 ? 0 : -L * 0.16);
    for (const z of [L / 2 - 1.75, L / 2 - 0.55]) box(g, m, 0.14, 5.3, 0.14, w / 2 + 0.08, 0, z);
    for (let k = 0; k < 5; k++) cyl(g, m, 0.07, 0.07, 1.2, w / 2 + 0.08, 0.7 + k * 0.85, L / 2 - 1.75, { rx: PI / 2, seg: 8 });
  },
  floorPlant(g, i, M) {
    lathe(g, M.get(i.pot === 'basket' ? 'wood:#a98a5c' : 'porcelain'), [[0, 0], [0.48, 0], [0.62, 0.55], [0.6, 1.15], [0.53, 1.15], [0.5, 1.0], [0, 1.0]], 0, 0, 0, { seg: 28 });
    cyl(g, M.c('#2b2119', 1), 0.5, 0.5, 0.03, 0, 1.0, 0);
    const c = M.c('#33613a', 0.6);
    const r = mulberry32(6);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * PI * 2 + r() * 0.3;
      const l = 1.9 + r() * 1.7;
      const out = 0.45 + r() * 0.75;
      const e = [Math.cos(a) * out, 1 + l, Math.sin(a) * out];
      tube(g, c, [[0, 1, 0], [Math.cos(a) * out * 0.3, 1 + l * 0.6, Math.sin(a) * out * 0.3], e], 0.025, { seg: 5, n: 10 });
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.bezierCurveTo(0.5, 0.15, 0.45, 0.85, 0, 1.25);
      s.bezierCurveTo(-0.45, 0.85, -0.5, 0.15, 0, 0);
      const m = extrude(g, c, s, 0.015, e[0], e[1] - 0.05, e[2], {});
      m.rotation.set(1.05 + r() * 0.35, PI / 2 - a, 0, 'YXZ');
    }
  },
  picnicTable(g, i, M) {
    const [w] = i.size;
    const m = M.get(`wood:${i.color}`);
    slats(g, m, 5, w, 2.5, 0.14, 0, 2.3, 0);
    for (const s of [-1, 1]) slats(g, m, 2, w, 0.85, 0.14, 0, 1.35, s * 2.05);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.95);
      box(g, m, 0.14, 0.34, 4.9, x, 1.02, 0);
      box(g, m, 0.14, 0.3, 2.4, x, 2.0, 0);
      for (const k of [-1, 1]) box(g, m, 0.14, 2.85, 0.34, x + 0.13, -0.3, k * 1.2, { rx: -k * 0.42 });
    }
    snowCap(g, M, w - 0.2, 2.3, 0, 2.4, 0);
    for (const s of [-1, 1]) snowCap(g, M, w - 0.2, 0.7, 0, 1.42, s * 2.05);
  },
  hotTub(g, i, M) {
    const [w, d] = i.size;
    const m = M.get(`wood:${i.color}`);
    box(g, m, w - 0.35, 2.9, d - 0.35, 0, 0, 0, { r: 0.12 });
    const t = M.c('#4a2c1a', 0.9);
    for (const s of [-1, 1]) for (let k = 1; k < 8; k++) { box(g, t, 0.03, 2.6, 0.02, -w / 2 + 0.17 + (k * (w - 0.35)) / 8, 0.12, s * (d / 2 - 0.17)); box(g, t, 0.02, 2.6, 0.03, s * (w / 2 - 0.17), 0.12, -d / 2 + 0.17 + (k * (d - 0.35)) / 8); }
    const lip = M.c('#d8d7d0', 0.3);
    for (const s of [-1, 1]) { box(g, lip, w, 0.24, 0.75, 0, 2.86, s * (d / 2 - 0.375), { r: 0.1 }); box(g, lip, 0.75, 0.24, d, s * (w / 2 - 0.375), 2.86, 0, { r: 0.1 }); }
    box(g, M.c('#3f8ea0', 0.12, 0), w - 1.4, 0.04, d - 1.4, 0, 2.9, 0);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(g, M.c('#24333a', 0.6), 1.1, 0.16, 0.5, x * (w / 2 - 1.1), 3.06, z * (d / 2 - 0.4), { r: 0.07, ry: 0 });
    slats(g, m, 2, 2.4, 1.3, 0.12, 0, 0.75, d / 2 + 0.55);
    for (const s of [-1, 1]) box(g, m, 0.14, 1.1, 1.3, s * 1.1, -0.25, d / 2 + 0.55);
  },
  umbrellaTable(g, i, M) {
    const f = M.get(`fabric:${i.color}`);
    const k = M.c('#2a2b2b', 0.6, 0.3);
    cyl(g, k, 1.9, 1.9, 0.1, 0, 2.3, 0, { seg: 40 });
    for (let n = 0; n < 4; n++) { const a = (n / 4) * PI * 2 + PI / 4; tube(g, k, [[Math.cos(a) * 1.35, 2.3, Math.sin(a) * 1.35], [Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5]], 0.06); }
    cyl(g, M.get('wood:#8a6a48'), 0.07, 0.07, 7.9, 0, 0, 0, { seg: 10 });
    cyl(g, k, 0.8, 0.75, 0.25, 0, 0, 0, { seg: 24 });
    const canopy = lathe(g, f, [[4.1, 0], [2.4, 0.75], [0.25, 1.35], [0, 1.4]], 0, 6.5, 0, { seg: 8 });
    canopy.material.side = THREE.DoubleSide;
    for (let n = 0; n < 8; n++) { const a = (n / 8) * PI * 2; tube(g, k, [[0, 7.75, 0], [Math.sin(a) * 4.05, 6.5, Math.cos(a) * 4.05]], 0.03, { seg: 5, n: 2 }); }
  },
  hammock(g, i, M) {
    const L = i.size[0];
    const wd = M.get('wood:#7d5a38');
    const x = L / 2 - 0.35;
    tube(g, wd, [[-x, 3.9, 0], [-x * 0.78, 1.2, 0], [-x * 0.4, 0.25, 0], [x * 0.4, 0.25, 0], [x * 0.78, 1.2, 0], [x, 3.9, 0]], 0.13, { n: 40, tension: 0.4 });
    for (const s of [-1, 1]) box(g, wd, 0.3, 0.3, 3.6, s * x * 0.45, -0.1, 0, { r: 0.04 });
    const f = M.get(`fabric:${i.color}`);
    const geo = new THREE.PlaneGeometry(L - 3.2, 3.4, 30, 12);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const [u, v] = [(p.getX(k) / (L - 3.2)) * 2, (p.getY(k) / 3.4) * 2];
      const pinch = 1 - 0.55 * u ** 4;
      p.setXYZ(k, p.getX(k), 1.45 + 1.35 * u * u + v * v * 0.45 * pinch, v * 1.7 * pinch);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, f);
    m.material.side = THREE.DoubleSide;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    const e = (L - 3.2) / 2;
    for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) tube(g, M.c('#d9d0ba', 0.9), [[s * e, 2.8 + (k / 3) ** 2 * 0.2, (k / 3) * 0.76], [s * x, 3.8, 0]], 0.018, { seg: 4, n: 2 });
    pillow(g, M.get('fabric:#e4dccb'), 2.0, 1.1, 0.5, -e + 0.95, 2.45, 0, -PI / 2, 0, PI / 2);
  },
  logBench(g, i, M) {
    const w = i.size[0];
    for (const s of [-1, 1]) cyl(g, M.get('bark'), 0.42, 0.42, 1.4, s * (w / 2 - 0.8), 0.15, -0.7, { rx: PI / 2, seg: 16 });
    const seat = new THREE.Shape();
    seat.absarc(0, 0, 0.68, PI, PI * 2);
    extrude(g, M.get('bark'), seat, w, 0, 1.5, 0, { ry: PI / 2 });
    box(g, M.get('wood:#b3895a'), w, 0.05, 1.32, 0, 1.49, 0);
    snowCap(g, M, w - 0.2, 1.1, 0, 1.46, 0);
  },
  raisedBed(g, i, M) {
    const [w, d] = i.size;
    const m = M.get(`wood:${i.color}`);
    for (const y of [-0.35, 0.33]) {
      for (const s of [-1, 1]) { box(g, m, w, 0.65, 0.16, 0, y, s * (d / 2 - 0.08)); box(g, m, 0.16, 0.65, d - 0.32, s * (w / 2 - 0.08), y, 0); }
    }
    box(g, M.c('#33261b', 1), w - 0.3, 0.9, d - 0.3, 0, -0.1, 0);
    const r = mulberry32(21);
    const before = g.children.length;
    const cols = ['#3f6b35', '#56803c', '#6d2f3f', '#4c7a48'];
    for (let x = -w / 2 + 0.7, n = 0; x < w / 2 - 0.4; x += 0.95, n++) for (let z = -d / 2 + 0.65; z < d / 2 - 0.4; z += 0.85) leaves(g, M.c(cols[n % 4], 0.8), 12, 0.55 + r() * 0.35, x, 0.75, z, Math.floor(r() * 999), 0.5 + r() * 0.4);
    for (const o of g.children.slice(before)) o.userData.dry = true;
    snowCap(g, M, w - 0.3, d - 0.3, 0, 0.75, 0);
  },
  flowers(g, i, M) {
    const [w, d] = i.size;
    const r = mulberry32(31);
    const p = [];
    const n = [];
    const petals = i.colors.map(() => ({ p: [], n: [] }));
    const count = Math.round(w * d * 5);
    for (let k = 0; k < count; k++) {
      const a = r() * PI * 2;
      const q = Math.sqrt(r());
      const [x, z] = [(Math.cos(a) * q * w) / 2, (Math.sin(a) * q * d) / 2];
      const h = 0.55 + r() * 0.9;
      for (let j = 0; j < 5; j++) {
        const b = r() * PI * 2;
        const l = h * (0.5 + r() * 0.4);
        p.push(x - 0.04, -0.2, z, x + 0.04, -0.2, z, x + Math.cos(b) * 0.3, l, z + Math.sin(b) * 0.3);
        for (let e = 0; e < 3; e++) n.push(0, 1, 0);
      }
      p.push(x - 0.018, 0, z, x + 0.018, 0, z, x, h, z);
      for (let e = 0; e < 3; e++) n.push(0, 1, 0);
      const c = petals[Math.floor(r() * petals.length)];
      for (let j = 0; j < 6; j++) {
        const b = (j / 6) * PI * 2;
        const s = 0.16;
        c.p.push(x, h, z, x + Math.cos(b) * s, h + 0.05, z + Math.sin(b) * s, x + Math.cos(b + 0.9) * s, h + 0.05, z + Math.sin(b + 0.9) * s);
        for (let e = 0; e < 3; e++) c.n.push(0, 1, 0);
      }
    }
    const parts = [leafMesh(g, M.get('leafShrub'), p, n), ...petals.map((c, k) => leafMesh(g, M.c(i.colors[k], 0.75), c.p, c.n))];
    for (const m of parts) { m.material.side = THREE.DoubleSide; m.userData.dry = true; }
    const s = sph(g, M.get('snowTop'), 0.5, 0, -0.1, 0, { s: [w * 0.85, 0.5, d * 0.85] });
    s.userData.snow = true;
  },
  boulder(g, i, M) {
    const [w, d] = i.size;
    const s = Math.min(w, d);
    const r = mulberry32(17);
    const bump = Array.from({ length: 9 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5).normalize(), 0.72 + r() * 0.22]);
    const geo = new THREE.IcosahedronGeometry(1, 5);
    const p = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      let f = 1 + Math.sin(v.x * 5.1 + v.z * 3) * 0.03 + Math.sin(v.y * 9 + v.x * 6) * 0.015;
      for (const [n, c] of bump) { const t = v.dot(n); if (t > c) f *= c / t; }
      v.multiplyScalar(f);
      p.setXYZ(k, v.x * w * 0.53, v.y * s * 0.42 + s * 0.12, v.z * d * 0.53);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, M.c('#7f7a71', 0.95));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    const cap = sph(g, M.get('snowTop'), 0.5, 0, s * 0.45, 0, { s: [w * 0.72, s * 0.16, d * 0.72] });
    cap.userData.snow = true;
  },
  pathLight(g, i, M) {
    const k = M.c('#2a2622', 0.5, 0.5);
    cyl(g, k, 0.05, 0.05, 1.9, 0, -0.3, 0, { seg: 8 });
    cyl(g, M.get('glow'), 0.12, 0.12, 0.28, 0, 1.45, 0, { seg: 12, cast: false });
    lathe(g, k, [[0.42, 0], [0.16, 0.16], [0, 0.24]], 0, 1.7, 0, { seg: 20 });
  },
  spruce(g, i, M) {
    const h = i.h;
    cyl(g, M.get('bark'), 0.26, 0.12, h * 0.6, 0, -0.5, 0, { seg: 10 });
    const c = crownMesh(M, { seed: 11, whorls: 24, per: 9, bare: 0, radius: 0.36, droop: 0.3, card: 0.24 }, h * 0.97, 1);
    g.add(c);
  },
  shed(g, i, M) {
    const [w, d] = i.size;
    const h = 6.6;
    const rise = w * 0.32;
    const wall = M.get(i.mat ?? 'siding');
    const trim = M.c('#5b2a22', 0.8);
    box(g, M.c('#4d4a45', 1), w - 0.2, 1.1, d - 0.2, 0, -0.9, 0);
    box(g, wall, w, h, d, 0, 0.2, 0);
    extrude(g, wall, [[-w / 2, 0], [w / 2, 0], [0, rise]], d, 0, h + 0.2, 0);
    const len = Math.hypot(w / 2, rise) + 0.55;
    const tilt = Math.atan2(rise, w / 2);
    for (const s of [-1, 1]) {
      const [cx, cy] = [s * (Math.cos(tilt) * len) / 2, h + 0.3 + rise - (Math.sin(tilt) * len) / 2];
      box(g, M.get('roof'), len, 0.16, d + 0.9, cx, cy, 0, { rz: -s * tilt });
      const sn = box(g, M.get('snowTop'), len - 0.1, 0.4, d + 0.8, cx + s * 0.04, cy + 0.16, 0, { rz: -s * tilt, r: 0.12 });
      sn.userData.snow = true;
    }
    const f = d / 2;
    const dw = Math.min(3.2, w * 0.45);
    box(g, trim, dw + 0.4, 6.1, 0.08, 0, 0.2, f + 0.02);
    box(g, M.get('wood:#7a5a3a'), dw, 5.9, 0.1, 0, 0.25, f + 0.05);
    for (const y of [0.9, 4.9]) box(g, trim, dw - 0.2, 0.3, 0.06, 0, y, f + 0.12);
    box(g, M.get('iron'), 0.08, 0.6, 0.12, dw / 2 - 0.35, 3, f + 0.16);
    for (const s of [-1, 1]) for (const z of [-1, 1]) box(g, trim, 0.3, h, 0.3, s * (w / 2 - 0.1), 0.2, z * (d / 2 - 0.1));
    if (w > 7) for (const s of [-1, 1]) { const x = s * (dw / 2 + (w - dw) / 4); box(g, trim, 1.5, 1.7, 0.08, x, 3.6, f + 0.02); box(g, M.c('#26333a', 0.12), 1.2, 1.4, 0.06, x, 3.75, f + 0.05); }
    box(g, M.get('deck'), dw + 0.6, 0.2, 1.2, 0, -0.15, f + 0.6);
  },
};

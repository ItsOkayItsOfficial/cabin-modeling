import * as THREE from 'three';
import { box, cyl, extrude, lathe, sph, tube } from './kit.js';

const PI = Math.PI;

function wheel(g, M, x, z, r, w, rim = 'steel') {
  const s = Math.sign(x);
  const q = new THREE.Group();
  lathe(q, M.get('tire'), [[r * 0.62, -w / 2], [r * 0.93, -w / 2], [r, -w * 0.36], [r, w * 0.36], [r * 0.93, w / 2], [r * 0.62, w / 2]], 0, 0, 0, { seg: 36 });
  cyl(q, M.c('#1b1c1e', 0.8), r * 0.63, r * 0.63, w * 0.55, 0, -w * 0.3, 0, { seg: 28 });
  if (rim === 'steel') {
    for (let k = 0; k < 5; k++) for (const e of [-0.09, 0.09]) { const a = (k * PI * 2) / 5 + e; box(q, M.c('#b4b7ba', 0.3, 0.8), r * 0.62, 0.07, 0.085, Math.cos(a) * r * 0.32, w / 2 - 0.09, Math.sin(a) * r * 0.32, { ry: -a }); }
    cyl(q, M.c('#a9acaf', 0.3, 0.8), r * 0.14, r * 0.12, 0.08, 0, w / 2 - 0.08, 0);
    const t = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.035, 8, 40), M.c('#b4b7ba', 0.3, 0.8));
    t.rotation.x = PI / 2;
    t.position.y = w / 2 - 0.03;
    q.add(t);
  } else cyl(q, M.c('#c8c8c4', 0.5, 0.4), r * 0.42, r * 0.3, w * 0.4, 0, w * 0.05, 0, { seg: 24 });
  q.position.set(x, r, z);
  q.rotation.z = (-s * PI) / 2;
  g.add(q);
}

/** Smooth closed outline through [z, y] points, with optional sharp corners. */
const outline = (pts) => {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) (pts[i].length > 2 ? s.quadraticCurveTo(...pts[i]) : s.lineTo(...pts[i]));
  return s;
};

/** Cross-car extrusion: outline coordinates are (length, height); front of the car is +length. */
function body(g, mat, shape, width, bevel, tuck = 0, holes = []) {
  const m = extrude(g, mat, shape, width, 0, 0, 0, { bevel, bseg: 4, curve: 12 });
  m.rotation.y = -PI / 2;
  if (tuck) {
    // Tumblehome: lean the greenhouse sides inward toward the roof.
    const p = m.geometry.attributes.position;
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - (tuck * (p.getY(i) - min.y)) / (max.y - min.y)));
    m.geometry.computeVertexNormals();
  }
  return m;
}

export const VEHICLES = {
  suv(g, i, M) {
    const [w, L, H] = i.size;
    const kia = i.style === 'kia';
    const paint = new THREE.MeshPhysicalMaterial({ color: i.color, roughness: 0.5, metalness: 0.25, clearcoat: 0.45, clearcoatRoughness: 0.1 });
    const clad = M.c('#1b1c1f', 0.75);
    const glass = M.get('glassDark');
    const f = L / 2;
    const r = 1.18;
    const wb = L * 0.295;
    const belt = H * 0.625;
    const arch = (z) => {
      const a = [];
      for (let k = 0; k <= 12; k++) { const t = PI - (k * PI) / 12; a.push([z + Math.cos(t) * (r + 0.2) * -1, r + Math.sin(t) * (r + 0.17)]); }
      return a;
    };
    const lower = [
      [-f + 0.1, 1.0], ...arch(-wb).reverse().map(([a, b]) => [a, b]).sort((p, q) => p[0] - q[0]), ...arch(wb).sort((p, q) => p[0] - q[0]),
      [f - 0.25, 1.0], [f, 1.35], [f - 0.02, 2.5], [f - 0.1, 3.0, f - 0.75, H * 0.555], [f - 2.4, H * 0.6, f - (kia ? 4.4 : 4.1), belt], [-f + 0.45, belt + 0.12], [-f + 0.1, belt, -f + 0.02, 2.9], [-f, 1.6]
    ];
    const b = body(g, paint, outline(lower), w - 0.1, 0.2);
    // Taper the nose and tail in plan so the car is not a slab.
    const p = b.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) { const t = Math.abs(p.getX(k)) / f; const y = (p.getY(k) - 2.5) / 1.5; p.setZ(k, p.getZ(k) * (1 - 0.17 * t ** 5) * (1 - 0.045 * y * y)); }
    b.geometry.computeVertexNormals();
    const gh = [[f - (kia ? 4.5 : 4.3), belt - 0.1], [f - (kia ? 6.6 : 6.1), H - 0.28, f - (kia ? 7.6 : 7.0), H - 0.08], [0, H + 0.04, -f + 2.2, H - 0.1], [-f + 0.9, H - 0.25, -f + 0.45, belt - 0.05]];
    body(g, glass, outline(gh), w - 0.62, 0.12, 0.15);
    const roof = [[f - (kia ? 7.0 : 6.5), H - 0.24], [f - (kia ? 7.6 : 7.1), H - 0.03], [0, H + 0.1, -f + 2.1, H - 0.03], [-f + 1.0, H - 0.12, -f + 0.8, H - 0.38], [-f + 1.3, H - 0.3]];
    body(g, paint, outline(roof), w - 1.35, 0.12);
    for (const s of [-1, 1]) {
      const xb = s * (w / 2 - 0.3);
      const xt = s * (w / 2 - 0.68);
      const pillar = (z0, z1, q) => tube(g, q ? paint : clad, [[xb, belt, z0], [xt, H - 0.2, z1]], 0.12, { seg: 6 });
      pillar(f - (kia ? 4.7 : 4.5), f - (kia ? 7.2 : 6.7), true);
      pillar(0.35, 0.1, false);
      pillar(-f * 0.42, -f * 0.42 - 0.15, false);
      pillar(-f + 1.75, -f + 2.1, true);
      tube(g, M.get('chrome'), [[s * (w / 2 - 0.2), belt + 0.06, f - 4.9], [s * (w / 2 - 0.2), belt + 0.1, -f + 1.6]], 0.035);
      tube(g, clad, [[s * (w / 2 - 0.95), H + 0.1, f - 7.4], [s * (w / 2 - 0.95), H + 0.24, 0], [s * (w / 2 - 0.95), H + 0.1, -f + 2]], 0.07);
      box(g, clad, 0.1, 0.42, 2 * wb - 2.9, s * (w / 2 - 0.02), 0.95, 0, { r: 0.04 });
      for (const z of [-wb, wb]) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(r + 0.24, 0.13, 8, 28, PI), clad);
        t.rotation.y = PI / 2;
        t.position.set(s * (w / 2 - 0.06), r, z);
        t.castShadow = true;
        g.add(t);
        wheel(g, M, s * (w / 2 - 0.42), z, r, 0.78);
      }
      box(g, paint, 0.62, 0.42, 0.34, s * (w / 2 + 0.24), belt + 0.02, f - 5.2, { r: 0.14 });
      for (const z of [1.7, -1.7]) box(g, M.get('chrome'), 0.07, 0.08, 0.55, s * (w / 2 - 0.01), belt - 0.5, z - 0.6, { r: 0.03 });
      for (const z of [0.3, -3.25, 3.9]) box(g, M.c('#1a0a0d', 0.9), 0.02, belt - 1.4, 0.025, s * (w / 2 - 0.045), 1.35, z, { cast: false });
      if (!kia) tube(g, M.get('chrome'), [[s * (w / 2 + 0.15), 1.05, -2.7], [s * (w / 2 + 0.15), 1.05, 2.9]], 0.11);
      box(g, M.get('headlight'), kia ? 1.3 : 1.2, 0.38, 0.5, s * (w / 2 - 0.95), 2.75, f - 0.33, { r: 0.1, ry: s * 0.32 });
      box(g, M.c('#a3121c', 0.25), 1.0, 0.45, 0.4, s * (w / 2 - 0.75), belt - 0.75, -f + 0.28, { r: 0.1, ry: -s * 0.3 });
      box(g, clad, 0.85, 0.42, 0.2, s * (w / 2 - 1.05), 1.5, f - 0.12, { r: 0.08 });
    }
    box(g, clad, w - 0.9, 0.62, 0.3, 0, 0.88, f - 0.16, { r: 0.1 });
    box(g, clad, w - 0.7, 0.7, 0.3, 0, 0.95, -f + 0.14, { r: 0.1 });
    box(g, M.c('#0f1011', 0.5), 3.0, 0.82, 0.14, 0, 2.05, f - 0.06, { r: 0.05 });
    for (let k = 0; k < 4; k++) box(g, M.get(kia ? 'iron' : 'chrome'), 2.9, 0.07, 0.1, 0, 2.13 + k * 0.2, f + 0.01, { r: 0.02 });
    sph(g, M.c(kia ? '#c9ccce' : '#23406f', 0.3, 0.5), 0.2, 0, 2.48, f + 0.04, { s: [1.5, 0.7, 0.3] });
    box(g, M.c('#d8dadb', 0.6), 1.0, 0.45, 0.03, 0, 1.35, f + 0.02);
  },
  jeep(g, i, M) {
    const red = M.c('#a62a1e', 0.55);
    const blk = M.c('#17181a', 0.6);
    const top = M.get('fabric:#b7ac8c');
    const r = 1.2;
    box(g, blk, 2.6, 0.35, 10.6, 0, 1.35, 0);
    box(g, red, 4.4, 1.55, 4.9, 0, 1.75, -2.75, { r: 0.06 });
    box(g, red, 4.3, 0.55, 2.2, 0, 1.75, 0.5, { r: 0.05 });
    extrude(g, red, [[-1.55, 0], [1.55, 0], [1.6, 1.25], [1.25, 1.62], [-1.25, 1.62], [-1.6, 1.25]], 3.9, 0, 1.85, 2.95, { bevel: 0.08 });
    extrude(g, red, [[-1.6, 0], [1.6, 0], [1.65, 1.35], [1.3, 1.72], [-1.3, 1.72], [-1.65, 1.35]], 0.2, 0, 1.8, 4.95, { bevel: 0.05 });
    for (let k = 0; k < 7; k++) box(g, M.c('#0d0d0e', 0.9), 0.13, 1.05, 0.05, -0.6 + k * 0.2, 2.1, 5.06, { r: 0.02 });
    for (const s of [-1, 1]) {
      cyl(g, M.get('chrome'), 0.36, 0.36, 0.1, s * 1.08, 2.85, 5.05, { rx: PI / 2, seg: 28 });
      sph(g, M.get('headlight'), 0.31, s * 1.08, 2.9, 5.08, { s: [1, 1, 0.4] });
      extrude(g, red, [[1.1, 2.55], [1.3, 2.78], [4.4, 2.78], [4.95, 2.35], [4.95, 1.9], [4.75, 2.1], [4.3, 2.55]], 0.95, s * 2.05, 0, 0, { ry: -PI / 2, bevel: 0.04 });
      box(g, red, 0.5, 0.16, 2.2, s * 2.35, 2.75, -3.2, { r: 0.05 });
      wheel(g, M, s * 2.05, 3.35, r, 0.72, 'plain');
      wheel(g, M, s * 2.05, -3.3, r, 0.72, 'plain');
      box(g, blk, 0.12, 1.75, 0.14, s * 2.0, 3.3, 0.95);
      box(g, M.c('#b5b19f', 0.3), 0.04, 1.35, 2.1, s * 2.1, 3.45, -0.35);
      box(g, M.get('fabric:#3c3a35'), 0.05, 1.9, 2.3, s * 2.1, 3.3, -0.35);
      box(g, top, 0.06, 1.7, 3.6, s * 2.12, 3.35, -3.3);
      box(g, blk, 0.35, 0.3, 0.1, s * 2.4, 3.55, 1.1, { r: 0.04 });
    }
    box(g, blk, 4.3, 0.35, 0.16, 0, 3.3, 0.98);
    box(g, blk, 4.3, 0.22, 0.16, 0, 4.92, 0.92);
    box(g, blk, 0.12, 1.5, 0.12, 0, 3.4, 0.96);
    box(g, M.get('glassDark'), 4.0, 1.35, 0.05, 0, 3.6, 0.97);
    box(g, top, 4.45, 0.22, 6.4, 0, 5.08, -2.15, { r: 0.1 });
    box(g, top, 4.3, 1.75, 0.08, 0, 3.3, -5.2);
    box(g, blk, 5.0, 0.42, 0.4, 0, 1.5, 5.75, { r: 0.04 });
    for (const s of [-1, 1]) box(g, blk, 0.2, 0.3, 0.9, s * 1.0, 1.52, 5.3);
    box(g, blk, 1.6, 0.4, 0.6, 0, 1.92, 5.5, { r: 0.05 });
    box(g, M.c('#d5d8d9', 0.6), 1.0, 0.5, 0.03, 1.35, 1.95, 5.97);
    for (const s of [-1, 1]) { box(g, M.c('#242322', 0.7), 1.3, 1.5, 0.3, s * 0.95, 2.9, -1.1, { r: 0.1 }); box(g, red, 0.4, 0.09, 0.3, s * 1.2, 3.52, 3.4, { r: 0.02 }); }
  }
};

import * as THREE from 'three';
import { mulberry32, noise2 } from './units.js';

/**
 * One conifer crown built from drooping bough cards, in a unit-height frame.
 * Normals are bent outwards so the crown shades as a soft volume instead of as flat cards.
 */
function crown({ seed, whorls, per, bare, radius, droop, card }) {
  const r = mulberry32(seed);
  const p = [];
  const n = [];
  const u = [];
  const c = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < whorls; i++) {
    const t = (i + r() * 0.8) / whorls;
    const y = bare + (1 - bare) * t * 0.985;
    // Narrow, ragged ponderosa outline: fullest a third of the way up the crown.
    const prof = Math.pow(1 - t, 0.62) * (0.55 + 0.45 * Math.min(1, t * 5)) * (0.45 + r() * 0.85);
    const R = Math.max(0.018, radius * prof);
    for (let k = 0; k < per; k++) {
      const a = (k / per) * Math.PI * 2 + i * 2.4 + r() * 0.7;
      const L = R * (0.75 + r() * 0.5);
      const h = card * (0.5 + 0.5 * prof) * (0.8 + r() * 0.4);
      const tilt = droop * (1 - t * 0.8) + (r() - 0.5) * 0.35;
      const roll = (r() - 0.5) * 1.3 + (k % 2 ? 0.75 : -0.75);
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(tilt), -Math.sin(tilt), Math.sin(a) * Math.cos(tilt));
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(dir, roll).multiplyScalar(h);
      const o = new THREE.Vector3(0, y, 0);
      const q = [
        o.clone().addScaledVector(side, -0.5),
        o.clone().addScaledVector(dir, L).addScaledVector(side, -0.5),
        o.clone().addScaledVector(dir, L).addScaledVector(side, 0.5),
        o.clone().addScaledVector(side, 0.5)
      ];
      const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (const j of [0, 1, 2, 0, 2, 3]) {
        p.push(q[j].x, q[j].y, q[j].z);
        v.set(q[j].x, 0.06 + (q[j].y - y) * 1.5, q[j].z).normalize();
        v.y += 0.55;
        v.normalize();
        n.push(v.x, v.y, v.z);
        u.push(...uv[j]);
        const d = (j === 1 || j === 2 ? 1.12 : 0.5) * (0.82 + 0.3 * t);
        c.push(d, d, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

function trunkGeo(vr, far) {
  const g = new THREE.CylinderGeometry(0.12, 1, 1, far ? 5 : 12, far ? 1 : 5, true);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const flare = 1 + 0.55 * Math.exp(-y * 70);
    const wob = 1 + (noise2(Math.atan2(p.getZ(i), p.getX(i)) * 2 + 8, y * 40) - 0.5) * 0.1;
    p.setX(i, p.getX(i) * flare * wob);
    p.setZ(i, p.getZ(i) * flare * wob);
  }
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * vr);
  g.computeVertexNormals();
  return g;
}

const VARIANTS = [
  { seed: 3, whorls: 34, per: 5, bare: 0.3, radius: 0.1, droop: 0.2, card: 0.062 },
  { seed: 7, whorls: 27, per: 5, bare: 0.44, radius: 0.105, droop: 0.08, card: 0.064 },
  { seed: 13, whorls: 40, per: 5, bare: 0.2, radius: 0.088, droop: 0.3, card: 0.056 },
  { seed: 23, whorls: 34, per: 7, bare: 0.04, radius: 0.17, droop: 0.42, card: 0.13, fir: true }
];
/** Far trees use a lighter crown. */
const FAR = VARIANTS.map((v) => ({ ...v, whorls: Math.round(v.whorls * 0.42), per: 4, card: v.card * 1.95, radius: v.radius * 1.05 }));

export function buildTrees(model, M, G) {
  const cfg = model.site.trees;
  const group = new THREE.Group();
  group.name = 'trees';
  const circles = [];
  const r = mulberry32(cfg.seed);
  const list = cfg.heroes.map((t, i) => ({ x: t.pos[0], y: t.pos[1], h: t.h, d: t.dbh, v: i % 2, hero: true }));
  const [X0, Y0, X1, Y1] = cfg.region;
  let guard = 0;
  while (list.length < cfg.count + cfg.heroes.length && guard++ < 30000) {
    const x = X0 + r() * (X1 - X0);
    const y = Y0 + r() * (Y1 - Y0);
    if (cfg.clearing.some(([a, b, c, d]) => x > a && x < c && y > b && y < d)) continue;
    if (G.creekD(x, y) < 27 || G.driveD(x, y) < 14 || G.roadD(y) < 7) continue;
    if (model.site.neighbors.some((n) => Math.hypot(n.pos[0] - x, n.pos[1] - y) < Math.max(...n.size) * 0.75)) continue;
    if (list.some((t) => Math.hypot(t.x - x, t.y - y) < (y > 125 ? 6.5 : 9))) continue;
    const near = Math.hypot(x - 30, y - 16) < 150;
    // Far bank and the south-west woods are thick; younger, fuller trees stand among the tall pines.
    const fir = r() < (y > 120 ? 0.34 : 0.12);
    const h = fir ? 18 + r() * 44 : (y > 120 ? 52 : 66) + r() * 48;
    list.push({ x, y, h, d: fir ? h * 0.02 : 0.9 + (h / 110) * 1.2, v: fir ? 3 : Math.floor(r() * 3), near });
  }
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const m4 = new THREE.Matrix4();
  const add = (items, spec, i, far) => {
    if (!items.length) return;
    const crownM = new THREE.InstancedMesh(crown(spec), M.get(spec.fir ? 'boughFir' : 'bough'), items.length);
    const trunkM = new THREE.InstancedMesh(trunkGeo(38, far), M.get(i === 1 ? 'barkDark' : 'bark'), items.length);
    items.forEach((t, k) => {
      const z = G.height(t.x, t.y) - 0.5;
      e.set((r() - 0.5) * 0.025, r() * Math.PI * 2, (r() - 0.5) * 0.025);
      q.setFromEuler(e);
      const base = new THREE.Vector3(t.x, z, -t.y);
      const w = 0.88 + r() * 0.3;
      crownM.setMatrixAt(k, m4.compose(base, q, new THREE.Vector3(t.h * w, t.h, t.h * w)));
      const s = 0.8 + r() * 0.35;
      crownM.setColorAt(k, new THREE.Color(s, s * (0.97 + r() * 0.06), s * 0.98));
      trunkM.setMatrixAt(k, m4.compose(base, q, new THREE.Vector3(t.d / 2, t.h * 0.97, t.d / 2)));
      if (Math.abs(t.x - 30) < 220 && Math.abs(t.y - 10) < 220) circles.push({ x: t.x, y: t.y, r: t.d / 2 + 0.25 });
    });
    for (const m of [crownM, trunkM]) {
      m.castShadow = !far;
      m.receiveShadow = !far;
      m.computeBoundingSphere();
      group.add(m);
    }
  };
  VARIANTS.forEach((spec, i) => {
    add(list.filter((t) => t.v === i && (t.hero || t.near)), spec, i, false);
    add(list.filter((t) => t.v === i && !(t.hero || t.near)), FAR[i], i, true);
  });
  return { group, circles };
}

/** Single tree used for named landscape items. */
export function crownMesh(M, spec, h, w = 1) {
  const m = new THREE.Mesh(crown(spec), M.get('boughFir'));
  m.scale.set(h * w, h, h * w);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

import * as THREE from 'three';
import { Batch, box, cyl, tube, mergeStatic } from './kit.js';
import { mulberry32, noise2 } from './units.js';
import { makeGround, terrainMesh } from './terrain.js';
import { buildTrees } from './trees.js';
import * as TX from './textures.js';

export function buildChimney(model, M) {
  const c = model.chimney;
  const B = new Batch();
  const ext = M.get('brickExt');
  const int = M.get('brickInt');
  const [a, b, d, e] = c.base;
  B.box(ext, a, d, b, e, -0.7, c.baseTop);
  B.box(M.c('#8a7a66'), a - 0.05, d, b - 0.05, e + 0.05, c.baseTop, c.baseTop + 0.12);
  const [s0, s1, s2, s3] = c.stack;
  B.box(ext, s0, s2, s1, s3, c.baseTop, c.topZ - 0.5);
  B.box(ext, s0 - 0.1, s2 + 0.1, s1 - 0.1, s3 + 0.1, c.topZ - 0.5, c.topZ);
  const cx = (s0 + s2) / 2;
  const cy = (s1 + s3) / 2;
  B.box(M.c('#8e5236'), cx - 0.65, cx + 0.65, cy - 0.85, cy + 0.85, c.topZ, c.topZ + 0.7);
  B.box(M.get('iron'), cx - 0.55, cx + 0.55, cy - 0.75, cy + 0.75, c.topZ + 0.7, c.topZ + 0.95);
  B.box(M.get('iron'), cx - 0.85, cx + 0.85, cy - 1.05, cy + 1.05, c.topZ + 0.95, c.topZ + 1.05);

  // Interior fireplace: brick breast, firebox, soldier-course mantel ledge and raised hearth.
  const F = model.floorZ;
  const top = F + model.ceilingHeight;
  const [x0, y0, x1, y1] = c.breast;
  const [fy0, fy1] = c.firebox.y;
  const fz0 = F + c.firebox.z[0];
  const fz1 = F + c.firebox.z[1];
  B.box(int, x0, x1, y0, fy0, F, top);
  B.box(int, x0, x1, fy1, y1, F, top);
  B.box(int, x0, x1, fy0, fy1, fz1, top);
  B.box(int, x0, x1, fy0, fy1, F, fz0);
  B.box(M.get('iron'), x0 - 0.02, x0 + 0.02, fy0, fy1, fz0, fz1);
  const dk = M.get('glassDark');
  B.box(dk, x1 - 0.02, x1 + 0.05, fy0 + 0.05, fy1 - 0.05, fz0 + 0.35, fz1 - 0.3);
  B.box(M.get('iron'), x1, x1 + 0.09, fy0, fy1, fz1 - 0.3, fz1);
  B.box(M.get('iron'), x1, x1 + 0.09, fy0, fy1, fz0, fz0 + 0.35);
  for (let i = 0; i < 13; i++) {
    const y = fy0 + 0.05 + (i * (fy1 - fy0 - 0.3)) / 12;
    B.box(int, x1, x1 + 0.32, y, y + 0.19, fz1 + 0.35, fz1 + 1.0);
  }
  const h = c.hearth;
  B.box(int, h.rect[0], h.rect[2], h.rect[1], h.rect[3], F, F + h.h);
  const g = B.build('chimney');
  return g;
}

function railFence(g, M, f, G, colliders, snowCaps) {
  const wood = M.get('fence');
  const wire = M.c('#54575a', 0.5, 0.6);
  for (let s = 1; s < f.points.length; s++) {
    const [ax, ay] = f.points[s - 1];
    const [bx, by] = f.points[s];
    const L = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(L / (f.style === 'slats' || f.style === 'chain' ? L : 6.6)));
    const ry = Math.atan2(by - ay, bx - ax);
    const at = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
    for (let i = 0; i <= n; i++) {
      const [x, y] = at(i / n);
      const z = Math.max(-1, G.height(x, y));
      box(g, wood, 0.34, f.h + 0.9, 0.34, x, z - 0.8, -y, { ry });
      box(snowCaps, M.get('snowTop'), 0.36, 0.14, 0.36, x, z + f.h + 0.1, -y, { r: 0.06, ry });
    }
    for (let i = 0; i < n; i++) {
      const [x0, y0] = at(i / n);
      const [x1, y1] = at((i + 1) / n);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const z = Math.max(-1, G.height(cx, cy));
      const W = L / n - 0.3;
      const rot = { ry };
      if (f.style === 'slats') {
        for (const h of [0.6, f.h - 0.5]) box(g, wood, W, 0.3, 0.12, cx, z + h, -cy, rot);
        for (let k = 0; k <= W / 0.42; k++) {
          const t = -W / 2 + k * 0.42;
          box(g, wood, 0.24, f.h - 0.2, 0.08, cx + t * Math.cos(ry), z + 0.2, -(cy + t * Math.sin(ry)), rot);
        }
      } else {
        const w = f.style === 'chain' ? M.get('steel') : wood;
        box(g, w, W, f.style === 'chain' ? 0.1 : 0.42, 0.13, cx, z + f.h - 0.45, -cy, rot);
        box(g, w, W, f.style === 'chain' ? 0.1 : 0.4, 0.13, cx, z + 0.25, -cy, rot);
        box(snowCaps, M.get('snowTop'), W, 0.1, 0.17, cx, z + f.h - 0.03, -cy, { r: 0.045, ry });
        const step = f.style === 'chain' ? 0.28 : 0.5;
        for (let k = 1; k * step < W; k++) {
          const t = -W / 2 + k * step;
          box(g, wire, 0.022, f.h - 1, 0.022, cx + t * Math.cos(ry), z + 0.62, -(cy + t * Math.sin(ry)), { cast: false });
        }
        for (let k = 1; k * step < f.h - 0.9; k++) box(g, wire, W, 0.022, 0.022, cx, z + 0.62 + k * step, -cy, { ry, cast: false });
      }
    }
    colliders.push({ minx: Math.min(ax, bx) - 0.2, maxx: Math.max(ax, bx) + 0.2, miny: Math.min(ay, by) - 0.2, maxy: Math.max(ay, by) + 0.2, id: f.id });
  }
}

/** The back deck. Kept apart from the grounds so trying another size does not rebuild the forest. */
export function buildDeck(site, M) {
  const group = new THREE.Group();
  group.name = 'deck';
  const snow = new THREE.Group();
  const g = new THREE.Group();
  const d = site.deck;
  const top = M.get('deck');
  const rim = M.c('#6b4a30', 0.9);
  const lat = M.c('lattice', 0.85);
  const B = new Batch();
  for (const [a, b, c, e] of d.parts) {
    B.box(top, a, c, b, e, d.z - 0.12, d.z);
    B.box(rim, a, c, e - 0.12, e, d.z - 0.45, d.z - 0.1);
    B.box(rim, a, a + 0.12, b, e, d.z - 0.45, d.z - 0.1);
    B.box(rim, c - 0.12, c, b, e, d.z - 0.45, d.z - 0.1);
    B.box(M.c('#15110e', 1), a + 0.35, c - 0.35, b, e - 0.35, -0.6, d.z - 0.14);
  }
  // Diagonal lattice skirt on the exposed edges.
  const skirt = (x0, y0, x1, y1) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    const ry = Math.atan2(y1 - y0, x1 - x0);
    const H = 0.95;
    const z = d.z - 0.45 - H / 2;
    for (let t = -H; t < L; t += 0.36) for (const s of [1, -1]) {
      const m = t + H / 2;
      if (m < 0.2 || m > L - 0.2) continue;
      box(g, lat, H * 1.38, 0.12, 0.03, x0 + ((x1 - x0) * m) / L, z - 0.06, -(y0 + ((y1 - y0) * m) / L), { rz: (s * Math.PI) / 4, ry, order: 'YXZ', cast: false });
    }
  };
  const [p, q] = d.parts;
  const edges = d.skirts ?? [
    [p[0], p[1], p[0], p[3]],
    [d.stairs.rect[2], p[3], p[2], p[3]],
    [p[2], q[3], p[2], p[3]],
    [q[0], q[3], q[2], q[3]],
    [q[2], q[1], q[2], q[3]]
  ];
  for (const s of edges) skirt(...s);
  const [a, b, c, e] = d.stairs.rect;
  for (let i = 0; i < d.stairs.steps; i++) {
    const y = b + (i * (e - b)) / d.stairs.steps;
    const z = d.z - ((i + 1) * (d.z + 0.1)) / (d.stairs.steps + 1);
    B.box(M.c('#4a382b', 0.9), a, c, y, y + (e - b) / d.stairs.steps - 0.12, z - 0.35, z);
    box(snow, M.get('snowTop'), c - a - 0.5, 0.12, 0.7, (a + c) / 2, z, -(y + 0.6), { r: 0.05 });
  }
  mergeStatic(g);
  g.add(B.build('deck'));
  // Patchy snow lying on the boards.
  const N = 48;
  for (const [x0, y0, x1, y1] of d.parts) {
    const geo = new THREE.PlaneGeometry(x1 - x0 - 0.2, y1 - y0 - 0.2, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    for (let i = 0; i < pos.count; i++) {
      const X = pos.getX(i) + cx;
      const Y = cy - pos.getZ(i);
      const n = noise2(X * 0.42, Y * 0.42) * 0.62 + noise2(X * 1.6, Y * 1.6) * 0.38;
      const eave = Y < 35.2 ? 0.14 : 0;
      pos.setY(i, (n - 0.47 - eave) * 0.42);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, M.get('snowTop'));
    m.position.set(cx, d.z, -cy);
    m.receiveShadow = true;
    snow.add(m);
  }
  group.add(g, snow);
  return { group, snow };
}

/** Paths and gravel pads, draped over both the snowy and the bare ground. Stretches under decks and floors are skipped. */
export function buildPaths(model, M, G) {
  const group = new THREE.Group();
  group.name = 'paths';
  const layers = [new THREE.Group(), new THREE.Group()];
  const rects = [...model.site.deck.parts, model.site.deck.stairs.rect, ...model.floors.map((f) => f.rect), ...model.decks.flatMap((d) => [d.rect, d.steps].filter(Boolean))];
  const hidden = (x, y) => rects.some(([a, b, c, d]) => x > a && x < c && y > b && y < d);
  for (const p of model.paths) {
    const rows = [];
    if (p.radius) {
      for (let i = 0; i <= 6; i++) rows.push(Array.from({ length: 33 }, (_, k) => {
        const a = (k / 32) * Math.PI * 2;
        const r = (p.radius * i) / 6 * (i === 6 ? 0.94 + 0.1 * noise2(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9) : 1);
        return [p.pos[0] - Math.cos(a) * r, p.pos[1] + Math.sin(a) * r];
      }));
    } else {
      const curve = new THREE.CatmullRomCurve3(p.points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
      const n = Math.ceil(curve.getLength() / 0.9);
      for (let i = 0; i <= n; i++) {
        const c = curve.getPointAt(i / n);
        const t = curve.getTangentAt(i / n);
        const w = p.width * (0.95 + 0.1 * noise2(i * 0.7, 4));
        rows.push(Array.from({ length: 5 }, (_, k) => [c.x + t.y * w * (k / 4 - 0.5), c.y - t.x * w * (k / 4 - 0.5)]));
      }
    }
    layers.forEach((layer, s) => {
      const B = new Batch();
      const at = ([x, y]) => [x, y, G.height(x, y, !s) + 0.12];
      for (let i = 1; i < rows.length; i++) for (let k = 1; k < rows[0].length; k++) {
        const q = [rows[i - 1][k - 1], rows[i][k - 1], rows[i][k], rows[i - 1][k]];
        if (q.some(([x, y]) => hidden(x, y))) continue;
        B.quad(M.get(p.mat), ...q.map(at).reverse());
      }
      const mesh = B.build(p.id);
      mesh.traverse((o) => { o.castShadow = false; });
      layer.add(mesh);
    });
  }
  group.add(...layers);
  const set = (on) => { layers[0].visible = on; layers[1].visible = !on; };
  return { group, set };
}

/** Decks, slabs and landings that belong to remodel options. */
function addedDecks(model, M) {
  const B = new Batch();
  const rim = M.c('#6b4a30', 0.9);
  for (const d of model.decks) {
    const [a, b, c, e] = d.rect;
    const slab = d.mat === 'concrete';
    const top = M.get(d.mat ?? 'deck');
    if (slab) B.box(top, a, c, b, e, -1.5, d.z);
    else {
      B.box({ t: top, e: rim, w: rim, n: rim, s: rim }, a, c, b, e, d.z - 0.45, d.z);
      B.box(M.c('#2a2019', 1), a + 0.3, c - 0.3, b + 0.3, e - 0.3, -1.4, d.z - 0.44);
    }
    if (!d.steps) continue;
    const [p, q, r, s] = d.steps;
    const n = d.stepCount ?? 2;
    for (let i = 0; i < n; i++) {
      const w = (s - q) / n;
      const y = d.stepsTo === 'n' ? q + i * w : s - (i + 1) * w;
      const z = d.z - ((i + 1) * (d.z + 0.3)) / (n + 1);
      B.box(slab ? top : { t: top, e: rim, w: rim, n: rim, s: rim }, p, r, y, y + w, slab ? -1.2 : z - 0.4, z);
    }
  }
  return B.build('added-decks');
}

function neighbors(site, M, snow) {
  const g = new THREE.Group();
  for (const n of site.neighbors) {
    const B = new Batch();
    const S = new Batch();
    const [w, d, h] = n.size;
    B.box(M.c(n.color, 0.9), -w / 2, w / 2, -d / 2, d / 2, -1, h);
    const pk = (d / 2) * n.roof;
    const z = (x, y) => h + pk - Math.abs(y) * n.roof;
    for (const poly of [[[-w / 2 - 1.5, -d / 2 - 1.5], [w / 2 + 1.5, -d / 2 - 1.5], [w / 2 + 1.5, 0], [-w / 2 - 1.5, 0]], [[-w / 2 - 1.5, 0], [w / 2 + 1.5, 0], [w / 2 + 1.5, d / 2 + 1.5], [-w / 2 - 1.5, d / 2 + 1.5]]]) {
      B.slab(poly, z, 0.5, { top: M.c('#4b4642'), bottom: M.c('#3a2d25'), side: M.c('#3a2d25') });
      S.slab(poly, (x, y) => z(x, y) + 0.5, 0.5, { top: M.get('snowTop'), side: M.get('snowTop') });
    }
    for (const s of [-1, 1]) {
      const x = (s * w) / 2;
      const t = [[x, -d / 2, h], [x, d / 2, h], [x, 0, h + pk]];
      B.tri(M.c(n.color, 0.9), ...(s > 0 ? t : [t[0], t[2], t[1]]));
      for (const y of [-d / 4, d / 5]) B.box(M.get('glassDark'), x - 0.1, x + 0.1, y - 1.6, y + 1.6, 3, 6.5);
    }
    for (const [parent, b] of [[g, B], [snow, S]]) {
      const q = b.build('neighbor');
      q.position.set(n.pos[0], 0, -n.pos[1]);
      q.rotation.y = THREE.MathUtils.degToRad(-n.facing);
      parent.add(q);
    }
  }
  return g;
}

/** Red-stemmed willow and dry grass along the creek banks. */
function brush(site, M, G) {
  const r = mulberry32(31);
  const spots = [];
  let guard = 0;
  while (spots.length < 620 && guard++ < 9000) {
    const x = -170 + r() * 400;
    const y = 76 + r() * 100;
    const d = G.creekD(x, y);
    if (d < 22.5 || d > 52 || (y < 96 && d > 25) || noise2(x * 0.06, y * 0.06) < 0.42) continue;
    spots.push([x, y, 1.6 + r() * 3.2]);
  }
  const p = [];
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const l = 0.55 + r() * 0.45;
    const s = 0.1 + r() * 0.45;
    const w = 0.012;
    const bx = Math.cos(a) * 0.08;
    const bz = Math.sin(a) * 0.08;
    const tx = Math.cos(a) * s;
    const tz = Math.sin(a) * s;
    p.push(bx - w, 0, bz, bx + w, 0, bz, tx, l, tz, bx, 0, bz - w, bx, 0, bz + w, tx, l, tz);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const m = new THREE.InstancedMesh(geo, M.get('brush'), spots.length);
  const M4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, y, s], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
    m.setMatrixAt(i, M4.compose(new THREE.Vector3(x, Math.max(-3.4, G.height(x, y)) - 0.1, -y), q, new THREE.Vector3(s * 1.5, s, s * 1.5)));
    m.setColorAt(i, new THREE.Color(['#6b3524', '#7d4a2c', '#8f744a', '#5b2d22'][i % 4]));
  });
  m.computeBoundingSphere();
  return m;
}

function rocks(M, covered) {
  const g = new THREE.Group();
  const r = mulberry32(5);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 0.82 + noise2(pos.getX(i) * 2 + 9, pos.getY(i) * 2 + pos.getZ(i) * 2 + 9) * 0.36;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const list = [];
  for (let i = 0; i < 100; i++) list.push([r() * 38, -0.55 - r() * 0.75, 0.16 + r() * 0.24]);
  for (let i = 0; i < 46; i++) list.push([-0.5 - r() * 0.8, r() * 17, 0.14 + r() * 0.22]);
  for (let i = 0; i < 26; i++) list.push([39 + r() * 1.4, 8 + r() * 8, 0.25 + r() * 0.6]);
  const m = new THREE.InstancedMesh(geo, M.c('#ffffff', 0.92), list.length);
  const M4 = new THREE.Matrix4();
  list.forEach(([x, y, s], i) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 6, r() * 3));
    m.setMatrixAt(i, M4.compose(new THREE.Vector3(x, -0.42, -y), q, (covered(x, y) ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(s * 1.25, s * 0.8, s))));
    m.setColorAt(i, new THREE.Color(['#8c8880', '#6f6d69', '#a19a8c', '#7d766c'][i % 4]));
  });
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return g;
}

/** Distant treeline textures, painted once and shared by every rebuild. */
let bands;
function horizon() {
  if (!bands) {
    bands = { snow: TX.forestBand(true), bare: TX.forestBand(false) };
    for (const t of Object.values(bands)) t.repeat.set(5, 1);
  }
  return bands;
}

export function buildSite(model, M) {
  const { site } = model;
  const group = new THREE.Group();
  group.name = 'site';
  const snow = new THREE.Group();
  snow.name = 'snow-extras';
  const dry = new THREE.Group();
  const colliders = [];
  const G = makeGround(model);

  snow.add(terrainMesh(G, M.get('terrain'), true));
  dry.add(terrainMesh(G, M.get('terrainDry'), false));

  // Driveway and street.
  const d = site.driveway;
  const pave = new Batch();
  const as = M.get('asphalt');
  let py = d.west[0][1];
  for (let y = py - 3; y >= G.south - 4; y -= 3) {
    pave.quad(as, [G.edgeX(d.west, y) - 2, y, d.z], [G.edgeX(d.east, y) + 2, y, d.z], [G.edgeX(d.east, py) + 2, py, d.z], [G.edgeX(d.west, py) - 2, py, d.z]);
    py = y;
  }
  pave.box(M.get('concrete'), 38.6, 62.4, 12.6, 16.9, -1, d.z + 0.05);
  pave.box(as, -500, 560, site.road.y - site.road.width / 2 - 2, site.road.y + site.road.width / 2 + 2, -1.2, d.z - 0.02);
  group.add(pave.build('paving'));

  // Leftover packed snow on the blacktop.
  const patch = new THREE.PlaneGeometry(26, 130, 40, 150);
  patch.rotateX(-Math.PI / 2);
  const pp = patch.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const X = pp.getX(i) + 56;
    const Y = -56 - pp.getZ(i);
    const n = noise2(X * 0.16, Y * 0.32) * 0.65 + noise2(X * 0.8, Y * 1.1) * 0.35;
    pp.setY(i, G.driveD(X, Y) > 0 ? -0.6 : (n - 0.7 + Math.max(0, -Y - 20) * 0.0009) * 0.3);
    pp.setX(i, pp.getX(i));
  }
  patch.computeVertexNormals();
  const pm = new THREE.Mesh(patch, M.get('snowTop'));
  pm.position.set(56, d.z, 56);
  pm.receiveShadow = true;
  snow.add(pm);

  const w = new THREE.Mesh(new THREE.PlaneGeometry(1000, 150), M.get('water'));
  w.rotation.x = -Math.PI / 2;
  w.position.set(30, site.creek.z, -118);
  w.receiveShadow = true;
  w.name = 'water';
  group.add(w);

  group.add(addedDecks(model, M));
  const added = [...model.floors.filter((f) => f.variant).map((f) => f.rect), ...model.decks.flatMap((k) => [k.rect, k.steps].filter(Boolean))];
  const covered = (x, y) => added.some(([a, b, c, e]) => x > a - 0.5 && x < c + 0.5 && y > b - 0.5 && y < e + 0.5);
  const fences = new THREE.Group();
  const caps = new THREE.Group();
  for (const f of site.fences) railFence(fences, M, f, G, colliders, caps);
  group.add(mergeStatic(fences));
  snow.add(mergeStatic(caps));
  group.add(neighbors(site, M, snow), brush(site, M, G), rocks(M, covered));

  // Overhead service line and pole at the south-west.
  const pole = new THREE.Group();
  cyl(pole, M.get('barkDark'), 0.5, 0.35, 36, -58, -1, 118);
  box(pole, M.get('fence'), 7, 0.35, 0.35, -58, 32, 118, { ry: 0.5 });
  tube(pole, M.get('iron'), [[-58, 33, 118], [-30, 23, 60], [0.5, 14, -1.5]], 0.04, { n: 24 });
  group.add(mergeStatic(pole));

  // Horizon: soft forest strips and a low ridge.
  const far = new THREE.Group();
  far.name = 'backdrop';
  const bandMat = (o) => new THREE.MeshBasicMaterial({ transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, ...o });
  const tex = horizon();
  const ridge = new THREE.CylinderGeometry(980, 980, 1, 160, 1, true);
  const rp = ridge.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const a = Math.atan2(rp.getZ(i), rp.getX(i));
    rp.setY(i, rp.getY(i) > 0 ? 62 + noise2(Math.cos(a) * 3 + 20, Math.sin(a) * 3 + 20) * 105 : -30);
  }
  const rm = new THREE.Mesh(ridge, bandMat({ color: '#93a4b0', opacity: 0.95 }));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(500, 500, 112, 80, 1, true), bandMat({ map: tex.snow, alphaTest: 0.1 }));
  band.position.y = 48;
  rm.renderOrder = -3;
  band.renderOrder = -2;
  far.add(rm, band);
  group.add(far);

  const trees = buildTrees(model, M, G);
  group.add(trees.group, snow, dry);
  const setSnow = (on) => {
    snow.visible = on;
    dry.visible = !on;
    band.material.map = on ? tex.snow : tex.bare;
  };
  const ridgeColor = rm.material.color.clone();
  /** Unlit backdrop, so it has to be dimmed by hand as daylight goes. */
  const setDaylight = (k) => {
    const dim = new THREE.Color('#10151d').lerp(new THREE.Color('#ffffff'), k);
    band.material.color.copy(dim);
    rm.material.color.copy(ridgeColor).multiply(dim);
  };
  return { group, trees: trees.group, colliders, circles: trees.circles, setSnow, setDaylight, ground: G };
}

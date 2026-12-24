import * as THREE from 'three';
import { fbm, noise2, smooth } from './units.js';

/** x of a driveway edge polyline at a given y (edges run roughly north-south). */
function edgeX(pts, y) {
  if (y >= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) if (y >= pts[i][1]) {
    const [a, b] = [pts[i - 1], pts[i]];
    return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
  }
  return pts.at(-1)[0];
}

function creekDistance(path, x, y) {
  let best = 1e9;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1];
    const [bx, by] = path[i];
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return best;
}

/** Height function shared by the ground mesh, walking camera and object placement. Feet. */
export function makeGround(model) {
  const { site } = model;
  const { west, east } = site.driveway;
  const shells = model.roofs.map((r) => [r.x[0], r.y[0], r.x[1], r.y[1]]);
  const south = Math.min(...west.map((p) => p[1]));

  /** Signed distance (approx.) outside the ploughed drive; negative inside. */
  const driveD = (x, y) => {
    if (y > west[0][1] + 1 || y < south - 40) return 99;
    const w = edgeX(west, y) + (noise2(y * 0.35, 3) - 0.5) * 1.6;
    const e = edgeX(east, y) + (noise2(y * 0.35, 9) - 0.5) * 1.6;
    return x < w ? w - x : x > e ? x - e : -Math.min(x - w, e - x);
  };
  const houseD = (x, y) => {
    let d = 1e9;
    for (const [a, b, c, e] of shells) d = Math.min(d, Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - e)));
    return d;
  };
  const roadD = (y) => Math.abs(y - site.road.y) - site.road.width / 2;

  const height = (x, y, snow = true) => {
    const cd = creekDistance(site.creek.path, x, y);
    const half = site.creek.width / 2;
    let z = snow ? (fbm(x * 0.05 + 40, y * 0.05 + 40, 4) - 0.5) * 0.7 + (fbm(x * 0.4 + 9, y * 0.4 + 9, 3) - 0.5) * 0.16 : site.bareZ + (fbm(x * 0.06 + 40, y * 0.06 + 40, 4) - 0.5) * 0.5;
    z -= smooth(48, 72, y) * 0.95;
    if (y > 110) z += smooth(122, 230, y) * 5;
    const hd = houseD(x, y);
    z *= smooth(0, 14, hd);
    if (snow) z -= (1 - smooth(0.7, 2.1, hd + (noise2(x * 0.8, y * 0.8) - 0.5))) * 0.5;
    if (hd < 0.001) z = -1.4;
    const dd = Math.min(driveD(x, y), roadD(y));
    if (dd < 16) {
      if (snow) {
        const lump = 0.45 + fbm(x * 0.38, y * 0.38, 4) * 1.15 + (noise2(x * 1.3, y * 1.3) - 0.5) * 0.8;
        const nearHouse = smooth(1, 5, hd);
        z += 1.25 * lump * smooth(0.1, 2.2, dd) * (1 - smooth(3.6, 9, dd)) * nearHouse;
      }
      z += (site.driveway.z - 0.5 - z) * (1 - smooth(-0.5, 1.0, dd));
    }
    if (cd < half + 9) z += (-7 - z) * (1 - smooth(half - 5, half + 6, cd + (noise2(x * 0.12, y * 0.12) - 0.5) * 7));
    return z;
  };
  return { height, driveD, roadD, houseD, creekD: (x, y) => creekDistance(site.creek.path, x, y), edgeX, south };
}

/** Non-uniform grid that is dense around the house and coarse far away. */
function axis(a, b, da, db, fine, coarse) {
  const out = [];
  let v = a;
  while (v < b) {
    out.push(v);
    const d = v < da ? da - v : v > db ? v - db : 0;
    v += fine + (coarse - fine) * smooth(0, 160, d);
  }
  out.push(b);
  return out;
}

export function terrainMesh(G, mat, snow) {
  const xs = axis(-520, 600, -35, 95, 1.2, 18);
  const ys = axis(-520, 560, -80, 95, 1.2, 18);
  const nx = xs.length;
  const ny = ys.length;
  const pos = new Float32Array(nx * ny * 3);
  const col = new Float32Array(nx * ny * 3);
  const uv = new Float32Array(nx * ny * 2);
  const [tx, ty] = mat.userData.tile;
  const C = { snow: [0.985, 0.98, 0.975], litter: [0.2, 0.15, 0.11], bank: [0.4, 0.3, 0.19], grass: [0.27, 0.29, 0.14], dry: [0.36, 0.31, 0.18], grit: [0.55, 0.56, 0.58] };
  for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i++) {
    const x = xs[k];
    const y = ys[j];
    pos[i * 3] = x;
    pos[i * 3 + 1] = G.height(x, y, snow);
    pos[i * 3 + 2] = -y;
    uv[i * 2] = x / tx;
    uv[i * 2 + 1] = y / ty;
    const n = fbm(x * 0.13 + 3, y * 0.13 + 3, 4);
    const hd = G.houseD(x, y);
    const cd = G.creekD(x, y);
    let c = snow ? C.snow : n > 0.5 ? C.grass : C.dry;
    const mix = (to, t) => { c = c.map((v, q) => v + (to[q] - v) * Math.min(1, Math.max(0, t))); };
    if (snow) {
      mix(C.litter, (1 - smooth(0.8, 2.2, hd + (n - 0.5) * 1.6)) * 0.92);
      mix(C.bank, (1 - smooth(22, 32, cd)) * smooth(0.4, 0.58, n) * 0.95);
      if (y > 110) mix(C.bank, smooth(0.52, 0.64, n) * (1 - smooth(140, 210, y)) * 0.8);
      const dd = Math.min(G.driveD(x, y), G.roadD(y));
      if (dd < 9) mix(C.grit, (1 - smooth(0.4, 3.4, dd)) * 0.5 * n);
    } else mix(C.litter, 0.35 + (1 - smooth(0.5, 3, hd)) * 0.4);
    col.set(c, i * 3);
  }
  const idx = [];
  for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nx - 1; k++) {
    const a = j * nx + k;
    idx.push(a, a + 1, a + nx + 1, a, a + nx + 1, a + nx);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.castShadow = false;
  m.name = snow ? 'ground-snow' : 'ground-dry';
  return m;
}

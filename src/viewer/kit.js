import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Geometry helpers. Everything below the model root is authored in feet; the root group is scaled to metres.

/** Planar-maps UVs in feet, divided by the material's real-world tile size, so textures keep a true scale. */
export function worldUV(geo, mat, ox = 0, oy = 0, oz = 0) {
  const tile = mat?.userData?.tile;
  if (!tile) return geo;
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = geo.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + ox;
    const y = p.getY(i) + oy;
    const z = p.getZ(i) + oz;
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, x / tile[0], -z / tile[1]);
    else if (ax > az) uv.setXY(i, -z / tile[0], y / tile[1]);
    else uv.setXY(i, x / tile[0], y / tile[1]);
  }
  geo.setAttribute('uv', uv);
  return geo;
}

/** Rescales 0..1 UVs so a tiled material keeps its real-world size over a surface of `w` x `h` feet. */
export function scaleUV(geo, mat, w, h) {
  const t = mat.userData?.tile;
  if (!t) return geo;
  const uv = geo.attributes.uv;
  const a = Math.max(1, Math.round(w / t[0]));
  const n = geo.attributes.normal;
  const p = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    if (geo.type === 'CylinderGeometry' && Math.abs(n.getY(i)) > 0.99) uv.setXY(i, p.getX(i) / t[0], p.getZ(i) / t[1]);
    else uv.setXY(i, uv.getX(i) * a, (uv.getY(i) * h) / t[1]);
  }
  return geo;
}

function place(g, geo, mat, x, y, z, o) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx || o.ry || o.rz) m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, o.order ?? 'XYZ');
  if (o.s) m.scale.set(...o.s);
  m.castShadow = o.cast ?? !mat.transparent;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

/** Box with base at y. `o.r` rounds the edges. */
export function box(g, mat, w, h, d, x = 0, y = 0, z = 0, o = {}) {
  const r = o.r ? Math.min(o.r, w / 2.01, h / 2.01, d / 2.01) : 0;
  const geo = r ? new RoundedBoxGeometry(w, h, d, o.seg ?? 3, r) : new THREE.BoxGeometry(w, h, d);
  worldUV(geo, mat, x, y + h / 2, z);
  return place(g, geo, mat, x, y + h / 2, z, o);
}

/** Vertical cylinder/cone with base at y. */
export function cyl(g, mat, r0, r1, h, x = 0, y = 0, z = 0, o = {}) {
  const geo = scaleUV(new THREE.CylinderGeometry(r1, r0, h, o.seg ?? 20, 1, !!o.open), mat, Math.PI * (r0 + r1), h);
  return place(g, geo, mat, x, y + h / 2, z, o);
}

export const sph = (g, mat, r, x, y, z, o = {}) => place(g, new THREE.SphereGeometry(r, o.seg ?? 18, o.seg2 ?? 12), mat, x, y, z, o);

/** Surface of revolution from [radius, height] pairs. */
export function lathe(g, mat, pts, x = 0, y = 0, z = 0, o = {}) {
  if (pts[0][1] > pts.at(-1)[1]) pts = [...pts].reverse();
  const R = Math.max(...pts.map((p) => p[0]));
  const len = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  const geo = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), o.seg ?? 24);
  return place(g, scaleUV(geo, mat, Math.PI * 2 * R, len), mat, x, y, z, o);
}

/** Round bar through a list of points. */
export function tube(g, mat, pts, r = 0.04, o = {}) {
  const v = pts.map((p) => new THREE.Vector3(...p));
  const curve = o.straight || v.length === 2 ? polyline(v) : new THREE.CatmullRomCurve3(v, false, 'catmullrom', o.tension ?? 0.5);
  return place(g, new THREE.TubeGeometry(curve, o.n ?? Math.max(2, (v.length - 1) * (o.straight ? 1 : 6)), r, o.seg ?? 8), mat, 0, 0, 0, o);
}

function polyline(v) {
  const c = new THREE.CurvePath();
  for (let i = 1; i < v.length; i++) c.add(new THREE.LineCurve3(v[i - 1], v[i]));
  return c;
}

/** Extrudes an outline drawn in (x, y) by `depth` along z, centred. */
export function extrude(g, mat, pts, depth, x = 0, y = 0, z = 0, o = {}) {
  const shape = pts instanceof THREE.Shape ? pts : new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const b = o.bevel ?? 0;
  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: o.bseg ?? 3, curveSegments: o.curve ?? 10 });
  geo.translate(0, 0, -depth / 2 + b);
  worldUV(geo, mat, x, y, z);
  return place(g, geo, mat, x, y, z, o);
}

export function plane(g, mat, w, h, x, y, z, o = {}) {
  return place(g, new THREE.PlaneGeometry(w, h, o.n ?? 1, o.n ?? 1), mat, x, y, z, { cast: false, ...o });
}

/** Collects quads and polygons per material into single meshes. Coordinates are model feet: x east, y north, z up. */
export class Batch {
  constructor() {
    this.parts = new Map();
  }

  _get(mat) {
    if (!this.parts.has(mat)) this.parts.set(mat, { p: [], n: [], u: [] });
    return this.parts.get(mat);
  }

  tri(mat, a, b, c, uvs) {
    const q = this._get(mat);
    const A = [a[0], a[2], -a[1]];
    const B = [b[0], b[2], -b[1]];
    const C = [c[0], c[2], -c[1]];
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1;
    const t = mat.userData?.tile ?? [1, 1];
    [A, B, C].forEach((P, i) => {
      q.p.push(...P);
      q.n.push(n[0] / l, n[1] / l, n[2] / l);
      if (uvs) q.u.push(...uvs[i]);
      else if (Math.abs(n[1] / l) > 0.7) q.u.push(P[0] / t[0], -P[2] / t[1]);
      else if (Math.abs(n[0]) > Math.abs(n[2])) q.u.push(-P[2] / t[0], P[1] / t[1]);
      else q.u.push(P[0] / t[0], P[1] / t[1]);
    });
  }

  /** Counter-clockwise quad as seen from its visible side. */
  quad(mat, a, b, c, d) {
    if (!mat) return;
    this.tri(mat, a, b, c);
    this.tri(mat, a, c, d);
  }

  /** Axis-aligned box; `m` is one material or {e,w,n,s,t,b} per face (missing = skipped). */
  box(m, x0, x1, y0, y1, z0, z1) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    const f = m.isMaterial ? { e: m, w: m, n: m, s: m, t: m, b: m } : m;
    this.quad(f.e, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
    this.quad(f.w, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
    this.quad(f.s, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    this.quad(f.n, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
    this.quad(f.t, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad(f.b, [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]);
  }

  /** Slab over a plan polygon (counter-clockwise [x, y]) whose underside follows z(x, y). */
  slab(poly, z, thick, { top, bottom, side, holeSide }, holes = []) {
    const v2 = (q) => q.map((p) => new THREE.Vector2(...p));
    const tris = THREE.ShapeUtils.triangulateShape(v2(poly), holes.map(v2));
    const pts = [...poly, ...holes.flat()];
    const at = (i, dz) => [pts[i][0], pts[i][1], z(...pts[i]) + dz];
    for (const [a, b, c] of tris) {
      const ccw = (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) > 0;
      const [i, j, k] = ccw ? [a, b, c] : [a, c, b];
      if (top) this.tri(top, at(i, thick), at(j, thick), at(k, thick));
      if (bottom) this.tri(bottom, at(i, 0), at(k, 0), at(j, 0));
    }
    if (side) for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      this.quad(side, at(i, 0), at(j, 0), at(j, thick), at(i, thick));
    }
    // Holes run clockwise, so their sides face inwards.
    let first = poly.length;
    for (const h of holes) {
      if (holeSide) h.forEach((_, i) => {
        const [p, q] = [first + i, first + ((i + 1) % h.length)];
        this.quad(holeSide, at(p, 0), at(q, 0), at(q, thick), at(p, thick));
      });
      first += h.length;
    }
  }

  build(name = '') {
    const g = new THREE.Group();
    g.name = name;
    for (const [mat, q] of this.parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2));
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = !mat.transparent;
      m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }
}

/** Collapses a group's plain meshes into one mesh per material to keep draw calls low. */
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const keep = [];
  group.traverse((o) => {
    if (o === group) return;
    if (o.isLight) keep.push(o);
    if (!o.isMesh) return;
    if (o.isInstancedMesh || Array.isArray(o.material) || o.material.vertexColors) return keep.push(o);
    const key = `${o.material.uuid}:${o.castShadow}`;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, geos: [] });
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    geo.morphAttributes = {};
    buckets.get(key).geos.push(geo);
    o.geometry.dispose();
  });
  for (const o of keep) {
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    o.removeFromParent();
    m.decompose(o.position, o.quaternion, o.scale);
  }
  group.clear();
  for (const { mat, cast, geos } of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    if (mat.transparent) m.renderOrder = 2;
    group.add(m);
  }
  for (const o of keep) group.add(o);
  return group;
}

import * as THREE from 'three';

export const FT = 0.3048;

/** Model frame (x east, y north, z up, feet) -> Three.js world (x east, y up, z south, metres). */
export function toV3(x, y, z = 0, out = new THREE.Vector3()) {
  return out.set(x * FT, z * FT, -y * FT);
}

/** Compass facing (0 = north, 90 = east) -> yaw about +Y for an object whose front is +Z. */
export const yawFromFacing = (deg) => THREE.MathUtils.degToRad(180 - deg);

/** Compass facing -> camera yaw (a camera looks along -Z). */
export const cameraYawFromFacing = (deg) => THREE.MathUtils.degToRad(-deg);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = new Uint8Array(512);
{
  const r = mulberry32(1234);
  const a = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = a[i & 255];
}

/** Smooth value noise in 0..1. With integer periods px/py it tiles seamlessly. */
export function noise2(x, y, px = 256, py = 256) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = (n, p) => ((n % p) + p) % p;
  const x0 = w(xi, px);
  const x1 = w(xi + 1, px);
  const y0 = w(yi, py);
  const y1 = w(yi + 1, py);
  const h = (a, b) => P[(P[a & 255] + b) & 255] / 255;
  const a = h(x0, y0) + (h(x1, y0) - h(x0, y0)) * u;
  const b = h(x0, y1) + (h(x1, y1) - h(x0, y1)) * u;
  return a + (b - a) * v;
}

export function fbm(x, y, oct = 4, p = 256) {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y, p, p);
    x *= 2;
    y *= 2;
    p *= 2;
    a *= 0.5;
  }
  return s / (1 - a * 2 + a);
}

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

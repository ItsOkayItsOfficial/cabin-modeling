import * as THREE from 'three';
import { Batch } from './kit.js';

/** Height of a roof's underside as a function of plan position. */
export function roofUnderside(r) {
  const ridge = r.eaveZ[0] + r.pitch * (r.ridgeY - r.y[0]);
  const nPitch = (ridge - r.eaveZ[1]) / (r.y[1] - r.ridgeY);
  return (x, y) => (y <= r.ridgeY ? ridge - r.pitch * (r.ridgeY - y) : ridge - nPitch * (y - r.ridgeY));
}

/**
 * Stretches of a roof end at `x` that stand clear of the neighbouring roofs, as [y0, y1, floor0, floor1]: below
 * `floor` the end is hidden by (and may be indoors under) a neighbour, so only finished walls belong there.
 */
export function exposedEnd(r, x, roofs, [ya, yb], margin = 0) {
  const under = roofUnderside(r);
  const near = r.trusses ? [] : roofs.filter((n) => n !== r && n.id !== r.id && !n.trusses && x >= n.x[0] - n.overhang.w - 0.01 && x <= n.x[1] + n.overhang.e + 0.01)
    .map((n) => ({ a: n.y[0] - n.overhang.s, b: n.y[1] + n.overhang.n, n, under: roofUnderside(n) }));
  if (!near.length) return [[ya, r.ridgeY, -Infinity, -Infinity], [r.ridgeY, yb, -Infinity, -Infinity]];
  const floor = (y) => Math.max(-Infinity, ...near.filter((n) => y >= n.a && y <= n.b).map((n) => n.under(x, y) + n.n.thickness * 0.5));
  const stops = [ya, yb, r.ridgeY, ...near.flatMap((n) => [n.a, n.b, n.n.ridgeY])].filter((y) => y >= ya && y <= yb).sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i < stops.length - 1; i++) {
    let [a, b] = [stops[i], stops[i + 1]];
    if (b - a < 1e-6) continue;
    const at = (y) => floor(THREE.MathUtils.clamp(y, a + 1e-6, b - 1e-6));
    const gap = (y) => under(x, y) + margin - at(y);
    const [ga, gb] = [gap(a), gap(b)];
    if (ga <= 1e-4 && gb <= 1e-4) continue;
    const [fa, fb] = [at(a), at(b)];
    const cross = ga <= 0 || gb <= 0 ? a + ((b - a) * ga) / (ga - gb) : null;
    const f = (y) => (Number.isFinite(fa) ? fa + ((fb - fa) * (y - a)) / (b - a) : fa);
    const [c, d] = [ga <= 0 ? cross : a, gb <= 0 ? cross : b];
    out.push([c, d, f(c), f(d)]);
  }
  return out;
}

/** Frame around a skylight, in feet: width beyond the opening and height above the shingles. */
export const CURB = { w: 0.2, h: 0.4 };

/** The roof a skylight at this plan position is cut into. */
export const skylightRoof = (roofs, x, y) => roofs.find((r) => !r.trusses && x >= r.x[0] && x <= r.x[1] && y >= r.y[0] && y <= r.y[1]);

/** Roof shells, snow, eaves, gables, trusses, and vents: everything that lifts off with the roof except ceilings (see ceilings.js). */
export function buildRoofs(model, M, { vents = true, roofs = model.roofs, skylights = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'roof';
  const B = new Batch();
  const S = new Batch();
  const roofMat = M.get('roof');
  const soffit = M.get('soffit');
  const fascia = M.c('trim', 0.7);
  const snowMat = M.get('snowTop');
  const heights = [];

  for (const r of model.roofs) {
    const [x0, x1] = r.x;
    const [y0, y1] = r.y;
    const o = r.overhang;
    const ridge = r.eaveZ[0] + r.pitch * (r.ridgeY - y0);
    const under = roofUnderside(r);
    const X0 = x0 - o.w;
    const X1 = x1 + o.e;
    const ya = y0 - o.s;
    const yb = y1 + o.n;
    const ry = r.ridgeY;
    const wr = r.westReturn;
    const south = wr ? [[X0, ya], [X1, ya], [X1, ry], [wr.x, ry], [wr.x, wr.y0], [X0, wr.y0]] : [[X0, ya], [X1, ya], [X1, ry], [X0, ry]];
    const north = wr ? [[wr.x, ry], [X1, ry], [X1, yb], [wr.x, yb]] : [[X0, ry], [X1, ry], [X1, yb], [X0, yb]];
    const inner = soffit;
    const holes = (poly, d) => skylights
      .filter(({ rect: [a, b, c, e] }) => skylightRoof(roofs, (a + c) / 2, (b + e) / 2) === roofs.find((q) => q.id === r.id) && ((b + e) / 2 < ry) === (poly === south))
      .map(({ rect: [a, b, c, e] }) => [[a - d, b - d], [a - d, e + d], [c + d, e + d], [c + d, b - d]]);
    for (const poly of [south, north]) B.slab(poly, under, r.thickness, { top: roofMat, bottom: inner, side: fascia }, holes(poly, 0));
    heights.push({ r, under });

    const inset = (poly, d) => {
      const cx = (Math.min(...poly.map((p) => p[0])) + Math.max(...poly.map((p) => p[0]))) / 2;
      return poly.map(([x, y]) => [x + (x < cx ? d : -d), Math.abs(y - ry) < 1e-6 ? y : y < ry ? y + d : y - d]);
    };
    for (const poly of [south, north]) S.slab(inset(poly, 0.12), (x, y) => under(x, y) + r.thickness, 0.36, { top: snowMat, side: snowMat, holeSide: snowMat }, holes(poly, CURB.w + 0.1));

    // Fascia boards on eaves and rakes.
    const fh = 0.62;
    const rake = (x, a, b) => {
      const p = [x - 0.07, x + 0.07];
      const q = (y) => under(0, y) + r.thickness + 0.02;
      for (const [c, d, fc, fd] of exposedEnd(r, x, roofs, [a, b], r.thickness)) {
        if (!Number.isFinite(fc)) {
          B.slab([[p[0], c], [p[1], c], [p[1], d], [p[0], d]], (x_, y) => q(y) - fh, fh, { top: fascia, bottom: fascia, side: fascia });
          continue;
        }
        // Where another roof passes underneath, the board stops on it instead of hanging into the rooms below.
        const lo = (y) => Math.min(q(y), Math.max(q(y) - fh, fc + ((fd - fc) * (y - c)) / (d - c)));
        const P = (px, y, z) => [px, y, z];
        B.quad(fascia, P(p[0], d, lo(d)), P(p[0], c, lo(c)), P(p[0], c, q(c)), P(p[0], d, q(d)));
        B.quad(fascia, P(p[1], c, lo(c)), P(p[1], d, lo(d)), P(p[1], d, q(d)), P(p[1], c, q(c)));
        B.quad(fascia, P(p[0], c, q(c)), P(p[1], c, q(c)), P(p[1], d, q(d)), P(p[0], d, q(d)));
      }
    };
    const west = wr ? wr.x : X0;
    const eave = (y, xa, xb) => B.box(fascia, xa, xb, y - 0.07, y + 0.07, under(0, y) + r.thickness - fh + 0.04, under(0, y) + r.thickness + 0.03);
    eave(ya, X0, X1);
    eave(yb, west, X1);
    rake(X1, ya, ry);
    rake(X1, ry, yb);
    if (!wr) { rake(X0, ya, ry); rake(X0, ry, yb); } else { rake(wr.x, wr.y0, ry); rake(wr.x, ry, yb); }

    // Exposed rafter tails.
    const tail = M.c('siding', 0.8);
    for (let x = X0 + 1; x < X1; x += 2) for (const [a, b] of [[ya + 0.1, y0], [y1, yb - 0.1]]) {
      if (x < x0 && wr && a < ry) continue;
      B.slab([[x - 0.07, a], [x + 0.07, a], [x + 0.07, b], [x - 0.07, b]], (x_, y) => under(0, y) - 0.42, 0.42, { bottom: tail, side: tail });
    }

    // Gable walls between plate and rafters.
    for (const end of r.gables ?? []) {
      const xe = end === 'w' ? x0 : x1;
      // A gable that lands on another building's wall sits just inside that wall's thickness.
      const lo = end === 'w' ? xe - (wr ? 0.42 : 0) : xe - 0.46;
      const hi = lo + (wr && end === 'w' ? 0.4 : 0.46);
      const ext = M.get('siding');
      const ins = r.trusses ? M.get('studs') : M.get('ply');
      const zb = Math.min(...r.eaveZ) - 0.02;
      const open = exposedEnd(r, xe, roofs, [y0, y1]);
      const clipped = open.some(([, , f]) => Number.isFinite(f));
      const pts = [[y0, zb], [y1, zb], [y1, under(0, y1)], [ry, ridge], [y0, under(0, y0)]];
      const face = (x, mat, out) => {
        if (clipped) {
          for (const [a, b, fa, fb] of open) {
            const q = [[x, a, Math.max(zb, fa)], [x, b, Math.max(zb, fb)], [x, b, under(0, b)], [x, a, under(0, a)]];
            B.quad(mat, ...(out > 0 ? q : q.reverse()));
          }
          return;
        }
        for (let i = 1; i < pts.length - 1; i++) {
          const t = [pts[0], pts[i], pts[i + 1]].map(([y, z]) => [x, y, z]);
          B.tri(mat, ...(out > 0 ? t : [t[0], t[2], t[1]]));
        }
      };
      face(end === 'w' ? lo : hi, ext, end === 'w' ? -1 : 1);
      face(end === 'w' ? hi : lo, ins, end === 'w' ? 1 : -1);
      if (r.vent === end) {
        const f = end === 'w' ? lo - 0.03 : hi;
        for (let i = 0; i < 5; i++) B.box(M.c('#0d1b1a', 0.8), f, f + 0.03, ry - 0.55, ry + 0.55, ridge - 2.3 + i * 0.17, ridge - 2.2 + i * 0.17);
      }
    }

    if (r.trusses) {
      const ply = M.get('ply');
      const q = (x, y) => [x, y, under(0, y) - 0.02];
      B.quad(ply, q(x0, ry), q(x1 - 0.46, ry), q(x1 - 0.46, y0), q(x0, y0));
      B.quad(ply, q(x0, y1), q(x1 - 0.46, y1), q(x1 - 0.46, ry), q(x0, ry));
      const wood = M.get('stud');
      for (let x = x0 + 1.4; x < x1 - 0.6; x += 2) {
        const chord = (a, b, za, zb) => B.slab([[x - 0.065, a], [x + 0.065, a], [x + 0.065, b], [x - 0.065, b]], (x_, y) => za + ((zb - za) * (y - a)) / (b - a) - 0.3, 0.3, { top: wood, bottom: wood, side: wood });
        chord(y0 + 0.4, y1 - 0.4, 8.62, 8.62);
        chord(y0 + 0.4, ry, under(0, y0 + 0.4), ridge);
        chord(ry, y1 - 0.4, ridge, under(0, y1 - 0.4));
        chord(ry - 5, ry - 2.4, 8.5, under(0, ry - 2.4) - 0.1);
        chord(ry - 2.4, ry, under(0, ry - 2.4) - 0.1, 8.5);
        chord(ry, ry + 2.4, 8.5, under(0, ry + 2.4) - 0.1);
        chord(ry + 2.4, ry + 5, under(0, ry + 2.4) - 0.1, 8.5);
      }
      B.box(wood, x0 + 0.1, x1 - 0.5, y1 - 3.2, y1 - 2.9, 7.45, 8.32);
    }
  }

  if (vents) for (const v of model.vents ?? []) {
    const z = Math.max(...heights.map(({ r, under }) => (v.pos[0] >= r.x[0] - 2.5 && v.pos[0] <= r.x[1] + 2.5 && v.pos[1] >= r.y[0] - 2.4 && v.pos[1] <= r.y[1] + 2.4 ? under(...v.pos) + r.thickness : 0)));
    const q = v.r ?? 0.16;
    B.box(M.get('iron'), v.pos[0] - q, v.pos[0] + q, v.pos[1] - q, v.pos[1] + q, z, z + v.h + 0.4);
  }

  for (const { rect: [a, b, c, d] } of model.skylights ?? []) {
    const r = skylightRoof(roofs, (a + c) / 2, (b + d) / 2);
    if (!r) continue;
    const under = roofUnderside(r);
    const top = (x, y) => under(x, y) + r.thickness;
    const metal = M.c('#3c3a38', 0.45, 0.4);
    const w = CURB.w;
    for (const [x0, y0, x1, y1] of [[a - w, b - w, c + w, b], [a - w, d, c + w, d + w], [a - w, b, a, d], [c, b, c + w, d]]) B.slab([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], top, CURB.h, { top: metal, side: metal });
    B.slab([[a, b], [c, b], [c, d], [a, d]], (x, y) => top(x, y) + CURB.h - 0.1, 0.04, { top: M.get('glass'), bottom: M.get('glass') });
  }

  group.add(B.build('roof-shell'));
  const snow = S.build('roof-snow');
  group.add(snow);
  return { group, snow };
}

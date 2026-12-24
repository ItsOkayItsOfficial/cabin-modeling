import * as THREE from 'three';
import { Batch } from './kit.js';

/** Roof shells, snow, eaves, gables, trusses, vents and ceilings: everything that lifts off with the roof. */
export function buildRoofs(model, M, { ceilings = true, vents = true } = {}) {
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
    const nPitch = (ridge - r.eaveZ[1]) / (y1 - r.ridgeY);
    const under = (x, y) => (y <= r.ridgeY ? ridge - r.pitch * (r.ridgeY - y) : ridge - nPitch * (y - r.ridgeY));
    const X0 = x0 - o.w;
    const X1 = x1 + o.e;
    const ya = y0 - o.s;
    const yb = y1 + o.n;
    const ry = r.ridgeY;
    const wr = r.westReturn;
    const south = wr ? [[X0, ya], [X1, ya], [X1, ry], [wr.x, ry], [wr.x, wr.y0], [X0, wr.y0]] : [[X0, ya], [X1, ya], [X1, ry], [X0, ry]];
    const north = wr ? [[wr.x, ry], [X1, ry], [X1, yb], [wr.x, yb]] : [[X0, ry], [X1, ry], [X1, yb], [X0, yb]];
    const inner = soffit;
    for (const poly of [south, north]) B.slab(poly, under, r.thickness, { top: roofMat, bottom: inner, side: fascia });
    heights.push({ r, under });

    const inset = (poly, d) => {
      const cx = (Math.min(...poly.map((p) => p[0])) + Math.max(...poly.map((p) => p[0]))) / 2;
      return poly.map(([x, y]) => [x + (x < cx ? d : -d), Math.abs(y - ry) < 1e-6 ? y : y < ry ? y + d : y - d]);
    };
    for (const poly of [south, north]) S.slab(inset(poly, 0.12), (x, y) => under(x, y) + r.thickness, 0.36, { top: snowMat, side: snowMat });

    // Fascia boards on eaves and rakes.
    const fh = 0.62;
    const rake = (x, a, b) => {
      const p = [x - 0.07, x + 0.07];
      const q = (y) => under(0, y) + r.thickness + 0.02;
      B.slab([[p[0], a], [p[1], a], [p[1], b], [p[0], b]], (x_, y) => q(y) - fh, fh, { top: fascia, bottom: fascia, side: fascia });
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
      const pts = [[y0, zb], [y1, zb], [y1, under(0, y1)], [ry, ridge], [y0, under(0, y0)]];
      const face = (x, mat, out) => {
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

  if (ceilings) for (const f of model.floors) {
    if (!f.ceiling) continue;
    const [a, b, c, d] = f.rect;
    const z = f.z + model.ceilingHeight;
    B.quad(M.get('ceiling'), [a, d, z], [c, d, z], [c, b, z], [a, b, z]);
  }
  group.add(B.build('roof-shell'));
  const snow = S.build('roof-snow');
  group.add(snow);
  return { group, snow };
}

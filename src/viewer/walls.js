import * as THREE from 'three';
import { Batch, box, cyl, mergeStatic } from './kit.js';

const PLAIN = new Set(['siding', 'garageDrywall', 'studs']);
const WHITE_TRIM = new Set(['wallMaster', 'wallGuest', 'wallBath']);
const trimFor = (finish) => (finish === 'siding' ? 'trim' : PLAIN.has(finish) ? null : WHITE_TRIM.has(finish) ? 'trimWhite' : 'greige');

/** Finish of one wall face at a position along the run (`by`/`byN` split a face between rooms). */
function finishAt(list, base, a) {
  const hit = list?.find(([p, q]) => a >= p && a <= q);
  return hit ? hit[2] : base;
}

/**
 * Builds walls with openings, casings, windows and doors.
 * Returns the meshes and 2-D colliders in feet.
 */
export function buildWalls(model, M) {
  const B = new Batch();
  const group = new THREE.Group();
  group.name = 'walls';
  const colliders = [];
  const topDefault = model.floorZ + model.ceilingHeight;

  for (const [wi, w] of model.walls.entries()) {
    const ew = w.axis === 'x';
    const { at, t } = w;
    // A hair of per-wall inset keeps overlapping wall ends from sharing a plane.
    const eps = (wi % 7) * 0.004;
    const half = t / 2 - eps;
    const base = w.floorZ ?? model.floorZ;
    const z0 = w.z0 ?? base - 0.05;
    const top = w.top ?? topDefault;
    // Side "lo" is the south or west face, side "hi" the north or east face.
    const lo = ew ? w.faces.s : w.faces.w;
    const hi = ew ? w.faces.n : w.faces.e;
    const interiorIsHi = PLAIN.has(lo) && !PLAIN.has(hi);
    // `byOut` splits the outdoor face, for stretches an extension turns into indoor wall.
    const loBy = interiorIsHi ? w.byOut : w.by;
    const hiBy = interiorIsHi ? w.by : w.byN;
    const clad = lo === 'siding' || hi === 'siding';
    const cap = M.c('#d9d6cc');

    /** Box given along-run, across (offset from centreline) and height ranges. */
    const put = (mat, a0, a1, c0, c1, h0, h1) => {
      if (ew) B.box(mat, a0, a1, at + c0, at + c1, h0, h1);
      else B.box(mat, at + c0, at + c1, a0, a1, h0, h1);
    };
    const solid = (a0, a1, h0, h1) => {
      const cuts = new Set([a0, a1]);
      for (const by of [loBy, hiBy]) for (const [p, q] of by ?? []) for (const v of [p, q]) if (v > a0 && v < a1) cuts.add(v);
      const s = [...cuts].sort((x, y) => x - y);
      for (let i = 0; i < s.length - 1; i++) {
        const mid = (s[i] + s[i + 1]) / 2;
        const L = M.get(finishAt(loBy, lo, mid));
        const H = M.get(finishAt(hiBy, hi, mid));
        const inner = interiorIsHi ? H : L;
        const cutEnd = (e) => (w.cutEnds?.[e] && w.endFinish) || null;
        const end = (e) => (w.endFinish ? M.get(w.endFinish) : w.cutEnds?.[e] ? inner : clad ? M.get('siding') : H);
        const first = i === 0 ? (a0 === w.span[0] + eps ? end(0) : cap) : null;
        const last = i === s.length - 2 ? (a1 === w.span[1] - eps ? end(1) : cap) : null;
        put(ew ? { s: L, n: H, t: cap, b: cap, w: first, e: last } : { w: L, e: H, t: cap, b: cap, s: first, n: last }, s[i], s[i + 1], -half, half, h0, h1);
        // Skirting turns the corner where a removed stretch leaves a bare end.
        if (w.runEnd && h0 <= base && h1 > base + 1) for (const [e, here, a, out] of [[0, i === 0 && a0 === w.span[0] + eps, a0, -1], [1, i === s.length - 2 && a1 === w.span[1] - eps, a1, 1]]) {
          const f = cutEnd(e) ?? finishAt(interiorIsHi ? hiBy : loBy, interiorIsHi ? hi : lo, mid);
          const tr = trimFor(f);
          if (here && w.cutEnds[e] && tr && tr !== 'trim') put(M.c(tr, 0.6), Math.min(a, a + out * 0.055), Math.max(a, a + out * 0.055), -half - 0.055, half + 0.055, base, base + (tr === 'greige' ? 0.42 : 0.4));
        }
        if (h0 <= base && h1 > base + 1) for (const [f, sg] of [[finishAt(loBy, lo, mid), -1], [finishAt(hiBy, hi, mid), 1]]) {
          const tr = trimFor(f);
          if (f === 'studs') studs(s[i], s[i + 1], sg, h1);
          if (!tr || tr === 'trim') continue;
          const c = sg * half;
          // Outside corners: stop short of the wall end so the skirting cannot show through the siding.
          const p = clad && w.variant && i === 0 && a0 === w.span[0] + eps ? 0.08 : 0;
          const q = clad && w.variant && i === s.length - 2 && a1 === w.span[1] - eps ? 0.08 : 0;
          put(M.c(tr, 0.6), s[i] + p, s[i + 1] - q, Math.min(c, c + sg * 0.055), Math.max(c, c + sg * 0.055), base, base + (tr === 'greige' ? 0.42 : 0.4));
        }
      }
    };
    const studs = (a0, a1, sg, h1) => {
      const m = M.get('stud');
      for (let a = Math.ceil(a0 / 1.333) * 1.333; a < a1; a += 1.333) {
        const c = sg * half;
        put(m, a - 0.06, a + 0.06, Math.min(c, c + sg * 0.28), Math.max(c, c + sg * 0.28), base, h1);
      }
    };

    const collide = (a0, a1, id) => colliders.push(ew ? { minx: a0, maxx: a1, miny: at - half, maxy: at + half, id } : { minx: at - half, maxx: at + half, miny: a0, maxy: a1, id });

    const casing = (o, zs, zt) => {
      const mid = (o.span[0] + o.span[1]) / 2;
      for (const [f, sg] of [[finishAt(loBy, lo, mid), -1], [finishAt(hiBy, hi, mid), 1]]) {
        const tr = o.trim === 'none' ? null : trimFor(f);
        if (!tr) continue;
        const m = M.c(tr === 'trim' && o.extTrim ? o.extTrim : tr, tr === 'trim' ? 0.75 : 0.6);
        const isWin = o.type === 'window';
        const cw = tr === 'trim' ? 0.3 : isWin ? 0 : 0.3;
        const c = sg * half;
        const j = (e) => [Math.min(c, c + sg * e), Math.max(c, c + sg * e)];
        const [a0, a1] = o.span;
        if (cw) {
          put(m, a0 - cw, a0, ...j(0.08), isWin ? zs - cw : zs, zt);
          put(m, a1, a1 + cw, ...j(0.08), isWin ? zs - cw : zs, zt);
          const ext = o.type === 'garageDoor' || tr === 'trim' ? 0.05 : 0.08;
          put(m, a0 - cw - ext, a1 + cw + ext, ...j(0.1), zt, zt + (tr === 'trim' ? 0.32 : 0.42));
          if (isWin) put(m, a0, a1, ...j(0.08), zs - cw, zs);
        } else {
          // Drywall-returned windows: slim head rail and a projecting stool.
          const stool = tr === 'trimWhite' && f !== 'wallBath' ? M.c('#5a3322', 0.5) : M.c(tr, 0.5);
          put(stool, a0 - 0.12, a1 + 0.12, ...j(0.22), zs - 0.1, zs);
          put(M.c(tr, 0.6), a0 - 0.05, a1 + 0.05, ...j(0.07), zt, zt + 0.12);
        }
      }
    };

    const glazing = (o, zs, zt) => {
      const [a0, a1] = o.span;
      const inward = trimFor(lo) === 'trim' ? 1 : -1;
      const slider = o.type === 'slider';
      const fr = o.frame ? (o.frame.startsWith('wood:') ? M.get(o.frame) : M.c(o.frame, 0.5)) : M.c(slider ? '#8d8678' : '#cfc8b4', 0.5);
      const fw = slider ? 0.2 : 0.15;
      const c0 = -inward * 0.12;
      const depth = [c0 - 0.1, c0 + 0.1];
      put(M.c('#d8d5ca', 0.8), a0, a1, -half + 0.01, half - 0.01, zs - 0.02, zs + 0.012);
      put(fr, a0, a0 + fw, ...depth, zs, zt);
      put(fr, a1 - fw, a1, ...depth, zs, zt);
      put(fr, a0, a1, ...depth, zt - fw, zt);
      put(fr, a0, a1, ...depth, zs, zs + fw);
      const panels = o.bay ? Math.max(1, Math.round((a1 - a0) / o.bay)) : o.panels ?? (o.fixed ? 1 : 2);
      const pw = (a1 - a0) / panels;
      for (let i = 1; i < panels; i++) {
        const mid = a0 + pw * i;
        put(fr, mid - fw * 0.6, mid + fw * 0.6, ...depth, zs, zt);
      }
      const inner = [c0 + inward * 0.1, c0 + inward * 0.16].sort((p, q) => p - q);
      if (o.slide) put(fr, a0 + pw - 0.12, a0 + pw + 0.12, ...inner, zs + fw, zt - fw);
      for (const k of o.rails ?? []) {
        const h = zs + (zt - zs) * k;
        put(fr, a0 + fw, a1 - fw, ...depth, h - 0.09, h + 0.09);
        // The lower sash sits in front of the upper one.
        for (let i = 0; i < panels; i++) {
          const [p0, p1] = [a0 + pw * i + fw * 0.8, a0 + pw * (i + 1) - fw * 0.8];
          put(fr, p0, p1, ...inner, h - 0.09, h + 0.09);
          put(fr, p0, p1, ...inner, zs + fw, zs + fw + 0.18);
          for (const e of [p0, p1 - 0.14]) put(fr, e, e + 0.14, ...inner, zs + fw, h);
        }
      }
      if (o.sash) for (let i = 0; i < panels; i++) {
        const [p0, p1] = [a0 + pw * i + fw * 0.8, a0 + pw * (i + 1) - fw * 0.8];
        for (const e of [p0, p1 - 0.17]) put(fr, e, e + 0.17, ...inner, zs + fw * 0.8, zt - fw * 0.8);
        for (const h of [zs + fw * 0.8, zt - fw * 0.8 - 0.17]) put(fr, p0, p1, ...inner, h, h + 0.17);
        const m = M.get('steelDark');
        const [k0, k1] = [c0 + inward * 0.16, c0 + inward * 0.22].sort((p, q) => p - q);
        const k = o.crank ? (p0 + p1) / 2 : i % 2 ? p0 + 0.06 : p1 - 0.12;
        if (o.crank) put(m, k - 0.16, k + 0.16, k0, k1, zs + fw + 0.02, zs + fw + 0.08);
        else put(m, k, k + 0.06, k0, k1, (zs + zt) / 2 - 0.2, (zs + zt) / 2 + 0.1);
      }
      if (o.grid) {
        const bar = [c0 - 0.045, c0 + 0.045];
        const rows = Math.max(2, Math.round((zt - zs) / o.grid));
        const cols = Math.max(2, Math.round(pw / o.grid));
        for (let k = 1; k < rows; k++) { const h = zs + ((zt - zs) * k) / rows; put(fr, a0 + fw, a1 - fw, ...bar, h - 0.035, h + 0.035); }
        for (let i = 0; i < panels; i++) for (let k = 1; k < cols; k++) { const a = a0 + pw * i + (pw * k) / cols; put(fr, a - 0.035, a + 0.035, ...bar, zs + fw, zt - fw); }
      }
      const g = M.get(o.frosted ? 'glassFrost' : 'glass');
      put(g, a0 + fw, a1 - fw, c0 - 0.012, c0 + 0.012, zs + fw, zt - fw);
      if (o.blind) {
        const h = (zt - zs) * o.blind;
        const i0 = inward * 0.1;
        const n = Math.round(h / 0.1);
        for (let i = 0; i < n; i++) put(M.get(i % 2 ? 'blind' : 'blindDark'), a0 + 0.03, a1 - 0.03, Math.min(i0, i0 + inward * 0.05) - (i % 2) * 0.012, Math.max(i0, i0 + inward * 0.05) + (i % 2) * 0.012, zt - ((i + 1) * h) / n, zt - (i * h) / n);
      }
      if (o.cloth) put(M.get('fabric:#7d9490'), a0 - 0.5, a1 + 0.5, inward * 0.5, inward * 0.5 + 0.02, zs - 0.6, zt + 0.1);
      if (slider) {
        const m = M.c('greige', 0.7);
        put(m, a0 - 0.5, a1 + 0.35, Math.min(inward * half, inward * (half + 0.28)), Math.max(inward * half, inward * (half + 0.28)), zt + 0.02, zt + 0.42);
      }
    };

    /** Door leaf in its own frame: hinge at x = 0, extends along +x. */
    const leafGroup = (o, W, H, leaf) => {
      const g = new THREE.Group();
      const m = leaf.color?.startsWith('wood:') ? M.get(leaf.color) : M.c(leaf.color ?? 'doorWhite', 0.5);
      const T = 0.14;
      if (leaf.half) {
        const [st, low] = [0.42, H * 0.46];
        for (const x of [st / 2, W - st / 2]) box(g, m, st, H, T, x, 0, 0);
        box(g, m, W - 2 * st, st, T, W / 2, H - st, 0);
        box(g, m, W - 2 * st, low, T * 0.55, W / 2, 0, 0);
        for (const [h, y] of [[0.6, 0], [0.45, low - 0.45]]) box(g, m, W - 2 * st, h, T, W / 2, y, 0);
        box(g, M.get('glass'), W - 2 * st, H - st - low, 0.03, W / 2, low, 0);
      } else if (leaf.glazed) {
        const st = 0.36;
        for (const x of [st / 2, W - st / 2]) box(g, m, st, H, T, x, 0, 0);
        box(g, m, W - 2 * st, st, T, W / 2, H - st, 0);
        box(g, m, W - 2 * st, 0.8, T, W / 2, 0, 0);
        box(g, M.get('glass'), W - 2 * st, H - st - 0.8, 0.03, W / 2, 0.8, 0);
        for (let k = 1; k < 5; k++) box(g, m, W - 2 * st, 0.07, T * 0.7, W / 2, 0.8 + ((H - st - 0.8) * k) / 5, 0);
        box(g, m, 0.07, H - st - 0.8, T * 0.7, W / 2, 0.8, 0);
      } else if (leaf.flush || /greigeDoor|doorMaroon/.test(leaf.color)) {
        box(g, m, W, H, T, W / 2, 0, 0);
      } else {
        box(g, m, W, H, T * 0.55, W / 2, 0, 0);
        const st = 0.42;
        for (const s of [-1, 1]) {
          const z = s * T * 0.36;
          box(g, m, st, H, T * 0.3, st / 2, 0, z);
          box(g, m, st, H, T * 0.3, W - st / 2, 0, z);
          box(g, m, W - 2 * st, st, T * 0.3, W / 2, H - st, z);
          box(g, m, W - 2 * st, st * 1.5, T * 0.3, W / 2, 0, z);
        }
      }
      const hw = M.get(leaf.hardware ?? (leaf.color === 'doorWhite' || !leaf.color ? 'steelDark' : 'iron'));
      for (const s of [-1, 1]) {
        box(g, hw, 0.16, 0.2, 0.04, W - 0.24, 3.0, s * (T / 2 + 0.01));
        box(g, hw, 0.42, 0.06, 0.05, W - 0.4, 3.07, s * (T / 2 + 0.12), { r: 0.02 });
        cyl(g, hw, 0.03, 0.03, 0.14, W - 0.24, 3.1, s * (T / 2 + 0.05), { rx: Math.PI / 2, seg: 8 });
        if (/greigeDoor|doorMaroon/.test(leaf.color)) box(g, hw, 0.2, 0.34, 0.08, W - 0.24, 3.45, s * (T / 2 + 0.02), { r: 0.03 });
      }
      for (const hz of [0.6, H / 2, H - 0.7]) box(g, hw, 0.05, 0.3, T + 0.03, 0.01, hz, 0);
      return g;
    };

    const lining = (o, zs, zt) => {
      const [a0, a1] = o.span;
      const jm = M.c(trimFor(finishAt(loBy, lo, (a0 + a1) / 2)) ?? trimFor(hi) ?? 'greige', 0.6);
      put(jm, a0, a0 + 0.03, -half, half, zs, zt);
      put(jm, a1 - 0.03, a1, -half, half, zs, zt);
    };

    const hang = (o, a0, a1, zs, zt, leaf) => {
      const W = a1 - a0 - 0.05;
      const g = leafGroup(o, W, zt - zs - 0.05, leaf);
      const hingeHi = leaf.hinge === 'hi';
      const h = hingeHi ? a1 - 0.025 : a0 + 0.025;
      const along = hingeHi ? -1 : 1;
      const sw = { n: 1, e: 1, s: -1, w: -1 }[leaf.swing ?? 'n'];
      const ang = THREE.MathUtils.degToRad(leaf.angle ?? 0);
      const da = Math.cos(ang) * along;
      const dc = Math.sin(ang) * sw;
      const [dx, dy] = ew ? [da, dc] : [dc, da];
      const off = leaf.mid ? 0 : sw * (half - 0.09);
      g.position.set(ew ? h : at + off, zs + 0.02, ew ? -(at + off) : -h);
      g.rotation.y = Math.atan2(dy, dx);
      group.add(g);
    };

    /** Sliding barn door parked beside its opening. `barn.side` is the face it hangs on. */
    const barnDoor = (o, zs, zt) => {
      const { side, park, color } = o.barn;
      const sg = side === 'n' || side === 'e' ? 1 : -1;
      const W = o.span[1] - o.span[0] + 0.3;
      const p0 = park === 'lo' ? o.span[0] - W + 0.05 : o.span[1] - 0.05;
      const j = (a, b) => [sg > 0 ? half + a : -half - b, sg > 0 ? half + b : -half - a];
      const wood = !color || color.startsWith('wood:') ? M.get(color ?? 'wood:#7a4e2e') : M.c(color, 0.55);
      const iron = M.get('iron');
      put(wood, p0, p0 + W, ...j(0.14, 0.26), zs + 0.06, zt + 0.1);
      for (const [h0, h1] of [[0.06, 0.6], [3.1, 3.6], [zt - zs - 0.42, zt - zs + 0.1]]) put(wood, p0, p0 + W, ...j(0.26, 0.31), zs + h0, zs + h1);
      for (const a of [p0, p0 + W - 0.45]) put(wood, a, a + 0.45, ...j(0.26, 0.32), zs + 0.06, zt + 0.1);
      put(iron, Math.min(p0, o.span[0]) - 0.2, Math.max(p0 + W, o.span[1]) + 0.2, ...j(0.12, 0.16), zt + 0.46, zt + 0.6);
      for (const a of [p0 + 0.4, p0 + W - 0.55]) put(iron, a, a + 0.15, ...j(0.16, 0.34), zt - 0.4, zt + 0.72);
      const k = park === 'lo' ? p0 + W - 0.3 : p0 + 0.22;
      put(iron, k, k + 0.08, ...j(0.36, 0.42), zs + 2.7, zs + 3.7);
    };

    /** Pocket door, drawn open with its edge and pull just showing. */
    const pocketDoor = (o, zs, zt) => {
      const { into, color } = o.pocket;
      const m = color.startsWith('wood:') ? M.get(color) : M.c(color, 0.5);
      const show = 0.34;
      const [a0, a1] = into === 'lo' ? [o.span[0], o.span[0] + show] : [o.span[1] - show, o.span[1]];
      put(m, a0, a1, -0.065, 0.065, zs + 0.03, zt - 0.04);
      const k = into === 'lo' ? a1 - 0.17 : a0 + 0.07;
      for (const s of [-1, 1]) put(M.get('steelDark'), k, k + 0.1, s > 0 ? 0.065 : -0.075, s > 0 ? 0.075 : -0.065, zs + 2.95, zs + 3.35);
      put(M.c('#2b2622', 0.9), o.span[0], o.span[1], -0.05, 0.05, zt - 0.03, zt - 0.005);
    };

    const door = (o, zs, zt) => {
      const [a0, a1] = o.span;
      const leaf = o.leaf ?? {};
      if (leaf.pair) {
        hang(o, a0, (a0 + a1) / 2, zs, zt, { ...leaf, hinge: 'lo' });
        hang(o, (a0 + a1) / 2, a1, zs, zt, { ...leaf, hinge: 'hi' });
      } else hang(o, a0, a1, zs, zt, leaf);
      lining(o, zs, zt);
      if (o.storm) {
        const c = trimFor(lo) === 'trim' ? -half - 0.02 : half + 0.02;
        const f = M.c('#3a2c2a', 0.4, 0.3);
        put(f, a0, a0 + 0.36, c - 0.05, c + 0.05, zs, zt);
        put(f, a1 - 0.36, a1, c - 0.05, c + 0.05, zs, zt);
        put(f, a0, a1, c - 0.05, c + 0.05, zt - 0.36, zt);
        put(f, a0, a1, c - 0.05, c + 0.05, zs, zs + 0.45);
        put(f, a0, a1, c - 0.04, c + 0.04, zs + 3.2, zs + 3.36);
        put(M.get('glass'), a0 + 0.36, a1 - 0.36, c - 0.01, c + 0.01, zs + 0.45, zt - 0.36);
      }
      if (leaf.ext) {
        const c = -half + 0.12;
        put(M.c(leaf.ext, 0.5), a0 + 0.03, a1 - 0.03, c - 0.02, c + 0.02, zs, zt);
      }
    };

    const bifold = (o, zs, zt) => {
      const [a0, a1] = o.span;
      const n = o.panels || (o.panels === 0 && a1 - a0 > 3.5 ? 4 : 2);
      const pw = (a1 - a0 - 0.14) / n;
      const wood = !o.color;
      const m = wood ? M.get('maple') : o.color.startsWith('wood:') ? M.get(o.color) : M.c(o.color, 0.5);
      const jm = wood ? M.c('#4a2817', 0.6) : M.c('greige', 0.6);
      put(jm, a0, a0 + 0.06, -half, half, zs, zt);
      put(jm, a1 - 0.06, a1, -half, half, zs, zt);
      put(jm, a0, a1, -half, half, zt - 0.08, zt);
      put(M.c('#1a1310', 1), a0 + 0.06, a1 - 0.06, -0.02, 0.02, zs, zt - 0.08);
      for (let i = 0; i < n; i++) {
        put(m, a0 + 0.07 + i * pw + 0.008, a0 + 0.07 + (i + 1) * pw - 0.008, -0.05 + (i % 2) * 0.012, 0.05 + (i % 2) * 0.012, zs + 0.05, zt - 0.1);
        if (i % 2 === 1 || n === 2) {
          const k = n === 2 ? (i ? a0 + pw + 0.25 : a0 + pw - 0.25) : i === 1 ? a0 + pw + pw - 0.25 : a0 + (n - 1) * pw - 0.25 + pw * 0.1;
          if (!(n === 2 && i === 0)) for (const s of [-1, 1]) put(M.get('brass'), k - 0.04, k + 0.04, s > 0 ? 0.05 : -0.13, s > 0 ? 0.13 : -0.05, zs + 2.95, zs + 3.03);
        }
      }
    };

    const garageDoor = (o, zs, zt) => {
      const [a0, a1] = o.span;
      const m = M.c('garageDoor', 0.6);
      const dark = M.c('#8f846c', 0.7);
      const H = zt - zs;
      if (o.state === 'closed') {
        const n = 16;
        for (let i = 0; i < n; i++) {
          put(m, a0, a1, half - 0.2, half - 0.08, zs + (i * H) / n + 0.02, zs + ((i + 1) * H) / n);
          put(dark, a0, a1, half - 0.18, half - 0.1, zs + (i * H) / n, zs + (i * H) / n + 0.02);
        }
        put(M.get('chrome'), (a0 + a1) / 2 - 0.08, (a0 + a1) / 2 + 0.08, half - 0.24, half - 0.2, zs + 2.4, zs + 2.75);
      } else {
        put(m, a0 + 0.05, a1 - 0.05, half + 0.7, half + 0.7 + H, zt + 0.28, zt + 0.4);
        for (let i = 1; i < 8; i++) put(M.get('steel'), a0 + ((a1 - a0) * i) / 8 - 0.05, a0 + ((a1 - a0) * i) / 8 + 0.05, half + 0.7, half + 0.7 + H, zt + 0.22, zt + 0.28);
      }
      for (const e of [a0 - 0.02, a1 - 0.06]) {
        put(M.get('steel'), e, e + 0.08, half + 0.02, half + 0.14, zs, zt);
        put(M.get('steel'), e, e + 0.08, half + 0.6, half + 1.2 + H, zt + 0.2, zt + 0.3);
      }
      const jamb = M.c('trim', 0.75);
      put(jamb, a0, a0 + 0.02, -half, half, zs, zt);
      put(jamb, a1 - 0.02, a1, -half, half, zs, zt);
      put(jamb, a0, a1, -half, half, zt - 0.02, zt);
    };

    const ops = [...(w.openings ?? [])].sort((a, b) => a.span[0] - b.span[0]);
    let cur = w.span[0] + eps;
    for (const o of ops) {
      const zs = base + o.sill;
      const zt = base + o.head;
      solid(cur, o.span[0], z0, top);
      if (zs > z0) solid(o.span[0], o.span[1], z0, zs);
      if (zt < top) solid(o.span[0], o.span[1], zt, top);
      collide(cur, o.span[0], w.id);
      casing(o, zs, zt);
      if (o.type === 'window' || o.type === 'slider') glazing(o, zs, zt);
      else if (o.type === 'door') door(o, zs, zt);
      else if (o.type === 'bifold') bifold(o, zs, zt);
      else if (o.type === 'garageDoor') garageDoor(o, zs, zt);
      if (o.barn) barnDoor(o, zs, zt);
      if (o.pocket) pocketDoor(o, zs, zt);
      if (o.lined) lining(o, zs, zt);
      // Hinged doors and the deck slider can be walked through; windows, bifolds and shut bays cannot.
      const passable = ['door', 'opening', 'slider'].includes(o.type) || o.state === 'open';
      if (!passable) collide(o.span[0], o.span[1], `${w.id}:${o.id}`);
      cur = o.span[1];
    }
    solid(cur, w.span[1] - eps, z0, top);
    collide(cur, w.span[1], w.id);
  }
  mergeStatic(group);
  group.add(B.build('wall-solids'));
  return { group, colliders };
}

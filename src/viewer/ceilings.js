import * as THREE from 'three';
import { Batch } from './kit.js';
import { finishAt } from './edits.js';
import { CURB, roofUnderside, skylightRoof } from './roof.js';

const inside = ([a, b, c, d], x, y) => x >= a && x <= c && y >= b && y <= d;
const HEADER_MAX = 0.75; // widest gap, in feet, that is still the thickness of a wall
const RAFTER = { every: 2, w: 0.16, d: 0.6 };
const BEAM = { every: 2.3, w: 0.42, d: 0.75 };
// Cabinets reach 7'6", so kitchen beams stop there.
const beamDepth = (room) => (room === 'kitchen' ? 0.48 : BEAM.d);

const roofIndex = (model, x, y) => model.roofs.findIndex((r) => !r.trusses && x >= r.x[0] && x <= r.x[1] && y >= r.y[0] && y <= r.y[1]);

/** Wall finish of a room, taken from whichever wall face looks into it most. */
function finishOf(model, room) {
  if (!room) return 'ceiling';
  const score = new Map();
  for (const w of model.walls) for (const [side, sg] of w.axis === 'x' ? [['s', -1], ['n', 1]] : [['w', -1], ['e', 1]]) {
    const plain = ['siding', 'garageDrywall', 'studs'];
    const lowSide = sg < 0;
    const low = w.faces.s ?? w.faces.w;
    const high = w.faces.n ?? w.faces.e;
    const flip = plain.includes(low) && !plain.includes(high);
    const list = lowSide ? (flip ? w.byOut : w.by) : flip ? w.by : w.byN;
    for (let a = w.span[0] + 0.5; a < w.span[1]; a += 1) {
      const c = w.at + sg * (w.t / 2 + 0.2);
      const [x, y] = w.axis === 'x' ? [a, c] : [c, a];
      if (![room.rect, ...(room.rects ?? [])].some((r) => inside(r, x, y))) continue;
      const f = list?.find(([p, q]) => a >= p && a <= q)?.[2] ?? w.faces[side];
      if (/^wall/.test(f)) score.set(f, (score.get(f) ?? 0) + 1);
    }
  }
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'ceiling';
}

/**
 * Divides the attic floor into rectangles that share a room. Walls come first, then named rooms; leftover space
 * (closets, gaps where a wall was removed) joins a neighbouring room when it touches only one kind of ceiling.
 * A narrow gap in a wall line that parts two kinds of ceiling, or two roofs, is marked `header` instead: the wall
 * carries on above it.
 */
export function ceilingPlan(model) {
  const floors = model.floors.filter((f) => f.ceiling);
  const rooms = model.rooms.filter((r) => r.floorZ == null);
  const walls = model.walls.map((w) => (w.axis === 'x' ? [w.span[0], w.at - w.t / 2, w.span[1], w.at + w.t / 2] : [w.at - w.t / 2, w.span[0], w.at + w.t / 2, w.span[1]]));
  const X = new Set(model.roofs.filter((r) => !r.trusses).flatMap((r) => r.x));
  const Y = new Set(model.roofs.map((r) => r.ridgeY));
  for (const [a, b, c, d] of [...floors.map((f) => f.rect), ...rooms.flatMap((r) => [r.rect, ...(r.rects ?? [])]), ...walls, ...(model.skylights ?? []).map((s) => s.rect)]) { X.add(a); X.add(c); Y.add(b); Y.add(d); }
  const xs = [...X].sort((a, b) => a - b);
  const ys = [...Y].sort((a, b) => a - b);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const cells = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (xs[i] + xs[i + 1]) / 2;
    const y = (ys[j] + ys[j + 1]) / 2;
    const covered = floors.some((f) => inside(f.rect, x, y));
    const wall = walls.some((w) => inside(w, x, y));
    const room = covered && !wall && rooms.find((r) => [r.rect, ...(r.rects ?? [])].some((q) => inside(q, x, y)));
    cells.push({ i, j, x, y, covered, room: room || null, wall, kind: room ? (room.ceiling ?? 'flat') : 'flat', lit: (model.skylights ?? []).some((s) => inside(s.rect, x, y)) });
  }
  const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? null : cells[j * nx + i]);
  const next = (c) => [at(c.i - 1, c.j), at(c.i + 1, c.j), at(c.i, c.j - 1), at(c.i, c.j + 1)].filter(Boolean);
  const seen = new Set();
  for (const c of cells) {
    if (!c.covered || c.room || c.wall || seen.has(c)) continue;
    const patch = [c];
    const touching = new Set();
    seen.add(c);
    for (const p of patch) for (const n of next(p)) {
      if (n.room && !n.joined) touching.add(n.room);
      else if (n.covered && !n.room && !n.wall && !seen.has(n)) { seen.add(n); patch.push(n); }
    }
    const kinds = new Set([...touching].map((r) => r.ceiling ?? 'flat'));
    const mine = new Set(patch);
    const roofs = new Set(patch.flatMap((p) => [p, ...next(p).filter((n) => n.room)]).map((p) => roofIndex(model, p.x, p.y)));
    const parts = kinds.size > 1 || (roofs.size > 1 && !kinds.has('flat'));
    /** Gap width through a cell in one direction, and the rooms it lies between. */
    const across = (p, di, dj) => {
      let [lo, hi] = [p, p];
      for (let n = at(p.i - di, p.j - dj); n && mine.has(n); n = at(n.i - di, n.j - dj)) lo = n;
      for (let n = at(p.i + di, p.j + dj); n && mine.has(n); n = at(n.i + di, n.j + dj)) hi = n;
      const ends = [at(lo.i - di, lo.j - dj), at(hi.i + di, hi.j + dj)];
      return { width: di ? xs[hi.i + 1] - xs[lo.i] : ys[hi.j + 1] - ys[lo.j], ends: ends.map((e) => e?.room), roofs: ends.map((e) => e && roofIndex(model, e.x, e.y)) };
    };
    const joins = [];
    for (const p of patch) {
      const thin = [across(p, 1, 0), across(p, 0, 1)].filter((g) => g.width < HEADER_MAX);
      const same = thin.find(({ ends: [l, h], roofs: [q, r] }) => l && h && q === r && (l.ceiling ?? 'flat') === (h.ceiling ?? 'flat'));
      if (parts && same) joins.push([p, same.ends[0]]);
      else if (parts && thin.length) p.header = true;
      else if (kinds.size === 1) joins.push([p, [...touching][0]]);
    }
    for (const [p, room] of joins) { p.kind = room.ceiling ?? 'flat'; p.room = room; p.joined = true; }
    for (const p of patch) p.beam = p.kind === 'cottage' && [across(p, 1, 0), across(p, 0, 1)].some(({ width, ends: [l, h] }) => width < HEADER_MAX && l && h && l !== h);
  }
  return { xs, ys, nx, ny, cells, at, floors };
}

/** Ceilings for the whole house. They belong to the roof group, so they lift away with it. */
export function buildCeilings(model, M) {
  const group = new THREE.Group();
  group.name = 'ceilings';
  const B = new Batch();
  const flatMat = M.get('ceiling');
  const Z = model.floorZ + model.ceilingHeight;
  const roofs = model.roofs.filter((r) => !r.trusses).map((r) => ({ r, under: roofUnderside(r) }));
  const roofAt = (x, y) => (roofs.find(({ r }) => inside([r.x[0], r.y[0], r.x[1], r.y[1]], x, y)) ?? roofs[0]).under;
  const kindOf = (id) => model.rooms.find((r) => r.id === id)?.ceiling ?? 'flat';
  const special = model.rooms.some((r) => (r.ceiling ?? 'flat') !== 'flat');

  /** Adjusts fixtures and curtains to the ceiling above them. */
  const fit = (item) => {
    const kind = kindOf(item.room);
    if (kind === 'flat') return item;
    if (item.ceiling) {
      if (kind === 'cottage') {
        if (item.type !== 'ceilingFan') return item;
        const drop = item.hugger ? 0.5 : 0.25;
        return { ...item, drop, rod: drop };
      }
      const [x, y] = item.pos;
      return { ...item, rod: roofAt(x, y)(x, y) - Z };
    }
    return item.type === 'curtains' && kind === 'cottage' ? { ...item, h: Math.min(item.h, model.ceilingHeight - BEAM.d - 0.08) } : item;
  };

  if (!special && !model.skylights?.length) {
    for (const f of model.floors) {
      if (!f.ceiling) continue;
      const [a, b, c, d] = f.rect;
      const z = f.z + model.ceilingHeight;
      B.quad(flatMat, [a, d, z], [c, d, z], [c, b, z], [a, b, z]);
    }
    group.add(B.build('ceilings'));
    return { group, fit };
  }

  const plan = ceilingPlan(model);
  const { xs, ys, nx, ny, at } = plan;
  const tall = (c) => c && c.covered && (c.kind === 'open' || c.kind === 'vault');
  const boards = M.get('plankCeiling');
  const deck = M.get('roofBoards');
  const timber = M.get('rafter');
  const finishes = new Map();
  const finish = (room) => {
    if (!finishes.has(room)) finishes.set(room, M.get(finishOf(model, room)));
    return finishes.get(room);
  };

  /** The paint above a wall is that of the wall below it, which is not always the room's: a cut end, a stretch of another room. */
  const above = (c, dx, dy) => {
    const [x, y] = [dx ? (dx < 0 ? xs[c.i] : xs[c.i + 1]) + dx * 0.03 : c.x, dy ? (dy < 0 ? ys[c.j] : ys[c.j + 1]) + dy * 0.03 : c.y];
    const w = model.walls.find((q) => (q.axis === 'x' ? Math.abs(y - q.at) <= q.t / 2 && x >= q.span[0] && x <= q.span[1] : Math.abs(x - q.at) <= q.t / 2 && y >= q.span[0] && y <= q.span[1]));
    if (!w) return finish(c.room);
    const flat = (w.axis === 'x') === !!dy;
    const f = flat ? finishAt(w, -(dx || dy), w.axis === 'x' ? x : y) : w.endFinish;
    return /^wall/.test(f ?? '') ? M.get(f) : finish(c.room);
  };

  // Horizontal ceilings, merged into strips along x.
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = at(i, j);
    if (!c.covered || tall(c) || c.header || c.lit) continue;
    let k = i;
    while (k + 1 < nx && at(k + 1, j).covered && !at(k + 1, j).header && !at(k + 1, j).lit && at(k + 1, j).kind === c.kind) k++;
    B.quad(c.kind === 'cottage' ? boards : flatMat, [xs[i], ys[j + 1], Z], [xs[k + 1], ys[j + 1], Z], [xs[k + 1], ys[j], Z], [xs[i], ys[j], Z]);
    i = k;
  }

  // Headers: the wall line carries on above a gap, or a girder where beams have to land on something.
  const sides = (c) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([i, j]) => at(c.i + i, c.j + j));
  const girder = { b: timber, e: timber, w: timber, n: timber, s: timber };
  for (const c of plan.cells) {
    if (!c.header) continue;
    const [x0, x1, y0, y1] = [xs[c.i], xs[c.i + 1], ys[c.j], ys[c.j + 1]];
    const near = sides(c).filter(Boolean);
    const high = near.find(tall);
    B.quad(high ? finish(high.room) : flatMat, [x0, y1, Z], [x1, y1, Z], [x1, y0, Z], [x0, y0, Z]);
    const beamed = near.find((n) => n.kind === 'cottage');
    if (beamed) B.box(girder, x0, x1, y0, y1, Z - beamDepth(beamed.room.id), Z);
  }
  // Beams of two joined rooms are set out separately, so both land on a girder where the wall was.
  for (const c of plan.cells) if (c.beam) B.box(girder, xs[c.i], xs[c.i + 1], ys[c.j], ys[c.j + 1], Z - BEAM.d - 0.06, Z);
  // Without a wall line, a board ceiling still ends on a beam.
  for (const c of plan.cells) {
    if (c.kind !== 'cottage') continue;
    const [x0, x1, y0, y1] = [xs[c.i], xs[c.i + 1], ys[c.j], ys[c.j + 1]];
    const z = Z - beamDepth(c.room.id);
    const [w, e, s, n] = sides(c).map((q) => q?.covered && !q.wall && !q.header && q.kind !== 'cottage');
    if (w) B.box(girder, x0, x0 + BEAM.w, y0, y1, z, Z);
    if (e) B.box(girder, x1 - BEAM.w, x1, y0, y1, z, Z);
    if (s) B.box(girder, x0, x1, y0, y0 + BEAM.w, z, Z);
    if (n) B.box(girder, x0, x1, y1 - BEAM.w, y1, z, Z);
  }

  // Sloped ceilings with wall continued up to them wherever the opened space ends.
  for (const c of plan.cells) {
    if (!tall(c)) continue;
    const [x0, x1, y0, y1] = [xs[c.i], xs[c.i + 1], ys[c.j], ys[c.j + 1]];
    const under = roofAt(c.x, c.y);
    const u = (x, y) => [x, y, under(x, y) - 0.03];
    if (!c.lit) B.quad(c.kind === 'open' ? deck : flatMat, u(x0, y1), u(x1, y1), u(x1, y0), u(x0, y0));
    const lo = (x, y) => [x, y, Z - 0.02];
    // Set in slightly so the lining never shares a plane with the back of an existing gable.
    const [xa, xb] = [x0 + 0.01, x1 - 0.01];
    if (!tall(at(c.i - 1, c.j))) B.quad(above(c, -1, 0), lo(xa, y0), lo(xa, y1), u(xa, y1), u(xa, y0));
    if (!tall(at(c.i + 1, c.j))) B.quad(above(c, 1, 0), lo(xb, y1), lo(xb, y0), u(xb, y0), u(xb, y1));
    if (!tall(at(c.i, c.j - 1))) B.quad(above(c, 0, -1), lo(x1, y0), lo(x0, y0), u(x0, y0), u(x1, y0));
    if (!tall(at(c.i, c.j + 1))) B.quad(above(c, 0, 1), lo(x0, y1), lo(x1, y1), u(x1, y1), u(x0, y1));
  }

  // Skylight wells: a painted shaft down to a level ceiling, or just the depth of the roof under a sloped one.
  for (const { rect: [a, b, c, d] } of model.skylights ?? []) {
    const [mx, my] = [(a + c) / 2, (b + d) / 2];
    const r = skylightRoof(model.roofs, mx, my);
    const cell = plan.cells.find((q) => q.lit && Math.abs(q.x - mx) <= (c - a) / 2 && Math.abs(q.y - my) <= (d - b) / 2);
    if (!r || !cell) continue;
    const under = roofUnderside(r);
    const lo = tall(cell) ? (x, y) => [x, y, under(x, y) - 0.05] : (x, y) => [x, y, Z];
    const hi = (x, y) => [x, y, under(x, y) + r.thickness + CURB.h - 0.1];
    const paint = M.c('trimWhite', 0.8);
    B.quad(paint, lo(a, b), lo(a, d), hi(a, d), hi(a, b));
    B.quad(paint, lo(c, d), lo(c, b), hi(c, b), hi(c, d));
    B.quad(paint, lo(c, b), lo(a, b), hi(a, b), hi(c, b));
    B.quad(paint, lo(a, d), lo(c, d), hi(c, d), hi(a, d));
    for (const [x0, y0, x1, y1] of [[a - 0.22, b - 0.22, c + 0.22, b], [a - 0.22, d, c + 0.22, d + 0.22], [a - 0.22, b, a, d], [c, b, c + 0.22, d]]) {
      if (tall(cell) && cell.kind === 'open') continue;
      B.slab([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], (x, y) => lo(x, y)[2] - 0.04, 0.05, { bottom: paint, side: paint });
    }
  }

  /** Continuous north-south stretches of `kind` crossing a plan line x (optionally within one room). */
  const runs = (x, kind, room) => {
    const i = xs.findIndex((v, k) => k < nx && x >= v && x < xs[k + 1]);
    const out = [];
    if (i < 0) return out;
    for (let j = 0; j < ny; j++) {
      const c = at(i, j);
      if (!c.covered || c.kind !== kind || (room && c.room !== room)) continue;
      const last = out.at(-1);
      if (last && Math.abs(last[1] - ys[j]) < 1e-6) last[1] = ys[j + 1];
      else out.push([ys[j], ys[j + 1]]);
    }
    return out;
  };
  const ridgeYs = roofs.map(({ r }) => r.ridgeY);
  const splitAtRidge = ([a, b]) => {
    const r = ridgeYs.filter((y) => y > a + 1e-6 && y < b - 1e-6);
    const s = [a, ...r, b].sort((p, q) => p - q);
    return s.slice(1).map((v, i) => [s[i], v]);
  };

  // Rafters line up with the tails already visible at the eaves.
  for (const { r, under } of roofs) {
    for (let x = r.x[0] - r.overhang.w + 1; x < r.x[1]; x += RAFTER.every) {
      if (x < r.x[0]) continue;
      for (const run of runs(x, 'open')) for (const [a, b] of splitAtRidge(run)) {
        if ((a + b) / 2 < r.y[0] || (a + b) / 2 > r.y[1]) continue;
        const h = RAFTER.w / 2;
        B.slab([[x - h, a], [x + h, a], [x + h, b], [x - h, b]], (x_, y) => under(x, y) - RAFTER.d, RAFTER.d - 0.02, { bottom: timber, side: timber });
      }
    }
    const j = ys.findIndex((v, k) => k < ny && Math.abs(v - r.ridgeY) < 1e-6);
    for (let i = 0; i < nx; i++) {
      const c = at(i, j);
      if (!c?.covered || c.kind !== 'open' || c.x < r.x[0] || c.x > r.x[1]) continue;
      const z = under(0, r.ridgeY);
      B.box(timber, xs[i], xs[i + 1], r.ridgeY - 0.14, r.ridgeY + 0.14, z - 0.95, z - 0.04);
    }
  }

  // Cottage beams, spaced per room so that none lands on a light.
  for (const room of new Set(plan.cells.filter((c) => c.covered && c.kind === 'cottage').map((c) => c.room))) {
    const own = plan.cells.filter((c) => c.room === room && c.kind === 'cottage');
    const a = Math.min(...own.map((c) => xs[c.i]));
    const b = Math.max(...own.map((c) => xs[c.i + 1]));
    const n = Math.max(1, Math.round((b - a) / BEAM.every));
    const step = (b - a) / n;
    const lights = model.items.filter((i) => i.ceiling && i.room === room.id).map((i) => i.pos[0]);
    const clear = (p) => Math.min(9, ...lights.map((x) => { const q = (((x - a - p) % step) + step) % step; return Math.min(q, step - q); }));
    let phase = step / 2;
    if (clear(phase) < 0.9) for (let p = 0.35; p < step - 0.3; p += 0.1) if (clear(p) > clear(phase)) phase = p;
    const d = beamDepth(room.id);
    for (let x = a + phase; x < b - BEAM.w / 2; x += step) for (const [y0, y1] of runs(x, 'cottage', room)) B.box(girder, x - BEAM.w / 2, x + BEAM.w / 2, y0, y1, Z - d, Z);
  }

  // The brick chimney breast carries on up through an opened living room.
  if (tall(plan.cells.find((c) => c.room?.id === 'living'))) {
    const [x0, y0, x1, y1] = model.chimney.breast;
    const under = roofAt(x1, y0);
    const u = (x, y) => [x, y, under(x, y) - 0.02];
    B.quad(M.get('brickInt'), [x1, y0, Z], [x1, y1, Z], u(x1, y1), u(x1, y0));
    B.quad(M.get('brickInt'), [x0, y0, Z], [x1, y0, Z], u(x1, y0), u(x0, y0));
    B.quad(M.get('brickInt'), [x1, y1, Z], [x0, y1, Z], u(x0, y1), u(x1, y1));
  }
  group.add(B.build('ceilings'));
  return { group, fit };
}

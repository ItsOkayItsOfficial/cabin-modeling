/**
 * Free-form edits: moving interior walls, and moving or resizing openings. Pure data in, pure data out, so the app, the
 * tests and `npm run check-design` share the same rules. Edits run on the model that the remodel options produced.
 */
import { formatFt } from './length.js';
import { applyItems, covers, itemNotes } from './items.js';
import { addOpening, closeOpening, countNames, coveredWindows, removeWall } from './openwalls.js';
import { styleOf } from './openings.js';
import { endLimits, endName, endPiece, plannedOpenings, setEnd, settleEnd } from './wallends.js';

export const PLAIN = new Set(['siding', 'garageDrywall', 'studs']);
export const JOIN = 0.35; // how far apart two wall ends can be and still count as joined
const EPS = 0.004;
const REST = 'the end of the wall it joins';
export const CLEAR = 1.5; // least clear distance a moved wall leaves to the next wall
export const CORNER = 0.2; // least wall left between an opening and a corner
export const BETWEEN = 0.4; // least wall left between two openings

const WIDTHS = { window: [1, 12], door: [2, 6], opening: [2, 16], bifold: [1.5, 8], slider: [4, 12], garageDoor: [7, 20] };
export const KIND = { window: 'Window', door: 'Door', opening: 'Doorway', bifold: 'Closet door', slider: 'Sliding door', garageDoor: 'Garage door' };

/** Plan footprints (width, depth in feet) for items that carry no `size`. */
export const FOOTPRINT = {
  tubChair: [2.6, 2.6], carvedChair: [2.4, 2.2], lampTable: [1.2, 1.2], toilet: [1.5, 2.2], stool: [1.2, 0.7], jeep: [5, 11.2], globe: [1, 1],
  propaneTank: [2.4, 2.4], stump: [2, 2], snowyCedar: [0.8, 0.8], bareTree: [0.8, 0.8], post: [0.4, 0.4], cartBin: [2, 2.4], gasGrill: [4.4, 2],
  firePit: [4.6, 4.6], adirondack: [2.2, 2.4], aspen: [0.6, 0.6], umbrella: [3.2, 3.2], patioChair: [2, 1.9], patioHeater: [1.4, 1.4], planter: [1.8, 1.8], officeChair: [1.6, 1.6]
};
const SMALL = { caneChair: [1.6, 1.7], bookTower: [1, 1], plant: [1, 1], archLamp: [1, 1], basketRack: [1.2, 1], kindling: [1.5, 1.2], bucket: [1, 1], ceilingFan: [1.6, 1.6], flushLight: [1.2, 1.2], pendant: [1, 1] };
/** Flat things on a wall: `size` is width by height, and `pos` lies on the wall face. */
export const HUNG = new Set(['frame', 'tv', 'barLight', 'towelBar', 'stocking', 'star', 'zither', 'garland', 'stringOrnaments', 'sign', 'duck', 'wallShelf', 'curtains', 'valance', 'openShelf', 'barnLight']);
/** Furniture that blocks the view at eye level. */
const TALL = new Set(['fridge', 'bookcase', 'hutch', 'shower', 'wardrobe', 'bunkBed', 'shed']);
const WINDOW_DRESSING = new Set(['curtains', 'valance']);
const DOORSTEP = new Set(['landing', 'brickStep']);

export const baseId = (id) => id.split('~')[0];
export const overlap = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const rad = (deg) => (deg * Math.PI) / 180;
export const N = (w) => (w.axis === 'x' ? 1 : 0); // index of the coordinate across the wall
export const U = (w) => 1 - N(w); // index of the coordinate along it
const listFor = (w, side) => {
  const [lo, hi] = w.axis === 'x' ? [w.faces.s, w.faces.n] : [w.faces.w, w.faces.e];
  const flip = PLAIN.has(lo) && !PLAIN.has(hi);
  return { key: side < 0 ? (flip ? 'byOut' : 'by') : flip ? 'by' : 'byN', base: side < 0 ? lo : hi };
};
export const finishAt = (w, side, a) => {
  const { key, base } = listFor(w, side);
  return w[key]?.find(([p, q]) => a >= p && a <= q)?.[2] ?? base;
};

export const isExterior = (w) => Object.values(w.faces).some((f) => PLAIN.has(f));
const rectsOf = (r) => [r.rect, ...(r.rects ?? [])];
export const roomAt = (model, x, y) => model.rooms.find((r) => rectsOf(r).some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d));

/** Half extents of an item along x and y, allowing for the way it faces. */
export function extents(item) {
  let [w, d] = FOOTPRINT[item.type] ?? SMALL[item.type] ?? item.size ?? [0.8, 0.8];
  if (HUNG.has(item.type)) [w, d] = [item.size?.[0] ?? 0.8, 0.1];
  const a = rad(item.facing ?? 180);
  const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  return [(c * w + s * d) / 2, (s * w + c * d) / 2];
}

// ---------- names ----------
function roomsBeside(model, w, side, span = w.span) {
  const out = [];
  for (let k = 0.1; k < 1; k += 0.1) {
    const a = span[0] + (span[1] - span[0]) * k;
    const c = w.at + side * (w.t / 2 + 0.5);
    const [x, y] = w.axis === 'x' ? [a, c] : [c, a];
    const r = roomAt(model, x, y);
    const name = r ? r.name : model.floors.some((f) => f.ceiling && x > f.rect[0] && x < f.rect[2] && y > f.rect[1] && y < f.rect[3]) ? 'closet' : 'outside';
    if (!out.includes(name)) out.push(name);
  }
  return out.filter((n, i) => out.length === 1 || !['closet', 'outside'].includes(n) || i === 0 && out.length < 2);
}

/** Parts whose surroundings do not describe them well. */
const NAMES = {
  nook_w: 'Wall · Coffee nook, west side', nook_e: 'Wall · Coffee nook, east side', nook: 'Opening · Coffee nook',
  linen_e: 'Wall · Linen closet, east side', linen_n: 'Wall · Linen closet, north side', closet_linen: 'Closet door · Linen closet',
  shower_e: 'Wall · Second bath, end of the tub', washer_w: 'Wall · Laundry, beside the washer', closet_bath: 'Closet door · Laundry',
  gst_alc_w: 'Wall · Guest room entry, west side', gst_alc_s: 'Wall · Guest closet, north end', gst_closet: 'Wall · Guest closet, front', closet_guest: 'Closet door · Guest closet',
  mas_closet: 'Wall · Primary closet, front', mas_closet_n: 'Wall · Primary closet, north end', mas_closet_s: 'Wall · Primary closet, south end', pbath_w: 'Wall · Primary bath, west side',
  closet_m1: 'Closet door · Primary closet, south', closet_m2: 'Closet door · Primary closet, north', closet_hall: 'Closet door · Hall closet', pbath_n: 'Wall · Primary bath, north side'
};

export const compass = (w) => {
  const names = w.axis === 'x' ? ['south', 'north'] : ['west', 'east'];
  const [lo, hi] = w.axis === 'x' ? [w.faces.s, w.faces.n] : [w.faces.w, w.faces.e];
  return names[lo === 'siding' || (PLAIN.has(lo) && hi !== 'siding') ? 0 : 1];
};

export function wallName(model, w) {
  if (NAMES[baseId(w.id)]) return NAMES[baseId(w.id)];
  const [a, b] = [roomsBeside(model, w, -1), roomsBeside(model, w, 1)];
  if (isExterior(w)) {
    const inner = [...new Set([...a, ...b])].filter((n) => n !== 'outside');
    return `Outside wall, ${compass(w)} · ${inner.join(', ') || 'Garage'}`;
  }
  return `Wall · ${a.join(', ')} / ${b.join(', ')}`;
}

export function openingName(model, w, o) {
  if (NAMES[o.id]) return NAMES[o.id];
  const kind = o.style ? styleName(o) : KIND[o.type] ?? 'Opening';
  const [a, b] = [roomsBeside(model, w, -1, o.span)[0], roomsBeside(model, w, 1, o.span)[0]];
  if (o.type === 'window') return `${o.style ? kind : 'Window'} · ${a === 'outside' ? b : a}, ${compass(w)}`;
  if (o.type === 'garageDoor') return `Garage door · ${o.span[0] < 50 ? 'west' : 'east'}`;
  return `${kind} · ${a} / ${b}`;
}

const styleName = (o) => {
  const { name, group } = styleOf(o.style);
  return /opening$/i.test(name) ? name : `${name} ${group === 'Windows' ? 'window' : 'door'}`;
};

/** Everything that can be selected, with unique names. */
export function listParts(model) {
  const seen = new Map();
  const unique = (name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name} (${n})` : name;
  };
  const walls = [];
  const openings = [];
  const done = new Set();
  for (const w of model.walls) {
    const id = baseId(w.id);
    if (!done.has(id)) for (const q of wallPieces(model, id)) if (q !== w && baseId(q.id) !== id) done.add(baseId(q.id));
    if (!done.has(id)) walls.push({ kind: 'wall', id, name: unique(wallName(model, w)), fixed: fixedReason(w) });
    done.add(id);
    for (const o of w.openings ?? []) openings.push({ kind: 'opening', id: o.id, wall: id, name: unique(openingName(model, w, o)) });
  }
  return { walls, openings };
}

// ---------- limits ----------
export function fixedReason(w) {
  if (/^x_flue_/.test(w.id)) return 'This wall boxes in the chimney, so it stays put.';
  if (isExterior(w)) return 'Outside walls stay put, because the roof and foundation are drawn to fit them. Their windows and doors can be moved, resized, added and removed.';
  return null;
}

/** Two walls built back to back, or one wall that an option cut into pieces, move as one. */
export function wallPieces(model, id) {
  const own = model.walls.filter((w) => baseId(w.id) === baseId(id));
  const back = model.walls.filter((q) => !own.includes(q) && own.some((w) => q.axis === w.axis && Math.abs(q.at - w.at) < 0.5 && overlap(q.span, w.span) > 1 && isExterior(q) === isExterior(w)));
  return [...own, ...back];
}
export const findOpening = (model, id) => {
  for (const wall of model.walls) {
    const opening = wall.openings?.find((o) => o.id === id);
    if (opening) return { wall, opening };
  }
  return null;
};

export const crossing = (w, q) => q.axis !== w.axis;
/** Walls that end `e` of `w` runs into. */
export const atEnd = (model, w, e) => model.walls.filter((q) => crossing(w, q) && Math.abs(q.at - w.span[e]) <= q.t / 2 + JOIN && w.at > q.span[0] - JOIN && w.at < q.span[1] + JOIN);
/** Walls whose end meets `w`, as [wall, end]. */
export const meeting = (model, w) => model.walls.flatMap((q) => (crossing(w, q) && q.at > w.span[0] - JOIN && q.at < w.span[1] + JOIN ? [0, 1].filter((f) => Math.abs(q.span[f] - w.at) <= w.t / 2 + JOIN).map((f) => [q, f]) : []));

function pieceLimits(model, w, group) {
  let lo = -60, hi = 60, whyLo = '', whyHi = '';
  /** Nothing may come nearer than `gap` to `edge`, unless it already is. */
  const stop = (edge, gap, why, dir = Math.sign(edge - w.at)) => {
    if (dir > 0) {
      const room = edge - (w.at + w.t / 2);
      const d = Math.max(0, room - gap);
      if (d < hi) [hi, whyHi] = [d, why];
    } else {
      const room = w.at - w.t / 2 - edge;
      const d = -Math.max(0, room - gap);
      if (d > lo) [lo, whyLo] = [d, why];
    }
  };
  /** Openings in the walls it meets are pushed along, as far as there is wall for them. */
  const pushed = (o) => {
    const lim = openingLimits(model, o.id);
    const why = `the ${KIND[o.type]?.toLowerCase() ?? 'opening'} in the wall it joins, which has no more space to shift`;
    if ((o.span[0] + o.span[1]) / 2 > w.at) stop(o.span[0] + Math.max(0, lim.hi - o.span[1]), CORNER, why, 1);
    else stop(o.span[1] - Math.max(0, o.span[0] - lim.lo), CORNER, why, -1);
  };
  for (const q of model.walls) {
    if (group.includes(q)) continue;
    if (!crossing(w, q)) {
      if (overlap(q.span, w.span) > 0.3) stop(q.at > w.at ? q.at - q.t / 2 : q.at + q.t / 2, CLEAR, 'the next wall, which needs some space in front of it', Math.sign(q.at - w.at) || 1);
    } else if (q.at > w.span[0] + 0.1 && q.at < w.span[1] - 0.1) {
      for (const f of [0, 1]) {
        const joined = Math.abs(q.span[f] - w.at) <= w.t / 2 + JOIN;
        if (!joined && (f === 0 ? q.span[0] > w.at : q.span[1] < w.at)) stop(q.span[f], CLEAR, 'the end of another wall');
        if (joined) for (const o of q.openings ?? []) pushed(o);
      }
    }
  }
  for (const e of [0, 1]) for (const q of atEnd(model, w, e)) {
    for (const o of q.openings ?? []) pushed(o);
  }
  // A wall that gets shorter keeps at least a foot.
  for (const [q, f] of meeting(model, w)) stop(q.span[1 - f], 1, 'the far end of the wall it joins', f ? -1 : 1);
  const { breast, hearth } = model.chimney ?? {};
  for (const r of [breast, hearth?.rect]) if (r) {
    const [n, u] = [N(w), U(w)];
    if (overlap([r[u], r[u + 2]], w.span) > 0.1) stop(r[n] > w.at ? r[n] : r[n + 2], CLEAR, 'the fireplace');
  }
  // The end of a wall has to go on resting on something. `capped` remembers that it has already slid to the end of it.
  if (w.capped) return { lo: 0, hi: 0, whyLo: w.capped, whyHi: w.capped };
  for (const e of [0, 1]) {
    const rests = atEnd(model, w, e);
    if (!rests.length) continue;
    const follows = rests.some((q) => [0, 1].some((f) => Math.abs(q.span[f] - w.at) <= w.t / 2 + JOIN && (q.openings ?? []).length === 0));
    if (follows) continue;
    const a = Math.min(...rests.map((q) => q.span[0]));
    const b = Math.max(...rests.map((q) => q.span[1]));
    if (b - w.at < hi && b > w.at) [hi, whyHi] = [Math.max(0, b - w.at), REST];
    if (a - w.at > lo && a < w.at) [lo, whyLo] = [Math.min(0, a - w.at), REST];
  }
  const { floors } = model;
  const covers = floors.filter((f) => f.ceiling);
  const n = N(w);
  const outer = [Math.min(...covers.map((f) => f.rect[n])), Math.max(...covers.map((f) => f.rect[n + 2]))];
  stop(outer[1], CLEAR, 'the edge of the house');
  stop(outer[0], CLEAR, 'the edge of the house');
  return { lo, hi, whyLo, whyHi };
}

/** How far a wall can move from where it is now: `lo` (south or west, negative) to `hi` (north or east), and what stops it. */
export function wallLimits(model, id) {
  const pieces = wallPieces(model, id);
  if (!pieces.length) return null;
  const fixed = fixedReason(pieces[0]);
  if (fixed) return { fixed, lo: 0, hi: 0, whyLo: fixed, whyHi: fixed };
  return pieces.map((w) => pieceLimits(model, w, pieces)).reduce((a, b) => ({
    lo: Math.max(a.lo, b.lo), whyLo: b.lo > a.lo ? b.whyLo : a.whyLo, hi: Math.min(a.hi, b.hi), whyHi: b.hi < a.hi ? b.whyHi : a.whyHi
  }));
}

/** What an opening in `w` has to keep clear of, besides other openings: `{span, gap, why}` along the wall. */
export function obstacles(model, w) {
  const out = [];
  for (const q of model.walls) {
    if (q === w) continue;
    if (!crossing(w, q)) {
      // Two walls back to back: a hole in one would show the other.
      if (Math.abs(q.at - w.at) < 0.5 && overlap(q.span, w.span) > 0.1) out.push({ span: [Math.max(q.span[0], w.span[0]), Math.min(q.span[1], w.span[1])], gap: CORNER, why: 'another wall built against this one' });
      continue;
    }
    const near = [0, 1].some((f) => Math.abs(q.span[f] - w.at) <= w.t / 2 + JOIN) || (w.at > q.span[0] && w.at < q.span[1]);
    if (near && q.at >= w.span[0] - JOIN && q.at <= w.span[1] + JOIN) out.push({ span: [q.at - q.t / 2, q.at + q.t / 2], gap: CORNER, why: 'the corner' });
  }
  const b = model.chimney?.breast;
  const [n, u] = [N(w), U(w)];
  if (b && w.at > b[n] - 1 && w.at < b[n + 2] + 1 && overlap([b[u], b[u + 2]], w.span) > 0.1) out.push({ span: [b[u], b[u + 2]], gap: CORNER, why: 'the chimney' });
  return out;
}

/** The stretch of wall an opening can use, and the sizes it can have. */
export function openingLimits(model, id) {
  const hit = findOpening(model, id);
  if (!hit) return null;
  const { wall: w, opening: o } = hit;
  let [lo, hi] = [-1e3, 1e3];
  let [whyLo, whyHi] = ['', ''];
  const below = (edge, gap, why) => { const v = Math.min(o.span[0], edge + gap); if (v > lo) [lo, whyLo] = [v, why]; };
  const above = (edge, gap, why) => { const v = Math.max(o.span[1], edge - gap); if (v < hi) [hi, whyHi] = [v, why]; };
  const mid = (o.span[0] + o.span[1]) / 2;
  below(w.span[0], CORNER, 'the corner');
  above(w.span[1], CORNER, 'the corner');
  for (const { span, gap, why } of obstacles(model, w)) {
    if ((span[0] + span[1]) / 2 < mid) below(span[1], gap, why);
    else above(span[0], gap, why);
  }
  for (const p of w.openings) if (p !== o) {
    if (p.span[1] <= mid) below(p.span[1], BETWEEN, 'the next opening');
    else if (p.span[0] >= mid) above(p.span[0], BETWEEN, 'the next opening');
  }
  const [wmin, wmax] = o.wide ?? WIDTHS[o.type] ?? [1, 16];
  const width = o.span[1] - o.span[0];
  const tallest = Math.max(o.head, (o.type === 'garageDoor' || w.top ? (w.top ?? 0) - (w.floorZ ?? model.floorZ) - 0.9 : 0), model.ceilingHeight - 0.5);
  const window = o.type === 'window';
  return {
    lo, hi, whyLo, whyHi,
    width: [o.added ? wmin : Math.min(width, wmin), Math.max(width, Math.min(wmax, hi - lo))],
    sill: window ? [Math.min(o.sill, 0.3), null] : null,
    head: [window ? null : Math.min(o.head, 6), window && !isExterior(w) ? model.ceilingHeight - 0.5 : Math.min(tallest, Math.max(o.head, 7.5))],
    minHeight: Math.min(1, o.head - o.sill)
  };
}

/** Finds the allowed span nearest to the one asked for: width first, then position. */
export function fitSpan(limits, [a, b]) {
  const w = clamp(b - a, limits.width[0], Math.min(limits.width[1], limits.hi - limits.lo));
  const mid = (a + b) / 2;
  const s = clamp(mid - w / 2, limits.lo, Math.max(limits.lo, limits.hi - w));
  return [s, s + w];
}

export function fitHeight(limits, type, sill, head) {
  const top = clamp(head, limits.head[0] ?? 0, limits.head[1]);
  if (type !== 'window') return [sill, top];
  const h = clamp(top, limits.sill[0] + limits.minHeight, limits.head[1]);
  return [clamp(sill, limits.sill[0], h - limits.minHeight), h];
}

// ---------- changes ----------
/** Moves one edge of a rectangle where a wall runs along it, splitting the rectangle if the wall covers only part of it. */
function shiftEdge(owner, i, w, span, edge, value) {
  const [n, u] = [N(w), U(w)];
  const all = rectsOf(owner);
  const r = all[i];
  const [c0, c1] = [r[u], r[u + 2]];
  let [p, q] = [Math.max(c0, span[0] - 0.2), Math.min(c1, span[1] + 0.2)];
  if (p - c0 < 0.7) p = c0;
  if (c1 - q < 0.7) q = c1;
  const piece = (a, b, moved) => { const s = [...r]; s[u] = a; s[u + 2] = b; if (moved) s[n + (edge ? 2 : 0)] = value; return s; };
  const parts = [piece(p, q, true)];
  if (p > c0) parts.push(piece(c0, p));
  if (q < c1) parts.push(piece(q, c1));
  const area = (s) => Math.max(0, s[2] - s[0]) * Math.max(0, s[3] - s[1]);
  const good = parts.filter((s) => s[2] - s[0] > 0.05 && s[3] - s[1] > 0.05).sort((a, b) => area(b) - area(a));
  if (!good.length && all.length === 1) return;
  all.splice(i, 1, ...good);
  // The largest rectangle names and labels the room.
  if (i === 0) [owner.rect, ...owner.rects] = all.length > 1 ? all : [all[0]];
  else owner.rects = all.slice(1);
}

/** The part of a wall's face that is not hidden behind a wall built against it. */
function facing(w, side, group) {
  let [a, b] = w.span;
  for (const q of group) if (q !== w && side * (q.at - w.at) > 0.01 && overlap(q.span, w.span) > 0) {
    if (q.span[0] <= a) a = Math.max(a, q.span[1]);
    else b = Math.min(b, q.span[0]);
  }
  return [a, b];
}

function resizeAreas(model, w, d, group) {
  const n = N(w);
  const u = U(w);
  const lead = Math.sign(d);
  for (const [list, isRoom] of [[model.rooms, true], [model.floors, false]]) for (const owner of list) {
    if (!isRoom && !owner.partial) continue;
    let touched = false;
    for (let i = rectsOf(owner).length - 1; i >= 0; i--) {
      const r = rectsOf(owner)[i];
      if (overlap([r[u], r[u + 2]], w.span) < 0.3) continue;
      for (const side of [-1, 1]) {
        const seen = facing(w, side, group);
        if (overlap([r[u], r[u + 2]], seen) < 0.3) continue;
        const edge = side < 0 ? 1 : 0; // a rectangle below the wall touches it with its upper edge
        const e = r[n + (edge ? 2 : 0)];
        const face = w.at + (side * w.t) / 2;
        const centre = (r[n] + r[n + 2]) / 2;
        if (side < 0 ? centre > w.at : centre < w.at) continue;
        const near = Math.abs(e - face) < 0.45;
        const swept = side === lead && (lead > 0 ? e > face && e < face + d : e < face && e > face + d);
        if (!near && !swept) continue;
        shiftEdge(owner, i, w, seen, edge, near ? e + d : face + d);
        touched = true;
        break;
      }
    }
    if (touched && isRoom) refreshRoom(owner);
  }
}

function refreshRoom(room) {
  const [a, b, c, d] = room.rect;
  room.dims = `${formatFt(c - a)} × ${formatFt(d - b)}`;
  if (!room.spawn) return;
  const [x, y] = room.spawn.pos;
  const ok = rectsOf(room).some((r) => x > r[0] + 1 && x < r[2] - 1 && y > r[1] + 1 && y < r[3] - 1);
  if (!ok) room.spawn.pos = [clamp(x, Math.min(a + 1.2, (a + c) / 2), Math.max(c - 1.2, (a + c) / 2)), clamp(y, Math.min(b + 1.2, (b + d) / 2), Math.max(d - 1.2, (b + d) / 2))];
}

/** Clear floor ahead of someone standing at `pos`, up to the nearest wall. 0 when standing in or against furniture. */
function viewAhead(model, [x, y], facing) {
  if (model.walls.some((w) => Math.abs((w.axis === 'x' ? y : x) - w.at) < w.t / 2 + 0.8 && overlap([(w.axis === 'x' ? x : y) - 0.8, (w.axis === 'x' ? x : y) + 0.8], w.span) > 0)) return 0;
  let least = Infinity;
  const tall = model.items.filter((i) => TALL.has(i.type)).flatMap((i) => {
    const [ex, ey] = extents(i);
    const [a, b] = i.pos;
    return [
      ...[b - ey, b + ey].map((at) => ({ axis: 'x', at, span: [a - ex, a + ex] })),
      ...[a - ex, a + ex].map((at) => ({ axis: 'y', at, span: [b - ey, b + ey] }))
    ];
  });
  for (const turn of [-24, 0, 24]) {
    const [dx, dy] = [Math.sin(rad(facing + turn)), Math.cos(rad(facing + turn))];
    for (const w of [...model.walls, ...tall]) {
      const [v, p, du, u] = w.axis === 'x' ? [dy, y, dx, x] : [dx, x, dy, y];
      const t = (w.at - p) / v;
      if (t > 0 && t < least && u + du * t > w.span[0] && u + du * t < w.span[1]) least = t;
    }
  }
  return least;
}

/** Finds another place to stand in rooms where a moved wall now blocks the view. */
function restand(model, before, placed = []) {
  for (const room of model.rooms) {
    if (!room.spawn) continue;
    const was = before.get(room.id);
    const now = viewAhead(model, room.spawn.pos, room.spawn.facing);
    if (now >= Math.min(was * 0.75, 8) && !covers(placed, room.spawn.pos)) continue;
    let best = { score: now < 2 || covers(placed, room.spawn.pos) ? -Infinity : now - 1 };
    for (const [a, b, c, d] of rectsOf(room)) {
      for (const fx of [0.15, 0.32, 0.5, 0.68, 0.85]) for (const fy of [0.15, 0.32, 0.5, 0.68, 0.85]) {
        const pos = [clamp(a + (c - a) * fx, Math.min(a + 1.4, (a + c) / 2), Math.max(c - 1.4, (a + c) / 2)), clamp(b + (d - b) * fy, Math.min(b + 1.4, (b + d) / 2), Math.max(d - 1.4, (b + d) / 2))];
        const inItem = model.items.some((i) => {
          if (i.type === 'rug' || i.ceiling || HUNG.has(i.type)) return false;
          const e = extents(i);
          return Math.abs(i.pos[0] - pos[0]) < e[0] + 0.7 && Math.abs(i.pos[1] - pos[1]) < e[1] + 0.7;
        });
        if (inItem) continue;
        for (let facing = 0; facing < 360; facing += 30) {
          const turn = Math.abs(((facing - room.spawn.facing + 540) % 360) - 180);
          const inRoom = Math.min(...[0, 1].map((k) => {
            const v = k ? Math.cos(rad(facing)) : Math.sin(rad(facing));
            return Math.abs(v) < 0.01 ? Infinity : ((v > 0 ? [c, d][k] : [a, b][k]) - pos[k]) / v;
          }));
          const score = Math.min(viewAhead(model, pos, facing), inRoom, 12) - turn / 35;
          if (score > best.score) best = { score, pos, facing };
        }
      }
    }
    if (best.pos) Object.assign(room.spawn, { pos: best.pos, facing: best.facing });
  }
}

function carryItems(model, w, d, others, carried) {
  const [n, u] = [N(w), U(w)];
  for (const item of model.items) {
    if (carried.has(item) || item.pinned || (!item.room && !HUNG.has(item.type))) continue;
    const ext = extents(item);
    const c = item.pos[n];
    if (overlap([item.pos[u] - ext[u], item.pos[u] + ext[u]], w.span) < Math.min(0.2, ext[u])) continue;
    const side = Math.sign(c - w.at) || 1;
    const face = w.at + (side * w.t) / 2;
    const gap = side * (c - face) - ext[n];
    if (gap > 0.35 + Math.abs(d) || gap < -1.2) continue;
    if (gap < 0.35 || side === Math.sign(d)) carried.add(item);
    if (gap < 0.35) {
      const far = c + side * ext[n];
      const spans = others.some((q) => Math.sign(q.at - w.at) === side && overlap(q.span, [item.pos[u] - 0.1, item.pos[u] + 0.1]) > 0 && Math.abs(q.at - (side * q.t) / 2 - far) < 0.3);
      const quarter = Math.round((item.facing ?? 180) / 90);
      if (spans && item.size && Math.abs((item.facing ?? 180) - quarter * 90) < 1) {
        const k = (quarter % 2 === 0) === (n === 0) ? 0 : 1;
        const was = item.size[k];
        item.size = [...item.size];
        item.size[k] = Math.max(0.5, was - side * d);
        if (k === 0 && item.widths) item.widths = item.widths.map((v) => (v * item.size[0]) / was);
        item.pos[n] += d / 2;
      } else item.pos[n] += d;
    } else if (side === Math.sign(d)) {
      const into = Math.abs(d) - gap + 0.05;
      if (into > 0) item.pos[n] += side * into;
    }
  }
}

function refinishStrip(model, w, d) {
  // The strip a wall leaves behind now belongs to the room it moved away from, so its end walls take that room's finish.
  for (const e of [0, 1]) {
    const f = finishAt(w, -Math.sign(d), w.span[e] + (e ? -0.05 : 0.05));
    if (PLAIN.has(f)) continue;
    for (const q of atEnd(model, w, e)) {
      const side = e ? -1 : 1;
      if (PLAIN.has(finishAt(q, side, w.at))) continue;
      const { key } = listFor(q, side);
      q[key] = [[Math.min(w.at, w.at + d), Math.max(w.at, w.at + d), f], ...(q[key] ?? [])];
    }
  }
}

function stretchJoined(model, w, d, group, joints) {
  for (const [q, f] of joints) {
    const end = q.span[f];
    const longer = f ? d > 0 : d < 0;
    const lo = Math.min(end, end + d) - 0.1;
    const hi = Math.max(end, end + d) + JOIN;
    const needed = longer ? [] : model.walls.filter((x) => !group.includes(x) && crossing(q, x) && x.at > lo && x.at < hi && q.at > x.span[0] - JOIN && q.at < x.span[1] + JOIN);
    let to = end + d;
    // Shrinks only as far as the next wall that leans on it.
    for (const x of needed) to = f ? Math.min(end, Math.max(to, x.at + x.t / 2)) : Math.max(end, Math.min(to, x.at - x.t / 2));
    q.span = f ? [q.span[0], to] : [to, q.span[1]];
    if (longer) for (const side of [-1, 1]) {
      const { key, base } = listFor(q, side);
      const f0 = finishAt(q, side, end + (f ? -0.05 : 0.05));
      if (f0 !== base) q[key] = [[Math.min(end, end + d), Math.max(end, end + d), f0], ...(q[key] ?? [])];
    }
  }
}

/** Shifts openings out of the way of a wall about to move by `d`. */
function pushOpenings(model, w, d, taken) {
  const [lo, hi] = [w.at + Math.min(0, d) - w.t / 2 - CORNER, w.at + Math.max(0, d) + w.t / 2 + CORNER];
  const joined = new Set([...atEnd(model, w, 0), ...atEnd(model, w, 1), ...meeting(model, w).map(([q]) => q)]);
  for (const q of joined) for (const o of q.openings ?? []) {
    const ahead = (o.span[0] + o.span[1]) / 2 > w.at;
    if (ahead !== d > 0) continue;
    const by = ahead ? Math.max(0, hi - o.span[0]) : Math.min(0, lo - o.span[1]);
    if (Math.abs(by) > EPS) for (const id of setOpening(model, o.id, [o.span[0] + by, o.span[1] + by], o.sill, o.head)) taken.add(id);
  }
}

export function moveWall(model, id, d, taken = new Set()) {
  const group = wallPieces(model, id);
  for (const w of group) pushOpenings(model, w, d, taken);
  // A wall end that meets two pieces of the group is stretched once.
  const met = new Set();
  const joints = group.map((w) => meeting(model, w).filter(([q, f]) => {
    const key = `${q.id}:${f}`;
    return !met.has(key) && met.add(key);
  }));
  const carried = new Set();
  const others = model.walls.filter((q) => !crossing(group[0], q) && !group.includes(q));
  for (const w of group) resizeAreas(model, w, d, group);
  for (const w of group) carryItems(model, w, d, others, carried);
  for (const w of group) refinishStrip(model, w, d);
  group.forEach((w, i) => stretchJoined(model, w, d, group, joints[i]));
  for (const w of group) {
    w.at += d;
    w.edited = true;
  }
}

/** Resizes an opening and brings along whatever belongs to it. Returns the names of pictures taken down to make way. */
export function setOpening(model, id, span, sill, head) {
  const { wall: w, opening: o } = findOpening(model, id);
  const [n, u] = [N(w), U(w)];
  const before = o.span;
  const dc = (span[0] + span[1] - before[0] - before[1]) / 2;
  const dw = span[1] - span[0] - (before[1] - before[0]);
  const mid = (before[0] + before[1]) / 2;
  const down = [];
  model.items = model.items.filter((item) => {
    const off = Math.abs(item.pos[n] - w.at);
    const along = item.pos[u] - mid;
    if (WINDOW_DRESSING.has(item.type) && off < 1.4 && Math.abs(along) < 1.5) {
      item.pos[u] += dc;
      item.size = [item.size[0] + dw, ...item.size.slice(1)];
    } else if (DOORSTEP.has(item.type) && off < 4 && Math.abs(along) < 2) item.pos[u] += dc;
    else if (item.window && off < 3 && Math.abs(along) < item.size[0]) {
      const right = u === 0 ? Math.cos(rad(item.facing)) : -Math.sin(rad(item.facing));
      item.window = [item.window[0] + dc * Math.round(right), span[1] - span[0], sill, head];
    } else if (HUNG.has(item.type) && off < w.t / 2 + 0.35) {
      const half = extents(item)[u];
      const reach = [item.pos[u] - half, item.pos[u] + half];
      const h = item.size?.[1] ?? 1;
      const clash = (s, lo, hi) => overlap(s, reach) > 0.1 && overlap([lo, hi], [item.z ?? 0, (item.z ?? 0) + h]) > 0.1;
      if (clash(span, sill, head) && !clash(before, o.sill, o.head)) { down.push(item.id); return false; }
    }
    return true;
  });
  Object.assign(o, { span, sill, head, edited: true });
  return down;
}

/** The opening an edit describes, before any limits. */
export function wantedOpening(o, edit) {
  const mid = (o.span[0] + o.span[1]) / 2 + (edit.move ?? 0);
  const w = edit.width ?? o.span[1] - o.span[0];
  return { span: [mid - w / 2, mid + w / 2], sill: o.type === 'window' ? edit.sill ?? o.sill : o.sill, head: edit.head ?? o.head };
}

/** Carries out every `removed`. `inGone` holds the openings that went with a wall, `withWall` the items that did. */
function takeOut(model, edits, missing, report) {
  const inGone = new Set();
  const withWall = [];
  for (const [id, e] of Object.entries(edits.openings ?? {})) if (e.removed) {
    const hit = findOpening(model, id);
    if (hit) closeOpening(model, id);
    else report.push({ kind: 'opening', id, level: 'held', text: missing('openings', id) });
  }
  for (const [id, e] of Object.entries(edits.walls ?? {})) if (e.removed) {
    const pieces = wallPieces(model, id);
    const out = removeWall(model, id);
    if (out) {
      out.lost.forEach((o) => inGone.add(o));
      withWall.push(...out.down);
    } else if (!pieces.length && !inGone.has(`wall:${id}`)) report.push({ kind: 'wall', id, level: 'held', text: missing('walls', id) });
    else if (pieces.length) report.push({ kind: 'wall', id, level: 'held', text: fixedReason(pieces[0]) });
    for (const p of pieces) inGone.add(`wall:${baseId(p.id)}`);
  }
  return { inGone, withWall };
}

/**
 * Applies `{walls: {id: {move, start, end} | {removed}}, openings: {id: {move, width, sill, head} | {removed} | {wall, type, at, …}}, items: {id: …}}` to a merged model, in place. Edits can
 * make room for each other, so they advance in rounds until nothing moves. Returns what could not be done in full.
 */
export function applyEdits(model, edits = {}, missing = () => 'It is not part of this design at the moment.') {
  const report = [];
  const views = new Map(model.rooms.map((r) => [r.id, r.spawn ? viewAhead(model, r.spawn.pos, r.spawn.facing) : 0]));
  const names = new Map(model.items.map((i) => [i.id, i]));
  const taken = new Set();
  const stood = new Map(model.walls.map((w) => [w.id, [...w.span]]));
  const { inGone, withWall } = takeOut(model, edits, missing, report);
  for (const i of withWall) taken.add(i.id);
  const changes = Object.entries(edits.openings ?? {}).filter(([, e]) => !e.removed);
  const walls = Object.entries(edits.walls ?? {}).filter(([, e]) => !e.removed).map(([id, e]) => ({ id, left: e.move ?? 0, asked: e.move ?? 0 }));
  const openings = changes.filter(([id, e]) => !e.type && !inGone.has(id)).map(([id, e]) => ({ id, edit: e, want: findOpening(model, id) && wantedOpening(findOpening(model, id).opening, e) }));
  const centres = new Map(model.walls.flatMap((w) => w.openings ?? []).map((o) => [o.id, (o.span[0] + o.span[1]) / 2]));
  const planned = plannedOpenings(edits, (type) => styleOf(type)?.width);
  const ends = Object.entries(edits.walls ?? {}).filter(([, c]) => !c.removed).flatMap(([id, c]) => ['start', 'end'].flatMap((key, e) => {
    const w = c[key] === undefined ? null : endPiece(model, id, e);
    return w ? [{ id, e, by: c[key], wall: w, to: stood.get(w.id)[e] + c[key] }] : [];
  }));
  const withEnd = [];
  const place = (n) => {
    const lim = endLimits(model, n.id, n.e, planned);
    n.why = lim.fixed ?? (lim.s * (n.to - lim.pos) > 0 ? lim.whyOuter : lim.whyInner);
    n.fixed = lim.fixed;
    if (lim.fixed || Math.abs(n.to - n.wall.span[n.e]) < EPS) return false;
    const to = settleEnd(lim, n.to);
    if (Math.abs(to - n.wall.span[n.e]) < EPS) return false;
    const down = setEnd(model, n.wall, n.e, to);
    for (const i of down) taken.add(i.id);
    withEnd.push(...down);
    return true;
  };
  for (let round = 0; round < 12; round++) {
    let moved = false;
    // What is cut off no longer holds a moving wall back. What is added is measured once the walls have moved.
    for (const n of ends) if ((n.e ? 1 : -1) * n.by < 0 && place(n)) moved = true;
    for (const w of walls) {
      if (Math.abs(w.left) < EPS) continue;
      const lim = wallLimits(model, w.id);
      if (!lim) continue;
      const step = clamp(w.left, lim.lo, lim.hi);
      w.why = w.left > 0 ? lim.whyHi : lim.whyLo;
      if (lim.fixed) w.fixed = lim.fixed;
      if (Math.abs(step) < EPS) continue;
      moveWall(model, w.id, step, taken);
      if (w.why === REST && step !== w.left) for (const p of wallPieces(model, w.id)) p.capped = REST;
      w.left -= step;
      moved = true;
    }
    for (const n of ends) if (place(n)) moved = true;
    for (const o of openings) {
      const hit = findOpening(model, o.id);
      if (!hit || !o.want) continue;
      const lim = openingLimits(model, o.id);
      const span = fitSpan(lim, o.want.span);
      const [sill, head] = fitHeight(lim, hit.opening.type, o.want.sill, o.want.head);
      const cur = hit.opening;
      if (Math.max(Math.abs(span[0] - cur.span[0]), Math.abs(span[1] - cur.span[1]), Math.abs(sill - cur.sill), Math.abs(head - cur.head)) < EPS) continue;
      for (const id of setOpening(model, o.id, span, sill, head)) taken.add(id);
      moved = true;
    }
    if (!moved) break;
  }
  for (const w of model.walls) delete w.capped;
  for (const w of walls) {
    if (!wallPieces(model, w.id).length) report.push({ kind: 'wall', id: w.id, level: 'held', text: inGone.has(`wall:${w.id}`) ? 'It was removed together with the wall built against it.' : missing('walls', w.id) });
    else if (w.fixed) report.push({ kind: 'wall', id: w.id, level: 'held', text: w.fixed });
    else if (Math.abs(w.left) >= EPS * 3) {
      report.push({ kind: 'wall', id: w.id, level: 'partial', got: w.asked - w.left, why: w.why, text: `Moved ${formatFt(Math.abs(w.asked - w.left))} of ${formatFt(Math.abs(w.asked))}. It is stopped by ${w.why || 'the next wall'}.` });
    }
  }
  for (const n of ends) {
    const at = n.wall.span[n.e];
    if (n.fixed) { if (!report.some((r) => r.id === n.id && r.level === 'held')) report.push({ kind: 'wall', id: n.id, part: 'end', level: 'held', text: n.fixed }); continue; }
    if (Math.abs(at - n.to) < 0.03) continue;
    const got = at - stood.get(n.wall.id)[n.e];
    const lim = endLimits(model, n.id, n.e, planned);
    const settled = lim.gaps.some(([a, b]) => lim.s * n.to > a && lim.s * n.to < b) && Math.abs(at - n.to) < 1.6;
    report.push({ kind: 'wall', id: n.id, part: 'end', level: 'partial', text: `Its ${endName(n.wall, n.e)} end is ${formatFt(Math.abs(at - n.to))} from the place asked for${Math.abs(got) < 0.02 ? ', where it was' : ''}. ${settled ? 'It either meets the wall there or leaves a clear gap' : `It is stopped by ${n.why || 'the next wall'}`}.` });
  }
  for (const o of openings) {
    const hit = findOpening(model, o.id);
    if (!hit) { report.push({ kind: 'opening', id: o.id, level: 'held', text: missing('openings', o.id) }); continue; }
    const c = hit.opening;
    const off = [];
    if (Math.abs(c.span[1] - c.span[0] - (o.want.span[1] - o.want.span[0])) > 0.03) off.push(`${formatFt(c.span[1] - c.span[0])} wide instead of ${formatFt(o.want.span[1] - o.want.span[0])}`);
    if (Math.abs(c.span[0] + c.span[1] - o.want.span[0] - o.want.span[1]) > 0.06) off.push(`${formatFt(Math.abs(c.span[0] + c.span[1] - o.want.span[0] - o.want.span[1]) / 2)} from the place asked for`);
    if (Math.abs(c.sill - o.want.sill) > 0.03 || Math.abs(c.head - o.want.head) > 0.03) off.push(`from ${formatFt(c.sill)} to ${formatFt(c.head)} above the floor`);
    if (off.length) report.push({ kind: 'opening', id: o.id, level: 'partial', text: `Fitted to the space there is: ${off.join(', ')}.` });
  }
  for (const [id, e] of changes.filter(([, c]) => c.type).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (inGone.has(`wall:${e.wall}`) && !model.walls.some((w) => baseId(w.id) === e.wall)) inGone.add(id);
    else if (!model.walls.some((w) => baseId(w.id) === e.wall)) report.push({ kind: 'opening', id, level: 'held', text: missing('walls', e.wall) });
    else {
      const r = addOpening(model, id, e, taken);
      if (r) report.push(r);
    }
  }
  for (const id of inGone) if (edits.openings?.[id] && !edits.openings[id].removed) report.push({ kind: 'opening', id, level: 'held', text: 'The wall it is in has been removed. It comes back with the wall.' });
  const pushed = [];
  for (const w of model.walls) for (const o of w.openings ?? []) {
    if (!edits.openings?.[o.id] && Math.abs((o.span[0] + o.span[1]) / 2 - centres.get(o.id)) > 0.04) pushed.push(o);
  }
  if (pushed.length) {
    const what = pushed.map((o) => {
      const by = (o.span[0] + o.span[1]) / 2 - centres.get(o.id);
      const w = findOpening(model, o.id).wall;
      return `a ${(KIND[o.type] ?? 'opening').toLowerCase()} ${formatFt(Math.abs(by))} ${w.axis === 'x' ? (by > 0 ? 'east' : 'west') : by > 0 ? 'north' : 'south'}`;
    });
    report.push({ kind: 'note', id: 'pushed', level: 'note', text: `Moved out of the way of a wall: ${what.join(', ')}.` });
  }
  const items = applyItems(model, edits.items ?? {}, missing, names, taken);
  report.push(...items.report);
  restand(model, views, items.changed);
  const went = withWall.filter((i) => taken.has(i.id));
  if (went.length) report.push({ kind: 'note', id: 'withwall', level: 'note', text: `Taken out with the wall: ${countNames(went)}.` });
  const off = withEnd.filter((i) => taken.has(i.id));
  if (off.length) report.push({ kind: 'note', id: 'withend', level: 'note', text: `Taken down because a wall was made shorter or longer: ${countNames(off)}.` });
  const hung = taken.size - went.length - off.length;
  if (hung) report.push({ kind: 'note', id: 'pictures', level: 'note', text: `${hung} ${hung > 1 ? 'things' : 'thing'} on the wall taken down to make way for an opening.` });
  for (const text of coveredWindows(model)) report.push({ kind: 'note', id: 'items', level: 'note', text });
  if (walls.length || changes.length) for (const text of clashes(model, names, new Set(items.changed))) report.push({ kind: 'note', id: 'items', level: 'note', text });
  for (const text of itemNotes(model, items.changed)) report.push({ kind: 'note', id: 'items', level: 'note', text });
  return report;
}

const TITLES = { ironBed: 'bed', tubChair: 'armchair', carvedChair: 'armchair', caneChair: 'dining chair', diningTable: 'dining table', lampTable: 'lamp table', shelfConsole: 'console table', baseRun: 'kitchen units', washerDryer: 'washer and dryer', coatBench: 'coat bench', nightstand: 'bedside table', coffeeNook: 'coffee nook', tileShower: 'shower', closetRod: 'closet rail', bookTower: 'book stand', basketRack: 'basket rack', archLamp: 'floor lamp', plant: 'plant', tv: 'television', frame: 'picture', jeep: 'Jeep', suv: 'SUV', officeChair: 'office chair', cartBin: 'wheeled bin', bin: 'waste bin', coveredShape: 'covered furniture', snowyCedar: 'small cedar', bareTree: 'apple tree', spikyPlant: 'spiky plant', grassClump: 'tall grass', gasGrill: 'gas grill', shepherdHook: 'plant hook', adirondack: 'Adirondack chair', drumTable: 'side table', consoleSink: 'basin', wireShelf: 'wire shelf', trayFeeder: 'bird feeder', kindling: 'kindling basket', stringOrnaments: 'string of ornaments' };
export const itemTitle = (item) => item.name ?? (item.art === 'mirror' ? 'mirror' : null) ?? TITLES[item.type] ?? item.type.replace(/([A-Z])/g, ' $1').toLowerCase();

/** Furniture left standing in a wall or in front of a door. `before` is the untouched list, to leave out what was there already. */
function clashes(model, before, placed) {
  const out = [];
  const skip = new Set(['rug', 'cushion', 'ceilingFan', 'flushLight', 'pendant', 'doorLeaf', 'closetRod', 'counterItems', 'coffeeNook', 'upperRun', 'hood', 'landing', 'brickStep', 'entrySoffit', 'porchRoof', 'opener']);
  for (const item of model.items) {
    if (!item.room || item.room === 'garage' || skip.has(item.type) || HUNG.has(item.type) || !before.has(item.id) || placed.has(item)) continue;
    const e = extents(item);
    const box = [item.pos[0] - e[0], item.pos[1] - e[1], item.pos[0] + e[0], item.pos[1] + e[1]];
    for (const w of model.walls) {
      const [n, u] = [N(w), U(w)];
      const deep = overlap([box[n], box[n + 2]], [w.at - w.t / 2, w.at + w.t / 2]);
      const solid = w.span.map((v, i) => v + (i ? -0.1 : 0.1));
      if (deep > 0.3 || (deep > 0.12 && overlap([box[n], box[n + 2]], [w.at - 9, w.at + 9]) > 0.12 && w.at > box[n] && w.at < box[n + 2])) {
        const o = overlap([box[u], box[u + 2]], solid);
        if (o > 0.3 && w.edited) { out.push(`The ${itemTitle(item)} now runs into a wall.`); break; }
      }
      const blocked = w.openings?.find((p) => p.edited && ['door', 'opening', 'slider'].includes(p.type) && overlap([box[u], box[u + 2]], p.span) > 0.5 && overlap([box[n], box[n + 2]], [w.at - 1.6, w.at + 1.6]) > 0.2);
      if (blocked) { out.push(`The ${itemTitle(item)} stands in the way of a door.`); break; }
    }
  }
  return [...new Set(out)];
}

// ---------- dimensions ----------
/** Clear distance on both sides of a wall, measured at `along` with the wall shifted by `d`: [{side, dist, from, to, room}]. */
export function wallDistances(model, id, along, d = 0) {
  const group = wallPieces(model, id);
  const w = group[0];
  const mine = group.filter((q) => along >= q.span[0] && along <= q.span[1]);
  return [-1, 1].map((side) => {
    const faces = (mine.length ? mine : [w]).map((q) => q.at + (side * q.t) / 2);
    const from = (side < 0 ? Math.min(...faces) : Math.max(...faces)) + d;
    let best = null;
    for (const q of model.walls) {
      if (crossing(w, q) || group.includes(q) || along < q.span[0] || along > q.span[1]) continue;
      const to = q.at - (side * q.t) / 2;
      const dist = side * (to - from);
      if (dist > -0.01 && (!best || dist < best.dist)) best = { side, dist, from, to };
    }
    if (!best) return null;
    const c = (best.from + best.to) / 2;
    const r = roomAt(model, ...(w.axis === 'x' ? [along, c] : [c, along]));
    return { ...best, room: r?.name ?? 'Closet' };
  });
}

/** Wall left on each side of an opening, up to the next corner or opening. */
export function openingDistances(model, id) {
  const lim = openingLimits(model, id);
  const { wall: w, opening: o } = findOpening(model, id);
  const mid = (o.span[0] + o.span[1]) / 2;
  let [a, b] = w.span;
  for (const q of model.walls) if (crossing(w, q) && [0, 1].some((f) => Math.abs(q.span[f] - w.at) <= w.t / 2 + JOIN) && q.at > w.span[0] - JOIN && q.at < w.span[1] + JOIN) {
    if (q.at < mid) a = Math.max(a, Math.min(o.span[0], q.at + q.t / 2));
    else b = Math.min(b, Math.max(o.span[1], q.at - q.t / 2));
  }
  for (const p of w.openings) if (p !== o) {
    if (p.span[1] <= mid) a = Math.max(a, p.span[1]);
    else b = Math.min(b, p.span[0]);
  }
  return { lo: a, hi: b, limits: lim };
}

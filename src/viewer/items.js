import { itemRules, catalogEntry, catalogItem } from './catalog.js';
import { HUNG, N, U, extents, itemTitle, overlap, roomAt } from './edits.js';
import { creekDistance } from './creek.js';
import { formatFt } from './length.js';

/**
 * Items a design adds, moves or takes away. Everything here works on the merged model as plain data.
 * Rule of thumb: an item that cannot go where it is asked to is reported, never quietly dropped.
 */
const PLAIN = new Set(['siding', 'garageDrywall', 'studs']);
const FLAT = new Set(['rug', 'cushion']);
const SEATS = new Set(['caneChair', 'stool', 'ottoman', 'officeChair', 'tubChair', 'carvedChair', 'patioChair', 'bench']);
const PASSAGE = new Set(['door', 'opening', 'slider']);
const PROUD = 0.02; // how far a picture's origin sits off the wall face
const rad = (deg) => (deg * Math.PI) / 180;
const inside = ([a, b, c, d], x, y) => x >= a && x <= c && y >= b && y <= d;
const the = (item) => `The ${itemTitle(item).toLowerCase()}`;
const turnBetween = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** What is underfoot at a point: {kind: 'floor' | 'deck' | 'steps' | 'creek' | 'ground', ...what the item should carry}. */
export function surfaceAt(model, x, y) {
  const room = roomAt(model, x, y);
  if (room) return { kind: 'floor', put: { room: room.id } };
  const floor = model.floors.find((f) => inside(f.rect, x, y));
  if (floor) return { kind: 'floor', put: { floorZ: floor.z } };
  const deck = model.decks.find((d) => inside(d.rect, x, y));
  if (deck) return { kind: 'deck', put: { floorZ: deck.z } };
  if (model.site.deck.parts.some((p) => inside(p, x, y))) return { kind: 'deck', put: { on: 'deck' } };
  if (inside(model.site.deck.stairs.rect, x, y) || model.decks.some((d) => d.steps && inside(d.steps, x, y))) return { kind: 'steps', put: {} };
  if (creekDistance(model.site.creek.path, x, y) < model.site.creek.width / 2 + 2) return { kind: 'creek', put: {} };
  return { kind: 'ground', put: {} };
}

/** Sets the surface an item stands on from its position. */
export function settle(model, item) {
  const s = surfaceAt(model, ...item.pos);
  for (const k of ['room', 'on', 'floorZ']) delete item[k];
  Object.assign(item, s.put, { placed: true });
  return s;
}

/** Why an item cannot stand where it is, or null. */
export function groundTrouble(model, item) {
  const s = surfaceAt(model, ...item.pos);
  if (s.kind === 'steps') return 'There are steps here.';
  if (s.kind === 'creek') return 'This is in the creek.';
  if (itemRules(item).move === 'ground' && s.kind !== 'ground') return `${the(item)} needs open ground, and there is a ${s.kind} here.`;
  return null;
}

/** The solid stretches of a wall. Doors stay solid, open doorways do not. */
function solids(w) {
  let runs = [w.span];
  for (const o of w.openings ?? []) if (o.type === 'opening') runs = runs.flatMap(([a, b]) => (o.span[1] <= a || o.span[0] >= b ? [[a, b]] : [[a, o.span[0]], [o.span[1], b]].filter(([p, q]) => q - p > 0.05)));
  return runs;
}

/** Slides an item out of any walls it overlaps. Returns {pos, stuck}. */
export function fitFloor(model, item) {
  const pos = [...item.pos];
  const e = extents(item);
  let stuck = false;
  const h = model.chimney?.hearth?.rect;
  const blocks = h ? [...model.walls, { axis: 'y', at: (h[0] + h[2]) / 2, t: h[2] - h[0], span: [h[1], h[3]] }] : model.walls;
  for (let round = 0; round < 6; round++) {
    let moved = false;
    for (const w of blocks) {
      const [n, u] = [N(w), U(w)];
      for (const run of solids(w)) {
        const deep = [pos[n] + e[n] - (w.at - w.t / 2), w.at + w.t / 2 - (pos[n] - e[n])];
        const long = [pos[u] + e[u] - run[0], run[1] - (pos[u] - e[u])];
        if (Math.min(...deep, ...long) < 0.01) continue;
        const across = pos[n] < w.at ? -deep[0] : deep[1];
        const along = long[0] < long[1] ? -long[0] : long[1];
        if (Math.abs(along) < Math.abs(across)) pos[u] += along;
        else pos[n] += across;
        moved = true;
      }
    }
    stuck = moved;
    if (!moved) break;
  }
  return { pos, stuck };
}

/** Wall faces something can hang on: {axis, at, span, facing}. Finished sides only, plus the chimney breast. */
function faces(model) {
  const out = [];
  for (const w of model.walls) {
    const [lo, hi] = w.axis === 'x' ? [w.faces.s, w.faces.n] : [w.faces.w, w.faces.e];
    if (!PLAIN.has(lo)) out.push({ axis: w.axis, side: -1, at: w.at - w.t / 2, span: w.span, facing: w.axis === 'x' ? 180 : 270, wall: w });
    if (!PLAIN.has(hi)) out.push({ axis: w.axis, side: 1, at: w.at + w.t / 2, span: w.span, facing: w.axis === 'x' ? 0 : 90, wall: w });
  }
  const b = model.chimney?.breast;
  if (b) out.push({ axis: 'y', side: 1, at: b[2], span: [b[1], b[3]], facing: 90 });
  return out;
}

/**
 * The nearest place on a wall for something that hangs: {pos, facing, dist, face}, or null when none is within `reach`.
 * `facing` limits the search to walls on that side, so a picture keeps to its own wall when an edit is applied.
 */
export function snapWall(model, item, reach = 4, facing = null) {
  let best = null;
  const half = item.size[0] / 2;
  for (const f of faces(model)) {
    if (facing != null && turnBetween(facing, f.facing) > 46) continue;
    const [n, u] = f.axis === 'x' ? [1, 0] : [0, 1];
    let [lo, hi] = f.span;
    // Walls that meet this face limit how far along it a picture can go.
    for (const q of model.walls) {
      if (q.axis === f.axis || q.span[0] > f.at + f.side * 0.15 + 0.05 || q.span[1] < f.at + f.side * 0.15 - 0.05) continue;
      if (q.at <= item.pos[u]) lo = Math.max(lo, q.at + q.t / 2);
      else hi = Math.min(hi, q.at - q.t / 2);
    }
    if (hi - lo < half * 2) continue;
    const along = Math.min(Math.max(item.pos[u], lo + half), hi - half);
    const pos = [];
    pos[n] = f.at + f.side * PROUD;
    pos[u] = along;
    if (!roomAt(model, pos[0] + (n ? 0 : f.side * 0.3), pos[1] + (n ? f.side * 0.3 : 0))) continue;
    const dist = Math.hypot(pos[0] - item.pos[0], pos[1] - item.pos[1]);
    // A face looking away from the asked-for spot lies behind its own wall, so the near side wins ties.
    const behind = f.side * (item.pos[n] - f.at) < -0.25 ? 0.6 : 0;
    if (dist <= reach && (!best || dist + behind < best.score)) best = { pos, facing: f.facing, dist, score: dist + behind, wall: f.wall ?? null };
  }
  return best;
}

/** Puts a hung item on the wall it is nearest to. False when there is none. */
function hang(model, item, facing) {
  const s = snapWall(model, item, 4, facing);
  if (!s) return false;
  Object.assign(item, { pos: s.pos, facing: s.facing, placed: true });
  for (const k of ['on', 'floorZ']) delete item[k];
  const n = s.facing % 180 === 0 ? 1 : 0;
  const out = s.facing === 0 || s.facing === 90 ? 0.3 : -0.3;
  const probe = [...s.pos];
  probe[n] += out;
  item.room = roomAt(model, ...probe)?.id;
  return true;
}

/** Things standing on top of an item: they go where it goes. */
export function riders(model, item, edits = {}) {
  if (HUNG.has(item.type) || FLAT.has(item.type) || itemRules(item).move === 'ground') return [];
  const a = rad(item.facing ?? 180);
  const size = item.size ?? extents({ ...item, facing: 0 }).map((v) => v * 2);
  return model.items.filter((i) => {
    if (i === item || edits[i.id] || HUNG.has(i.type) || i.ceiling || !((i.z ?? 0) > 0.5 || i.type === 'cushion') || itemRules(i).built) return false;
    const [dx, dy] = [i.pos[0] - item.pos[0], i.pos[1] - item.pos[1]];
    return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= size[0] / 2 + 0.1 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= size[1] / 2 + 0.1;
  });
}

/** Applies `edits.items` in place. `names` holds the items as they were before walls and openings were edited. */
export function applyItems(model, edits, missing, names, taken) {
  const report = [];
  const changed = [];
  const tell = (id, level, text) => report.push({ kind: 'item', id, level, text });
  for (const [id, e] of Object.entries(edits)) {
    const added = !!e.type;
    let item = added ? null : model.items.find((i) => i.id === id);
    if (!added && !item && taken.has(id)) {
      item = structuredClone(names.get(id));
      model.items.push(item);
      taken.delete(id);
    }
    if (added) {
      const entry = catalogEntry(e.type);
      if (!entry) { tell(id, 'held', `This version of the app has no “${e.type}” in its catalog.`); continue; }
      if (e.room && !model.rooms.some((r) => r.id === e.room)) { tell(id, 'held', missing('rooms', e.room)); continue; }
      item = catalogItem(id, e);
    } else if (!item) { tell(id, 'held', missing('items', id)); continue; }
    const rules = itemRules(item);
    if (e.removed) {
      if (!rules.remove) { tell(id, 'held', `${the(item)} is part of the building, so it stays.`); continue; }
      const gone = new Set([item, ...riders(model, item, edits)]);
      model.items = model.items.filter((i) => !gone.has(i));
      continue;
    }
    if (!rules.move) { tell(id, 'held', rules.remove ? `${the(item)} can be taken away, but not moved.` : `${the(item)} is built in, so it stays where it is.`); continue; }
    const before = structuredClone(item);
    if (e.pos) item.pos = [...e.pos];
    if (rules.move === 'wall') {
      if (e.z != null) item.z = e.z;
      if (e.pos || e.facing != null) {
        if (!hang(model, item, e.facing ?? (e.pos && added ? null : item.facing))) {
          if (!added) Object.assign(item, before);
          tell(id, 'held', 'There is no wall here to hang it on.');
          continue;
        }
      }
      if (added) model.items.push(item);
      changed.push(item);
      const d = Math.hypot(item.pos[0] - (e.pos ?? item.pos)[0], item.pos[1] - (e.pos ?? item.pos)[1]);
      if (d > 0.3) tell(id, 'partial', `Moved ${formatFt(d)} to stay on the wall.`);
      continue;
    }
    const top = added ? [] : riders(model, item, edits);
    if (e.facing != null) item.facing = e.facing;
    const fit = fitFloor(model, item);
    const pushed = Math.hypot(fit.pos[0] - item.pos[0], fit.pos[1] - item.pos[1]);
    item.pos = fit.pos;
    const trouble = groundTrouble(model, item);
    if (trouble) {
      if (!added) Object.assign(item, before);
      tell(id, 'held', trouble);
      continue;
    }
    settle(model, item);
    const turn = rad((item.facing ?? 180) - (before.facing ?? 180));
    for (const i of top) {
      const [dx, dy] = [i.pos[0] - before.pos[0], i.pos[1] - before.pos[1]];
      i.pos = [item.pos[0] + dx * Math.cos(turn) + dy * Math.sin(turn), item.pos[1] - dx * Math.sin(turn) + dy * Math.cos(turn)];
      i.facing = ((i.facing ?? 180) + (turn * 180) / Math.PI + 360) % 360;
      settle(model, i);
    }
    if (added) model.items.push(item);
    changed.push(item);
    if (fit.stuck) tell(id, 'partial', 'It does not fit between the walls here.');
    else if (pushed > 0.1) tell(id, 'partial', `Moved ${formatFt(pushed)} to clear a wall.`);
  }
  return { report, changed };
}

/** Things worth knowing about items a design has placed: blocked doors, furniture standing in furniture. */
export function itemNotes(model, changed) {
  const out = new Set();
  const mine = new Set(changed);
  const boxOf = (i) => { const e = extents(i); return [[i.pos[0] - e[0], i.pos[0] + e[0]], [i.pos[1] - e[1], i.pos[1] + e[1]]]; };
  const bulky = (i) => !HUNG.has(i.type) && !FLAT.has(i.type) && !i.ceiling && !SEATS.has(i.type) && !itemRules(i).built && !((i.z ?? 0) > 0.5);
  for (const item of changed) {
    const box = boxOf(item);
    for (const w of model.walls) {
      const [n, u] = [N(w), U(w)];
      for (const o of w.openings ?? []) {
        const across = overlap(box[u], o.span);
        if (HUNG.has(item.type)) {
          const z = item.z ?? 0;
          if (Math.abs(item.pos[n] - w.at) < w.t / 2 + 0.1 && across > 0.15 && overlap([z, z + (item.size?.[1] ?? 1)], [o.sill, o.head]) > 0.15) out.add(`${the(item)} covers part of a ${o.type === 'window' ? 'window' : 'door'}.`);
        } else if (!FLAT.has(item.type) && PASSAGE.has(o.type) && across > 0.5 && overlap(box[n], [w.at - 1.6, w.at + 1.6]) > 0.2) out.add(`${the(item)} stands in the way of a door.`);
      }
    }
    if (!bulky(item)) continue;
    for (const other of model.items) {
      if (other === item || !bulky(other) || (mine.has(other) && other.id < item.id)) continue;
      const b = boxOf(other);
      const [ox, oy] = [overlap(box[0], b[0]), overlap(box[1], b[1])];
      if (ox > 0.35 && oy > 0.35) out.add(`${the(item)} and ${itemTitle(other) === itemTitle(item) ? 'another' : 'the'} ${itemTitle(other).toLowerCase()} are in the same place.`);
    }
  }
  return [...out];
}

const boxes = (a, b) => {
  const [e, f] = [extents(a), extents(b)];
  return Math.abs(a.pos[0] - b.pos[0]) < e[0] + f[0] - 0.05 && Math.abs(a.pos[1] - b.pos[1]) < e[1] + f[1] - 0.05;
};

/**
 * Looks for a free place for a new item, as near to `item.pos` as can be: clear of walls, doors and furniture, and
 * indoors, on the deck or on the ground as suits it. Returns a placed copy, or null when nowhere will do.
 */
export function findSpot(model, item, layer) {
  const { move } = itemRules(item);
  const flat = FLAT.has(item.type);
  const others = model.items.filter((i) => !i.ceiling && !FLAT.has(i.type) && (move === 'wall') === HUNG.has(i.type) && (i.z ?? 0) < 6);
  let spare = null;
  const home = roomAt(model, ...item.pos)?.id;
  for (let r = 0; r <= 60; r += r < 12 ? 1 : 3) {
    const n = r ? Math.min(24, Math.round(r * 4)) : 1;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const at = { ...item, pos: [item.pos[0] + Math.sin(a) * r, item.pos[1] + Math.cos(a) * r] };
      if (move === 'wall') {
        const s = snapWall(model, at, 1.2);
        if (!s) continue;
        Object.assign(at, { pos: s.pos, facing: s.facing });
        const [n1, u] = s.facing % 180 === 0 ? [1, 0] : [0, 1];
        const z = [at.z, at.z + at.size[1]];
        spare ??= at;
        if (s.wall?.openings?.some((o) => overlap(o.span, [at.pos[u] - at.size[0] / 2, at.pos[u] + at.size[0] / 2]) > -0.1 && overlap([o.sill, o.head], z) > -0.1)) continue;
        if (others.some((i) => Math.abs(i.pos[n1] - at.pos[n1]) < 0.3 && Math.abs(i.pos[u] - at.pos[u]) < (at.size[0] + (i.size?.[0] ?? 1)) / 2 + 0.1 && overlap(z, [i.z ?? 0, (i.z ?? 0) + (i.size?.[1] ?? 1)]) > -0.1)) continue;
        return at;
      }
      const fit = fitFloor(model, at);
      at.pos = fit.pos;
      if (fit.stuck || groundTrouble(model, at)) continue;
      const s = settle(model, at);
      if (layer === 'vehicles' ? s.kind === 'floor' : layer !== 'site' && s.kind !== 'floor') continue;
      const indoors = layer !== 'site' && layer !== 'vehicles';
      // A crowded room still gets its new chair: the user can see it there and shift things about.
      if (indoors && r > 16 && spare) return spare;
      if (indoors && (!at.room || (at.room === 'garage' && home !== 'garage'))) continue;
      spare ??= at;
      if (!flat && (others.some((i) => boxes(at, i)) || itemNotes(model, [at]).length)) continue;
      return at;
    }
  }
  return spare;
}

/** True when something a design placed covers the spot a visitor would arrive at. */
export const covers = (items, [x, y]) => items.some((i) => {
  if (HUNG.has(i.type) || FLAT.has(i.type)) return false;
  const e = extents(i);
  return Math.abs(i.pos[0] - x) < e[0] + 0.7 && Math.abs(i.pos[1] - y) < e[1] + 0.7;
});

/** Clear distance from each edge of an item to the nearest wall: [{side: 'west'…, axis, dir, from, to, dist, at}]. */
export function itemDistances(model, item) {
  if (!roomAt(model, ...item.pos)) return [];
  const e = extents(item);
  const out = [];
  for (const [side, n, dir] of [['west', 0, -1], ['east', 0, 1], ['south', 1, -1], ['north', 1, 1]]) {
    const u = 1 - n;
    if (HUNG.has(item.type) && n === (item.facing % 180 === 0 ? 1 : 0)) continue;
    const from = item.pos[n] + dir * e[n];
    let best = null;
    for (const w of model.walls) {
      if (N(w) !== n || item.pos[u] < w.span[0] || item.pos[u] > w.span[1]) continue;
      const to = w.at - (dir * w.t) / 2;
      const dist = dir * (to - from);
      if (dist > -0.05 && (!best || dist < best.dist)) best = { side, axis: n, dir, from, to, dist: Math.max(0, dist), at: item.pos[u] };
    }
    if (best) out.push(best);
  }
  return out;
}

const label = (item) => { const t = itemTitle(item); return t[0].toUpperCase() + t.slice(1); };

/** Items that can be picked, with names that tell equal ones apart: [{kind, id, name, place, rules}]. */
export function listItems(model) {
  const list = model.items.map((i) => ({ item: i, rules: itemRules(i) })).filter(({ rules }) => rules.remove).map(({ item, rules }) => {
    const room = model.rooms.find((r) => r.id === item.room);
    const s = room ? null : surfaceAt(model, ...item.pos);
    return { kind: 'item', id: item.id, name: label(item), place: room?.name ?? (s.kind === 'deck' ? 'Deck' : s.kind === 'floor' ? 'Closets' : 'Outside'), rules, added: !!item.added };
  });
  const seen = new Map();
  for (const p of list) { const k = `${p.place}|${p.name}`; seen.set(k, [...(seen.get(k) ?? []), p]); }
  for (const same of seen.values()) if (same.length > 1) same.forEach((p, n) => { p.name = `${p.name} ${n + 1}`; });
  return list;
}

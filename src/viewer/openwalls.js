/**
 * Taking walls and openings out, and putting new openings in. Pure data, like edits.js, which calls this: removals run
 * before walls are moved and additions after, so that an addition is fitted to the walls as they end up.
 */
import {
  BETWEEN, CORNER, HUNG, N, PLAIN, U, atEnd, baseId, compass, extents, findOpening, finishAt, fitHeight, fitSpan, fixedReason,
  isExterior, itemTitle, meeting, obstacles, openingLimits, overlap, setOpening, wallPieces
} from './edits.js';
import { riders, surfaceAt } from './items.js';
import { endSide } from './wallends.js';
import { openingRecord, styleOf } from './openings.js';
import { formatFt } from './length.js';

const rad = (deg) => (deg * Math.PI) / 180;
/** Things fixed with their back to a wall, which cannot stand without it. */
const FIXED = new Set(['toilet', 'vanity', 'consoleSink', 'shower', 'tub', 'tileShower', 'upperRun', 'hood', 'closetRod']);
const BATHS = new Set(['shower', 'tub', 'tileShower']);
const DRESSING = new Set(['curtains', 'valance']);

/** Direction of an item's own left-to-right along the plan axis its width follows. */
const across = (item, axis) => Math.round(axis === 0 ? Math.cos(rad(item.facing ?? 180)) : -Math.sin(rad(item.facing ?? 180)));

/** Fills an opening in with wall, and takes away what only made sense with it. */
export function closeOpening(model, id) {
  const { wall: w, opening: o } = findOpening(model, id);
  const [n, u] = [N(w), U(w)];
  const mid = (o.span[0] + o.span[1]) / 2;
  w.openings = w.openings.filter((p) => p !== o);
  model.items = model.items.filter((i) => {
    const off = Math.abs(i.pos[n] - w.at);
    const along = Math.abs(i.pos[u] - mid);
    if (i.window && off < 3 && along < i.size[0]) delete i.window;
    if (DRESSING.has(i.type)) return !(off < 1.4 && along < 1.5);
    if (i.type === 'landing' || i.type === 'brickStep') return !(o.type !== 'window' && off < 4 && along < 2);
    if (i.type === 'doorLeaf') return !(o.type !== 'window' && off < 3 && along < 2.5);
    if (i.type === 'opener') return !(o.type === 'garageDoor' && off < 14 && along < 3);
    return true;
  });
}

/** What hangs on `w` or is fixed to it along `span`, and cannot stay without that part of the wall. */
export function fittings(model, w, span) {
  const down = [];
  const [n, u] = [N(w), U(w)];
  for (const i of model.items) {
    const ext = extents(i);
    const reach = [i.pos[u] - ext[u], i.pos[u] + ext[u]];
    const side = Math.sign(i.pos[n] - w.at) || 1;
    const face = w.at + (side * w.t) / 2;
    const shared = overlap(reach, span);
    if (HUNG.has(i.type)) {
      const flat = Math.round((i.facing ?? 180) / 90) % 2 === (n === 1 ? 0 : 1);
      // More than a sliver over the edge of what is left.
      const loose = span === w.span ? i.pos[u] > span[0] && i.pos[u] < span[1] : shared > 0.1;
      if (flat && Math.abs(i.pos[n] - w.at) < w.t / 2 + 0.35 && loose) down.push(i);
      continue;
    }
    const front = n === 0 ? Math.sin(rad(i.facing ?? 180)) : Math.cos(rad(i.facing ?? 180));
    // Built into three walls: it goes with any of them, but not with the wall it opens through.
    if (i.type === 'coffeeNook') { if (Math.abs(i.pos[n] - w.at) < ext[n] + w.t / 2 + 0.5 && shared > 0.5 && front * side > -0.3) down.push(i); continue; }
    if (i.type === 'fridge' && front * side > 0.7 && shared > ext[u] && Math.abs(side * (i.pos[n] - face) - ext[n]) < 0.5) i.backed = true;
    if (!FIXED.has(i.type) || shared < 0.3) continue;
    const gap = side * (i.pos[n] - face) - ext[n];
    if (gap > 0.5 || gap < -0.6) continue;
    if (front * side > 0.7) { if (shared > ext[u] * 0.6) down.push(i); }
    else if (Math.abs(front) < 0.3 && BATHS.has(i.type)) i.openEnds = [...new Set([...(i.openEnds ?? []), -side * across(i, n)])];
    else if (Math.abs(front) < 0.3 && i.type === 'closetRod') down.push(i);
  }
  return down;
}

/** Removes items together with what stands on them, and returns all of them. */
export function takeDown(model, items) {
  const down = new Set(items);
  for (const i of items) if (!HUNG.has(i.type)) for (const r of riders(model, i)) down.add(r);
  model.items = model.items.filter((i) => !down.has(i));
  return [...down];
}

/** Gives an end of a wall that no longer meets anything a painted face and skirting. */
export function bareEnd(model, w, f) {
  const at = w.span[f] + (f ? -0.1 : 0.1);
  const first = endSide(model, w, f);
  const finish = [first, -first].map((s) => finishAt(w, s, at)).find((c) => !PLAIN.has(c));
  Object.assign(w, { cutEnds: [0, 1].map((e) => e === f || !!w.cutEnds?.[e]), runEnd: true, ...(finish && { endFinish: finish }) });
}

/** Takes a wall out. Returns `{lost: [opening ids], down: [items]}`, or null for a wall that has to stay. */
export function removeWall(model, id) {
  const group = wallPieces(model, id);
  if (!group.length || fixedReason(group[0])) return null;
  const lost = group.flatMap((w) => w.openings ?? []).map((o) => o.id);
  for (const o of lost) closeOpening(model, o);
  const joints = group.flatMap((w) => meeting(model, w).map(([q, f]) => ({ q, f, at: w.at })));
  const down = takeDown(model, group.flatMap((w) => fittings(model, w, w.span)));
  model.walls = model.walls.filter((w) => !group.includes(w));

  const rests = ({ q, f }) => atEnd(model, q, f).length > 0;
  const free = joints.filter((j, i) => joints.findIndex((k) => k.q === j.q && k.f === j.f) === i && !rests(j));
  for (const j of free) {
    // Two walls in one line that met here from both sides become one run.
    const mate = free.find((k) => k.q !== j.q && k.f !== j.f && Math.abs(k.q.at - j.q.at) < 0.3);
    if (mate && j.q.t === mate.q.t && j.q.at === mate.q.at) { j.q.span = j.f ? [j.q.span[0], j.at] : [j.at, j.q.span[1]]; continue; }
    bareEnd(model, j.q, j.f);
  }
  return { lost, down };
}

/** Where a new opening could go in a wall: free stretches, each `{wall, lo, hi, whyLo, whyHi}`. */
export function freeStretches(model, id) {
  const out = [];
  for (const w of model.walls.filter((q) => baseId(q.id) === baseId(id))) {
    const blocks = [...obstacles(model, w).map((b) => ({ span: [b.span[0] - b.gap, b.span[1] + b.gap], why: b.why })), ...(w.openings ?? []).map((o) => ({ span: [o.span[0] - BETWEEN, o.span[1] + BETWEEN], why: 'the next opening' }))];
    let runs = [{ wall: w, lo: w.span[0] + CORNER, hi: w.span[1] - CORNER }];
    for (const { span: [a, b] } of blocks) runs = runs.flatMap((r) => (b <= r.lo || a >= r.hi ? [r] : [{ ...r, hi: a }, { ...r, lo: b }].filter((s) => s.hi - s.lo > 0.5)));
    out.push(...runs);
  }
  return out;
}

/** Adds the opening an edit describes, fitted to the wall. Returns a report entry, or null when it went in as asked. */
export function addOpening(model, id, edit, taken) {
  const held = (text) => ({ kind: 'opening', id, level: 'held', text });
  const s = styleOf(edit.type);
  if (!s) return held(`This version of the app has no “${edit.type}” among its windows and doors.`);
  const all = model.walls.filter((q) => baseId(q.id) === baseId(edit.wall));
  if (all[0].id.startsWith('x_flue_')) return held('This wall boxes in the chimney, so it has no openings.');
  if (s.where === 'inside' && isExterior(all[0])) return held(`A ${s.name.toLowerCase()}${/door|opening/i.test(s.name) ? '' : ' door'} is for inside walls. Pick another style for this one.`);
  const want = edit.width ?? s.width;
  const [least] = s.wide;
  let best = null;
  for (const g of freeStretches(model, edit.wall)) {
    if (g.hi - g.lo < least - 0.001) continue;
    const width = Math.min(want, g.hi - g.lo);
    const c = Math.min(Math.max(edit.at, g.lo + width / 2), g.hi - width / 2);
    const cost = Math.abs(c - edit.at) + (want - width) * 2;
    if (!best || cost < best.cost) best = { ...g, cost, c };
  }
  if (!best) return held(`There is no free stretch of this wall wide enough. It needs ${formatFt(least)}.`);
  const w = best.wall;
  const outer = isExterior(w) ? compass(w)[0] : null;
  const o = openingRecord(id, edit, w.axis, [best.c, best.c], outer);
  w.openings = [...(w.openings ?? []), o].sort((a, b) => a.span[0] - b.span[0]);
  const asked = { span: [edit.at - want / 2, edit.at + want / 2], sill: o.sill, head: o.head };
  const lim = openingLimits(model, id);
  const span = fitSpan(lim, asked.span);
  const [sill, head] = fitHeight({ ...lim, minHeight: 1 }, o.type, o.sill, o.head);
  for (const i of setOpening(model, id, span, sill, head)) taken.add(i);
  const [n, u] = [N(w), U(w)];
  const mid = (span[0] + span[1]) / 2;
  // A tiled shower is cut out around the window behind it.
  if (o.type === 'window') for (const i of model.items) if (i.type === 'tileShower' && Math.abs(i.pos[n] - w.at) < 2.2 && Math.abs(i.pos[u] - mid) + (span[1] - span[0]) / 2 < i.size[0] / 2) i.window = [(mid - i.pos[u]) * across(i, u), span[1] - span[0], sill, head];
  const notes = [];
  if (o.barn || o.pocket) {
    const width = span[1] - span[0];
    const side = (k) => {
      const run = [k === 'lo' ? span[0] - width : span[1], k === 'lo' ? span[0] : span[1] + width];
      if (run[0] < w.span[0] || run[1] > w.span[1]) return false;
      if (w.openings.some((p) => p !== o && overlap(p.span, run) > 0.05)) return false;
      const at = o.barn ? w.at + (o.barn.side === 'n' || o.barn.side === 'e' ? 1 : -1) * (w.t / 2 + 0.1) : w.at;
      return !model.walls.some((q) => q.axis !== w.axis && q.at > run[0] && q.at < run[1] && at > q.span[0] - 0.05 && at < q.span[1] + 0.05);
    };
    const now = o.hinge;
    const other = now === 'lo' ? 'hi' : 'lo';
    if (!side(now)) {
      if (side(other)) { o.hinge = other; if (o.barn) o.barn.park = other; else o.pocket.into = other; if (edit.hinge) notes.push('it slides the other way, where there is wall for it'); }
      else notes.push(`there is less solid wall beside it than ${o.barn ? 'the door needs when open' : 'the pocket needs'}`);
    }
  }
  addStep(model, w, o, mid);
  const off = [];
  if (Math.abs(span[1] - span[0] - want) > 0.03) off.push(`${formatFt(span[1] - span[0])} wide instead of ${formatFt(want)}`);
  if (Math.abs(mid - edit.at) > 0.03) off.push(`${formatFt(Math.abs(mid - edit.at))} from the place asked for`);
  if (Math.abs(sill - asked.sill) > 0.03 || Math.abs(head - asked.head) > 0.03) off.push(`from ${formatFt(sill)} to ${formatFt(head)} above the floor`);
  off.push(...notes);
  return off.length ? { kind: 'opening', id, level: 'partial', text: `Fitted to the space there is: ${off.join(', ')}.` } : null;
}

/** A step outside a new outside door, unless there is a deck or a floor to walk onto. */
function addStep(model, w, o, mid) {
  if (o.type === 'window' || !isExterior(w) || (w.floorZ ?? model.floorZ) < 0.5) return;
  const out = compass(w);
  const side = out === 'north' || out === 'east' ? 1 : -1;
  const pos = [];
  pos[N(w)] = w.at + side * (w.t / 2 + 1);
  pos[U(w)] = mid;
  const s = surfaceAt(model, ...pos);
  const garage = s.put.room === 'garage';
  if (s.kind !== 'ground' && !garage) return;
  const wide = Math.max(3.2, o.span[1] - o.span[0] + 0.8);
  const facing = { north: 0, east: 90, south: 180, west: 270 }[out];
  model.items.push({ id: `${o.id}_step`, name: 'Step', pos, facing, ...(garage ? { type: 'landing', size: [wide, 2.2, 0.85], room: 'garage' } : { type: 'brickStep', size: [wide, 1.7, 0.95], room: null, layer: 'site' }) });
}

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** "the toilet, two pictures and …" for a note about what went with a wall. */
export function countNames(items) {
  const counts = new Map();
  for (const i of items) { const t = itemTitle(i).toLowerCase(); counts.set(t, (counts.get(t) ?? 0) + 1); }
  return list([...counts].map(([t, n]) => (n > 1 ? `${n} × ${t}` : `the ${t}`)));
}

/** Wall cupboards and showers that now cover a window a design added. */
export function coveredWindows(model) {
  const out = new Set();
  for (const w of model.walls) for (const o of w.openings ?? []) if (o.added && o.type === 'window') for (const i of model.items) {
    if (!['upperRun', 'hood', 'shower', 'tub', 'fridge', 'bookcase', 'hutch', 'wardrobe'].includes(i.type)) continue;
    const e = extents(i);
    const [n, u] = [N(w), U(w)];
    if (overlap([i.pos[u] - e[u], i.pos[u] + e[u]], o.span) > 0.2 && Math.abs(i.pos[n] - w.at) < e[n] + w.t / 2 + 0.4) out.add(`The ${itemTitle(i).toLowerCase()} covers part of the new window.`);
  }
  return [...out];
}

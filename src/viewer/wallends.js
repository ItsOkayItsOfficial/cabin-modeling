/**
 * Making inside walls longer and shorter. Pure data, like edits.js, which calls this. An end may come away from the wall
 * it meets; a wall that met the part taken off keeps standing with a finished end.
 */
import {
  CORNER, HUNG, JOIN, N, U, atEnd, baseId, crossing, extents, fixedReason, meeting, overlap, roomAt, wallPieces
} from './edits.js';
import { bareEnd, fittings, takeDown } from './openwalls.js';

const LEAST = 1; // shortest wall
const SLIT = 0.5; // a gap narrower than this closes up
const IN_FRONT = { window: 0.5, opening: 0.5 };
const DOORWAY = 2.5; // clear floor kept in front of a door in the wall ahead

/** The wall that holds the west or south (0) or east or north (1) end, where several are built as one. */
export const endPiece = (model, id, e) => wallPieces(model, id).reduce((a, b) => (a && (e ? a.span[1] >= b.span[1] : a.span[0] <= b.span[0]) ? a : b), null);

export const endName = (w, e) => (w.axis === 'x' ? ['west', 'east'] : ['south', 'north'])[e];

/** New openings of a design, which are put in after the walls: `{wallId: [span, …]}`. */
export function plannedOpenings(edits, widthOf) {
  const out = {};
  for (const e of Object.values(edits.openings ?? {})) if (e.type) {
    const half = (e.width ?? widthOf(e.type) ?? 2) / 2;
    (out[e.wall] ??= []).push([e.at - half, e.at + half]);
  }
  return out;
}

/**
 * Where an end can go. Distances run outwards from the wall, so `inner` is the shortest and `outer` the longest it can
 * be. The end cannot stop inside a `gaps` range: it settles at one side of it, either joined or clearly apart.
 */
export function endLimits(model, id, e, planned = {}) {
  const w = endPiece(model, id, e);
  if (!w) return null;
  const s = e ? 1 : -1;
  const pos = s * w.span[e];
  const lim = { wall: w.id, e, s, pos: w.span[e], inner: -Infinity, outer: Infinity, whyInner: '', whyOuter: '', gaps: [] };
  const fixed = fixedReason(w);
  if (fixed) return { ...lim, fixed, inner: pos, outer: pos, whyInner: fixed, whyOuter: fixed };
  const hold = (v, why) => { if (v > lim.inner) [lim.inner, lim.whyInner] = [v, why]; };
  const stop = (v, why) => { if (v < lim.outer) [lim.outer, lim.whyOuter] = [Math.max(v, pos), why]; };
  const far = ([a, b]) => Math.max(s * a, s * b);
  const near = ([a, b]) => Math.min(s * a, s * b);

  hold(s * w.span[1 - e] + LEAST, 'its other end, as a wall keeps at least a foot');
  for (const o of w.openings ?? []) hold(far(o.span) + CORNER, `the ${o.type === 'window' ? 'window' : 'door or opening'} in it. Move or remove that first`);
  for (const span of planned[baseId(w.id)] ?? []) hold(far(span) + CORNER, 'the opening added to it. Move or remove that first');
  for (const q of wallPieces(model, id)) if (q !== w && Math.abs(q.at - w.at) > 0.01 && overlap(q.span, w.span) > 0.1) hold(far(q.span), 'the wall built against it');

  const ends = new Set(meeting(model, w).map(([q]) => q));
  const rests = atEnd(model, w, e);
  for (const q of new Set([...ends, ...rests])) {
    const face = s * q.at + q.t / 2;
    if (rests.includes(q) || face <= pos + 0.01) lim.gaps.push([s * q.at - q.t / 2 - SLIT, Math.min(pos, face)]);
  }
  if (rests.some((q) => !ends.has(q))) stop(pos, 'the wall it already reaches');
  for (const q of model.walls) {
    if (q === w || rests.includes(q)) continue;
    if (!crossing(w, q)) {
      const start = near(q.span);
      if (Math.abs(q.at - w.at) < (q.t + w.t) / 2 - 0.05 && start > pos - JOIN && far(q.span) > pos) { stop(start, 'the next wall in line'); lim.gaps.push([start - SLIT, Math.max(start, pos)]); }
      continue;
    }
    if (s * q.at < pos || w.at < q.span[0] - JOIN || w.at > q.span[1] + JOIN) continue;
    const face = s * q.at - q.t / 2;
    const across = [w.at - w.t / 2 - CORNER, w.at + w.t / 2 + CORNER];
    const hole = [...(q.openings ?? []), ...(planned[baseId(q.id)] ?? []).map((span) => ({ span, type: 'door' }))].find((o) => overlap(o.span, across) > 0);
    if (hole) stop(face - (IN_FRONT[hole.type] ?? DOORWAY), `the ${hole.type === 'window' ? 'window' : 'door or opening'} in the next wall, which it would block`);
    else {
      const land = face + Math.min(0.1, q.t / 4);
      stop(land, 'the next wall');
      lim.gaps.push([face - SLIT, land]);
    }
  }
  const [n, u] = [N(w), U(w)];
  const { breast, hearth } = model.chimney ?? {};
  for (const r of [breast, hearth?.rect]) if (r && overlap([r[n], r[n + 2]], [w.at - w.t / 2, w.at + w.t / 2]) > 0.02) {
    const edge = near([r[u], r[u + 2]]);
    if (edge > pos - 0.3) stop(edge, 'the fireplace');
  }
  const covers = model.floors.filter((f) => f.ceiling);
  stop(Math.max(...covers.map((f) => far([f.rect[u], f.rect[u + 2]]))), 'the edge of the house');
  lim.inner = Math.min(lim.inner, pos);
  for (const [a, b] of lim.gaps) if (lim.inner > a + 1e-6 && lim.inner < b) lim.inner = b;
  return lim;
}

/** The allowed place nearest to `v`. `dir` (+1 north or east) steps over a gap that is in the way instead of falling back. */
export function settleEnd(lim, v, dir = 0) {
  let x = Math.min(Math.max(lim.s * v, lim.inner), lim.outer);
  for (let i = 0; i < 6; i++) {
    const g = lim.gaps.find(([a, b]) => x > a + 1e-6 && x < b - 1e-6);
    if (!g) break;
    const open = g[0] >= lim.inner;
    const out = dir ? dir * lim.s > 0 : x - g[0] > g[1] - x;
    x = out || !open ? Math.min(g[1], lim.outer) : g[0];
  }
  return lim.s * x;
}

/** True where the end is buried in another wall, or butts against one in line with it. */
function covered(model, w, e) {
  const s = e ? 1 : -1;
  const pos = s * w.span[e];
  return atEnd(model, w, e).some((q) => pos < s * q.at + q.t / 2 - 0.02 && pos > s * q.at - q.t / 2 - 0.02)
    || model.walls.some((q) => q !== w && !crossing(w, q) && Math.abs(q.at - w.at) < 0.15 && Math.abs(q.span[1 - e] - w.span[e]) < 0.05);
}

/** Puts an end where `settleEnd` allows it. Returns the items that were taken down with, or by, the wall. */
export function setEnd(model, w, e, to) {
  const s = e ? 1 : -1;
  const from = w.span[e];
  const part = [Math.min(from, to), Math.max(from, to)];
  const shorter = s * (to - from) < 0;
  const joined = meeting(model, w);
  let down;
  if (shorter) down = takeDown(model, fittings(model, w, part));
  else {
    for (const side of [-1, 1]) extendFinish(w, side, from, part, e);
    w.edited = true;
  }
  w.span = e ? [w.span[0], to] : [to, w.span[1]];
  if (shorter) { for (const [q, f] of joined) if (!atEnd(model, q, f).length && !q.cutEnds?.[f]) bareEnd(model, q, f); }
  else {
    for (const [q, f] of meeting(model, w)) if (q.cutEnds?.[f]) q.cutEnds = q.cutEnds.map((c, i) => c && i !== f);
    // Pictures hanging where it now meets the next wall.
    const ahead = atEnd(model, w, e);
    const [n, u] = [N(w), U(w)];
    down = takeDown(model, model.items.filter((i) => HUNG.has(i.type) && ahead.some((q) => {
      const ext = extents(i);
      return Math.abs(i.pos[u] - q.at) < q.t / 2 + 0.35 && overlap([i.pos[n] - ext[n], i.pos[n] + ext[n]], [w.at - w.t / 2, w.at + w.t / 2]) > 0.05;
    })));
  }
  if (covered(model, w, e)) { if (w.cutEnds?.[e]) w.cutEnds = w.cutEnds.map((c, i) => c && i !== e); }
  else bareEnd(model, w, e);
  return down;
}

function extendFinish(w, side, from, part, e) {
  const [lo, hi] = w.axis === 'x' ? [w.faces.s, w.faces.n] : [w.faces.w, w.faces.e];
  // Inside walls only: `by` belongs to the south or west face, `byN` to the other.
  const key = side < 0 ? 'by' : 'byN';
  const at = from + (e ? -0.05 : 0.05);
  const f = w[key]?.find(([p, q]) => at >= p && at <= q)?.[2];
  const base = side < 0 ? lo : hi;
  if (w[key]?.length) w[key] = [[...part, f ?? base], ...w[key]];
}

/** Which side of a wall the space beyond its end belongs to: -1 or 1. */
export function endSide(model, w, e) {
  const s = e ? 1 : -1;
  const at = (a, c) => (w.axis === 'x' ? [a, c] : [c, a]);
  const beyond = roomAt(model, ...at(w.span[e] + s * 0.7, w.at));
  const [a, b] = [-1, 1].map((k) => roomAt(model, ...at(w.span[e] - s * 0.6, w.at + k * (w.t / 2 + 0.5))));
  if (beyond && a !== b) { if (beyond === a) return -1; if (beyond === b) return 1; }
  if (a && !b) return 1;
  return -1;
}

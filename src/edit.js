/** Edit mode: pick a wall, door, window or item, then drag, nudge or type. Every change goes through `viewer.setDesign`. */
import * as THREE from 'three';
import { el } from './ui.js';
import { ENGINEER_NOTE } from './remodel.js';
import { Marks, boxCorners } from './marks.js';
import { FT, toV3 } from './viewer/units.js';
import { editCount, endReach, wallReach } from './design.js';
import { atEnd, findOpening, fitHeight, fitSpan, compass, isExterior, listParts, openingDistances, openingLimits, wallDistances, wallPieces } from './viewer/edits.js';
import { formatFt, parseFt } from './viewer/length.js';
import { endName, endPiece, settleEnd } from './viewer/wallends.js';
import { catalogEntry, itemRules } from './viewer/catalog.js';
import { styleOf } from './viewer/openings.js';
import { itemDistances, listItems } from './viewer/items.js';
import { extents, itemTitle } from './viewer/edits.js';
import { itemTools } from './edit-items.js';
import { openingTools } from './edit-openings.js';
import { freeStretches } from './viewer/openwalls.js';

const INCH = 1 / 12;
const TAP = 6; // px of movement that still count as a tap
const snap = (v) => Math.round(v * 12) / 12;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const round = (v) => Math.round(v * 1e4) / 1e4;
const same = (a, b) => a?.kind === b?.kind && a?.id === b?.id;
const PLURAL = { wall: 'walls', opening: 'openings', item: 'items' };

export function mountEdit(viewer, store, announce, { stage, panel }) {
  const marks = new Marks(viewer, stage);
  const canvas = viewer.canvas;
  const ray = new THREE.Raycaster();
  let on = false;
  let selected = null; // {kind, id}
  let hover = null;
  let live = null; // values being dragged or nudged: {move, ends} for a wall, or {span, sill, head}
  let drag = null;
  let press = null;
  let nudge = 0;
  let refs = null; // panel elements
  let parts = { walls: [], openings: [], items: [] };
  let adding = false; // the furniture catalog is open
  let styling = null; // the window and door styles are open: {wall} to add to, or {id} to change
  let above = true; // looking straight down, where heights cannot be dragged
  let clicked = null; // where on a wall the last click landed: {wall, along}
  let reach = null;
  let endPick = null; // which end of a wall the length field moves: {id, e}

  const model = () => viewer.designed;
  const nameOf = (s) => parts[PLURAL[s.kind]].find((p) => p.id === s.id)?.name ?? s.id;
  const exists = (s) => !!s && parts[PLURAL[s.kind]].some((p) => p.id === s.id);

  // ---------- geometry of the selected part ----------
  const wallOf = (id, m = model()) => wallPieces(m, id)[0];
  const xy = (w, along, across) => (w.axis === 'x' ? [along, across] : [across, along]);
  const zRange = (w) => {
    const z = w.floorZ ?? model().floorZ;
    return [z, Math.max(z + 1, Math.min(w.top ?? Infinity, z + model().ceilingHeight))];
  };
  const wallBox = (w, shift = 0, pad = 0.03) => {
    const [z0, z1] = zRange(w);
    const [x, y] = xy(w, (w.span[0] + w.span[1]) / 2, w.at + shift);
    const [len, t] = [w.span[1] - w.span[0], w.t + pad * 2];
    return { x, y, z: z0, w: w.axis === 'x' ? len : t, d: w.axis === 'x' ? t : len, h: z1 - z0 };
  };
  const openingBox = (w, o, pad = 0.08) => {
    const [x, y] = xy(w, (o.span[0] + o.span[1]) / 2, w.at);
    const [len, t] = [o.span[1] - o.span[0], w.t + pad * 2];
    return { x, y, z: (w.floorZ ?? model().floorZ) + o.sill, w: w.axis === 'x' ? len : t, d: w.axis === 'x' ? t : len, h: o.head - o.sill };
  };
  const boxesOf = (s, change) => {
    if (s.kind === 'item') return [];
    if (s.kind === 'wall') {
      const tips = [0, 1].map((e) => endPiece(model(), s.id, e));
      return wallPieces(model(), s.id).map((w) => wallBox(change?.ends ? { ...w, span: w.span.map((v, e) => (tips[e] === w ? change.ends[e] : v)) } : w, change?.shift ?? 0));
    }
    const { wall, opening } = findOpening(model(), s.id);
    return [openingBox(wall, { ...opening, ...change })];
  };
  /** Height for lines and handles: on top when looking down, at chest height when standing in the house. */
  const steep = () => viewer.mode !== 'walk' && viewer.camera.getWorldDirection(new THREE.Vector3()).y < -0.88;
  const midZ = (w, o) => (steep() ? markZ(w) : (w.floorZ ?? model().floorZ) + (o.sill + o.head) / 2);
  const markZ = (w) => {
    const [z0, z1] = zRange(w);
    return viewer.camera.position.y / FT > z1 ? z1 : z0 + 3.4;
  };

  /** Where the selected part stands compared with the design before editing. */
  const movedBy = (id) => round(wallOf(id).at - (wallOf(id, viewer.plain)?.at ?? wallOf(id).at));
  const wallShift = () => (live?.move === undefined ? 0 : live.move - movedBy(selected.id));
  /** Both ends of the selected wall, as drawn now. */
  const endsNow = () => live?.ends ?? [0, 1].map((e) => endPiece(model(), selected.id, e).span[e]);
  const chosenEnd = () => (endPick?.id === selected.id ? endPick.e : 1);
  const MAGNET = 0.3;
  /** Puts one end where the rules allow. While dragging, it is drawn to the face of a wall it is passing. */
  function endTo(e, v, { dir = 0, pull = false } = {}) {
    const lim = reach.ends[e];
    const face = pull && lim.gaps.map((g) => lim.s * g[1]).find((f) => Math.abs(f - v) < MAGNET);
    const ends = [...endsNow()];
    ends[e] = settleEnd(lim, typeof face === 'number' ? face : v, dir);
    live = { ...live, ends };
    endPick = { id: selected.id, e };
  }
  const openingNow = () => ({ ...findOpening(model(), selected.id).opening, ...live });
  const alongOf = (w) => w.span[0] + (w.span[1] - w.span[0]) * 0.27;

  // ---------- drawing ----------
  function redraw() {
    if (!on || viewer.comparing) { marks.set({}); marks.setHandles([]); return; }
    const boxes = [];
    const lines = [];
    const around = (s, c) => { const corners = s.kind === 'item' && exists(s) && items.box(s.id); if (corners) boxes.push({ corners, class: c }); };
    if (hover && !same(hover, selected)) around(hover, 'mark hover');
    if (selected?.kind === 'item' && exists(selected)) {
      around(selected, 'mark on');
      const item = items.now(selected.id);
      const z = items.entryOf(selected.id).obj.position.y + (itemRules(item).move === 'wall' ? 0 : viewer.mode === 'walk' ? 0.3 : 2.5);
      if (itemRules(item).move) for (const g of itemDistances(model(), item)) if (g.dist > 0.05) {
        const p = (n) => toV3(...(g.axis ? [g.at, n] : [n, g.at]), z);
        lines.push({ a: p(g.from), b: p(g.to), text: formatFt(g.dist) });
      }
    }
    if (hover && !same(hover, selected) && exists(hover)) boxes.push(...boxesOf(hover).map((b) => ({ corners: boxCorners(b), class: 'mark hover' })));
    if (selected && selected.kind !== 'item' && exists(selected)) {
      const fixed = selected.kind === 'wall' && parts.walls.find((p) => p.id === selected.id).fixed;
      if (live) boxes.push(...boxesOf(selected).map((b) => ({ corners: boxCorners(b), class: 'mark was' })));
      const change = selected.kind === 'wall' ? { shift: wallShift(), ends: live?.ends } : live;
      boxes.push(...boxesOf(selected, change).map((b) => ({ corners: boxCorners(b), class: fixed ? 'mark fixed' : 'mark on' })));
      if (selected.kind === 'wall' && !fixed) {
        const w = wallOf(selected.id);
        const along = alongOf(w);
        const [a, b] = endsNow();
        lines.push({ a: toV3(...xy(w, a, w.at + wallShift()), markZ(w)), b: toV3(...xy(w, b, w.at + wallShift()), markZ(w)), text: `${formatFt(b - a)} long`, off: 34 });
        for (const g of wallDistances(model(), selected.id, along, wallShift())) if (g && g.dist > 0.05) {
          lines.push({ a: toV3(...xy(w, along, g.from), markZ(w)), b: toV3(...xy(w, along, g.to), markZ(w)), text: formatFt(g.dist) });
        }
      } else if (selected.kind === 'opening') {
        const { wall: w } = findOpening(model(), selected.id);
        const o = openingNow();
        const { lo, hi } = openingDistances(model(), selected.id);
        const z = steep() ? markZ(w) : (w.floorZ ?? model().floorZ) + o.head + 0.25;
        const line = (a, b, off) => { if (b - a > 0.05) lines.push({ a: toV3(...xy(w, a, w.at), z), b: toV3(...xy(w, b, w.at), z), text: formatFt(b - a), off }); };
        line(lo, o.span[0], 24);
        line(...o.span, -30);
        line(o.span[1], hi, 24);
        if (!steep()) {
          const f = w.floorZ ?? model().floorZ;
          const up = (a, b, off) => { if (b - a > 0.05) lines.push({ a: toV3(...xy(w, o.span[1] + 0.3, w.at), f + a), b: toV3(...xy(w, o.span[1] + 0.3, w.at), f + b), text: formatFt(b - a), off }); };
          up(o.sill, o.head, 26);
          up(0, o.sill, 26);
        }
      }
    }
    marks.set({ boxes, lines });
    placeHandles();
  }

  const grip = (role, title) => {
    const n = el('div', { class: `grip ${role}`, title });
    n.addEventListener('pointerdown', (e) => {
      if (drag || (e.pointerType === 'mouse' && e.button)) return;
      e.preventDefault();
      e.stopPropagation();
      canvas.focus({ preventScroll: true });
      startDrag(e, role, null);
    });
    return { el: n, role };
  };
  const grips = { move: grip('move', 'Drag to move'), start: grip('start', 'Drag to resize'), end: grip('end', 'Drag to resize'), top: grip('top', 'Drag to change the height'), sill: grip('sill', 'Drag to change the sill height'), carry: grip('carry', 'Drag to move'), turn: grip('turn', 'Drag to turn') };

  function placeHandles() {
    const list = [];
    if (selected?.kind === 'item' && exists(selected)) {
      const item = items.now(selected.id);
      const { move } = itemRules(item);
      const y = items.entryOf(selected.id).obj.position.y;
      if (move) {
        grips.carry.at = toV3(...item.pos, y + (move === 'wall' ? (item.size?.[1] ?? 1) / 2 : 0.4));
        list.push(grips.carry);
      }
      if (move && move !== 'wall') {
        const a = ((item.facing ?? 180) * Math.PI) / 180;
        const half = extents({ ...item, facing: 0 })[1];
        grips.turn.at = toV3(item.pos[0] + Math.sin(a) * (half + 0.9), item.pos[1] + Math.cos(a) * (half + 0.9), y + 0.4);
        grips.turn.from = grips.carry.at;
        list.push(grips.turn);
      }
    } else if (selected && exists(selected)) {
      if (selected.kind === 'wall') {
        const w = wallOf(selected.id);
        if (!parts.walls.find((p) => p.id === selected.id).fixed) {
          const at = w.at + wallShift();
          const ends = endsNow();
          const c = (ends[0] + ends[1]) / 2;
          grips.move.at = toV3(...xy(w, c, at), markZ(w));
          grips.move.axis = toV3(...xy(w, c, at + 1), markZ(w));
          list.push(grips.move);
          for (const [e, g] of [grips.start, grips.end].entries()) {
            g.at = toV3(...xy(w, ends[e], at), markZ(w));
            g.axis = toV3(...xy(w, ends[e] + 1, at), markZ(w));
            g.from = grips.move.at;
            list.push(g);
          }
        }
      } else {
        const { wall: w } = findOpening(model(), selected.id);
        const o = openingNow();
        const { span } = o;
        const c = (span[0] + span[1]) / 2;
        const at = (a) => toV3(...xy(w, a, w.at), midZ(w, o));
        for (const [g, a] of [[grips.move, c], [grips.start, span[0]], [grips.end, span[1]]]) {
          g.at = at(a);
          g.axis = at(a + 1);
          g.from = g === grips.move ? null : at(c);
          list.push(g);
        }
        // From straight above there is no height to pull on.
        if (!steep()) for (const [g, v] of [[grips.top, o.head], ...(o.type === 'window' ? [[grips.sill, o.sill]] : [])]) {
          const f = w.floorZ ?? model().floorZ;
          g.at = toV3(...xy(w, c, w.at), f + v);
          g.axis = toV3(...xy(w, c, w.at), f + v + 1);
          g.from = at(c);
          list.push(g);
        }
      }
    }
    marks.setHandles(list);
    marks.draw();
  }

  // ---------- picking ----------
  const aim = (x, y) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), viewer.camera);
    return ray.ray;
  };
  const items = itemTools(viewer, { marks, at: aim, commit: (...a) => commit(...a), announce });
  const openings = openingTools(viewer, { change: (...a) => changeOpenings(...a), announce });

  /** The part under a screen point. Walls are thin from above, so points around it are tried as well. */
  function pick(x, y, slack = 5) {
    const m = model();
    const boxes = m.walls.map((w) => {
      const b = wallBox(w, 0, 0);
      const box = new THREE.Box3().setFromPoints(boxCorners(b));
      return { w, box };
    });
    let blocked = Infinity;
    const once = (px, py) => {
      const r = aim(px, py);
      let best = null;
      const hit = new THREE.Vector3();
      for (const { w, box } of boxes) {
        if (!r.intersectBox(box, hit)) continue;
        const d = hit.distanceTo(r.origin);
        if (d < 0.02 || (best && d >= best.d)) continue;
        best = { w, d, p: hit.clone() };
      }
      const thing = items.hit(r, Math.min(blocked + 0.05, best ? best.d + 0.04 : Infinity));
      if (thing) return { part: { kind: 'item', id: thing.id }, point: thing.p };
      if (!best || best.d > blocked + 0.1) return null;
      const { w, p } = best;
      const along = w.axis === 'x' ? p.x / FT : -p.z / FT;
      const z = p.y / FT - (w.floorZ ?? m.floorZ);
      const onTop = Math.abs(p.y / FT - zRange(w)[1]) < 0.02;
      const o = w.openings?.find((q) => along > q.span[0] && along < q.span[1] && (onTop || (z > q.sill - 0.1 && z < q.head + 0.1)));
      const wall = parts.walls.find((q) => wallPieces(m, q.id).includes(w));
      return { part: o ? { kind: 'opening', id: o.id } : wall && { kind: 'wall', id: wall.id }, wall: wall?.id, along, point: p };
    };
    if (viewer.roofOn) {
      aim(x, y);
      const hit = ray.intersectObject(viewer.content.roofGroup, true).find((h) => h.object.visible);
      if (hit) blocked = hit.distance;
    }
    let hit = once(x, y);
    for (const k of [0.5, 1]) for (let a = 0; a < 8 && !hit?.part; a++) hit = once(x + Math.cos((a * Math.PI) / 4) * slack * k, y + Math.sin((a * Math.PI) / 4) * slack * k);
    return hit?.part ? hit : null;
  }

  // ---------- dragging ----------
  /** Position along the drag axis, in feet, of the point nearest to the pointer's line of sight. */
  function slide(e, w, across, origin, up = false) {
    const r = aim(e.clientX, e.clientY);
    const axis = up ? new THREE.Vector3(0, 1, 0) : (w.axis === 'x') === across ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0);
    const b = axis.dot(r.direction);
    const k = 1 - b * b;
    if (k < 0.004) return null; // looking straight along it
    const o = origin.clone().sub(r.origin);
    return (b * o.dot(r.direction) - o.dot(axis)) / k / FT;
  }

  function startDrag(e, role, point) {
    flush();
    if (viewer.comparing) viewer.setCompare(false);
    if (selected.kind === 'item') {
      const move = items.begin(e, selected.id, role);
      if (!move) return;
      drag = { id: e.pointerId, move, x: e.clientX, y: e.clientY };
      track();
      return;
    }
    const isWall = selected.kind === 'wall';
    const w = isWall ? wallOf(selected.id) : findOpening(model(), selected.id).wall;
    const origin = (point ?? grips[role].at).clone();
    const up = role === 'top' || role === 'sill';
    const across = isWall && role === 'move';
    const t0 = slide(e, w, across, origin, up);
    if (t0 === null) return;
    const o = isWall ? null : findOpening(model(), selected.id).opening;
    drag = { id: e.pointerId, role, w, origin, t0, isWall, across, up, o, ends: isWall && !reach.fixed ? endsNow() : null, x: e.clientX, y: e.clientY, up0: o?.type === 'window' && role === 'move' && !steep() ? slide(e, w, false, origin, true) : null, move: isWall ? movedBy(selected.id) : 0, span: o?.span, limits: o && openingLimits(model(), selected.id) };
    track();
  }

  function track() {
    document.body.classList.add('dragging');
    window.addEventListener('pointermove', onDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  function onDrag(e) {
    if (e.pointerId !== drag?.id) return;
    if (selected.kind === 'item') {
      // A tap that wobbles is not a drag.
      if (!drag.going && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.going = true;
      drag.move(e);
      redraw();
      syncFields();
      return;
    }
    const t = slide(e, drag.w, drag.across, drag.origin, drag.up);
    if (t === null) return;
    const d = t - drag.t0;
    if (drag.isWall && !drag.across) {
      if (!live && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      const end = drag.role === 'start' ? 0 : 1;
      endTo(end, drag.ends[end] + snap(d), { pull: true });
    } else if (drag.isWall) live = { move: clamp(snap(drag.move + d), reach.lo.at, reach.hi.at) };
    else {
      const { span: [a, b], limits: lim, role } = drag;
      const { sill, head, type } = drag.o;
      if (role === 'top') { const [q, h] = fitHeight(lim, type, sill, Math.max(snap(head + d), sill + lim.minHeight)); live = { sill: q, head: h }; }
      else if (role === 'sill') { const [q, h] = fitHeight(lim, type, Math.min(snap(sill + d), head - lim.minHeight), head); live = { sill: q, head: h }; }
      else if (role === 'move') {
        live = { span: fitSpan(lim, [a + snap(d), b + snap(d)]) };
        // A window follows the pointer up and down too, once it is clearly meant.
        const rise = drag.up0 === null ? null : slide(e, drag.w, false, drag.origin, true);
        if (rise !== null && Math.abs(rise - drag.up0) > 0.45) drag.rising = true;
        if (drag.rising && rise !== null) { const v = clamp(snap(rise - drag.up0), lim.sill[0] - sill, lim.head[1] - head); live = { ...live, sill: sill + v, head: head + v }; }
      }
      else if (role === 'start') live = { span: [clamp(a + snap(d), Math.max(lim.lo, b - lim.width[1]), b - lim.width[0]), b] };
      else live = { span: [a, clamp(b + snap(d), a + lim.width[0], Math.min(lim.hi, a + lim.width[1]))] };
    }
    redraw();
    syncFields();
  }

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    drag = null;
    document.body.classList.remove('dragging');
    window.removeEventListener('pointermove', onDrag);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    if (e?.type === 'pointerup') flush();
    else { live = null; items.drop(); redraw(); syncFields(); }
  }

  // Seen before the camera controls on the canvas get them.
  const pointers = new Set();
  stage.addEventListener('pointerdown', (e) => {
    if (!on || e.target !== canvas) return;
    pointers.add(e.pointerId);
    if (drag) { e.stopPropagation(); endDrag(); return; } // a second finger calls the drag off
    press = pointers.size === 1 && !(e.pointerType === 'mouse' && e.button) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    if (!press || !selected || viewer.comparing) return;
    const hit = pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 4 : 10);
    // A door is part of the wall it sits in while that wall is selected.
    const holds = hit && (same(hit.part, selected) || (selected.kind === 'wall' && hit.wall === selected.id));
    if (!holds || (selected.kind === 'wall' && parts.walls.find((p) => p.id === selected.id)?.fixed)) return;
    e.stopPropagation();
    canvas.focus({ preventScroll: true });
    press = null;
    startDrag(e, 'move', hit.point);
  }, true);
  window.addEventListener('pointerup', (e) => {
    pointers.delete(e.pointerId);
    if (!on || press?.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    press = null;
    if (moved > TAP) return;
    if (viewer.comparing) viewer.setCompare(false);
    const hit = pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 5 : 16);
    clicked = hit?.wall && Number.isFinite(hit.along) ? { wall: hit.wall, along: hit.along } : null;
    select(hit?.part ?? null);
  });
  window.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); press = null; });
  canvas.addEventListener('pointermove', (e) => {
    if (!on || drag || e.pointerType !== 'mouse') return;
    const next = e.buttons || viewer.comparing ? null : pick(e.clientX, e.clientY)?.part ?? null;
    canvas.classList.toggle('over', !!next);
    if (same(next, hover)) return;
    hover = next;
    redraw();
  });
  canvas.addEventListener('pointerleave', () => { if (hover) { hover = null; redraw(); } });

  // ---------- changing the design ----------
  function commit(kind, id, change, label) {
    const list = { ...viewer.design.edits[kind] };
    if (change && Object.keys(change).length) list[id] = change;
    else delete list[id];
    if (JSON.stringify(list[id]) === JSON.stringify(viewer.design.edits[kind][id])) { redraw(); syncFields(); return; }
    viewer.setDesign({ ...viewer.design, edits: { ...viewer.design.edits, [kind]: list } }, { label });
  }

  function commitWall(id, change) {
    const list = { ...viewer.design.edits.walls };
    const edit = { ...list[id] };
    const put = (e, key, v) => { if (Math.abs(v) < 0.004) delete e[key]; else e[key] = round(v); };
    if (change.move !== undefined) {
      const by = change.move - movedBy(id);
      put(edit, 'move', change.move);
      // An end that was placed against this wall goes along with it.
      const pieces = wallPieces(model(), id);
      for (const [other, was] of Object.entries(list)) if (other !== id) for (const [e, key] of ['start', 'end'].entries()) {
        const w = was[key] === undefined ? null : endPiece(model(), other, e);
        if (!w || !atEnd(model(), w, e).some((q) => pieces.includes(q))) continue;
        list[other] = { ...list[other] };
        put(list[other], key, was[key] + by);
      }
    }
    for (const [e, key] of ['start', 'end'].entries()) if (change.ends && Math.abs(change.ends[e] - endPiece(model(), id, e).span[e]) > 0.004) put(edit, key, change.ends[e] - reach.ends[e].from);
    if (Object.keys(edit).length) list[id] = edit; else delete list[id];
    if (JSON.stringify(list) === JSON.stringify(viewer.design.edits.walls)) { redraw(); syncFields(); return; }
    viewer.setDesign({ ...viewer.design, edits: { ...viewer.design.edits, walls: list } }, { label: change.ends ? 'Change wall length' : 'Move wall' });
  }

  /** Sets several openings in one step. */
  function changeOpenings(patch, label) {
    live = null;
    viewer.setDesign({ ...viewer.design, edits: { ...viewer.design.edits, openings: { ...viewer.design.edits.openings, ...patch } } }, { label });
  }

  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  /** Takes the selected part out of the design, or says why it stays. */
  function remove() {
    if (!selected || viewer.comparing) return;
    if (selected.kind === 'item') {
      if (itemRules(items.now(selected.id)).remove) items.remove(selected.id);
      return;
    }
    live = null;
    const { kind, id } = selected;
    if (kind === 'wall' && reach?.fixed) { announce(reach.fixed); return; }
    const name = nameOf(selected);
    const added = !!viewer.design.edits[PLURAL[kind]][id]?.type;
    commit(PLURAL[kind], id, added ? null : { removed: true }, `Remove ${name.split(' · ')[0].toLowerCase()}`);
    announce(`${cap(name)} removed. Undo brings it back`);
  }

  function addTo(wall, style, from) {
    const spans = freeStretches(model(), wall).sort((a, b) => b.hi - b.lo - a.hi + a.lo);
    const at = from?.at ?? (clicked?.wall === wall ? clicked.along : null) ?? (spans[0] ? (spans[0].lo + spans[0].hi) / 2 : null);
    const id = at !== null && openings.add(wall, style, at, from);
    if (!id) return;
    styling = null;
    select({ kind: 'opening', id }, { say: false });
  }

  /** Looks at the selected wall or opening from the front, from outside for an outside wall. */
  function face() {
    if (!selected || selected.kind === 'item') return;
    flush();
    if (viewer.comparing) viewer.setCompare(false);
    const isWall = selected.kind === 'wall';
    const { wall: w, opening: o } = isWall ? { wall: wallOf(selected.id) } : findOpening(model(), selected.id);
    const span = isWall ? w.span : o.span;
    const c = (span[0] + span[1]) / 2;
    const f0 = w.floorZ ?? model().floorZ;
    const z = f0 + (isWall ? 3.6 : clamp((o.sill + o.head) / 2, 3, 6));
    const target = toV3(...xy(w, c, w.at), z);
    if (viewer.mode === 'walk') { viewer.lookAt(target); return; }
    const need = isWall ? Math.min(span[1] - span[0], 24) * 0.9 : Math.max(span[1] - span[0] + 5, 9);
    let side;
    let lift;
    if (isExterior(w) && ['south', 'west'].includes(compass(w))) side = -1; else side = 1;
    if (isExterior(w)) { lift = 6; viewer.setRoof(true); }
    else {
      const [a, b] = wallDistances(model(), isWall ? selected.id : parts.openings.find((p) => p.id === selected.id).wall, c);
      side = (a?.dist ?? 0) > (b?.dist ?? 0) ? -1 : 1;
      // High enough to see over the wall across the room.
      lift = clamp((Math.atan(8.4 / Math.max(3, Math.max(a?.dist ?? 0, b?.dist ?? 0))) * 180) / Math.PI + 4, 30, 58);
      if (viewer.roofOn) viewer.setRoof(false);
    }
    const f = free();
    const { clientWidth: W, clientHeight: H } = canvas;
    const share = Math.min((f.right - f.left) / H, 1.4);
    const dist = clamp(need / share / 0.75, 16, 44);
    // Points on the face that should be in sight: the middle and near the corners.
    const [lo, hi] = isWall ? [f0 + 2, f0 + 6.5] : [f0 + o.sill, f0 + o.head];
    const facePoints = (dir) => [[0, 0], [-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([u, v]) => toV3(...xy(w, c + u * Math.min(span[1] - span[0], 10), w.at + dir * (w.t / 2 + 0.3)), (lo + hi) / 2 + v * (hi - lo)));
    const spot = (dir, yaw, tilt, near) => {
      const [a, b, d] = [(tilt * Math.PI) / 180, (yaw * Math.PI) / 180, dist * near];
      const away = toV3(...xy(w, Math.sin(b) * Math.cos(a), dir * Math.cos(b) * Math.cos(a)), Math.sin(a)).normalize();
      const right = new THREE.Vector3(0, 1, 0).cross(away).normalize();
      // Shifted so that the part lands in the space beside the panel, not behind it.
      const perPx = (d * 0.83 * FT) / H;
      const at = target.clone().addScaledVector(right, -((f.left + f.right) / 2 - W / 2) * perPx);
      at.y += ((f.top + f.bottom) / 2 - H / 2) * perPx;
      return { dir, pos: at.clone().addScaledVector(away, d * FT), at };
    };
    // Close enough to see, far enough to keep the top and bottom handles on screen.
    const closest = (hi - lo + 2) / (((f.bottom - f.top) / H) * 0.83);
    const spots = [];
    for (const dir of isExterior(w) ? [side] : [side, -side]) for (const yaw of [0, 20, -20, 40, -40, 60, -60]) for (const up of [0, 8, 18, 30]) for (const near of [1, 0.75, 0.5]) {
      if (up && lift + up > 60) continue;
      if (near < 1 && dist * near < closest) continue;
      spots.push({ cost: Math.abs(yaw) / 25 + up / 14 + (1 - near) * 3 + (dir === side ? 0 : 1.5), args: [dir, yaw, lift + up, near] });
    }
    spots.sort((a, b) => a.cost - b.cost);
    const best = clearest(spots.map((s) => () => spot(...s.args)), facePoints);
    viewer.flyTo(best.pos, best.at);
  }

  /** The first spot that sees all of `points`, or else the one that sees most of them. Trees, cars and walls get in the way. */
  function clearest(spots, points) {
    const { root, roofGroup } = viewer.content;
    // Judge with the roof where it is going, not where its animation is now.
    const roof = [roofGroup.position.y, roofGroup.visible];
    if (viewer.roofOn) roofGroup.position.y = 0;
    roofGroup.visible = viewer.roofOn;
    roofGroup.updateMatrixWorld(true);
    const solid = [];
    root.traverseVisible((m) => { if (m.isMesh) solid.push(m); });
    const look = new THREE.Raycaster();
    const until = performance.now() + 400;
    let best = null;
    for (const make of spots) {
      const s = make();
      let seen = 0;
      let missed = 0;
      for (const p of points(s.dir)) {
        const line = p.clone().sub(s.pos);
        look.far = line.length();
        look.set(s.pos, line.normalize());
        if (look.intersectObjects(solid, false).length) missed++; else seen++;
        if (best && 5 - missed <= best.seen) break;
      }
      if (!best || seen > best.seen) best = { ...s, seen };
      if (best.seen === 5 || performance.now() > until) break;
    }
    [roofGroup.position.y, roofGroup.visible] = roof;
    roofGroup.updateMatrixWorld(true);
    return best;
  }

  /** Turns the values on screen into an edit, measured from the design without edits. */
  function flush() {
    clearTimeout(nudge);
    items.flush();
    if (!live || !selected) { live = null; return; }
    const change = live;
    live = null;
    if (selected.kind === 'wall') {
      commitWall(selected.id, change);
      const w = wallOf(selected.id);
      if (change.ends) announce(`${nameOf(selected)}, ${formatFt(endsNow()[1] - endsNow()[0])} long`);
      else announce(wallDistances(model(), selected.id, alongOf(w)).filter(Boolean).map((g) => `${g.room} ${formatFt(g.dist)}`).join(', '));
      return;
    }
    const now = { ...findOpening(model(), selected.id).opening, ...change };
    const mine = viewer.design.edits.openings[selected.id];
    if (mine?.type) {
      commit('openings', selected.id, openings.written(mine, now), change.span && !change.head && Math.abs(change.span[1] - change.span[0] - (findOpening(model(), selected.id).opening.span[1] - findOpening(model(), selected.id).opening.span[0])) < 0.004 ? 'Move opening' : 'Resize opening');
      announce(`${nameOf(selected)}, ${formatFt(now.span[1] - now.span[0])} wide`);
      return;
    }
    const was = findOpening(viewer.plain, selected.id).opening;
    const edit = {};
    const mid = ([a, b]) => (a + b) / 2;
    const put = (key, v, ref) => { if (Math.abs(v - ref) > 0.004) edit[key] = round(v); };
    put('move', mid(now.span) - mid(was.span), 0);
    put('width', now.span[1] - now.span[0], was.span[1] - was.span[0]);
    if (now.type === 'window') put('sill', now.sill, was.sill);
    put('head', now.head, was.head);
    const moved = change.span && Math.abs(change.span[1] - change.span[0] - (findOpening(model(), selected.id).opening.span[1] - findOpening(model(), selected.id).opening.span[0])) < 0.004;
    commit('openings', selected.id, edit, moved ? 'Move opening' : 'Resize opening');
    announce(`${nameOf(selected)}, ${formatFt(now.span[1] - now.span[0])} wide`);
  }

  const later = () => {
    redraw();
    syncFields();
    clearTimeout(nudge);
    nudge = setTimeout(flush, 450);
  };

  const wallTo = (move) => { live = { ...live, move: clamp(move, reach.lo.at, reach.hi.at) }; };
  function setField(key, value) {
    const lim = openingLimits(model(), selected.id);
    const { type, span, sill, head } = openingNow();
    if (key === 'width') {
      const w = clamp(value, lim.width[0], Math.min(lim.width[1], lim.hi - lim.lo));
      const mid = (span[0] + span[1]) / 2;
      live = { ...live, span: fitSpan(lim, [mid - w / 2, mid + w / 2]) };
    } else if (key === 'lo' || key === 'hi') {
      const { lo, hi } = openingDistances(model(), selected.id);
      const d = key === 'lo' ? lo + value - span[0] : hi - value - span[1];
      live = { ...live, span: fitSpan(lim, [span[0] + d, span[1] + d]) };
    } else {
      const [s, h] = fitHeight(lim, type, key === 'sill' ? Math.min(value, head - lim.minHeight) : sill, key === 'head' ? Math.max(value, sill + lim.minHeight) : head);
      live = { ...live, sill: s, head: h };
    }
  }

  // With the canvas focused, arrows push the selected part the way they point on screen.
  // Esc lets go of the part first; a second press closes the panel.
  window.addEventListener('keydown', (e) => {
    if (!on || e.key !== 'Escape' || (!selected && !adding && !styling)) return;
    e.stopPropagation();
    if (drag) endDrag();
    else if (adding || styling) { adding = false; styling = null; renderPart(); } else { flush(); select(null); }
  }, true);
  canvas.addEventListener('keydown', (e) => {
    if (!on || e.ctrlKey || e.metaKey || e.altKey) return;
    if (selected?.kind === 'item' && !viewer.comparing) { itemKey(e); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !viewer.comparing) { e.preventDefault(); remove(); return; }
    if (viewer.mode === 'walk') return;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir || !selected || viewer.comparing) return;
    e.preventDefault();
    const isWall = selected.kind === 'wall';
    if (isWall && reach?.fixed) return;
    const s = marks.segment(grips.move.at, grips.move.axis);
    if (!s) return;
    const [dx, dy] = [s[1][0] - s[0][0], s[1][1] - s[0][1]];
    const along = Math.abs(dx) > Math.abs(dy) ? dir[0] * Math.sign(dx) : dir[1] * Math.sign(dy);
    if (!along) {
      if (!isWall) return;
      // Along the wall, they push the end chosen in the panel.
      const t = marks.segment(grips.end.at, grips.end.axis);
      if (!t) return;
      const [ex, ey] = [t[1][0] - t[0][0], t[1][1] - t[0][1]];
      const way = Math.abs(ex) > Math.abs(ey) ? dir[0] * Math.sign(ex) : dir[1] * Math.sign(ey);
      if (!way) return;
      const end = chosenEnd();
      endTo(end, endsNow()[end] + way * (e.shiftKey ? 6 : 1) * INCH, { dir: way });
      later();
      return;
    }
    const step = along * (e.shiftKey ? 6 : 1) * INCH;
    if (isWall) wallTo((live?.move ?? movedBy(selected.id)) + step);
    else {
      const { span } = openingNow();
      live = { ...live, span: fitSpan(openingLimits(model(), selected.id), span.map((v) => v + step)) };
    }
    later();
  });

  /** Arrows push an item (not while walking, where they walk), R or the brackets turn it, Delete takes it away. */
  function itemKey(e) {
    const { id } = selected;
    const { move } = itemRules(items.now(id));
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Delete' || e.key === 'Backspace') { done(); items.remove(id); return; }
    const spin = { '[': -15, ']': 15, r: 15, R: -15 }[e.key];
    if (spin && move) {
      done();
      if (move !== 'wall') { items.turn(id, spin); later(); }
      return;
    }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!dir || viewer.mode === 'walk' || !move) return;
    done();
    const step = (e.shiftKey ? 6 : 1) * INCH;
    if (move === 'wall' && dir[1]) { items.nudge(id, 0, 0, dir[1] * step); later(); return; }
    // The plan direction that comes closest to the way the arrow points on screen.
    const m = viewer.camera.matrixWorld.elements;
    const right = Math.abs(m[0]) >= Math.abs(m[2]) ? [Math.sign(m[0]), 0] : [0, -Math.sign(m[2])];
    const away = [-right[1], right[0]];
    items.nudge(id, (right[0] * dir[0] + away[0] * dir[1]) * step, (right[1] * dir[0] + away[1] * dir[1]) * step);
    later();
  }

  // ---------- adding ----------
  /** The part of the picture that panel and bars leave free, in window pixels. */
  function free() {
    const p = panel.getBoundingClientRect();
    const wide = p.width < innerWidth * 0.7;
    return { left: 24, top: 70, right: wide ? p.left - 12 : innerWidth - 16, bottom: wide ? innerHeight - 80 : p.top - 8 };
  }

  function addItem(entry, from = null) {
    flush();
    if (viewer.comparing) viewer.setCompare(false);
    const f = free();
    const [cx, cy] = [(f.left + f.right) / 2, (f.top + f.bottom) / 2];
    const yaw = viewer.camera.getWorldDirection(new THREE.Vector3());
    const [dx, dy] = [yaw.x, -yaw.z];
    // Turned towards the viewer, square with the house.
    const facing = from?.item.facing ?? (Math.round((Math.atan2(-dx, -dy) * 180) / Math.PI / 90) * 90 + 360) % 360;
    let spot = from && { pos: from.item.pos, z: from.item.z };
    if (!spot && entry.where === 'wall') { const w = items.wallHit(aim(cx, cy)); spot = w && { pos: w.pos }; }
    if (!spot && viewer.mode === 'walk') {
      const l = Math.hypot(dx, dy) || 1;
      spot = { pos: [viewer.walk.x + (dx / l) * 7, viewer.walk.y + (dy / l) * 7] };
    }
    if (!spot) {
      const p = items.planeHit(aim(cx, cy), model().floorZ * FT);
      const t = viewer.controls.target;
      spot = { pos: p ?? [t.x / FT, -t.z / FT] };
    }
    const id = items.add(entry, spot, facing, from ? { look: from.edit.look, size: from.edit.size } : {});
    if (!id) return;
    adding = false;
    styling = null;
    select({ kind: 'item', id }, { say: false });
    const at = toV3(...items.now(id).pos, items.entryOf(id).obj.position.y);
    const s = marks.segment(at, at)?.[0];
    const c = canvas.getBoundingClientRect();
    if (s && s[0] + c.left > f.left && s[0] + c.left < f.right && s[1] + c.top > f.top && s[1] + c.top < f.bottom) return;
    if (viewer.mode === 'walk') viewer.lookAt(at); else viewer.panTo(at);
  }

  // ---------- selection ----------
  function select(part, { say = true } = {}) {
    flush();
    if (part && !exists(part)) part = null;
    const changed = !same(part, selected);
    selected = part;
    const open = styling;
    if (part) adding = false;
    if (changed) styling = null;
    hover = null;
    measure();
    redraw();
    if (refs && (changed || refs.catalog || open)) { renderPart(); panel.scrollTop = 0; }
    if (say && changed) announce(part ? nameOf(part) : 'Nothing selected');
  }

  function measure() {
    reach = null;
    if (selected?.kind !== 'wall') return;
    const { fixed } = parts.walls.find((p) => p.id === selected.id);
    if (fixed) { reach = { fixed }; return; }
    const at = [viewer.baseModel, viewer.variantDefs, viewer.design, selected.id];
    reach = { ...wallReach(...at), ends: [0, 1].map((e) => endReach(...at, e)) };
    if (endPick?.id !== selected.id) {
      // The end that stands free is the likely one to change, else the one with more room.
      const free = [0, 1].map((e) => !atEnd(model(), endPiece(model(), selected.id, e), e).length);
      const room = reach.ends.map((l) => l.outer - l.inner);
      endPick = { id: selected.id, e: free[0] !== free[1] ? +free[1] : +(room[1] >= room[0]) };
    }
  }

  // ---------- panel ----------
  let fields = [];
  const syncFields = () => fields.forEach((f) => f());

  /** A length that can be typed or stepped. */
  function length(label, get, put) {
    const id = `edit-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const input = el('input', { type: 'text', id, autocomplete: 'off', spellcheck: 'false', onchange: () => {
      const v = parseFt(input.value);
      input.toggleAttribute('aria-invalid', v === null);
      if (v === null) { announce('Type a length such as 3 6, 3.5 or 42 in'); return; }
      put(v);
      flush();
    }, onkeydown: (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      by((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 6 : 1));
    } });
    const by = (n) => { put(snap(get()) + n * INCH); later(); };
    const step = (n, text) => el('button', { type: 'button', text, 'aria-label': `${label}: ${n > 0 ? 'one inch more' : 'one inch less'}`, onclick: () => by(n) });
    fields.push(() => { if (document.activeElement !== input || live) { input.value = formatFt(get()); input.removeAttribute('aria-invalid'); } });
    return el('div', { class: 'len' }, el('label', { for: id, text: label }), step(-1, '−'), input, step(1, '+'));
  }

  /** The length of the selected inside wall, and which end gives. */
  function lengthPart(w) {
    const side = (e) => endName(w, e);
    const pickers = [0, 1].map((e) => el('button', { type: 'button', text: `${cap(side(e))} end`, onclick: () => { endPick = { id: selected.id, e }; syncFields(); redraw(); } }));
    const now = () => endsNow()[1] - endsNow()[0];
    const text = el('p', { class: 'fine' });
    fields.push(() => {
      const e = chosenEnd();
      pickers.forEach((b, i) => b.setAttribute('aria-pressed', String(i === e)));
      const lim = reach.ends[e];
      const at = lim.s * endsNow()[e];
      const less = at - lim.inner;
      const more = lim.outer - at;
      const by = lim.s * (endsNow()[e] - lim.from);
      const shift = Math.abs(by) < 0.004 ? '' : `${cap(side(e))} end ${formatFt(Math.abs(by))} ${by < 0 ? 'shorter' : 'longer'} than before. `;
      text.textContent = `${shift}From this end the wall ${less > 0.02 ? `can be up to ${formatFt(less)} shorter, as far as ${lim.whyInner}` : `cannot be shorter: it is held by ${lim.whyInner}`}${/\.\s/.test(lim.whyInner) ? '. It ' : ', and '}${more > 0.02 ? `can be up to ${formatFt(more)} longer, as far as ${lim.whyOuter}` : `cannot be longer: it stops at ${lim.whyOuter}`}.`;
    });
    return [
      el('p', { class: 'lead', text: 'Make longer or shorter' }),
      el('div', { class: 'seg ends', role: 'group', 'aria-label': 'End that moves' }, ...pickers),
      length('Length', now, (v) => {
        const e = chosenEnd();
        const d = v - now();
        endTo(e, endsNow()[e] + (e ? d : -d), { dir: Math.abs(d) < 0.55 ? Math.sign(e ? d : -d) : 0 });
      }),
      text,
      el('p', { class: 'fine', text: 'Drag the bars at its ends, or type a length.' })
    ];
  }

  function renderPart() {
    fields = [];
    const { body, picker } = refs;
    picker.value = selected ? `${selected.kind}:${selected.id}` : '';
    refs.catalog = adding;
    refs.add.hidden = adding || !!styling;
    if (adding) {
      body.replaceChildren(...items.catalog(addItem, () => { adding = false; renderPart(); }));
      return;
    }
    if (!selected) {
      body.replaceChildren(
        el('p', { text: 'Tap something in the model, or pick it from the list. Then you can:' }),
        el('ul', { class: 'can' },
          el('li', {}, el('b', { text: 'Window or door' }), ': move it, make it wider or taller, change its style, or remove it.'),
          el('li', {}, el('b', { text: 'Inside wall' }), ': move it, make it longer or shorter, remove it, or add a window or door.'),
          el('li', {}, el('b', { text: 'Outside wall' }), ': add a window or door. The wall itself stays.'),
          el('li', {}, el('b', { text: 'Furniture, fixture or picture' }), ': remove it. Most furniture and pictures can be moved too.')));
      return;
    }
    if (styling) {
      const back = () => { styling = null; renderPart(); };
      const { id } = styling;
      if (styling.wall) body.replaceChildren(...openings.catalog(styling.wall, { title: 'Pick one to add it to this wall.', choose: (s) => addTo(styling.wall, s), close: back }));
      else {
        const lim = openingLimits(model(), id);
        body.replaceChildren(...openings.catalog(parts.openings.find((p) => p.id === id).wall, {
          title: 'Pick a style. It goes in the same place.', room: lim.hi - lim.lo, current: findOpening(model(), id).opening.style, close: back,
          choose: (s) => { const next = openings.restyle(id, s); if (next) { styling = null; select({ kind: 'opening', id: next }); renderPart(); } }
        }));
      }
      return;
    }
    if (selected.kind === 'item') {
      body.replaceChildren(...items.panel(selected.id, { length, fields, later, another: (entry, item, edit) => addItem(entry, { item, edit }) }), ...trouble(selected));
      syncFields();
      return;
    }
    const out = [];
    const line = (props) => el('button', { type: 'button', class: 'line', ...props });
    const wallId = selected.kind === 'wall' ? selected.id : parts.openings.find((p) => p.id === selected.id).wall;
    const acts = [line({ text: viewer.mode === 'walk' ? 'Look at it' : 'Face it', title: 'Look at it from the front', onclick: face })];
    const bases = viewer.design.edits[PLURAL[selected.kind]];
    if (selected.kind === 'wall') {
      if (reach.fixed) out.push(el('p', { class: 'why', text: reach.fixed }));
      else {
        const w = wallOf(selected.id);
        const along = alongOf(w);
        const [less, more] = w.axis === 'x' ? ['south', 'north'] : ['west', 'east'];
        wallDistances(model(), selected.id, along).forEach((g, i) => {
          if (!g || g.dist < 0.05) return;
          const side = i ? 1 : -1;
          const now = () => wallDistances(model(), selected.id, along, wallShift())[i]?.dist ?? g.dist;
          out.push(length(`${g.room}, to the ${i ? more : less}`, now, (v) => wallTo((live?.move ?? movedBy(selected.id)) - side * (v - now()))));
        });
        const moved = el('p', { class: 'fine' });
        fields.push(() => {
          const m = live?.move ?? movedBy(selected.id);
          const to = (lim, name) => (Math.abs(lim.at - m) < 0.02 ? `cannot go farther ${name}: ${lim.why || 'no space'}` : `${formatFt(Math.abs(lim.at - m))} more to the ${name}`);
          moved.textContent = `${Math.abs(m) < 0.004 ? 'Where it is today' : `Moved ${formatFt(Math.abs(m))} ${m > 0 ? more : less}`}. It ${[to(reach.lo, less), to(reach.hi, more)].map((t) => (t.startsWith('cannot') ? t : `can go ${t}`)).join(', and ')}.`;
        });
        out.push(moved, ...lengthPart(w));
      }
      if (!wallPieces(model(), wallId)[0].id.startsWith('x_flue_')) out.push(line({ class: 'line add', text: '+ Add a window or door to this wall', onclick: () => { styling = { wall: wallId }; renderPart(); panel.scrollTop = 0; } }));
      if (!reach.fixed) acts.push(line({ text: 'Remove wall', onclick: remove }));
    } else {
      const { wall: w, opening: o } = findOpening(model(), selected.id);
      const [less, more] = w.axis === 'x' ? ['west', 'east'] : ['south', 'north'];
      const gap = () => openingDistances(model(), selected.id);
      out.push(el('p', { class: 'lead', text: 'Resize' }));
      out.push(length('Width', () => { const { span } = openingNow(); return span[1] - span[0]; }, (v) => setField('width', v)));
      if (o.type === 'window') out.push(length('Sill above floor', () => openingNow().sill, (v) => setField('sill', v)));
      out.push(length('Top above floor', () => openingNow().head, (v) => setField('head', v)));
      out.push(length(`Wall to the ${less}`, () => openingNow().span[0] - gap().lo, (v) => setField('lo', v)));
      out.push(length(`Wall to the ${more}`, () => gap().hi - openingNow().span[1], (v) => setField('hi', v)));
      out.push(el('p', { class: 'fine', text: `It can be ${formatFt(gap().limits.width[0])} to ${formatFt(Math.min(gap().limits.width[1], gap().limits.hi - gap().limits.lo))} wide, and stays between the nearest corners and openings.` }));
      const tip = el('p', { class: 'fine' });
      fields.push(() => { tip.textContent = steep() ? 'Drag the bars at its ends to change the width. Choose “Face it” to drag its top and bottom too.' : 'Drag the bars on its edges to change the width and height.'; });
      out.push(tip);
      out.push(...openings.choices(selected.id));
      acts.push(line({ text: 'Change style', onclick: () => { styling = { id: selected.id }; renderPart(); panel.scrollTop = 0; } }));
      const mine = bases[selected.id];
      if (mine?.type) acts.push(line({ text: 'Add another', onclick: () => { const { at, ...rest } = mine; addTo(mine.wall, styleOf(mine.type), { ...rest, at: at + (rest.width ?? styleOf(mine.type).width) }); } }));
      acts.push(line({ text: 'Select its wall', onclick: () => select({ kind: 'wall', id: wallId }) }));
      const mid = (o.span[0] + o.span[1]) / 2;
      const [n, u] = w.axis === 'x' ? [1, 0] : [0, 1];
      const cloth = model().items.find((i) => (i.type === 'curtains' || i.type === 'valance') && Math.abs(i.pos[n] - w.at) < 1.4 && Math.abs(i.pos[u] - mid) < 1.5);
      if (cloth) acts.push(line({ text: `Remove ${cloth.type === 'curtains' ? 'curtains' : 'valance'}`, onclick: () => items.remove(cloth.id) }));
      acts.push(line({ text: `Remove ${o.type === 'window' ? 'window' : /opening$/i.test(styleOf(o.style)?.name ?? '') || o.type === 'opening' ? 'opening' : 'door'}`, onclick: remove }));
    }
    out.push(...trouble(selected));
    if (bases[selected.id] && !bases[selected.id].type) acts.push(el('button', { type: 'button', class: 'line', text: 'Put this one back', onclick: () => { live = null; commit(PLURAL[selected.kind], selected.id, null, 'Put back'); } }));
    out.unshift(el('div', { class: 'acts' }, ...acts));
    body.replaceChildren(...out);
    syncFields();
  }

  const trouble = (s) => viewer.report.filter((r) => r.kind === s.kind && r.id === s.id).map((r) => el('p', { class: 'why', text: r.text }));

  function renderPicker() {
    const { picker } = refs;
    const group = (label, list) => el('optgroup', { label }, ...list.map((p) => el('option', { value: `${p.kind}:${p.id}`, text: p.name.replace(/^(Wall|Window) · /, '') })));
    const isWindow = (p) => findOpening(model(), p.id).opening.type === 'window';
    picker.replaceChildren(
      el('option', { value: '', text: 'Choose…' }),
      group('Inside walls', parts.walls.filter((p) => !p.fixed)),
      group('Doors and openings', parts.openings.filter((p) => !isWindow(p))),
      group('Windows', parts.openings.filter(isWindow)),
      group('Walls that stay put', parts.walls.filter((p) => p.fixed)),
      ...[...new Set(parts.items.map((p) => p.place))].map((place) => group(`Items · ${place}`, parts.items.filter((p) => p.place === place)))
    );
  }

  /** What to call a part that is not in the model at the moment. */
  function lostName({ kind, id }, edit) {
    if (kind !== 'item') {
      const p = lost[PLURAL[kind]].find((q) => q.id === id);
      const s = styleOf(edit.type);
      return `${p?.name ?? (s ? cap(/opening$/i.test(s.name) ? s.name : `${s.name} ${s.group === 'Windows' ? 'window' : 'door'}`) : `${kind === 'wall' ? 'Wall' : 'Opening'} “${id}”`)}${edit.removed ? ' · removed' : ''}`;
    }
    const item = viewer.plain.items.find((i) => i.id === id) ?? viewer.baseModel.items.find((i) => i.id === id);
    const t = item ? itemTitle(item) : catalogEntry(edit.type)?.name ?? `Item “${edit.type ?? id}”`;
    return `${t[0].toUpperCase()}${t.slice(1)}${edit.removed ? ' · removed' : ''}`;
  }

  let lost = { walls: [], openings: [] };
  function renderChanges() {
    const rows = [];
    const plain = listParts(viewer.plain);
    const today = listParts(viewer.baseModel);
    lost = { walls: [...plain.walls, ...today.walls], openings: [...plain.openings, ...today.openings] };
    for (const kind of ['walls', 'openings', 'items']) for (const id of Object.keys(viewer.design.edits[kind])) {
      const part = { kind: { walls: 'wall', openings: 'opening', items: 'item' }[kind], id };
      const edit = viewer.design.edits[kind][id];
      const added = !!edit.type;
      const known = exists(part);
      const trouble = viewer.report.find((r) => r.kind === part.kind && r.id === id);
      rows.push(el('li', {},
        known ? el('button', { type: 'button', class: 'link', text: `${nameOf(part)}${added ? ' · added' : ''}`, onclick: () => select(part) }) : el('span', { text: lostName(part, edit) }),
        el('button', { type: 'button', class: 'small', text: added ? 'Remove' : 'Put back', 'aria-label': `${added ? 'Remove' : 'Put back'} ${known ? nameOf(part) : lostName(part, edit)}`, onclick: () => commit(kind, id, null, added ? (kind === 'items' ? 'Remove item' : 'Remove opening') : 'Put back') }),
        trouble && el('span', { class: 'why', text: trouble.text })));
    }
    const notes = viewer.report.filter((r) => r.kind === 'note').map((r) => el('li', {}, el('span', { class: 'why', text: r.text })));
    const n = editCount(viewer.design);
    refs.changes.replaceChildren(...(rows.length ? [el('h3', { text: `Changes (${n})` }), el('ul', { class: 'changes' }, ...rows, ...notes)] : []));
  }

  function sync() {
    parts = { ...listParts(model()), items: listItems(model()) };
    if (selected && !exists(selected)) { selected = null; styling = null; }
    if (styling && !exists(styling.wall ? { kind: 'wall', id: styling.wall } : { kind: 'opening', id: styling.id })) styling = null;
    live = null;
    measure();
    if (refs) {
      const focus = document.activeElement?.id;
      renderPicker();
      renderPart();
      renderChanges();
      refs.syncHistory();
      if (focus?.startsWith('edit-')) document.getElementById(focus)?.focus({ preventScroll: true });
    }
    redraw();
  }

  /** Part of the window that the panel and the bars leave free. */
  function plan() {
    const f = free();
    viewer.goToPlan({ left: f.left, top: f.top, right: innerWidth - f.right, bottom: innerHeight - f.bottom });
  }

  function start() {
    on = true;
    document.body.classList.add('editing');
    if (viewer.comparing) viewer.setCompare(false);
    sync();
    if (viewer.mode === 'orbit' && viewer.roofOn) plan();
  }

  function stop() {
    flush();
    if (drag) endDrag();
    adding = false;
    styling = clicked = null;
    on = false;
    refs = null;
    selected = hover = null;
    canvas.classList.remove('over');
    document.body.classList.remove('editing');
    redraw();
  }

  function content(history, close) {
    const picker = el('select', { id: 'edit-part', onchange: (e) => { const [kind, id] = e.target.value.split(':'); select(id ? { kind, id } : null); } });
    const add = el('button', { type: 'button', class: 'line add', text: '+ Add furniture or landscaping', onclick: () => { select(null, { say: false }); styling = null; adding = true; renderPart(); panel.scrollTop = 0; refs.body.querySelector('.tabs button[aria-pressed=true]')?.focus({ preventScroll: true }); } });
    refs = { add, picker, body: el('div'), changes: el('div'), syncHistory: history.sync };
    return [
      el('div', { class: 'head' }, el('h2', { text: 'Edit' }), ...history.buttons, el('button', { type: 'button', 'aria-label': 'Close edit panel', text: '✕', onclick: close })),
      el('div', { class: 'pick' }, el('label', { for: 'edit-part', text: 'Selected' }), picker),
      add,
      refs.body,
      refs.changes,
      el('div', { class: 'acts' }, el('button', { type: 'button', class: 'line', text: 'Plan view', onclick: plan })),
      el('p', { class: 'note', text: ENGINEER_NOTE })
    ];
  }

  window.addEventListener('pagehide', flush);
  viewer.on((type) => {
    if (type === 'frame') {
      if (!on) return;
      if (above !== steep()) { above = steep(); redraw(); for (const f of fields) f(); } else marks.draw();
    }
    else if (!on) return;
    else if (type === 'rebuilt') sync();
    else if (type === 'compare' || type === 'mode') redraw();
  });

  return { content, start, stop, flush, select, get active() { return on; } };
}

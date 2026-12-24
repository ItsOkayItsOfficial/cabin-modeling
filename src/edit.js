/** Edit mode: pick a wall, door, window or item, then drag, nudge or type. Every change goes through `viewer.setDesign`. */
import * as THREE from 'three';
import { el } from './ui.js';
import { ENGINEER_NOTE } from './remodel.js';
import { Marks, boxCorners } from './marks.js';
import { FT, toV3 } from './viewer/units.js';
import { editCount, wallReach } from './design.js';
import { findOpening, fitHeight, fitSpan, isExterior, listParts, openingDistances, openingLimits, wallDistances, wallPieces } from './viewer/edits.js';
import { formatFt, parseFt } from './viewer/length.js';
import { catalogEntry, itemRules } from './viewer/catalog.js';
import { itemDistances, listItems } from './viewer/items.js';
import { extents, itemTitle } from './viewer/edits.js';
import { itemTools } from './edit-items.js';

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
  let live = null; // values being dragged or nudged: {move} or {span, sill, head}
  let drag = null;
  let press = null;
  let nudge = 0;
  let refs = null; // panel elements
  let parts = { walls: [], openings: [], items: [] };
  let adding = false; // the catalog is open
  let reach = null;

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
    if (s.kind === 'wall') return wallPieces(model(), s.id).map((w) => wallBox(w, change?.shift ?? 0));
    const { wall, opening } = findOpening(model(), s.id);
    return [openingBox(wall, { ...opening, ...change })];
  };
  /** Height for lines and handles: on top when looking down, at chest height when standing in the house. */
  const markZ = (w) => {
    const [z0, z1] = zRange(w);
    return viewer.camera.position.y / FT > z1 ? z1 : z0 + 3.4;
  };

  /** Where the selected part stands compared with the design before editing. */
  const movedBy = (id) => round(wallOf(id).at - (wallOf(id, viewer.plain)?.at ?? wallOf(id).at));
  const wallShift = () => (live ? live.move - movedBy(selected.id) : 0);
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
      const change = selected.kind === 'wall' ? { shift: wallShift() } : live;
      boxes.push(...boxesOf(selected, change).map((b) => ({ corners: boxCorners(b), class: fixed ? 'mark fixed' : 'mark on' })));
      if (selected.kind === 'wall' && !fixed) {
        const w = wallOf(selected.id);
        const along = alongOf(w);
        for (const g of wallDistances(model(), selected.id, along, wallShift())) if (g && g.dist > 0.05) {
          lines.push({ a: toV3(...xy(w, along, g.from), markZ(w)), b: toV3(...xy(w, along, g.to), markZ(w)), text: formatFt(g.dist) });
        }
      } else if (selected.kind === 'opening') {
        const { wall: w } = findOpening(model(), selected.id);
        const o = openingNow();
        const { lo, hi } = openingDistances(model(), selected.id);
        const z = markZ(w);
        const line = (a, b, off) => { if (b - a > 0.05) lines.push({ a: toV3(...xy(w, a, w.at), z), b: toV3(...xy(w, b, w.at), z), text: formatFt(b - a), off }); };
        line(lo, o.span[0], 24);
        line(...o.span, -30);
        line(o.span[1], hi, 24);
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
  const grips = { move: grip('move', 'Drag to move'), start: grip('start', 'Drag to resize'), end: grip('end', 'Drag to resize'), carry: grip('carry', 'Drag to move'), turn: grip('turn', 'Drag to turn') };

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
          const c = (w.span[0] + w.span[1]) / 2;
          grips.move.at = toV3(...xy(w, c, at), markZ(w));
          grips.move.axis = toV3(...xy(w, c, at + 1), markZ(w));
          list.push(grips.move);
        }
      } else {
        const { wall: w } = findOpening(model(), selected.id);
        const { span } = openingNow();
        const c = (span[0] + span[1]) / 2;
        const at = (a) => toV3(...xy(w, a, w.at), markZ(w));
        for (const [g, a] of [[grips.move, c], [grips.start, span[0]], [grips.end, span[1]]]) {
          g.at = at(a);
          g.axis = at(a + 1);
          g.from = g === grips.move ? null : at(c);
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
      return { part: o ? { kind: 'opening', id: o.id } : wall && { kind: 'wall', id: wall.id }, wall: wall?.id, point: p };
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
  function slide(e, w, across, origin) {
    const r = aim(e.clientX, e.clientY);
    const axis = (w.axis === 'x') === across ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0);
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
    const t0 = slide(e, w, isWall, origin);
    if (t0 === null) return;
    const o = isWall ? null : findOpening(model(), selected.id).opening;
    drag = { id: e.pointerId, role, w, origin, t0, isWall, move: isWall ? movedBy(selected.id) : 0, span: o?.span, limits: o && openingLimits(model(), selected.id) };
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
    if (drag.move && !drag.isWall && selected.kind === 'item') {
      // A tap that wobbles is not a drag.
      if (!drag.going && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.going = true;
      drag.move(e);
      redraw();
      syncFields();
      return;
    }
    const t = slide(e, drag.w, drag.isWall, drag.origin);
    if (t === null) return;
    const d = t - drag.t0;
    if (drag.isWall) live = { move: clamp(snap(drag.move + d), reach.lo.at, reach.hi.at) };
    else {
      const { span: [a, b], limits: lim, role } = drag;
      if (role === 'move') live = { span: fitSpan(lim, [a + snap(d), b + snap(d)]) };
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
    select(pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 5 : 16)?.part ?? null);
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

  /** Turns the values on screen into an edit, measured from the design without edits. */
  function flush() {
    clearTimeout(nudge);
    items.flush();
    if (!live || !selected) { live = null; return; }
    const change = live;
    live = null;
    if (selected.kind === 'wall') {
      const move = round(change.move);
      commit('walls', selected.id, Math.abs(move) < 0.004 ? null : { move }, 'Move wall');
      const w = wallOf(selected.id);
      announce(wallDistances(model(), selected.id, alongOf(w)).filter(Boolean).map((g) => `${g.room} ${formatFt(g.dist)}`).join(', '));
      return;
    }
    const now = { ...findOpening(model(), selected.id).opening, ...change };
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

  const wallTo = (move) => { live = { move: clamp(move, reach.lo.at, reach.hi.at) }; };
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
    if (!on || e.key !== 'Escape' || (!selected && !adding)) return;
    e.stopPropagation();
    if (drag) endDrag();
    else if (adding) { adding = false; renderPart(); } else { flush(); select(null); }
  }, true);
  canvas.addEventListener('keydown', (e) => {
    if (!on || e.ctrlKey || e.metaKey || e.altKey) return;
    if (selected?.kind === 'item' && !viewer.comparing) { itemKey(e); return; }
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
    if (!along) return;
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
    if (part) adding = false;
    hover = null;
    measure();
    redraw();
    if (refs && (changed || refs.catalog)) { renderPart(); panel.scrollTop = 0; }
    if (say && changed) announce(part ? nameOf(part) : 'Nothing selected');
  }

  function measure() {
    reach = null;
    if (selected?.kind !== 'wall') return;
    const { fixed } = parts.walls.find((p) => p.id === selected.id);
    reach = fixed ? { fixed } : wallReach(viewer.baseModel, viewer.variantDefs, viewer.design, selected.id);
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

  function renderPart() {
    fields = [];
    const { body, picker } = refs;
    picker.value = selected ? `${selected.kind}:${selected.id}` : '';
    refs.catalog = adding;
    refs.add.hidden = adding;
    if (adding) {
      body.replaceChildren(...items.catalog(addItem, () => { adding = false; renderPart(); }));
      return;
    }
    if (!selected) {
      body.replaceChildren(el('p', { text: 'Tap a wall, door, window or piece of furniture in the model, or pick one from the list. Then drag it, use the arrow keys, or type a size.' }));
      return;
    }
    if (selected.kind === 'item') {
      body.replaceChildren(...items.panel(selected.id, { length, fields, later, another: (entry, item, edit) => addItem(entry, { item, edit }) }), ...trouble(selected));
      syncFields();
      return;
    }
    const out = [];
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
        out.push(moved);
      }
    } else {
      const { wall: w, opening: o } = findOpening(model(), selected.id);
      const [less, more] = w.axis === 'x' ? ['west', 'east'] : ['south', 'north'];
      const gap = () => openingDistances(model(), selected.id);
      out.push(length('Width', () => { const { span } = openingNow(); return span[1] - span[0]; }, (v) => setField('width', v)));
      if (o.type === 'window') out.push(length('Sill above floor', () => openingNow().sill, (v) => setField('sill', v)));
      out.push(length('Top above floor', () => openingNow().head, (v) => setField('head', v)));
      out.push(length(`Wall to the ${less}`, () => openingNow().span[0] - gap().lo, (v) => setField('lo', v)));
      out.push(length(`Wall to the ${more}`, () => gap().hi - openingNow().span[1], (v) => setField('hi', v)));
      out.push(el('p', { class: 'fine', text: `It can be ${formatFt(gap().limits.width[0])} to ${formatFt(Math.min(gap().limits.width[1], gap().limits.hi - gap().limits.lo))} wide, and stays between the nearest corners and openings.` }));
      if (isExterior(w)) out.push(el('p', { class: 'fine', text: 'In an outside wall. The wall itself stays put.' }));
    }
    if (bases[selected.id]) out.push(el('button', { type: 'button', class: 'line', text: 'Put this one back', onclick: () => { live = null; commit(PLURAL[selected.kind], selected.id, null, 'Put back'); } }));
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
    if (kind !== 'item') return `${kind === 'wall' ? 'Wall' : 'Opening'} “${id}”`;
    const item = viewer.plain.items.find((i) => i.id === id) ?? viewer.baseModel.items.find((i) => i.id === id);
    const t = item ? itemTitle(item) : catalogEntry(edit.type)?.name ?? `Item “${edit.type ?? id}”`;
    return `${t[0].toUpperCase()}${t.slice(1)}${edit.removed ? ' · removed' : ''}`;
  }

  function renderChanges() {
    const rows = [];
    for (const kind of ['walls', 'openings', 'items']) for (const id of Object.keys(viewer.design.edits[kind])) {
      const part = { kind: { walls: 'wall', openings: 'opening', items: 'item' }[kind], id };
      const edit = viewer.design.edits[kind][id];
      const added = kind === 'items' && !!edit.type;
      const known = exists(part);
      const trouble = viewer.report.find((r) => r.kind === part.kind && r.id === id);
      rows.push(el('li', {},
        known ? el('button', { type: 'button', class: 'link', text: `${nameOf(part)}${added ? ' · added' : ''}`, onclick: () => select(part) }) : el('span', { text: lostName(part, edit) }),
        el('button', { type: 'button', class: 'small', text: added ? 'Remove' : 'Put back', 'aria-label': `${added ? 'Remove' : 'Put back'} ${known ? nameOf(part) : lostName(part, edit)}`, onclick: () => commit(kind, id, null, added ? 'Remove item' : 'Put back') }),
        trouble && el('span', { class: 'why', text: trouble.text })));
    }
    const notes = viewer.report.filter((r) => r.kind === 'note').map((r) => el('li', {}, el('span', { class: 'why', text: r.text })));
    const n = editCount(viewer.design);
    refs.changes.replaceChildren(...(rows.length ? [el('h3', { text: `Changes (${n})` }), el('ul', { class: 'changes' }, ...rows, ...notes)] : []));
  }

  function sync() {
    parts = { ...listParts(model()), items: listItems(model()) };
    if (selected && !exists(selected)) selected = null;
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
    on = false;
    refs = null;
    selected = hover = null;
    canvas.classList.remove('over');
    document.body.classList.remove('editing');
    redraw();
  }

  function content(history, close) {
    const picker = el('select', { id: 'edit-part', onchange: (e) => { const [kind, id] = e.target.value.split(':'); select(id ? { kind, id } : null); } });
    const add = el('button', { type: 'button', class: 'line add', text: '+ Add furniture or landscaping', onclick: () => { select(null, { say: false }); adding = true; renderPart(); panel.scrollTop = 0; refs.body.querySelector('.tabs button[aria-pressed=true]')?.focus({ preventScroll: true }); } });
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
    if (type === 'frame') { if (on) marks.draw(); }
    else if (!on) return;
    else if (type === 'rebuilt') sync();
    else if (type === 'compare' || type === 'mode') redraw();
  });

  return { content, start, stop, flush, select, get active() { return on; } };
}

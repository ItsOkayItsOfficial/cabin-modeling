/** The furniture and landscaping side of edit mode: picking up, dragging, turning and adding items. */
import * as THREE from 'three';
import { el } from './ui.js';
import { FT, toV3, yawFromFacing } from './viewer/units.js';
import { GROUNDS, NEW } from './design.js';
import { CATALOG, GROUPS, catalogEntry, catalogItem, itemRules } from './viewer/catalog.js';
import { findSpot, fitFloor, groundTrouble, itemDistances, settle, snapWall } from './viewer/items.js';
import { extents, itemTitle } from './viewer/edits.js';
import { formatFt } from './viewer/length.js';

const inch = (v) => Math.round(v * 12) / 12;
const round = (v) => Math.round(v * 1e4) / 1e4;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const turned = (a) => ((a % 360) + 360) % 360;
const NEAR_WALL = 0.35; // ft within which a dragged item lines up with a wall
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const pointName = (a) => POINTS[Math.round(turned(a) / 45) % 8];

/** `at(x, y)` gives the ray through a screen point. `live` is the item as it is being dragged, or null. */
const COVERS = new Set(['curtains', 'valance', 'doorLeaf']);

export function itemTools(viewer, { marks, at, commit, announce }) {
  const v = new THREE.Vector3();
  const model = () => viewer.designed;
  const entryOf = (id) => viewer.content.registry.find((r) => r.item.id === id);
  const itemOf = (id) => model().items.find((i) => i.id === id);
  const lower = (item) => itemTitle(item).toLowerCase();

  // ---------- where it is on screen ----------
  /** Bounds of an item in its own frame, in feet. */
  const boundsOf = (r) => {
    if (!r.bounds) {
      r.obj.updateWorldMatrix(true, true);
      const inv = r.obj.matrixWorld.clone().invert();
      const box = new THREE.Box3();
      const m = new THREE.Matrix4();
      r.obj.traverse((o) => {
        if (!o.isMesh || o.parent === r.snow) return;
        o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
        box.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
      });
      r.bounds = box;
    }
    return r.bounds;
  };

  function box(id, pad = 0.04) {
    const r = entryOf(id);
    if (!r) return null;
    const b = boundsOf(r);
    r.obj.updateWorldMatrix(true, false);
    const out = [];
    for (const y of [b.min.y - pad, b.max.y + pad]) for (const z of [b.min.z - pad, b.max.z + pad]) for (const x of [b.min.x - pad, b.max.x + pad]) out.push(new THREE.Vector3(x, y, z).applyMatrix4(r.obj.matrixWorld));
    return out;
  }

  /** The nearest item under a ray that can be moved or taken away: {id, d, p}. */
  function hit(ray, reach) {
    let best = null;
    const near = new THREE.Raycaster(ray.origin, ray.direction, 0.02, Math.min(reach, 400));
    for (const r of viewer.content.registry) {
      // Curtains and door leaves would hide the window or door they belong to: those are picked instead.
      if (!r.obj.visible || !itemRules(r.item).remove || COVERS.has(r.item.type)) continue;
      const key = r.obj.matrixWorld.elements.join();
      if (r.key !== key) Object.assign(r, { key, world: new THREE.Box3().setFromPoints(box(r.item.id)) });
      if (!ray.intersectBox(r.world, v) || v.distanceTo(ray.origin) > (best?.d ?? reach)) continue;
      const h = near.intersectObject(r.obj, true).find((q) => shows(q.object, r.obj));
      if (h && h.distance < (best?.d ?? reach)) best = { id: r.item.id, d: h.distance, p: h.point.clone() };
    }
    return best;
  }
  const shows = (o, top) => { for (let q = o; q; q = q.parent) { if (!q.visible) return false; if (q === top) return true; } return true; };

  // ---------- moving the picture of it ----------
  let live = null;

  function show(item) {
    live = item;
    const r = entryOf(item.id);
    if (!r) return;
    const [snowy, bare] = viewer.content.floorAt(item);
    r.obj.position.set(item.pos[0], (viewer.layers.snow ? snowy : bare) + (item.z ?? 0), -item.pos[1]);
    r.obj.rotation.y = yawFromFacing(item.facing ?? 180);
    viewer.invalidate();
  }

  /** Puts the picture back to what the design says. */
  function drop() {
    const id = live?.id;
    live = null;
    const item = id && itemOf(id);
    if (!item) return;
    show(item);
    live = null;
  }

  const now = (id) => (live?.id === id ? live : itemOf(id));

  /** The item at a new place, lined up with walls and kept out of them; null where it cannot go. */
  function placed(item, change, { snap = true } = {}) {
    const next = { ...item, ...change };
    next.pos = [clamp(next.pos[0], ...GROUNDS.x), clamp(next.pos[1], ...GROUNDS.y)];
    if (snap) for (const n of [0, 1]) {
      const g = itemDistances(model(), next).filter((q) => q.axis === n).sort((a, b) => a.dist - b.dist)[0];
      if (g && g.dist < NEAR_WALL) next.pos[n] += g.dir * (g.dist - 0.02);
    }
    next.pos = fitFloor(model(), next).pos;
    if (groundTrouble(model(), next)) return null;
    settle(model(), next);
    return next;
  }

  function hung(item, pos, z) {
    const s = snapWall(model(), { ...item, pos }, 1.4);
    return s && { ...item, pos: s.pos, facing: s.facing, z: clamp(inch(z), 0.2, model().ceilingHeight - (item.size?.[1] ?? 1)), placed: true };
  }

  // ---------- dragging ----------
  const planeHit = (ray, y) => {
    if (ray.direction.y > -0.03 || ray.origin.y <= y) return null;
    const t = (y - ray.origin.y) / ray.direction.y;
    if (t > (viewer.mode === 'walk' ? 12 : 250)) return null;
    const p = ray.at(t, new THREE.Vector3());
    return [p.x / FT, -p.z / FT];
  };

  /** The inside of a wall under a ray, in feet: {pos, z, top}. */
  const wallHit = (ray) => {
    let best = null;
    for (const w of model().walls) {
      const z0 = w.floorZ ?? model().floorZ;
      const top = Math.min(w.top ?? Infinity, z0 + model().ceilingHeight);
      const c = [w.span[0], w.span[1]].flatMap((u) => [-w.t / 2, w.t / 2].flatMap((n) => [z0, top].map((z) => (w.axis === 'x' ? toV3(u, w.at + n, z) : toV3(w.at + n, u, z)))));
      if (!ray.intersectBox(new THREE.Box3().setFromPoints(c), v)) continue;
      const d = v.distanceTo(ray.origin);
      if (d > 0.02 && (!best || d < best.d)) best = { d, pos: [v.x / FT, -v.z / FT], z: v.y / FT - z0, top: Math.abs(v.y / FT - top) < 0.02 };
    }
    return best;
  };

  function begin(e, id, role) {
    const item = itemOf(id);
    const r = entryOf(id);
    const { move } = itemRules(item);
    if (!move) return null;
    const middle = move === 'wall' ? toV3(...item.pos, r.obj.position.y + (item.size?.[1] ?? 1) / 2) : toV3(...item.pos, r.obj.position.y);
    const s = marks.segment(middle, middle)?.[0];
    if (!s) return null;
    const c = viewer.canvas.getBoundingClientRect();
    const off = [s[0] + c.left - e.clientX, s[1] + c.top - e.clientY];
    const y = r.obj.position.y * FT;
    return (ev) => {
      if (role === 'turn') {
        const p = planeHit(at(ev.clientX, ev.clientY), y);
        if (!p) return;
        const step = ev.shiftKey ? 1 : 15;
        const facing = turned(Math.round((Math.atan2(p[0] - item.pos[0], p[1] - item.pos[1]) * 180) / Math.PI / step) * step);
        const next = placed({ ...item, facing }, {}, { snap: false });
        if (next) show(next);
        return;
      }
      const ray = at(ev.clientX + off[0], ev.clientY + off[1]);
      if (move === 'wall') {
        const w = wallHit(ray);
        const next = w && hung(item, w.pos, w.top ? item.z : w.z - (item.size?.[1] ?? 1) / 2);
        if (next) show(next);
        return;
      }
      const p = planeHit(ray, y);
      const next = p && placed(item, { pos: p.map(inch) }, { snap: !ev.altKey });
      if (next) show(next);
    };
  }

  // ---------- changing the design ----------
  /** Writes an item into the design. New items carry everything; for the cabin's own only what changed is kept. */
  function save(item, label, extra = {}) {
    live = null;
    const old = viewer.design.edits.items[item.id];
    const edit = { ...old, pos: item.pos.map(round), ...extra };
    if (item.facing != null) edit.facing = round(turned(item.facing));
    if (itemRules(item).move === 'wall') edit.z = round(item.z ?? 0);
    if (item.id.startsWith(NEW)) {
      const room = model().rooms.find((q) => q.id === item.room);
      delete edit.room;
      if (room?.variant) edit.room = room.id;
    } else {
      const was = viewer.plain.items.find((i) => i.id === item.id);
      if (was && Math.hypot(was.pos[0] - edit.pos[0], was.pos[1] - edit.pos[1]) < 0.01 && turned((was.facing ?? 180) - (edit.facing ?? 180)) < 0.1 && (edit.z ?? was.z ?? 0) === (was.z ?? 0)) { commit('items', item.id, null, label); return; }
    }
    commit('items', item.id, edit, label);
  }

  function flush() {
    if (!live) return;
    const item = live;
    const was = itemOf(item.id);
    const stayed = Math.hypot(was.pos[0] - item.pos[0], was.pos[1] - item.pos[1]) < 0.02 && (was.z ?? 0) === (item.z ?? 0);
    if (stayed && (was.facing ?? 180) === item.facing) { drop(); return; }
    save(item, `${stayed ? 'Turn' : 'Move'} ${lower(item)}`);
    announce(`${itemTitle(item)}: ${itemDistances(model(), itemOf(item.id) ?? item).map((g) => `${formatFt(g.dist)} to the ${g.side}`).join(', ') || `facing ${pointName(item.facing)}`}`);
  }

  function remove(id) {
    const item = itemOf(id);
    live = null;
    commit('items', id, id.startsWith(NEW) ? null : { removed: true }, `Remove ${lower(item)}`);
    announce(`${itemTitle(item)} removed. Undo brings it back`);
  }

  const newId = () => {
    const used = new Set(Object.keys(viewer.design.edits.items));
    for (let n = 1; ; n++) if (!used.has(NEW + n)) return NEW + n;
  };

  /** Adds an entry near `spot` ({pos, z?}) and returns its id, or null when there is no room for it. */
  function add(entry, spot, facing, from = {}) {
    if (Object.keys(viewer.design.edits.items).length >= 300) { announce('A design can hold 300 changed items. Remove some first.'); return null; }
    const id = newId();
    const draft = catalogItem(id, { ...from, type: entry.id, pos: spot.pos, facing, ...(entry.where === 'wall' && spot.z != null ? { z: spot.z } : {}) });
    const item = findSpot(model(), draft, entry.layer);
    if (!item) { announce(`No free place for this ${entry.name.toLowerCase()} near here`); return null; }
    save(item, `Add ${entry.name.toLowerCase()}`, { type: entry.id, ...(from.size && { size: from.size }), ...((from.look ?? entry.looks[0]?.id) && { look: from.look ?? entry.looks[0].id }) });
    announce(`${entry.name} added. Drag it into place`);
    return id;
  }

  /** Nudges by feet along the plan axes, or along and up its wall for something that hangs. */
  function nudge(id, dx, dy, up = 0) {
    const item = now(id);
    if (itemRules(item).move === 'wall') {
      const next = hung(item, [item.pos[0] + dx, item.pos[1] + dy], (item.z ?? 0) + up);
      // Turning a corner by accident would be a surprise, so a nudge stays on its own wall.
      if (next && next.facing === item.facing) show(next);
      return;
    }
    const next = placed(item, { pos: [inch(item.pos[0] + dx), inch(item.pos[1] + dy)] }, { snap: false });
    if (next) show(next);
  }

  function turn(id, by) {
    const item = now(id);
    if (itemRules(item).move === 'wall') return;
    const step = Math.abs(by);
    const facing = turned(Math.round(((item.facing ?? 180) + by) / step) * step);
    const next = placed(item, { facing }, { snap: false });
    if (next) show(next);
  }

  // ---------- panel ----------
  /** Controls for the selected item. `kit` has the edit panel's own field builders. */
  function panel(id, { length, fields, later, select, another }) {
    const item = itemOf(id);
    const { move, remove: canRemove } = itemRules(item);
    const entry = item.added && catalogEntry(item.entry);
    const edit = viewer.design.edits.items[id];
    const out = [];
    const line = (props, ...kids) => el('button', { type: 'button', class: 'line', ...props }, ...kids);
    if (!move) out.push(el('p', { class: 'fine', text: 'This can be taken away, but not moved.' }));
    if (move && move !== 'wall') {
      const face = el('output', {});
      fields.push(() => { const f = turned(now(id).facing ?? 180); face.textContent = `Facing ${pointName(f)}, ${Math.round(f)}°`; });
      out.push(el('div', { class: 'turn' }, line({ text: '↺ 15°', 'aria-label': 'Turn left 15 degrees', onclick: () => { turn(id, -15); later(); } }), face, line({ text: '15° ↻', 'aria-label': 'Turn right 15 degrees', onclick: () => { turn(id, 15); later(); } })));
    }
    if (move) for (const g of itemDistances(model(), item)) {
      const dist = () => itemDistances(model(), now(id)).find((q) => q.side === g.side)?.dist ?? 0;
      out.push(length(`To the wall ${g.side}`, dist, (n) => { const d = g.dir * (dist() - Math.max(0, n)); nudge(id, g.axis ? 0 : d, g.axis ? d : 0); }));
    }
    if (move === 'wall') out.push(length('Bottom above floor', () => now(id).z ?? 0, (n) => nudge(id, 0, 0, n - (now(id).z ?? 0))));
    if (entry?.wide) {
      const resize = (k, n) => {
        const size = [...item.size.slice(0, 2)];
        size[k] = clamp(n, ...(k ? entry.deep : entry.wide));
        if (entry.round) size[1] = size[0];
        save(itemOf(id), `Resize ${lower(item)}`, { size: size.map(round) });
      };
      out.push(length(entry.round ? 'Across' : 'Width', () => itemOf(id).size[0], (n) => resize(0, n)));
      if (entry.deep) out.push(length(entry.where === 'wall' ? 'Height' : 'Depth', () => itemOf(id).size[1], (n) => resize(1, n)));
    }
    if (entry?.looks.length > 1) {
      const current = entry.looks.some((l) => l.id === edit.look) ? edit.look : entry.looks[0].id;
      out.push(el('fieldset', { class: 'looks' }, el('legend', { text: 'Look' }), ...entry.looks.map((l) => {
        const b = line({ 'aria-pressed': String(l.id === current), onclick: () => commit('items', id, { ...viewer.design.edits.items[id], look: l.id }, `Change ${lower(item)}`) });
        if (l.swatch) { const s = el('span', { class: 'swatch' }); s.style.background = l.swatch; b.append(s); }
        b.append(l.name);
        return b;
      })));
    }
    const acts = [];
    if (entry) acts.push(line({ text: 'Add another', onclick: () => another(entry, item, edit) }));
    if (canRemove) acts.push(line({ text: 'Remove', onclick: () => remove(id) }));
    if (edit && !item.added) acts.push(line({ text: 'Put this one back', onclick: () => { live = null; commit('items', id, null, `Put back ${lower(item)}`); } }));
    out.push(el('div', { class: 'acts' }, ...acts));
    if (entry && !['mirror', 'tv', 'picture'].includes(entry.id)) out.push(el('p', { class: 'fine', text: `About ${formatFt(extents({ ...item, facing: 0 })[0] * 2)} wide and ${formatFt(extents({ ...item, facing: 0 })[1] * 2)} deep. Catalog sizes are typical ones, not a product.` }));
    return out;
  }

  let group = GROUPS[0];
  /** The catalog: a row of groups over a grid of cards. */
  function catalog(choose, close) {
    const grid = el('div', { class: 'cards' });
    const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Kind of item' });
    const fill = () => {
      for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.textContent === group));
      grid.replaceChildren(...CATALOG.filter((e) => e.group === group).map((e) => el('button', { type: 'button', onclick: () => choose(e) }, viewer.thumbs.get(e), el('span', { text: e.name }))));
      viewer.invalidate();
    };
    tabs.append(...GROUPS.map((g) => el('button', { type: 'button', class: 'line', text: g, onclick: () => { group = g; fill(); } })));
    fill();
    return [el('div', { class: 'acts' }, el('button', { type: 'button', class: 'line', text: '‹ Back', onclick: close })), tabs, grid, el('p', { class: 'fine', text: 'Tap one to add it at a free place near the middle of the view.' })];
  }

  return { box, hit, begin, show, drop, flush, nudge, turn, remove, add, panel, catalog, now, wallHit, planeHit, entryOf, get live() { return live; } };
}

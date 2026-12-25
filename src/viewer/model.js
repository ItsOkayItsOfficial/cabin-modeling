import * as THREE from 'three';
import { FT, toV3, yawFromFacing } from './units.js';
import { Batch, cyl, mergeStatic } from './kit.js';
import { buildWalls } from './walls.js';
import { buildRoofs } from './roof.js';
import { buildCeilings } from './ceilings.js';
import { BUILDERS } from './furniture.js';
import { VEHICLES } from './vehicles.js';
import { EXTRAS } from './extras.js';
import { FOOTPRINT } from './edits.js';
import { buildSite, buildDeck, buildPaths, buildChimney } from './site.js';

const REGISTRY = { ...BUILDERS, ...VEHICLES, ...EXTRAS };

const NO_BLOCK = new Set(['rug', 'cushion', 'frame', 'tv', 'curtains', 'ceilingFan', 'flushLight', 'barLight', 'garland', 'valance', 'upperRun', 'hood', 'towelBar', 'wallShelf', 'opener', 'landing', 'ottoman', 'counterItems', 'duck', 'star', 'doorLeaf', 'coffeeNook', 'brickStep', 'sign', 'closetRod', 'entrySoffit', 'pendant', 'openShelf', 'porchRoof', 'shrub', 'grassClump', 'flowers', 'pathLight', 'zither']);

const PARTS = ['walls', 'rooms', 'floors', 'roofs', 'items', 'decks', 'skylights', 'paths'];

/** Splits a wall around removed stretches. Openings that touch a removed stretch go with it. */
function cutWall(wall, cuts) {
  let runs = [wall.span];
  for (const [p, q] of cuts) runs = runs.flatMap(([a, b]) => (q <= a || p >= b ? [[a, b]] : [[a, p], [q, b]].filter(([c, d]) => d - c > 0.05)));
  return runs.map((span, i) => ({
    ...wall, id: i ? `${wall.id}~${i + 1}` : wall.id, span, runEnd: true, cutEnds: [span[0] !== wall.span[0], span[1] !== wall.span[1]],
    openings: (wall.openings ?? []).filter((o) => o.span[0] >= span[0] && o.span[1] <= span[1])
  }));
}

/** Merges variant overlays onto a baseline (see docs/MODEL_FORMAT.md). The baseline object is never mutated. */
export function applyVariants(base, variants = []) {
  const m = structuredClone(base);
  m.variants = variants.map(({ id, name }) => ({ id, name }));
  m.decks = [];
  m.skylights = [];
  m.paths = [];
  m.finish = Object.assign({}, ...variants.map((v) => v.finish));
  for (const v of variants) Object.assign(m.site, structuredClone(v.site ?? {}));
  // Options combine freely, so one may patch a part that another has taken away. Only ids that never existed are errors.
  const known = Object.fromEntries(PARTS.map((k) => [k, new Set((base[k] ?? []).map((e) => e.id))]));
  const gone = Object.fromEntries(PARTS.map((k) => [k, new Set(variants.flatMap((v) => v.remove?.[k] ?? []))]));
  for (const v of variants) {
    for (const key of PARTS) {
      const added = structuredClone(v.add?.[key] ?? []).map((e) => ({ ...e, variant: v.id }));
      m[key].push(...added);
      for (const e of added) known[key].add(e.id);
    }
    for (const view of structuredClone(v.add?.views ?? [])) {
      const i = m.views.findIndex((e) => e.id === view.id);
      m.views.splice(i < 0 ? m.views.length : i, 1, view);
    }
    m.spots.push(...structuredClone(v.add?.spots ?? []));
    const fencesOut = new Set(v.remove?.fences ?? []);
    m.site.fences = [...m.site.fences.filter((f) => !fencesOut.has(f.id)), ...structuredClone(v.add?.fences ?? [])];
  }
  for (const v of variants) for (const key of PARTS) {
    for (const [id, change] of Object.entries(v.patch?.[key] ?? {})) {
      const target = m[key].find((e) => e.id === id);
      if (!target) throw new Error(`Variant "${v.id}" patches unknown ${key} "${id}"`);
      const { openings, ...rest } = structuredClone(change);
      Object.assign(target, rest);
      for (const [oid, oc] of Object.entries(openings ?? {})) {
        const i = target.openings.findIndex((o) => o.id === oid);
        if (oc === null) { if (i >= 0) target.openings.splice(i, 1); }
        else if (i >= 0) Object.assign(target.openings[i], oc);
        else target.openings.push({ id: oid, ...oc });
      }
    }
    for (const id of v.remove?.[key] ?? []) if (!known[key].has(id)) throw new Error(`Variant "${v.id}" removes unknown ${key} "${id}"`);
  }
  for (const key of PARTS) if (gone[key].size) m[key] = m[key].filter((e) => !gone[key].has(e.id));
  const cuts = new Map();
  for (const v of variants) for (const [id, spans] of Object.entries(v.cut ?? {})) {
    if (!known.walls.has(id)) throw new Error(`Variant "${v.id}" cuts unknown walls "${id}"`);
    cuts.set(id, [...(cuts.get(id) ?? []), ...spans]);
  }
  if (cuts.size) m.walls = m.walls.flatMap((w) => (cuts.has(w.id) ? cutWall(w, cuts.get(w.id)) : [w]));
  return m;
}

const rectsOf = (r) => [r.rect, ...(r.rects ?? [])];
const inRect = ([a, b, c, d], x, y) => x >= a && x <= c && y >= b && y <= d;
export const roomAt = (model, x, y) => model.rooms.find((r) => rectsOf(r).some((q) => inRect(q, x, y)));
/** True under a roof, including doorways and closets that belong to no named room. */
export const indoors = (model, x, y) => !!roomAt(model, x, y) || model.floors.some((f) => f.ceiling && inRect(f.rect, x, y));

/** What to call a spot in the house: its room, or for a corner of floor that belongs to none, the room it opens into. */
export function placeName(model, x, y) {
  const r = roomAt(model, x, y);
  if (r || !indoors(model, x, y)) return r?.name ?? null;
  const near = model.rooms.flatMap((room) => rectsOf(room).map(([a, b, c, d]) => {
    const p = [Math.min(Math.max(x, a), c), Math.min(Math.max(y, b), d)];
    return { room, p, far: Math.hypot(p[0] - x, p[1] - y) };
  })).filter((n) => n.far < 9).sort((m, n) => m.far - n.far);
  const blocked = ([px, py]) => model.walls.some((w) => {
    const [n0, u0, n1, u1] = w.axis === 'x' ? [y, x, py, px] : [x, y, px, py];
    if ((n0 - w.at) * (n1 - w.at) >= 0) return false;
    const u = u0 + ((u1 - u0) * (w.at - n0)) / (n1 - n0);
    return u > w.span[0] && u < w.span[1] && !w.openings?.some((o) => o.type === 'opening' && u > o.span[0] && u < o.span[1]);
  });
  // Looked for a little past the edge of the room, where a wall between them would stand.
  return near.find(({ p, far }) => !blocked(p.map((v, i) => v + ((v - [x, y][i]) / (far || 1)) * 0.5)))?.room.name ?? 'Closet';
}

function standingHeight(model, ground) {
  const { deck } = model.site;
  const steps = model.items.filter((i) => i.type === 'landing' || i.type === 'brickStep');
  return (x, y) => {
    const room = roomAt(model, x, y);
    let z = room ? (room.floorZ ?? model.floorZ) : null;
    if (z == null) {
      // Thresholds between rooms count as house floor.
      const f = model.floors.find((q) => inRect(q.rect, x, y));
      if (f) z = f.z;
    }
    for (const d of z == null ? model.decks : []) {
      if (inRect(d.rect, x, y)) z = d.z;
      else if (d.steps && inRect(d.steps, x, y)) {
        const [, b, , e] = d.steps;
        const t = d.stepsTo === 'n' ? (y - b) / (e - b) : (e - y) / (e - b);
        z = d.z * (1 - t) - 0.3 * t;
      }
    }
    if (z == null && deck.parts.some((p) => inRect(p, x, y))) z = deck.z;
    if (z == null && inRect(deck.stairs.rect, x, y)) z = deck.z * (1 - (y - deck.stairs.rect[1]) / (deck.stairs.rect[3] - deck.stairs.rect[1]));
    if (z == null) z = ground.driveD(x, y) < 0.4 || ground.houseD(x, y) < 4 ? Math.max(-0.45, ground.height(x, y)) : ground.height(x, y);
    for (const s of steps) if (Math.hypot(s.pos[0] - x, s.pos[1] - y) < 1.9) z = Math.max(z, s.type === 'landing' ? 0.43 : 0.55);
    return Math.max(z, -3);
  };
}

function tint(group, M) {
  const cache = new Map();
  group.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    if (!cache.has(o.material)) {
      const c = o.material.clone();
      c.userData = o.material.userData;
      if (c.emissive) {
        c.color.lerp(new THREE.Color('#e9a73f'), 0.45);
        c.emissive.set('#e08a1e');
        c.emissiveIntensity = 0.13;
      }
      cache.set(o.material, c);
    }
    o.material = cache.get(o.material);
  });
}

/** One item on its own, without its snow, for the pictures in the catalog. */
export function buildItem(item, M) {
  const g = new THREE.Group();
  REGISTRY[item.type](g, item, M);
  const snow = [];
  g.traverse((o) => { if (o.userData.snow) snow.push(o); });
  for (const o of snow) { o.removeFromParent(); o.geometry?.dispose(); }
  g.rotation.y = yawFromFacing(item.facing ?? 180);
  return g;
}

/** Builds every mesh for a (possibly variant-merged) model. Geometry is authored in feet; `root` scales it to metres. */
export function buildModel(model, M, { highlight = false, reuse = null } = {}) {
  const root = new THREE.Group();
  root.name = 'cabin-model';
  root.scale.setScalar(FT);
  const roofGroup = new THREE.Group();
  roofGroup.name = 'roof-lift';
  root.add(roofGroup);

  // Terrain and forest take most of the build time, so they are kept while an option leaves the grounds alone.
  const siteKey = JSON.stringify([{ ...model.site, deck: null }, model.roofs.map((r) => [r.x, r.y]), model.decks, model.floors.filter((f) => f.variant).map((f) => f.rect)]);
  const site = reuse?.siteKey === siteKey ? reuse.site : buildSite(model, M);
  root.add(site.group);
  const deck = buildDeck(model.site, M);
  const paths = buildPaths(model, M, site.ground);
  root.add(deck.group, paths.group);
  const standZ = standingHeight(model, site.ground);
  const colliders = [...site.colliders];
  const obbs = [];
  const registry = [];
  const roofSnow = [];
  const lights = [];
  const rooms = new Map(model.rooms.map((r) => [r.id, r]));

  const ceilings = buildCeilings(model, M);
  roofGroup.add(ceilings.group);

  /** Height of what an item stands on: [with snow, without]. Only what a design puts on open ground follows the snow. */
  const floorAt = (item) => {
    const [x, y] = item.pos;
    const room = rooms.get(item.room);
    const fixed = item.floorZ ?? (room ? (room.floorZ ?? model.floorZ) : item.on === 'deck' ? model.site.deck.z : item.z != null && !item.placed ? model.floorZ : site.ground.driveD(x, y) < 0.5 ? model.site.driveway.z : null);
    if (fixed != null) return [fixed, fixed];
    if (!item.placed || site.ground.houseD(x, y) < 4) return Array(2).fill(Math.max(-0.45, site.ground.height(x, y)));
    return [site.ground.height(x, y), site.ground.height(x, y, false)];
  };

  const place = (raw, parentHouse, parentRoof) => {
    const item = ceilings.fit(raw);
    const build = REGISTRY[item.type];
    if (!build) throw new Error(`Unknown item type "${item.type}" (${item.id})`);
    const g = new THREE.Group();
    g.name = item.id;
    build(g, item, M);
    if (item.rod > 0.05) {
      const m = M.get(item.body === 'nickel' ? 'nickel' : 'iron');
      cyl(g, m, 0.05, 0.05, item.rod, 0, 0, 0, { seg: 10 });
      cyl(g, m, 0.12, 0.24, 0.16, 0, item.rod - 0.2, 0);
    }
    const snowBits = [];
    g.traverse((o) => { if (o.userData.snow) snowBits.push(o); });
    let snowGroup = null;
    const dryBits = [];
    g.traverse((o) => { if (o.userData.dry) dryBits.push(o); });
    const dryGroup = dryBits.length ? new THREE.Group() : null;
    if (dryGroup) { dryGroup.add(...dryBits); mergeStatic(dryGroup); }
    if (snowBits.length) {
      snowGroup = new THREE.Group();
      for (const s of snowBits) snowGroup.add(s);
      mergeStatic(snowGroup);
    }
    mergeStatic(g);
    if (snowGroup) g.add(snowGroup);
    if (dryGroup) g.add(dryGroup);
    const [x, y] = item.pos;
    const [floor, bare] = floorAt(item);
    const z = item.ceiling ? floor + model.ceilingHeight - (item.drop ?? 0) : floor + (item.z ?? 0);
    g.position.set(x, z, -y);
    g.rotation.y = yawFromFacing(item.facing ?? 180);
    (item.ceiling || item.lift ? parentRoof : parentHouse).add(g);
    registry.push({ obj: g, snow: snowGroup, dry: dryGroup, layer: item.layer ?? 'furnishings', item, raw: JSON.stringify(raw), heights: bare !== floor && [bare, floor].map((v) => v + (item.z ?? 0)) });
    if (item.light) lights.push({ item, z: z + (item.ceiling ? -1.1 : item.type === 'lampTable' ? 4.1 : 0) });
    if (!item.ceiling && !NO_BLOCK.has(item.type) && (item.z ?? 0) < 1.5) {
      const s = FOOTPRINT[item.type] ?? item.size;
      if (s) obbs.push({ cx: x, cy: y, hw: s[0] / 2, hd: (s[1] ?? s[0]) / 2, facing: item.facing ?? 180, layer: item.layer ?? 'furnishings', id: item.id });
    }
  };

  const homes = new Map();
  const own = (k, id) => model[k].filter((e) => (e.variant ?? 'base') === id);
  const ids = ['base', ...new Set(PARTS.flatMap((k) => model[k].map((e) => e.variant).filter(Boolean)))];
  for (const id of ids) {
    const sub = { ...model, ...Object.fromEntries(PARTS.map((k) => [k, own(k, id)])) };
    const house = new THREE.Group();
    const upper = new THREE.Group();
    const w = buildWalls(sub, M);
    house.add(w.group);
    colliders.push(...w.colliders);
    const B = new Batch();
    for (const f of sub.floors) B.box({ t: M.get(f.mat), n: M.c('#6f665a'), s: M.c('#6f665a'), e: M.c('#6f665a'), w: M.c('#6f665a') }, f.rect[0], f.rect[2], f.rect[1], f.rect[3], f.z - 0.5, f.z);
    house.add(B.build('floors'));
    const r = buildRoofs(sub, M, { vents: id === 'base', roofs: model.roofs, skylights: model.skylights });
    upper.add(r.group);
    roofSnow.push(r.snow);
    for (const item of sub.items) place(item, house, upper);
    if (highlight && id !== 'base') { tint(house, M); tint(upper, M); }
    root.add(house);
    roofGroup.add(upper);
    homes.set(id, [house, upper]);
  }
  root.add(buildChimney(model, M));

  const labels = model.rooms.map((r) => ({
    id: r.id, name: r.name, dims: r.dims, variant: r.variant,
    pos: toV3((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2, (r.floorZ ?? model.floorZ) + 3)
  }));

  return {
    root, roofGroup, site, floorAt, siteKey, registry, colliders, obbs, labels, lights, standZ,
    circles: site.circles,
    trees: site.trees,
    setDaylight: site.setDaylight,
    setSnow(on) {
      site.setSnow(on);
      for (const s of roofSnow) s.visible = on;
      for (const r of registry) {
        if (r.snow) r.snow.visible = on;
        if (r.dry) r.dry.visible = !on;
        if (r.heights) r.obj.position.y = r.heights[on ? 1 : 0];
      }
      deck.snow.visible = on;
      paths.set(on);
    },
    /** Swaps only the items that differ in `next`, a model whose house is the same as this one's. */
    updateItems(next) {
      const want = new Map(next.items.map((i) => [i.id, i]));
      const drop = (list, idOf, out) => { for (let k = list.length - 1; k >= 0; k--) if (out.has(idOf(list[k]))) list.splice(k, 1); };
      const out = new Set();
      for (const r of registry) {
        const i = want.get(r.item.id);
        if (i && JSON.stringify(i) === r.raw) want.delete(r.item.id);
        else {
          out.add(r.item.id);
          r.obj.removeFromParent();
          r.obj.traverse((o) => o.geometry?.dispose());
        }
      }
      drop(registry, (r) => r.item.id, out);
      drop(obbs, (b) => b.id, out);
      drop(lights, (l) => l.item.id, out);
      for (const i of want.values()) place(i, ...(homes.get(i.variant) ?? homes.get('base')));
    },
    /** Frees everything still attached. Grounds taken over by the next build have already moved to its root. */
    dispose() {
      root.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    }
  };
}

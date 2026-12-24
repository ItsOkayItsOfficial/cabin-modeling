import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyVariants, roomAt } from '../src/viewer/model.js';
import { makeGround } from '../src/viewer/terrain.js';
import { ceilingPlan } from '../src/viewer/ceilings.js';
import { exposedEnd, roofUnderside } from '../src/viewer/roof.js';
import { ceilingOptions, resolveOptions } from '../src/viewer/options.js';
import { LATITUDE, dayLength, sunPosition } from '../src/viewer/sun.js';

const base = JSON.parse(readFileSync(new URL('../model/baseline.json', import.meta.url)));
const wall = (id) => base.walls.find((w) => w.id === id);
const ft = (f, i = 0) => f + i / 12;
/** Clear distance between the facing surfaces of two parallel walls. */
const clear = (a, b) => Math.abs(wall(b).at - wall(a).at) - wall(a).t / 2 - wall(b).t / 2;
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(2)} ft, expected ${want.toFixed(2)}`);

test('rooms match the tape measurements on the sketches', () => {
  near(clear('ext_w', 'mas_closet'), ft(15, 2), 0.1, 'primary bedroom east-west');
  near(clear('ext_s', 'liv_s'), ft(15, 7), 0.1, 'primary bedroom north-south');
  near(clear('gst_closet', 'ext_e1'), ft(11, 9), 0.1, 'guest bedroom east-west');
  near(wall('liv_s').span[1] - 0.46, ft(19), 0.25, 'living room south wall');
});

test('openings sit inside their walls and do not overlap', () => {
  for (const w of base.walls) {
    let end = w.span[0];
    for (const o of [...w.openings].sort((a, b) => a.span[0] - b.span[0])) {
      assert.ok(o.span[0] >= end && o.span[1] > o.span[0] && o.span[1] <= w.span[1], `${w.id}:${o.id}`);
      assert.ok(o.head > o.sill, `${w.id}:${o.id} height`);
      end = o.span[1];
    }
  }
});

test('compass orientation matches the photo names', () => {
  const at = (id) => wall(id).at;
  assert.ok(at('ext_n') > at('ext_s') && at('gar_e') > at('gar_w'));
  assert.equal(base.site.driveway.west[0][1] > base.site.driveway.west.at(-1)[1], true, 'driveway runs south from the garage');
  assert.ok(base.site.deck.parts.every((p) => p[1] > at('ext_n')), 'deck is on the north side');
  assert.ok(base.chimney.base[0] < 0, 'chimney is on the west end');
  assert.ok(base.site.creek.path.every(([, y]) => y > 90), 'creek is north of the fence');
});

test('every room can be entered at its spawn point', () => {
  for (const r of base.rooms) assert.equal(roomAt(base, ...r.spawn.pos)?.id, r.id);
});

test('ground stays below the floors', () => {
  const g = makeGround(base);
  for (let x = 1; x < 38; x += 3) for (let y = 1; y < 32; y += 3) assert.ok(g.height(x, y) < base.floorZ - 1);
});

test('variants add, patch and remove without touching the baseline', () => {
  const before = JSON.stringify(base);
  const v = {
    id: 'demo',
    name: 'Demo',
    remove: { items: ['sofa'] },
    patch: { walls: { ext_n: { openings: { win_picture: { span: [13, 21] }, win_kitchen: null } } } },
    add: { items: [{ id: 'sofa_2', type: 'sofa', room: 'living', pos: [8, 22], size: [7, 3], color: '#888888' }] }
  };
  const m = applyVariants(base, [v]);
  assert.equal(m.items.some((i) => i.id === 'sofa'), false);
  assert.equal(m.items.find((i) => i.id === 'sofa_2').variant, 'demo');
  const ops = m.walls.find((w) => w.id === 'ext_n').openings;
  assert.deepEqual(ops.find((o) => o.id === 'win_picture').span, [13, 21]);
  assert.equal(ops.some((o) => o.id === 'win_kitchen'), false);
  assert.equal(JSON.stringify(base), before);
  assert.throws(() => applyVariants(base, [{ id: 'bad', patch: { walls: { nope: {} } } }]), /unknown walls "nope"/);
});

const load = (f) => JSON.parse(readFileSync(new URL(`../model/variants/${f}.json`, import.meta.url)));
const authored = ['remodel-walls-doors', 'western-extension', 'skylights-windows', 'kitchen-layouts', 'outdoor', 'finishes'].flatMap(load);
const defs = [...ceilingOptions(base, authored), ...authored];
const merge = (ids) => {
  const { active } = resolveOptions(defs, ids);
  return applyVariants(base, defs.filter((d) => active.includes(d.id)));
};

test('options resolve: one per choice, prerequisites and clashes hold back, then return', () => {
  const on = (ids) => resolveOptions(defs, ids).active;
  assert.deepEqual(on(['ceiling-living-open', 'ceiling-living-cottage']), ['ceiling-living-cottage']);
  assert.deepEqual(on(['extension-deck']), []);
  const both = resolveOptions(defs, ['door-west-glass', 'extension']);
  assert.deepEqual(both.active, ['extension']);
  assert.match(both.reasons.get('door-west-glass'), /Western extension/);
  assert.deepEqual(on(both.wanted.filter((id) => id !== 'extension')), ['door-west-glass']);
});

test('every pair of options merges into a sound model', () => {
  const before = JSON.stringify(base);
  const mounted = ['frame', 'barLight', 'closetRod'];
  const orphan = (m) => m.items.filter((i) => mounted.includes(i.type) && i.room).filter(({ pos: [x, y] }) => !m.walls.some((w) => {
    const [along, across] = w.axis === 'x' ? [x, y] : [y, x];
    return along >= w.span[0] && along <= w.span[1] && Math.abs(across - w.at) < w.t / 2 + 1.1;
  })).map((i) => i.id);
  const allowed = new Set(orphan(base));
  for (const a of defs) for (const b of defs) {
    const ids = [a.id, ...(a.needs ?? []), b.id, ...(b.needs ?? [])];
    const m = merge(ids);
    assert.deepEqual(orphan(m).filter((id) => !allowed.has(id)), [], `${ids}: left hanging`);
    for (const w of m.walls) {
      let end = w.span[0];
      for (const o of [...w.openings].sort((p, q) => p.span[0] - q.span[0])) {
        assert.ok(o.span[0] >= end - 1e-6 && o.span[1] <= w.span[1] + 1e-6, `${ids}: ${w.id}:${o.id}`);
        end = o.span[1];
      }
    }
    for (const { id, rect: [x0, y0, x1, y1] } of m.skylights) assert.ok(m.roofs.some((r) => !r.trusses && x0 > r.x[0] && x1 < r.x[1] && y0 > r.y[0] && y1 < r.y[1] && (y0 > r.ridgeY || y1 < r.ridgeY)), `${ids}: ${id} is not on one roof slope`);
    for (const r of m.rooms) assert.equal(roomAt(m, ...r.spawn.pos)?.id, r.id, `${ids}: ${r.id}`);
  }
  assert.equal(JSON.stringify(base), before);
});

test('removing a wall leaves the rest of its run standing', () => {
  const runs = merge(['wall-hall-closet']).walls.filter((w) => w.id.startsWith('hall_s'));
  assert.ok(runs.every((w) => w.span[1] <= 18.6 || w.span[0] >= 23));
  assert.ok(runs.some((w) => w.openings.some((o) => o.id === 'door_guest')));
});

test('extension rooms have the sizes written on the plan', () => {
  const m = merge(['extension']);
  const at = (id) => m.walls.find((w) => w.id === id);
  const gap = (a, b) => Math.abs(at(b).at - at(a).at) - at(a).t / 2 - at(b).t / 2;
  near(gap('x_w', 'x_part_n'), ft(14, 6), 0.1, 'bedroom east-west');
  near(gap('x_bed_s', 'x_n'), ft(17), 0.1, 'bedroom north-south');
  near(gap('x_closet_s', 'x_n'), ft(7), 0.45, 'closet north-south');
});

test('roof ends stay out of the rooms where two roofs meet', () => {
  const m = merge(['extension']);
  const outdoor = (r, x) => exposedEnd(r, x, m.roofs, r.y);
  const main = m.roofs.find((r) => r.x[0] === 0 && !r.trusses);
  for (const [a, b, fa] of outdoor(main, main.x[0])) assert.ok(!Number.isFinite(fa) || fa >= Math.min(...[a, b].map((y) => Math.min(...m.roofs.filter((r) => r.variant).map((r) => roofUnderside(r)(0, y))))), 'house gable starts above the hallway roof');
  assert.deepEqual(exposedEnd(base.roofs[0], base.roofs[0].x[0], base.roofs, base.roofs[0].y).map((e) => e[2]), [-Infinity, -Infinity], 'as-built gables are whole');
});

test('a removed wall joins equal ceilings and leaves a header between different ones', () => {
  const cell = (ids, x, y) => {
    const p = ceilingPlan(merge(ids));
    return p.cells.find((c) => x > p.xs[c.i] && x < p.xs[c.i + 1] && y > p.ys[c.j] && y < p.ys[c.j + 1]);
  };
  const both = ['wall-living-primary', 'wall-primary-hall', 'ceiling-living-open', 'ceiling-master-open'];
  assert.equal(cell(both, 8, 16.2).kind, 'open');
  assert.ok(cell(both.slice(0, 3), 8, 16.2).header);
  assert.ok(cell(['extension', 'ceiling-x_bed-open', 'ceiling-x_hall-open'], -14.8, 20).header);
});

test('without the coffee nook the kitchen ceiling ends on one line', () => {
  const p = ceilingPlan(merge(['wall-nook', 'ceiling-kitchen-cottage']));
  const south = new Map();
  for (const c of p.cells) if (c.kind === 'cottage') south.set(c.i, Math.min(south.get(c.i) ?? 99, p.ys[c.j]));
  assert.ok(Math.max(...south.values()) - Math.min(...south.values()) < 0.5, [...south.values()].join());
});

test('finishes from several options combine and leave the rest as built', () => {
  assert.deepEqual(Object.keys(merge(['siding-cedar', 'roof-seam-dark']).finish).sort(), ['roof', 'siding']);
  assert.deepEqual(merge(['extension']).finish, {});
});

test('sun follows the season, the clock and the compass', () => {
  near(sunPosition(355, 12).altitude, 90 - LATITUDE - 23.44, 0.1, 'winter noon');
  near(sunPosition(172, 13, 1).altitude, 90 - LATITUDE + 23.44, 0.1, 'summer noon, daylight time');
  near(sunPosition(355, 12).azimuth, 180, 0.1, 'noon is due south');
  assert.ok(sunPosition(172, 8, 1).azimuth < 90 && sunPosition(172, 19, 1).azimuth > 270, 'summer sun starts and ends north of east and west');
  const { rise, set } = dayLength(355);
  near(set - rise, 9.2, 0.15, 'shortest day');
  near(sunPosition(355, rise).altitude, 0, 0.01, 'sunrise is at the horizon');
});

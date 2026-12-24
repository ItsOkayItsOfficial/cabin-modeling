import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyVariants, roomAt } from '../src/viewer/model.js';
import { makeGround } from '../src/viewer/terrain.js';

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

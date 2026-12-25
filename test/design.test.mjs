import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { applyDesign, contentKey, emptyDesign, endReach, readDesign, toFile, wallReach } from '../src/design.js';
import { decodeDesign, designInAddress, encodeDesign, shareLink } from '../src/share.js';
import { DesignStore } from '../src/store.js';
import { ceilingOptions } from '../src/viewer/options.js';
import { findOpening, fixedReason, listParts } from '../src/viewer/edits.js';
import { STYLES } from '../src/viewer/openings.js';
import { CATALOG, catalogEntry } from '../src/viewer/catalog.js';
import { listItems } from '../src/viewer/items.js';
import { parseFt } from '../src/viewer/length.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../model/${p}`, import.meta.url)));
const base = read('baseline.json');
const authored = readdirSync(new URL('../model/variants', import.meta.url)).filter((f) => f.endsWith('.json')).flatMap((f) => read(`variants/${f}`));
const defs = [...ceilingOptions(base, authored), ...authored];
const design = (over = {}) => ({ ...emptyDesign('Test'), ...over, edits: { walls: {}, openings: {}, items: {}, ...over.edits } });
const build = (over) => applyDesign(base, defs, design(over));
const wall = (m, id) => m.walls.find((w) => w.id === id);
const near = (a, b, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test('moving a wall takes its room, joined walls and fixtures along and leaves the baseline alone', () => {
  const before = JSON.stringify(base);
  const { model, report } = build({ edits: { walls: { kit_s: { move: 2 } } } });
  assert.equal(JSON.stringify(base), before);
  assert.deepEqual(report.filter((r) => r.level !== 'note'), []);
  near(wall(model, 'kit_s').at, wall(base, 'kit_s').at + 2);
  const south = (m) => m.rooms.find((r) => r.id === 'kitchen').rect[1];
  near(south(model), south(base) + 2, 0.3);
});

test('walls stop where the house does, and say what stops them', () => {
  for (const { id, fixed } of listParts(base).walls) {
    if (fixed) continue;
    const { lo, hi } = wallReach(base, defs, design(), id);
    assert.ok(lo.at <= 0 && hi.at >= 0 && lo.why && hi.why, id);
  }
  const outside = build({ edits: { walls: { ext_n: { move: 3 } } } });
  assert.equal(outside.report[0].level, 'held');
  near(wall(outside.model, 'ext_n').at, wall(base, 'ext_n').at, 0);
});

test('random edits with random options keep openings inside their walls and apart', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 120; k++) {
    const options = defs.filter(() => rnd() < 0.2).map((d) => d.id);
    const parts = listParts(build({ options }).model);
    const any = (list) => list[Math.floor(rnd() * list.length)].id;
    const edits = { walls: {}, openings: {} };
    for (let i = 0; i < 3; i++) {
      edits.walls[any(parts.walls)] = { move: (rnd() - 0.5) * 10 };
      edits.openings[any(parts.openings)] = { move: (rnd() - 0.5) * 8, width: 1 + rnd() * 9 };
    }
    const { model } = build({ options, edits });
    for (const w of model.walls) {
      assert.ok(w.span[1] > w.span[0], `${k} ${w.id}`);
      let end = w.span[0];
      for (const o of [...w.openings].sort((a, b) => a.span[0] - b.span[0])) {
        assert.ok(o.span[0] >= end - 0.02 && o.span[1] <= w.span[1] + 0.02 && o.head > o.sill, `${k} ${w.id}:${o.id}`);
        end = o.span[1];
      }
    }
  }
});

test('an edit to something an option removes is kept, explained and comes back', () => {
  const edits = { walls: { mas_closet_n: { move: 0.15 } } };
  const gone = build({ options: ['wall-primary-closets'], edits });
  assert.match(gone.report.find((r) => r.id === 'mas_closet_n').text, /Taken away by/);
  assert.deepEqual(build({ edits }).report.filter((r) => r.kind === 'wall'), []);
  const needs = build({ edits: { openings: { x_slider: { width: 5 } } } });
  assert.match(needs.report[0].text, /Needs “Western extension”/);
});

test('a window can be widened and lowered, within its wall', () => {
  const { model } = build({ edits: { openings: { win_picture: { width: 10, sill: 1 } } } });
  const { opening } = findOpening(model, 'win_picture');
  near(opening.span[1] - opening.span[0], 10);
  near(opening.sill, 1);
  assert.equal(build({ edits: { openings: { win_picture: { width: 20 } } } }).report[0].level, 'partial');
});

test('the sample designs are valid and apply in full', () => {
  for (const f of readdirSync(new URL('../model/designs', import.meta.url))) {
    const got = readDesign(JSON.stringify(read(`designs/${f}`)), base, defs);
    assert.deepEqual([got.errors, got.warnings], [[], []]);
    assert.deepEqual(applyDesign(base, defs, got.design).report.filter((r) => r.level !== 'note'), []);
  }
});

test('bad designs are refused, unknown ids are kept', () => {
  const refuse = (change, re) => {
    const got = readDesign({ format: 'cabin-design', version: 1, name: 'x', ...change }, base, defs);
    assert.equal(got.design, null);
    assert.match(got.errors.join(' '), re);
  };
  refuse({ version: 99 }, /newer version/);
  refuse({ format: 'other' }, /not a cabin design/);
  refuse({ surprise: 1 }, /surprise/);
  refuse({ edits: { walls: { kit_s: { move: '3' } } } }, /number/);
  refuse({ edits: { walls: { kit_s: { move: 1e9 } } } }, /number/);
  refuse(JSON.parse('{"edits":{"walls":{"__proto__":{"move":1}}}}'), /not a valid id/);
  refuse({ options: ['<img>'] }, /not a valid id/);
  assert.equal(readDesign('{', base, defs).design, null);
  assert.equal(readDesign('null', base, defs).design, null);
  const got = readDesign({ format: 'cabin-design', version: 1, baseline: { id: base.id, rev: 'old' }, options: ['future'], edits: { walls: { attic: { move: 1 } } } }, base, defs);
  assert.equal(got.warnings.length, 3);
  assert.deepEqual([got.design.options, got.design.edits.walls], [['future'], { attic: { move: 1 } }]);
});

test('a design survives a link, and damaged links are refused', async () => {
  const d = design({ name: 'Größe & “x”', options: ['extension'], edits: { walls: { kit_s: { move: 1.25 } } } });
  const { link } = await shareLink(d, base, new URL('https://example.com/a/?q=1#old'));
  const back = readDesign(await designInAddress(new URL(link).hash), base, defs).design;
  assert.equal(contentKey(back), contentKey(d));
  assert.equal(back.name, d.name);
  assert.equal(await designInAddress('#other'), null);
  await assert.rejects(decodeDesign((await encodeDesign(d, base)).slice(0, 40)));
  await assert.rejects(decodeDesign('q123'));
  assert.equal((await shareLink(d, base, new URL('file:///x.html'))).link, null);
});

test('lengths can be typed the way people write them', () => {
  for (const [text, want] of [['12\' 6"', 12.5], ['12′ 6″', 12.5], ['12 6', 12.5], ['12.5', 12.5], ['6"', 0.5], ['6 in', 0.5], ['3ft', 3]]) near(parseFt(text), want, 0.001);
  assert.equal(parseFt('abc'), null);
});

/** Just enough of the viewer for the store. */
function fakeViewer() {
  const fns = [];
  return {
    baseModel: base, variantDefs: defs, design: emptyDesign(''), get hasDesign() { return true; },
    on(fn) { fns.push(fn); },
    setDesign(next, { label } = {}) {
      const before = this.design;
      this.design = next;
      for (const fn of fns) fn('design', { label, before });
    }
  };
}
const fakeStorage = () => {
  const m = new Map();
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const start = (storage) => { const viewer = fakeViewer(); const store = new DesignStore(viewer, storage); store.resume(); return { viewer, store }; };

test('changes are saved as they are made, undo steps back, and today stays untouched', () => {
  const storage = fakeStorage();
  const { viewer, store } = start(storage);
  assert.equal(store.current, null);
  viewer.setDesign({ ...viewer.design, options: ['extension'] }, { label: 'Extension' });
  viewer.setDesign({ ...viewer.design, edits: { ...viewer.design.edits, walls: { kit_s: { move: 1 } } } }, { label: 'Move wall' });
  const again = start(storage);
  assert.equal(contentKey(again.viewer.design), contentKey(viewer.design));
  assert.equal(store.step(-1), 'Move wall');
  assert.deepEqual(viewer.design.edits.walls, {});
  assert.equal(store.step(1), 'Move wall');
  store.duplicate();
  viewer.setDesign({ ...viewer.design, options: [] }, { label: 'x' });
  assert.deepEqual(store.list().map((e) => e.design.options.length).sort(), [0, 1]);
  store.open(null);
  assert.equal(viewer.design.options.length, 0);
  assert.equal(store.list().length, 2);
});

test('a received design never replaces one of your own', () => {
  const { viewer, store } = start(fakeStorage());
  viewer.setDesign({ ...viewer.design, options: ['extension'] }, { label: 'x' });
  const mine = viewer.design;
  store.receive({ ...design({ options: ['fire-pit'] }), name: mine.name });
  assert.equal(store.list().length, 2);
  assert.equal(new Set(store.list().map((e) => e.design.name)).size, 2);
  assert.equal(store.receive({ ...viewer.design }).known, true);
  assert.equal(store.list().length, 2);
  const back = store.remove(store.current);
  assert.equal(store.list().length, 1);
  back();
  assert.equal(store.list().length, 2);
});

test('without storage the app still works and says that nothing is kept', () => {
  const { viewer, store } = start({ length: 0, key: () => null, getItem: () => null, setItem() { throw new Error('full'); }, removeItem() {} });
  viewer.setDesign({ ...viewer.design, options: ['extension'] }, { label: 'x' });
  assert.ok(store.trouble);
  assert.equal(viewer.design.options.length, 1);
  assert.deepEqual(toFile(viewer.design, base).options, ['extension']);
});

const item = (m, id) => m.items.find((i) => i.id === id);
const items = (list, over = {}) => build({ ...over, edits: { items: list } });

test('items can be added, moved and removed, and the cabin itself is untouched', () => {
  const before = JSON.stringify(base);
  const { model, report } = items({ sofa: { removed: true }, bed_master: { pos: [9, 4.7] }, new_1: { type: 'sofa', pos: [7, 18.7], facing: 0, look: 'navy' } });
  assert.equal(JSON.stringify(base), before);
  assert.equal(item(model, 'sofa'), undefined);
  near(item(model, 'bed_master').pos[0], 9);
  assert.equal(item(model, 'new_1').color, catalogEntry('sofa').looks.find((l) => l.id === 'navy').set.color);
  assert.equal(item(model, 'new_1').room, 'living');
  assert.deepEqual(report.filter((r) => r.level !== 'note'), []);
});

test('furniture is kept out of walls and pictures are put on them, with a reason given', () => {
  const { model, report } = items({ new_1: { type: 'wardrobe', pos: [10, 16.4], facing: 180 }, new_2: { type: 'picture', pos: [8, 17.4], facing: 0, z: 4 } });
  assert.ok(Math.abs(item(model, 'new_1').pos[1] - 16.3) > 0.9);
  assert.ok(report.some((r) => r.id === 'new_1' && /clear a wall/.test(r.text)));
  near(item(model, 'new_2').pos[1], item(base, 'art_l2').pos[1], 0.1);
});

test('an item in a room that an option adds waits for that option', () => {
  const list = { new_1: { type: 'nightstand', pos: [-16, 24], room: 'x_bed' } };
  assert.ok(item(items(list, { options: ['extension'] }).model, 'new_1'));
  const off = items(list);
  assert.equal(item(off.model, 'new_1'), undefined);
  assert.match(off.report[0].text, /Western extension/);
});

test('fixtures can be taken out but not moved, and steps stay with their door', () => {
  assert.equal(item(items({ toilet_1: { removed: true } }).model, 'toilet_1'), undefined);
  const moved = items({ toilet_1: { pos: [20, 5] }, west_step: { removed: true } });
  assert.deepEqual(item(moved.model, 'toilet_1').pos, base.items.find((i) => i.id === 'toilet_1').pos);
  assert.ok(item(moved.model, 'west_step'));
  assert.deepEqual(moved.report.filter((r) => r.level === 'held').map((r) => r.id).sort(), ['toilet_1', 'west_step']);
});

test('every catalog item can be placed with any options', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 40; k++) {
    const list = {};
    CATALOG.forEach((e, n) => { list[`new_${n}`] = { type: e.id, pos: [rnd() * 44 - 2, rnd() * 34 - 1], facing: Math.floor(rnd() * 24) * 15, z: 4 }; });
    const { model } = items(list, { options: defs.filter(() => rnd() < 0.2).map((d) => d.id) });
    for (const i of model.items.filter((q) => q.added)) {
      assert.ok(i.pos.every(Number.isFinite) && Number.isFinite(i.facing), `${k} ${i.entry}`);
    }
  }
});

test('designs with items are version 2, others stay readable by older apps', async () => {
  const d = design({ edits: { items: { new_1: { type: 'spruce', pos: [72, -22], look: 'tall' }, sofa: { facing: 10 } } } });
  assert.equal(toFile(d, base).version, 2);
  assert.equal(toFile(design({ options: ['extension'] }), base).version, 1);
  const got = readDesign(await decodeDesign(await encodeDesign(d, base)), base, defs);
  assert.equal(contentKey(got.design), contentKey(d));
  const file = (list, version = 2) => readDesign({ format: 'cabin-design', version, edits: { items: list } }, base, defs);
  for (const bad of [{ new_1: { type: 'sofa' } }, { new_1: { pos: [1, 1] } }, { sofa: { type: 'sofa', pos: [1, 1] } }, { new_1: { type: 'sofa', pos: [1, 1e9] } }, { new_1: { type: 'sofa', pos: [1, 1], color: 'url(x)' } }, { sofa: { removed: true, facing: 3 } }]) assert.equal(file(bad).design, null, JSON.stringify(bad));
  assert.equal(file({ new_1: { type: 'sofa', pos: [1, 1] } }, 1).design, null);
  const later = file({ new_1: { type: 'pizza-oven', pos: [1, -9] } });
  assert.ok(later.design.edits.items.new_1 && later.warnings.length === 1);
  assert.doesNotThrow(() => applyDesign(base, defs, later.design));
});

const sound = (model, tag) => {
  for (const w of model.walls) {
    let end = w.span[0];
    for (const o of [...(w.openings ?? [])].sort((a, b) => a.span[0] - b.span[0])) {
      assert.ok(o.span[0] >= end - 0.02 && o.span[1] <= w.span[1] + 0.02 && o.head > o.sill, `${tag} ${w.id}:${o.id}`);
      end = o.span[1];
    }
  }
  for (const i of model.items) assert.ok(i.pos.every(Number.isFinite), `${tag} ${i.id}`);
};

test('every inside wall and every opening can be removed, and no outside wall', () => {
  for (const options of [[], ['extension']]) {
    const parts = listParts(build({ options }).model);
    for (const { id } of parts.walls) {
      const { model, report } = build({ options, edits: { walls: { [id]: { removed: true } } } });
      const fixed = fixedReason(parts.walls.find((p) => p.id === id).wall ?? wall(build({ options }).model, id));
      assert.equal(!wall(model, id), !fixed, id);
      assert.equal(report.some((r) => r.level === 'held'), !!fixed, id);
      sound(model, id);
    }
    for (const { id } of parts.openings) {
      const { model, report } = build({ options, edits: { openings: { [id]: { removed: true } } } });
      assert.equal(findOpening(model, id), null, id);
      assert.deepEqual(report.filter((r) => r.level !== 'note'), [], id);
    }
  }
});

test('what hangs on or is fixed to a removed wall goes with it, and furniture stays', () => {
  const { model, report } = build({ edits: { walls: { pbath_e: { removed: true } } } });
  const gone = base.items.filter((i) => !item(model, i.id)).map((i) => i.type);
  assert.ok(gone.includes('toilet') && gone.includes('vanity'));
  assert.ok(!gone.some((t) => /bed|dresser|chair/i.test(t)), gone.join());
  assert.match(report.find((r) => r.id === 'withwall').text, /toilet/);
});

test('every style fits an inside wall, and outside walls refuse the inside ones', () => {
  for (const s of STYLES) {
    const add = (on, at) => build({ edits: { openings: { new_1: { wall: on, type: s.id, at } } } });
    const inner = add('liv_s', 5);
    assert.deepEqual(inner.report.filter((r) => r.level === 'held'), [], s.id);
    assert.equal(findOpening(inner.model, 'new_1').opening.type, s.type);
    assert.equal(!!findOpening(add('ext_n', 24.5).model, 'new_1'), s.where !== 'inside', s.id);
  }
});

test('an added opening goes where asked, keeps clear of others and leaves with its wall', () => {
  const put = { wall: 'ext_w', type: 'casement', at: 14, width: 3, sill: 2, head: 6 };
  const { model } = build({ edits: { openings: { new_1: put } } });
  const { opening } = findOpening(model, 'new_1');
  near((opening.span[0] + opening.span[1]) / 2, 14, 0.6);
  near(opening.sill, 2);
  const crowd = build({ edits: { openings: { new_1: { ...put, at: 8 } } } });
  assert.equal(crowd.report[0].level, 'partial');
  sound(crowd.model, 'crowd');
  const gone = build({ edits: { walls: { liv_s: { removed: true } }, openings: { new_1: { wall: 'liv_s', type: 'cased', at: 5 } } } });
  assert.match(gone.report.find((r) => r.id === 'new_1').text, /comes back with the wall/);
});

test('removing and adding combine with any options', () => {
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const any = (list) => list[Math.floor(rnd() * list.length)];
  for (let k = 0; k < 150; k++) {
    const options = defs.filter(() => rnd() < 0.2).map((d) => d.id);
    const parts = listParts(build({ options }).model);
    const edits = { walls: {}, openings: {} };
    for (let i = 0; i < 3; i++) edits.walls[any(parts.walls).id] = rnd() < 0.5 ? { removed: true } : { move: (rnd() - 0.5) * 6 };
    for (let i = 0; i < 2; i++) edits.openings[any(parts.openings).id] = { removed: true };
    for (let i = 0; i < 4; i++) edits.openings[`new_${i}`] = { wall: any(parts.walls).id, type: any(STYLES).id, at: rnd() * 60 - 20 };
    const { model, report } = build({ options, edits });
    sound(model, k);
    for (let i = 0; i < 4; i++) assert.ok(findOpening(model, `new_${i}`) || report.some((r) => r.id === `new_${i}` && r.level === 'held'), `${k} new_${i} was dropped without a word`);
  }
});

test('removals and new openings are version 3, checked, and survive a link', async () => {
  const d = design({ edits: { walls: { liv_s: { removed: true } }, openings: { win_pbath: { removed: true }, new_1: { wall: 'ext_w', type: 'casement', at: 14, look: 'black' } } } });
  assert.equal(toFile(d, base).version, 3);
  assert.equal(toFile(design({ edits: { walls: { kit_s: { move: 1 } } } }), base).version, 1);
  const got = readDesign(await decodeDesign(await encodeDesign(d, base)), base, defs);
  assert.equal(contentKey(got.design), contentKey(d));
  const file = (edits, version = 3) => readDesign({ format: 'cabin-design', version, edits }, base, defs);
  for (const openings of [{ new_1: { type: 'panel', at: 3 } }, { new_1: { wall: 'liv_s', type: 'panel' } }, { new_1: { wall: 'liv_s', at: 3 } }, { win_pbath: { wall: 'ext_s', type: 'panel', at: 3 } }, { win_pbath: { removed: true, width: 3 } }, { new_1: { wall: 'liv_s', type: 'panel', at: 1e9 } }]) assert.equal(file({ openings }).design, null, JSON.stringify(openings));
  assert.equal(file({ walls: { liv_s: { removed: true, move: 1 } } }).design, null);
  assert.equal(file({ walls: { liv_s: { removed: true } } }, 2).design, null);
  assert.equal(file({ openings: { new_1: { wall: 'liv_s', type: 'panel', at: 3, hinge: 'up' } } }).warnings.length, 1);
  const later = file({ openings: { new_1: { wall: 'liv_s', type: 'porthole', at: 5 } } });
  assert.ok(later.design && later.warnings.length === 1);
  assert.match(applyDesign(base, defs, later.design).report[0].text, /porthole/);
});

test('an inside wall is made shorter and longer from either end, within what its openings and neighbours allow', () => {
  const run = (walls, id, more = {}) => { const got = build({ edits: { walls, ...more } }); return { ...got, span: wall(got.model, id).span }; };
  const was = wall(base, 'liv_s').span;
  near(run({ liv_s: { end: -4 } }, 'liv_s').span[1], was[1] - 4);
  // Too far: it stops, says so, and never cuts an opening, old or new.
  const nook = run({ nook_w: { start: 60 } }, 'nook_w');
  near(nook.span[1] - nook.span[0], 1);
  assert.ok(nook.report.some((r) => r.id === 'nook_w' && r.part === 'end' && /south end/.test(r.text)));
  const added = run({ liv_s: { end: -60 } }, 'liv_s', { openings: { new_1: { wall: 'liv_s', type: 'panel', at: 12 } } });
  const o = findOpening(added.model, 'new_1').opening;
  assert.ok(o.span[1] <= added.span[1] && added.report.some((r) => /opening added/.test(r.text)));
  // Longer: into the next wall, not through it.
  const longer = run({ linen_n: { end: 60 } }, 'linen_n');
  assert.ok(longer.span[1] > wall(base, 'linen_n').span[1] + 1);
  const next = longer.model.walls.filter((w) => w.axis === 'y' && Math.abs(w.at - w.t / 2 - longer.span[1]) < 0.15);
  assert.ok(next.length, 'reaches the next wall');
  // Outside walls stay.
  assert.deepEqual(run({ ext_n: { end: -4 } }, 'ext_n').span, wall(base, 'ext_n').span);
  // Every reported limit is one the design really reaches.
  for (const { id, fixed } of listParts(base).walls) if (!fixed) for (const e of [0, 1]) {
    const l = endReach(base, defs, design(), id, e);
    assert.ok(l.inner <= l.s * l.from + 0.01 && l.outer >= l.s * l.from - 0.01 && l.whyInner && l.whyOuter, id);
    for (const v of [l.inner, l.outer]) near(wall(build({ edits: { walls: { [id]: { [e ? 'end' : 'start']: l.s * v - l.from } } } }).model, l.wall).span[e], l.s * v);
  }
});

test('a wall can be moved and shortened at once, and what hung on the part taken off is noted', () => {
  const { model } = build({ edits: { walls: { nook_w: { move: -0.2, end: -1 } } } });
  near(wall(model, 'nook_w').at, wall(base, 'nook_w').at - 0.2);
  near(wall(model, 'nook_w').span[1], wall(base, 'nook_w').span[1] - 1);
  const less = build({ edits: { walls: { liv_s: { end: -60 } } } });
  const gone = base.items.filter((i) => !less.model.items.some((q) => q.id === i.id));
  assert.ok(gone.length && less.report.some((r) => r.level === 'note' && /shorter or longer/.test(r.text)));
});

test('wall lengths are version 4, survive a link, and the sample opens the entry to the hall', async () => {
  const raw = read('designs/open-entry.cabin.json');
  const { design: d, warnings } = readDesign(raw, base, defs);
  assert.deepEqual(warnings, []);
  assert.equal(toFile(d, base).version, 4);
  assert.equal(contentKey(readDesign(await decodeDesign(await encodeDesign(d, base)), base, defs).design), contentKey(d));
  assert.equal(readDesign({ ...raw, version: 3 }, base, defs).design, null);
  assert.equal(readDesign({ ...raw, edits: { walls: { liv_s: { removed: true, end: 1 } } } }, base, defs).design, null);
  assert.equal(readDesign({ ...raw, edits: { walls: { liv_s: { end: 'x' } } } }, base, defs).design, null);
  const { model, report } = applyDesign(base, defs, d);
  assert.deepEqual(report.filter((r) => r.level !== 'note'), []);
  const [bath, coat] = [wall(model, 'x_bath_n'), wall(model, 'x_coat_w')];
  near(bath.span[1], coat.at + coat.t / 2);
});

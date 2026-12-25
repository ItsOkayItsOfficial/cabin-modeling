/** The saved-design format: reading, checking and applying (see docs/DESIGN_FORMAT.md). No browser code, so the command line checker shares it. */
import { applyVariants } from './viewer/model.js';
import { resolveOptions } from './viewer/options.js';
import { applyEdits, baseId } from './viewer/edits.js';
import { endLimits, plannedOpenings } from './viewer/wallends.js';
import { catalogEntry } from './viewer/catalog.js';
import { endOf, facesOf, styleOf } from './viewer/openings.js';

export const FORMAT = 'cabin-design';
/**
 * Version 2 added `edits.items`; version 3 added removing walls and openings, and adding openings;
 * version 4 added making walls longer and shorter. A design is written in the oldest version that can hold it, so older
 * copies of the app can open it.
 */
export const VERSION = 4;
export const NAME_MAX = 80;
const NOTES_MAX = 2000;
export const TEXT_MAX = 1024 * 1024;

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const RESERVED = new Set(['constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const okId = (id) => typeof id === 'string' && ID.test(id) && !RESERVED.has(id);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const round = (v) => Math.round(v * 1e4) / 1e4;

const FIELDS = {
  walls: { move: [-60, 60], start: [-60, 60], end: [-60, 60] },
  added: { at: [-60, 120], width: [0.5, 20], sill: [0, 8], head: [1, 10] },
  openings: { move: [-60, 60], width: [0.5, 20], sill: [0, 8], head: [1, 10] }
};

/** Where things can stand, in feet from the south-west corner of the house. */
export const GROUNDS = { x: [-60, 120], y: [-125, 95] };
/** Ids of things a design adds. Nothing in the cabin or in an option starts this way. */
export const NEW = 'new_';

// Control characters, and the ones that reorder text on screen.
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
export const cleanName = (s) => String(s).replace(/\n/g, ' ').replace(HIDDEN, '').trim().slice(0, NAME_MAX).trim();

/** Short fingerprint of the as-built model, to notice designs made for an earlier version of it. */
export function baselineRev(base) {
  const s = JSON.stringify([base.walls, base.rooms, base.floors, base.roofs, base.items]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const emptyDesign = (name = 'Untitled design') => ({ name, notes: '', options: [], edits: { walls: {}, openings: {}, items: {} } });
export const editCount = (d) => Object.values(d.edits).reduce((n, list) => n + Object.keys(list).length, 0);
export const isBlank = (d) => !d.options.length && !editCount(d);

const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
const settled = (o) => sorted(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, sorted(v)])));
/** Two designs with the same content give the same text, whatever their names. */
export const contentKey = (d) => JSON.stringify([[...d.options].sort(), settled(d.edits.walls), settled(d.edits.openings), settled(d.edits.items)]);
/** True when nothing but items differs, so the house itself need not be rebuilt. */
export const sameHouse = (a, b) => contentKey({ ...a, edits: { ...a.edits, items: {} } }) === contentKey({ ...b, edits: { ...b.edits, items: {} } });

/** The object that is stored, shared and exported. */
export function toFile(d, base) {
  const items = Object.keys(d.edits.items).length > 0;
  const rebuilt = [...Object.values(d.edits.walls), ...Object.values(d.edits.openings)].some((e) => e.removed || e.type);
  const resized = Object.values(d.edits.walls).some((e) => e.start !== undefined || e.end !== undefined);
  const out = { format: FORMAT, version: resized ? 4 : rebuilt ? 3 : items ? 2 : 1, name: d.name };
  if (d.notes) out.notes = d.notes;
  out.baseline = { id: base.id, rev: baselineRev(base) };
  out.options = [...d.options];
  out.edits = { walls: sorted(d.edits.walls), openings: sorted(d.edits.openings) };
  if (items) out.edits.items = sorted(d.edits.items);
  return out;
}

/**
 * Checks a design from outside. `errors` mean it cannot be used; `warnings` are worth telling, and nothing they
 * mention is dropped. `source` is JSON text or a parsed object.
 */
export function readDesign(source, base, defs) {
  const errors = [];
  const warnings = [];
  const fail = (text) => ({ design: null, errors: [text], warnings });
  let raw = source;
  if (typeof source === 'string') {
    if (source.length > TEXT_MAX) return fail('This file is too large to be a cabin design.');
    try { raw = JSON.parse(source); } catch { return fail('This is not a readable design: the text is not valid JSON.'); }
  }
  if (!isObject(raw) || raw.format !== FORMAT) return fail(`This is not a cabin design (“format” should be "${FORMAT}").`);
  if (!Number.isInteger(raw.version) || raw.version < 1) return fail('“version” should be a whole number, starting at 1.');
  if (raw.version > VERSION) return fail(`This design was made with a newer version of the app (format ${raw.version}; this app reads up to ${VERSION}). Open it with the latest version.`);
  const extra = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) errors.push(`${where}“${k.slice(0, 40)}” is not a known field.`); };
  extra(raw, ['format', 'version', 'name', 'notes', 'baseline', 'options', 'edits'], '');

  const design = emptyDesign('');
  if (raw.name !== undefined && typeof raw.name !== 'string') errors.push('“name” should be text.');
  design.name = cleanName(typeof raw.name === 'string' ? raw.name : '') || 'Untitled design';
  if (raw.notes !== undefined && typeof raw.notes !== 'string') errors.push('“notes” should be text.');
  else design.notes = (raw.notes ?? '').replace(HIDDEN, '').slice(0, NOTES_MAX);

  if (raw.baseline !== undefined) {
    if (!isObject(raw.baseline)) errors.push('“baseline” should be an object.');
    else {
      extra(raw.baseline, ['id', 'rev'], 'baseline: ');
      if (raw.baseline.id !== undefined && raw.baseline.id !== base.id) warnings.push('This design was made for a different house model. Parts may not match.');
      else if (raw.baseline.rev !== undefined && raw.baseline.rev !== baselineRev(base)) warnings.push('The model of today’s cabin has been updated since this design was made. Check that the changes still fit.');
    }
  }

  const options = raw.options ?? [];
  if (!Array.isArray(options)) errors.push('“options” should be a list of option ids.');
  else if (options.length > 300) errors.push('“options” has too many entries.');
  else {
    const known = new Set(defs.map((d) => d.id));
    for (const id of options) {
      if (!okId(id)) errors.push(`options: ${JSON.stringify(id)?.slice(0, 60)} is not a valid id.`);
      else if (!design.options.includes(id)) {
        design.options.push(id);
        if (!known.has(id)) warnings.push(`Option “${id}” does not exist in this version of the app. It is kept, but has no effect.`);
      }
    }
    const { reasons, wanted } = resolveOptions(defs, design.options);
    for (const id of design.options) if (known.has(id)) {
      const d = defs.find((e) => e.id === id);
      if (reasons.has(id)) warnings.push(`Option “${id}” is waiting: ${reasons.get(id)}.`);
      else if (!wanted.includes(id)) warnings.push(`Option “${id}” is replaced by a later one of the same kind (“${d.choice}”).`);
    }
  }

  const edits = raw.edits ?? {};
  if (!isObject(edits)) errors.push('“edits” should be an object.');
  else {
    extra(edits, ['walls', 'openings', 'items'], 'edits: ');
    if (edits.items !== undefined && raw.version < 2) errors.push('“edits.items” needs "version": 2.');
    const parts = knownParts(base, defs);
    for (const kind of ['walls', 'openings']) {
      const list = edits[kind] ?? {};
      if (!isObject(list)) { errors.push(`edits.${kind} should be an object.`); continue; }
      if (Object.keys(list).length > 300) { errors.push(`edits.${kind} has too many entries.`); continue; }
      for (const [id, change] of Object.entries(list)) {
        const where = `edits.${kind}.${id.slice(0, 64)}: `;
        if (!okId(id)) { errors.push(`${where}not a valid id.`); continue; }
        if (!isObject(change)) { errors.push(`${where}should be an object.`); continue; }
        const added = kind === 'openings' && change.type !== undefined;
        const fields = added ? FIELDS.added : FIELDS[kind];
        if ((added || change.removed !== undefined) && raw.version < 3) { errors.push(`${where}${added ? 'adding an opening' : '“removed”'} needs "version": 3.`); continue; }
        if (kind === 'walls' && (change.start !== undefined || change.end !== undefined) && raw.version < 4) { errors.push(`${where}“start” and “end” need "version": 4.`); continue; }
        extra(change, [...Object.keys(fields), ...(added ? ['wall', 'type', 'look', 'hinge', 'swing'] : ['removed'])], where);
        const clean = {};
        if (added) readAdded(id, change, clean, { where, parts, errors, warnings, base, defs });
        for (const [f, [lo, hi]] of Object.entries(fields)) {
          const v = change[f];
          if (v === undefined) continue;
          if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) errors.push(`${where}“${f}” should be a number from ${lo} to ${hi} (feet).`);
          else clean[f] = round(v);
        }
        if (clean.sill !== undefined && clean.head !== undefined && clean.head <= clean.sill) errors.push(`${where}“head” should be above “sill”.`);
        if (change.removed !== undefined && !added) {
          if (change.removed !== true) errors.push(`${where}“removed” can only be true.`);
          else if (Object.keys(clean).length) errors.push(`${where}“removed” cannot be combined with other changes.`);
          else clean.removed = true;
        }
        if (Object.keys(clean).length) design.edits[kind][id] = clean;
        if (!added && !parts[kind].has(id)) warnings.push(`${where}this cabin has no such part. The change is kept, but has no effect.`);
      }
    }
    readItems(edits.items ?? {}, design.edits.items, { parts, errors, warnings, extra });
  }
  return { design: errors.length ? null : design, errors, warnings };
}

/** The words of an added opening; its numbers are read with the others. */
function readAdded(id, change, clean, { where, parts, errors, warnings, base, defs }) {
  if (!id.startsWith(NEW)) errors.push(`${where}the id of something new should start with “${NEW}”. For an opening already in the cabin, leave out “type”.`);
  else if (parts.openings.has(id)) errors.push(`${where}an option already uses this id. Choose another.`);
  for (const f of ['wall', 'type', 'look', 'hinge', 'swing']) {
    const v = change[f];
    if (v === undefined) { if (f === 'wall') errors.push(`${where}needs the “wall” it goes in.`); }
    else if (!okId(v)) errors.push(`${where}“${f}” is not a valid id.`);
    else clean[f] = v;
  }
  if (change.at === undefined) errors.push(`${where}needs “at”, the middle of the opening along the wall.`);
  const s = styleOf(clean.type);
  const wall = [...base.walls, ...defs.flatMap((d) => d.add?.walls ?? [])].find((w) => baseId(w.id) === clean.wall);
  if (clean.type && !s) warnings.push(`${where}this version of the app has no “${clean.type}” among its windows and doors. It is kept, but not shown.`);
  if (clean.wall && !wall) warnings.push(`${where}this cabin has no wall “${clean.wall}”. The opening is kept, but not shown.`);
  if (s && clean.look && !s.looks.some((l) => l.id === clean.look)) warnings.push(`${where}“${s.id}” has no look “${clean.look}”.${s.looks.length ? ` The first one, “${s.looks[0].id}”, is shown.` : ''}`);
  if (s?.type !== 'window' && s && change.sill !== undefined) warnings.push(`${where}“sill” only affects windows.`);
  if (wall && clean.hinge && !endOf(wall.axis, clean.hinge)) warnings.push(`${where}“hinge” should be ${wall.axis === 'x' ? '“w” or “e”' : '“s” or “n”'} for this wall.`);
  if (wall && clean.swing && !facesOf(wall.axis).includes(clean.swing)) warnings.push(`${where}“swing” should be “${facesOf(wall.axis).join('” or “')}” for this wall.`);
}

function readItems(list, out, { parts, errors, warnings, extra }) {
  if (!isObject(list)) { errors.push('edits.items should be an object.'); return; }
  if (Object.keys(list).length > 300) { errors.push('edits.items has too many entries.'); return; }
  for (const [id, change] of Object.entries(list)) {
    const where = `edits.items.${id.slice(0, 64)}: `;
    if (!okId(id)) { errors.push(`${where}not a valid id.`); continue; }
    if (!isObject(change)) { errors.push(`${where}should be an object.`); continue; }
    const added = id.startsWith(NEW);
    if (!added && change.type !== undefined) { errors.push(`${where}the id of something new should start with “${NEW}”. For something already in the cabin, leave out “type”.`); continue; }
    extra(change, added ? ['type', 'pos', 'facing', 'size', 'look', 'z', 'room'] : ['pos', 'facing', 'z', 'removed'], where);
    const clean = {};
    const number = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
    const word = (f) => {
      if (change[f] === undefined) return;
      if (!okId(change[f])) errors.push(`${where}“${f}” is not a valid id.`);
      else clean[f] = change[f];
    };
    if (added) {
      if (change.type === undefined) errors.push(`${where}needs a “type” from the catalog.`);
      if (change.pos === undefined) errors.push(`${where}needs a “pos”.`);
      word('type');
    }
    if (change.pos !== undefined) {
      const p = change.pos;
      if (!Array.isArray(p) || p.length !== 2 || !number(p[0], ...GROUNDS.x) || !number(p[1], ...GROUNDS.y)) errors.push(`${where}“pos” should be [x, y], with x from ${GROUNDS.x.join(' to ')} and y from ${GROUNDS.y.join(' to ')} (feet).`);
      else clean.pos = p.map(round);
    }
    if (change.facing !== undefined) {
      if (!number(change.facing, -360, 360)) errors.push(`${where}“facing” should be a number from -360 to 360 (degrees).`);
      else clean.facing = round((change.facing + 360) % 360);
    }
    if (change.z !== undefined) {
      if (!number(change.z, 0, 12)) errors.push(`${where}“z” should be a number from 0 to 12 (feet).`);
      else clean.z = round(change.z);
    }
    if (change.size !== undefined && added) {
      if (!Array.isArray(change.size) || change.size.length !== 2 || !change.size.every((v) => number(v, 0.5, 20))) errors.push(`${where}“size” should be [width, depth], each from 0.5 to 20 (feet).`);
      else clean.size = change.size.map(round);
    }
    if (added) { word('look'); word('room'); }
    if (change.removed !== undefined && !added) {
      if (change.removed !== true) errors.push(`${where}“removed” can only be true.`);
      else if (clean.pos || clean.facing !== undefined || clean.z !== undefined) errors.push(`${where}“removed” cannot be combined with other changes.`);
      else clean.removed = true;
    }
    if (Object.keys(clean).length) out[id] = clean;
    if (added && clean.type) {
      const e = catalogEntry(clean.type);
      if (!e) warnings.push(`${where}this version of the app has no “${clean.type}” in its catalog. It is kept, but not shown.`);
      else {
        if (clean.look && !e.looks.some((l) => l.id === clean.look)) warnings.push(`${where}“${clean.type}” has no look “${clean.look}”. ${e.looks.length ? `The first one, “${e.looks[0].id}”, is shown.` : 'It has only one.'}`);
        const off = clean.size && [e.wide ?? [e.size[0], e.size[0]], e.round ? [0, 99] : e.deep ?? [e.size[1], e.size[1]]].some(([lo, hi], k) => clean.size[k] < lo - 0.001 || clean.size[k] > hi + 0.001);
        if (off) warnings.push(`${where}that size is outside what “${clean.type}” allows. The nearest allowed size is shown.`);
        if (clean.z !== undefined && e.where !== 'wall') warnings.push(`${where}“z” only affects things that hang on a wall.`);
      }
      if (clean.room && !parts.rooms.has(clean.room)) warnings.push(`${where}this cabin has no room “${clean.room}”. The item is kept, but not shown.`);
    } else if (!added && !parts.items.has(id)) warnings.push(`${where}this cabin has no such item. The change is kept, but has no effect.`);
  }
}

/** Every wall, opening, item and room that exists in the house or in any option, with the options that bring it. */
export function knownParts(base, defs) {
  const parts = { walls: new Map(), openings: new Map(), items: new Map(), rooms: new Map() };
  const add = (kind, id, from) => {
    if (!parts[kind].has(id)) parts[kind].set(id, []);
    if (from) parts[kind].get(id).push(from);
    else parts[kind].set(id, ['']);
  };
  for (const [walls, from] of [[base.walls, ''], ...defs.map((d) => [d.add?.walls ?? [], d.name])]) for (const w of walls) {
    add('walls', baseId(w.id), from);
    for (const o of w.openings ?? []) add('openings', o.id, from);
  }
  for (const kind of ['items', 'rooms']) {
    for (const e of base[kind]) add(kind, e.id, '');
    for (const d of defs) for (const e of d.add?.[kind] ?? []) add(kind, e.id, d.name);
  }
  for (const d of defs) for (const p of Object.values(d.patch?.walls ?? {})) for (const [id, o] of Object.entries(p.openings ?? {})) if (o && !parts.openings.has(id)) add('openings', id, d.name);
  return parts;
}

const takes = (d, kind, id, base) => {
  if (kind === 'items' || kind === 'rooms') return !!d.remove?.[kind]?.includes(id);
  if (kind === 'walls') return d.remove?.walls?.includes(id) || !!d.cut?.[id];
  const wall = base.walls.find((w) => w.openings?.some((o) => o.id === id))?.id;
  return Object.values(d.patch?.walls ?? {}).some((p) => p.openings?.[id] === null) || (wall && takes(d, 'walls', wall, base));
};

/** Builds the model a design describes. `report` lists the edits that could not be carried out in full, and why. */
export function applyDesign(base, defs, design) {
  const { active, reasons, wanted } = resolveOptions(defs, design.options);
  const on = defs.filter((d) => active.includes(d.id));
  const model = applyVariants(base, on);
  const plain = editCount(design) ? structuredClone(model) : model;
  let parts;
  const report = applyEdits(model, design.edits, (kind, id) => {
    parts ??= knownParts(base, defs);
    const from = parts[kind].get(id);
    if (!from) return 'This cabin has no such part.';
    const gone = on.filter((d) => takes(d, kind, id, base)).map((d) => `“${d.name}”`);
    if (gone.length) return `Taken away by ${gone.join(' and ')}. The change comes back when that is turned off.`;
    const needs = from.filter(Boolean).map((n) => `“${n}”`);
    return needs.length ? `Needs ${needs.join(' or ')}. The change comes back when that is turned on.` : 'It is not part of this design at the moment.';
  });
  return { model, plain, report, active, reasons, wanted };
}

/** How far a wall can go in this design, in all: `[south or west, north or east]` from its place before editing, and what stops it. */
export function wallReach(base, defs, design, id) {
  const go = (move) => {
    const { report } = applyDesign(base, defs, { ...design, edits: { ...design.edits, walls: { ...design.edits.walls, [id]: { ...design.edits.walls[id], move } } } });
    const r = report.find((e) => e.kind === 'wall' && e.id === id && !e.part);
    if (!r) return { at: move, why: '' };
    return r.level === 'held' ? { at: 0, why: r.text } : { at: r.got, why: r.why };
  };
  return { lo: go(-60), hi: go(60) };
}

/** Where an end of a wall (0 west or south, 1 east or north) can go in this design, as `endLimits`, with `from`: where it stands before editing. */
export function endReach(base, defs, design, id, e) {
  const { [e ? 'end' : 'start']: _, ...rest } = design.edits.walls[id] ?? {};
  const openings = Object.fromEntries(Object.entries(design.edits.openings).filter(([, o]) => !o.type));
  const { model, plain } = applyDesign(base, defs, { ...design, edits: { walls: { ...design.edits.walls, [id]: rest }, openings, items: {} } });
  const lim = endLimits(model, id, e, plannedOpenings(design.edits, (type) => styleOf(type)?.width));
  return lim && { ...lim, from: plain.walls.find((w) => w.id === lim.wall).span[e] };
}

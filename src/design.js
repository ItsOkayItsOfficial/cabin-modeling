/** The saved-design format: reading, checking and applying (see docs/DESIGN_FORMAT.md). No browser code, so the command line checker shares it. */
import { applyVariants } from './viewer/model.js';
import { resolveOptions } from './viewer/options.js';
import { applyEdits, baseId } from './viewer/edits.js';

export const FORMAT = 'cabin-design';
export const VERSION = 1;
export const NAME_MAX = 80;
const NOTES_MAX = 2000;
export const TEXT_MAX = 1024 * 1024;

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const RESERVED = new Set(['constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const okId = (id) => typeof id === 'string' && ID.test(id) && !RESERVED.has(id);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const round = (v) => Math.round(v * 1e4) / 1e4;

const FIELDS = {
  walls: { move: [-60, 60] },
  openings: { move: [-60, 60], width: [0.5, 20], sill: [0, 8], head: [1, 10] }
};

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

export const emptyDesign = (name = 'Untitled design') => ({ name, notes: '', options: [], edits: { walls: {}, openings: {} } });
export const editCount = (d) => Object.keys(d.edits.walls).length + Object.keys(d.edits.openings).length;
export const isBlank = (d) => !d.options.length && !editCount(d);

const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
/** Two designs with the same content give the same text, whatever their names. */
export const contentKey = (d) => JSON.stringify([[...d.options].sort(), sorted(d.edits.walls), sorted(d.edits.openings)]);

/** The object that is stored, shared and exported. */
export function toFile(d, base) {
  const out = { format: FORMAT, version: VERSION, name: d.name };
  if (d.notes) out.notes = d.notes;
  out.baseline = { id: base.id, rev: baselineRev(base) };
  out.options = [...d.options];
  out.edits = { walls: sorted(d.edits.walls), openings: sorted(d.edits.openings) };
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
    extra(edits, Object.keys(FIELDS), 'edits: ');
    const parts = knownParts(base, defs);
    for (const [kind, fields] of Object.entries(FIELDS)) {
      const list = edits[kind] ?? {};
      if (!isObject(list)) { errors.push(`edits.${kind} should be an object.`); continue; }
      if (Object.keys(list).length > 300) { errors.push(`edits.${kind} has too many entries.`); continue; }
      for (const [id, change] of Object.entries(list)) {
        const where = `edits.${kind}.${id.slice(0, 64)}: `;
        if (!okId(id)) { errors.push(`${where}not a valid id.`); continue; }
        if (!isObject(change)) { errors.push(`${where}should be an object.`); continue; }
        extra(change, Object.keys(fields), where);
        const clean = {};
        for (const [f, [lo, hi]] of Object.entries(fields)) {
          const v = change[f];
          if (v === undefined) continue;
          if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) errors.push(`${where}“${f}” should be a number from ${lo} to ${hi} (feet).`);
          else clean[f] = round(v);
        }
        if (clean.sill !== undefined && clean.head !== undefined && clean.head <= clean.sill) errors.push(`${where}“head” should be above “sill”.`);
        if (Object.keys(clean).length) design.edits[kind][id] = clean;
        if (!parts[kind].has(id)) warnings.push(`${where}this cabin has no such part. The change is kept, but has no effect.`);
      }
    }
  }
  return { design: errors.length ? null : design, errors, warnings };
}

/** Every wall and opening that exists in the house or in any option, with the options that bring it. */
export function knownParts(base, defs) {
  const parts = { walls: new Map(), openings: new Map() };
  const add = (kind, id, from) => {
    if (!parts[kind].has(id)) parts[kind].set(id, []);
    if (from) parts[kind].get(id).push(from);
    else parts[kind].set(id, ['']);
  };
  for (const [walls, from] of [[base.walls, ''], ...defs.map((d) => [d.add?.walls ?? [], d.name])]) for (const w of walls) {
    add('walls', baseId(w.id), from);
    for (const o of w.openings ?? []) add('openings', o.id, from);
  }
  for (const d of defs) for (const p of Object.values(d.patch?.walls ?? {})) for (const [id, o] of Object.entries(p.openings ?? {})) if (o && !parts.openings.has(id)) add('openings', id, d.name);
  return parts;
}

const takes = (d, kind, id, base) => {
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
    const { report } = applyDesign(base, defs, { ...design, edits: { ...design.edits, walls: { ...design.edits.walls, [id]: { move } } } });
    const r = report.find((e) => e.kind === 'wall' && e.id === id);
    if (!r) return { at: move, why: '' };
    return r.level === 'held' ? { at: 0, why: r.text } : { at: r.got, why: r.why };
  };
  return { lo: go(-60), hi: go(60) };
}

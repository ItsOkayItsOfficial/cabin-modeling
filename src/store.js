/**
 * Saved designs. Everything is written to this browser's storage as soon as it changes, so there is nothing unsaved to
 * lose. Today's cabin is not one of them: changing something while it is open starts a new design.
 */
import { cleanName, contentKey, emptyDesign, isBlank, readDesign, toFile } from './design.js';

const PREFIX = 'cabin-modeling:design:';
const CURRENT = 'cabin-modeling:current';
const HISTORY = 200;

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
const content = ({ options, edits }) => ({ options, edits });

export class DesignStore {
  constructor(viewer, storage) {
    this.viewer = viewer;
    this.storage = storage;
    this.entries = new Map(); // id → {id, updated, design} or {id, updated, error}
    this.current = null; // null is today's cabin
    this.histories = new Map();
    this.listeners = new Set();
    this.trouble = '';
    this.load();
    viewer.on((type, detail) => {
      if (type === 'design' && detail.label) this.commit(viewer.design, detail.label, detail.before);
    });
    globalThis.addEventListener?.('storage', (e) => this.onOtherTab(e));
  }

  on(fn) { this.listeners.add(fn); }
  emit(type, detail) { for (const fn of this.listeners) fn(type, detail); }

  // ---------- storage ----------
  try(fn) {
    try {
      const out = fn(this.storage);
      return out;
    } catch {
      this.trouble = 'This browser is not letting the app save. Export your design as a file before you leave.';
      return null;
    }
  }

  parse(id, text) {
    let box = null;
    try { box = JSON.parse(text); } catch { /* reported below */ }
    const { design, errors } = readDesign(box?.design ?? null, this.viewer.baseModel, this.viewer.variantDefs);
    const updated = Number(box?.updated) || 0;
    // An unreadable one is listed and left as it is, so a newer version of the app can still open it.
    return design ? { id, updated, design } : { id, updated, error: errors[0], name: cleanName(box?.design?.name ?? '') || 'Unreadable design' };
  }

  load() {
    this.entries.clear();
    if (!this.storage) this.try(() => { throw new Error('no storage'); });
    this.try((s) => {
      for (let i = 0; i < s.length; i++) {
        const key = s.key(i);
        if (key.startsWith(PREFIX)) this.entries.set(key.slice(PREFIX.length), this.parse(key.slice(PREFIX.length), s.getItem(key)));
      }
    });
  }

  write(entry) {
    this.try((s) => {
      s.setItem(PREFIX + entry.id, JSON.stringify({ updated: entry.updated, design: toFile(entry.design, this.viewer.baseModel) }));
      this.trouble = '';
    });
  }

  point(id) {
    this.current = id;
    this.try((s) => (id ? s.setItem(CURRENT, id) : s.removeItem(CURRENT)));
  }

  onOtherTab(e) {
    if (e.key === null) this.load();
    else if (e.key?.startsWith(PREFIX)) {
      const id = e.key.slice(PREFIX.length);
      if (e.newValue === null) this.entries.delete(id);
      else this.entries.set(id, this.parse(id, e.newValue));
    } else return;
    const now = this.entries.get(this.current);
    if (this.current && !now?.design) {
      // Deleted elsewhere: what is on screen is kept as a design of its own.
      const kept = this.viewer.design;
      this.point(null);
      if (!isBlank(kept)) this.add(kept);
    } else if (now && contentKey(now.design) !== contentKey(this.viewer.design)) {
      this.record(now.design, 'Changed in another tab');
      this.viewer.setDesign(now.design);
    }
    this.emit('list');
  }

  // ---------- designs ----------
  list() {
    return [...this.entries.values()].sort((a, b) => b.updated - a.updated);
  }

  get entry() {
    return this.entries.get(this.current) ?? null;
  }

  freeName(wanted) {
    const names = new Set([...this.entries.values()].map((e) => e.design?.name ?? e.name));
    if (wanted && !names.has(wanted)) return wanted;
    const stem = wanted ? wanted.replace(/ \d+$/, '').slice(0, 70) : 'My design';
    for (let n = wanted ? 2 : 1; ; n++) if (!names.has(`${stem} ${n}`)) return `${stem} ${n}`;
  }

  add(design) {
    const entry = { id: newId(), updated: Date.now(), design };
    this.entries.set(entry.id, entry);
    this.histories.set(entry.id, { steps: [{ ...content(design), label: '' }], at: 0 });
    this.write(entry);
    this.point(entry.id);
    this.emit('list');
    return entry;
  }

  /** Brings the last design back after a refresh. */
  resume() {
    const id = this.try((s) => s.getItem(CURRENT));
    if (id && this.entries.get(id)?.design) this.open(id);
  }

  open(id) {
    const entry = id ? this.entries.get(id) : null;
    if (id && !entry?.design) return;
    this.point(id);
    this.viewer.setDesign(entry?.design ?? emptyDesign());
    if (id && !this.histories.has(id)) this.histories.set(id, { steps: [{ ...content(entry.design), label: '' }], at: 0 });
    this.emit('list');
  }

  create() {
    this.viewer.setDesign(this.add(emptyDesign(this.freeName())).design);
  }

  duplicate() {
    const { design } = this.viewer;
    const copy = { ...structuredClone(design), name: this.freeName(this.entry ? cleanName(`${design.name.slice(0, 72)} copy`) : '') };
    this.viewer.setDesign(this.add(copy).design);
  }

  rename(name) {
    const { entry } = this;
    const clean = cleanName(name);
    if (!entry || !clean || clean === entry.design.name) return;
    entry.design = { ...entry.design, name: clean };
    entry.updated = Date.now();
    this.viewer.design = entry.design;
    this.write(entry);
    this.emit('list');
  }

  /** Deletes a design and returns a function that brings it back. */
  remove(id) {
    const entry = this.entries.get(id);
    const raw = this.try((s) => s.getItem(PREFIX + id));
    const wasOpen = this.current === id;
    this.entries.delete(id);
    this.try((s) => s.removeItem(PREFIX + id));
    if (wasOpen) this.open(null);
    this.emit('list');
    return () => {
      this.entries.set(id, entry);
      if (entry.design) this.write(entry);
      else if (raw) this.try((s) => s.setItem(PREFIX + id, raw));
      if (wasOpen) this.open(id);
      this.emit('list');
    };
  }

  /** Adds a design from a link or file. The one that was open is already saved, and stays as it is. */
  receive(design) {
    const same = this.list().find((e) => e.design && e.design.name === design.name && contentKey(e.design) === contentKey(design));
    if (same) { this.open(same.id); return { name: same.design.name, known: true }; }
    const entry = this.add({ ...design, name: this.freeName(design.name) });
    this.viewer.setDesign(entry.design);
    return { name: entry.design.name, known: false };
  }

  // ---------- undo ----------
  record(design, label) {
    const h = this.histories.get(this.current) ?? { steps: [], at: -1 };
    h.steps = [...h.steps.slice(0, h.at + 1), { ...content(design), label }].slice(-HISTORY);
    h.at = h.steps.length - 1;
    this.histories.set(this.current, h);
  }

  save(design) {
    const { entry } = this;
    entry.design = design;
    entry.updated = Date.now();
    this.write(entry);
  }

  commit(design, label, before) {
    if (contentKey(design) === contentKey(before)) return;
    if (!this.current) {
      const named = { ...design, name: this.freeName() };
      this.viewer.design = named;
      const entry = this.add(named);
      this.histories.set(entry.id, { steps: [{ ...content(before), label: '' }], at: 0 });
      this.record(named, label);
      this.emit('started', named.name);
    } else {
      this.record(design, label);
      this.save(design);
    }
    this.emit('list');
  }

  get undoLabel() {
    const h = this.histories.get(this.current);
    return h && h.at > 0 ? h.steps[h.at].label : null;
  }

  get redoLabel() {
    const h = this.histories.get(this.current);
    return h && h.at < h.steps.length - 1 ? h.steps[h.at + 1].label : null;
  }

  step(by) {
    const label = by < 0 ? this.undoLabel : this.redoLabel;
    if (label === null) return null;
    const h = this.histories.get(this.current);
    h.at += by;
    const { options, edits } = h.steps[h.at];
    const design = { ...this.entry.design, options, edits };
    this.save(design);
    this.viewer.setDesign(design);
    this.emit('list');
    return label;
  }
}

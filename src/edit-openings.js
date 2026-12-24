/** The edit panel's part for adding windows and doors, and for changing their style. */
import { el } from './ui.js';
import { NEW } from './design.js';
import { STYLES, STYLE_GROUPS, endsOf, facesOf, styleOf } from './viewer/openings.js';
import { addOpening, freeStretches } from './viewer/openwalls.js';
import { baseId, findOpening, isExterior } from './viewer/edits.js';
import { formatFt } from './viewer/length.js';

const NS = 'http://www.w3.org/2000/svg';
const COMPASS = { n: 'north', s: 'south', e: 'east', w: 'west' };
const round = (v) => Math.round(v * 1e4) / 1e4;

/** A small front view of a style. */
function picture(s) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 84');
  svg.setAttribute('aria-hidden', 'true');
  const put = (x, y, w, h, c = '') => {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, class: c })) r.setAttribute(k, v);
    svg.append(r);
  };
  const k = Math.min(9.4, 84 / s.width);
  const [w, h] = [s.width * k, (s.head - s.sill) * k];
  const [x, y] = [50 - w / 2, 78 - s.head * k];
  put(0, 78, 100, 1, 'floor');
  const leaf = (lx, lw, glass) => { put(lx, y, lw, h, 'leaf'); if (glass) put(lx + 3, y + 3, lw - 6, glass * h - 6, 'pane'); };
  if (s.group === 'Windows') {
    put(x - 2, y - 2, w + 4, h + 4, 'frame');
    const n = s.set.bay ? Math.max(1, Math.round(s.width / s.set.bay)) : s.set.panels ?? 2;
    for (let i = 0; i < n; i++) {
      const [px, pw] = [x + (w / n) * i + 1, w / n - 2];
      if (s.id === 'double-hung') { put(px, y, pw, h / 2 - 1.2, 'pane'); put(px, y + h / 2 + 1.2, pw, h / 2 - 1.2, 'pane'); }
      else if (s.set.grid) for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) put(px + (pw / 3) * c + 0.7, y + (h / 4) * r + 0.7, pw / 3 - 1.4, h / 4 - 1.4, 'pane');
      else put(px + (s.set.sash ? 1 : 0), y + (s.set.sash ? 1 : 0), pw - (s.set.sash ? 2 : 0), h - (s.set.sash ? 2 : 0), 'pane');
      if (s.id === 'awning') put(px + pw / 2 - 3, y + h - 4, 6, 1.6, 'pull');
      if (s.id === 'casement') put(i ? px + 2 : px + pw - 4, y + h / 2 - 3, 1.8, 7, 'pull');
    }
    return svg;
  }
  put(x - 3, y - 3, w + 6, h + 3, s.id === 'plain' ? 'bare' : 'frame');
  put(x, y, w, h, 'gap');
  if (s.id === 'panel') { leaf(x, w); put(x + 4, y + 5, w - 8, h * 0.45, 'line'); put(x + 4, y + h * 0.6, w - 8, h * 0.32, 'line'); }
  if (s.id === 'flush') leaf(x, w);
  if (s.id === 'half-glass') { leaf(x, w, 0.55); put(x + 4, y + h * 0.62, w - 8, h * 0.3, 'line'); }
  if (s.id === 'glazed') leaf(x, w, 1);
  if (s.id === 'french' || s.id === 'double') for (const i of [0, 1]) { leaf(x + (w / 2) * i + 0.5, w / 2 - 1, s.id === 'french' ? 1 : 0); if (s.id === 'double') { put(x + (w / 2) * i + 4, y + 5, w / 2 - 8, h * 0.45, 'line'); put(x + (w / 2) * i + 4, y + h * 0.6, w / 2 - 8, h * 0.32, 'line'); } }
  if (s.id === 'sliding-glass') for (const i of [0, 1]) put(x + (w / 2) * i + 1.5, y + 2, w / 2 - 3, h - 4, 'pane');
  if (s.id === 'barn') { put(x - w * 0.55, y - 5, w * 1.6, 1.6, 'pull'); leaf(x - w * 0.55, w * 0.95); }
  if (s.id === 'pocket') leaf(x, w * 0.3);
  if (s.id === 'folding') for (let i = 0; i < 4; i++) leaf(x + (w / 4) * i + 0.4, w / 4 - 0.8);
  if (['panel', 'flush', 'half-glass', 'glazed'].includes(s.id)) put(x + w - 5, y + h * 0.52, 2, 4, 'pull');
  return svg;
}

export function openingTools(viewer, { change, announce }) {
  const model = () => viewer.designed;
  let group = STYLE_GROUPS[0];
  const edits = () => viewer.design.edits.openings;

  /** The values an added opening ends up with once it is fitted to its wall, or null when there is no space. */
  function fitted(id, edit, without) {
    const m = structuredClone(model());
    for (const w of m.walls) if (w.openings) w.openings = w.openings.filter((o) => o.id !== id && o.id !== without);
    if (!m.walls.some((w) => baseId(w.id) === edit.wall)) return null;
    addOpening(m, id, edit, new Set());
    const hit = findOpening(m, id);
    return hit && written(edit, hit.opening);
  }

  /** An added opening as the design file holds it: only what differs from its style. */
  function written(edit, o) {
    const s = styleOf(edit.type);
    const out = { wall: edit.wall, type: edit.type, at: round((o.span[0] + o.span[1]) / 2) };
    const put = (k, v, usual) => { if (Math.abs(v - usual) > 0.004) out[k] = round(v); };
    put('width', o.span[1] - o.span[0], s.width);
    if (s.type === 'window') put('sill', o.sill, s.sill);
    put('head', o.head, s.head);
    for (const k of ['look', 'hinge', 'swing']) if (edit[k]) out[k] = edit[k];
    return out;
  }

  const newId = () => {
    const used = new Set([...Object.keys(edits()), ...model().walls.flatMap((w) => (w.openings ?? []).map((o) => o.id))]);
    for (let n = 1; ; n++) if (!used.has(NEW + n)) return NEW + n;
  };

  const styleName = (s) => (/opening$/i.test(s.name) ? s.name : `${s.name} ${s.group === 'Windows' ? 'window' : 'door'}`).toLowerCase();

  /** Adds a style to a wall near `at`. Returns the new id, or null. */
  function add(wall, s, at, from = {}) {
    if (Object.keys(edits()).length >= 300) { announce('A design can hold 300 changed openings. Remove some first.'); return null; }
    const id = newId();
    const edit = fitted(id, { wall, type: s.id, at, ...(s.looks.length && { look: s.looks[0].id }), ...from });
    if (!edit) { announce(`There is no space for this ${styleName(s)} on this wall`); return null; }
    change({ [id]: edit }, `Add ${styleName(s)}`);
    announce(`${styleName(s)} added, ${formatFt(edit.width ?? s.width)} wide. Drag it along the wall, or drag its edges to resize it`);
    return id;
  }

  /** Gives an opening another style in the same place. Returns the id it has afterwards. */
  function restyle(id, s) {
    const { wall: w, opening: o } = findOpening(model(), id);
    const old = edits()[id]?.type ? edits()[id] : null;
    const was = old && styleOf(old.type);
    const alike = (was?.group ?? (o.type === 'window' ? 'Windows' : 'Doors')) === s.group;
    const width = Math.min(Math.max(o.span[1] - o.span[0], s.wide[0]), s.wide[1]);
    const next = old ? id : newId();
    const look = s.looks.some((l) => l.id === old?.look) ? old.look : s.looks[0]?.id;
    const edit = fitted(next, {
      wall: old?.wall ?? baseId(w.id), type: s.id, at: (o.span[0] + o.span[1]) / 2, width,
      ...(alike && { head: o.head, ...(s.type === 'window' && { sill: o.sill }) }), ...(look && { look }),
      ...(s.hinge && old?.hinge && { hinge: old.hinge }), ...(s.swing && old?.swing && { swing: old.swing })
    }, id);
    if (!edit) { announce(`There is no space for this ${styleName(s)} here`); return null; }
    change(old ? { [id]: edit } : { [id]: { removed: true }, [next]: edit }, `Change to ${styleName(s)}`);
    return next;
  }

  /** Style cards for a wall. `choose` gets the style. */
  function catalog(wallId, { title, room, choose, close, current }) {
    const outside = isExterior(model().walls.find((w) => baseId(w.id) === wallId));
    const widest = room ?? Math.max(0, ...freeStretches(model(), wallId).map((g) => g.hi - g.lo));
    const grid = el('div', { class: 'cards styles' });
    const about = el('p', { class: 'fine' });
    const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Kind of opening' });
    const usual = 'Sizes are common ones to start from. You can resize it afterwards.';
    const fill = () => {
      for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.textContent === group));
      const list = STYLES.filter((s) => s.group === group && (!outside || s.where === 'any'));
      grid.replaceChildren(...list.map((s) => {
        const fits = widest >= s.wide[0] - 0.001;
        const b = el('button', { type: 'button', 'aria-disabled': fits ? null : 'true', 'aria-pressed': current === s.id ? 'true' : null, title: fits ? s.about : `Needs ${formatFt(s.wide[0])} of free wall`, onclick: () => (fits ? choose(s) : announce(`This one needs ${formatFt(s.wide[0])} of free wall. There is ${formatFt(widest)}`)) }, el('span', { text: s.name }));
        b.prepend(picture(s));
        if (!fits) b.append(el('small', { text: `needs ${formatFt(s.wide[0])}` }));
        return b;
      }));
      const missing = outside && group === 'Doors' ? ' Barn, pocket and folding doors and open doorways are for inside walls.' : '';
      const none = !list.some((s) => widest >= s.wide[0] - 0.001);
      about.textContent = (none ? `There is no space on this wall${widest > 0.1 ? `: the longest free stretch is ${formatFt(widest)}` : ''}. Make an opening on it smaller, or remove one, then try again.` : usual) + missing;
      about.classList.toggle('note', none);
    };
    tabs.append(...STYLE_GROUPS.map((g) => el('button', { type: 'button', class: 'line', text: g, onclick: () => { group = g; fill(); } })));
    if (current) group = styleOf(current).group;
    fill();
    return [el('div', { class: 'acts' }, el('button', { type: 'button', class: 'line', text: '‹ Back', onclick: close })), el('p', { class: 'lead', text: title }), tabs, about, grid];
  }

  /** Look, hinge side and swing of an added opening. */
  function choices(id) {
    const edit = edits()[id];
    if (!edit?.type) return [];
    const s = styleOf(edit.type);
    const { wall: w, opening: o } = findOpening(model(), id);
    const set = (props, label) => change({ [id]: { ...edits()[id], ...props } }, label);
    const out = [];
    if (s.looks.length > 1) {
      const now = s.looks.some((l) => l.id === edit.look) ? edit.look : s.looks[0].id;
      out.push(el('fieldset', { class: 'looks' }, el('legend', { text: s.type === 'window' || s.type === 'slider' ? 'Frame color' : 'Color' }), ...s.looks.map((l) => {
        const swatch = el('span', { class: 'swatch' });
        swatch.style.background = l.swatch;
        return el('button', { type: 'button', class: 'line', 'aria-pressed': String(l.id === now), onclick: () => set({ look: l.id }, 'Change color') }, swatch, l.name);
      })));
    }
    const pair = (legend, letters, now, key, word) => el('fieldset', { class: 'looks' }, el('legend', { text: legend }), ...letters.map((c) => el('button', { type: 'button', class: 'line', text: word(COMPASS[c]), 'aria-pressed': String(c === now), onclick: () => set({ [key]: c }, `Change ${legend.toLowerCase()}`) })));
    const cap = (t) => t[0].toUpperCase() + t.slice(1);
    if (s.hinge) out.push(pair({ barn: 'Slides to', pocket: 'Slides into the wall' }[s.id] ?? 'Hinges', endsOf(w.axis), endsOf(w.axis)[o.hinge === 'lo' ? 0 : 1], 'hinge', cap));
    if (s.swing) out.push(pair(s.id === 'barn' ? 'Hangs on the side' : 'Opens to', facesOf(w.axis), o.swing, 'swing', cap));
    return out;
  }

  return { add, restyle, catalog, choices, written };
}

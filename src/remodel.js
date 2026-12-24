/** The Remodel panel: one collapsible section per option group. It only talks to `viewer.setVariants`. */
import { el } from './ui.js';
import { CEILING_KINDS } from './viewer/options.js';

const SECTIONS = [
  ['ceilings', 'Ceilings', 'Open rafters removes the attic crawlspace over that room and shows the roof framing. Low cottage beams keep the ceiling height.'],
  ['light', 'Skylights and windows', 'Under a flat ceiling a skylight gets a boxed shaft; under open rafters it sits between them.'],
  ['walls', 'Remove walls', 'Furniture and pictures that depend on the wall go with it.'],
  ['doors', 'Doors', null],
  ['kitchen', 'Kitchen', null],
  ['finishes', 'Finishes', null],
  ['outdoor', 'Outdoors', null],
  ['extension', 'Western extension', 'Optional proposal, drawn from the preliminary plan.'],
  ['other', 'Other proposals', null]
];
const MIXED = 'mixed';
export const ENGINEER_NOTE = 'These are visual studies. Opening ceilings, moving or removing walls and adding on are structural changes: have an engineer review them first. The model does not know which walls carry load.';

export function mountRemodel(viewer, announce, close) {
  const defs = viewer.variantDefs;
  const groupOf = (d) => (SECTIONS.some(([g]) => g === d.group) ? d.group : 'other');
  let opened = 'ceilings';
  let syncs = [];

  const apply = (off, on, msg) => {
    viewer.setVariants([...viewer.wanted.filter((id) => !off.includes(id)), ...on], msg);
    announce(msg);
  };

  function checkbox(d) {
    const id = `opt-${d.id}`;
    const why = el('span', { class: 'why' });
    const input = el('input', { type: 'checkbox', id, onchange: (e) => apply([d.id], e.target.checked ? [d.id] : [], `${d.name} ${e.target.checked ? 'on' : 'off'}`) });
    syncs.push(() => {
      const reason = viewer.reasons.get(d.id);
      input.checked = viewer.wanted.includes(d.id) && !reason;
      input.disabled = !!reason;
      why.textContent = reason ?? '';
    });
    return el('div', { class: 'row' }, input, el('label', { for: id }, document.createTextNode(d.name), el('small', { text: d.summary ?? '' }), why));
  }

  function select(choice, options) {
    const id = `opt-${choice}`;
    const ids = options.map((d) => d.id);
    const { choiceLabel, asBuilt, group } = options[0];
    const hint = el('small');
    const why = el('span', { class: 'why' });
    const input = el('select', { id, onchange: (e) => {
      const d = options.find((o) => o.id === e.target.value);
      apply(ids, d ? [d.id] : [], `${choiceLabel}: ${d?.name ?? asBuilt ?? 'as built'}`);
    } }, el('option', { value: '', text: asBuilt ?? 'As built' }), ...options.map((d) => el('option', { value: d.id, text: d.name })));
    const row = el('div', { class: 'pick' }, el('label', { for: id, text: choiceLabel }), input, hint, why);
    syncs.push(() => {
      const reason = options.map((d) => viewer.reasons.get(d.id)).find(Boolean);
      const current = options.find((d) => viewer.activeVariants.includes(d.id));
      input.value = current?.id ?? '';
      input.disabled = !!reason;
      hint.textContent = group === 'ceilings' ? '' : current?.summary ?? '';
      why.textContent = reason ?? '';
      // Ceilings of rooms that do not exist yet would only be noise.
      if (group === 'ceilings') row.hidden = !!reason;
    });
    return row;
  }

  function allCeilings() {
    const ceilings = defs.filter((d) => d.group === 'ceilings');
    const kindOf = (d) => CEILING_KINDS.find((k) => d.id.endsWith(`-${k.kind}`)).kind;
    const usable = () => ceilings.filter((d) => !viewer.reasons.has(d.id));
    const mixed = el('option', { value: MIXED, text: 'Mixed', hidden: true });
    const input = el('select', { id: 'opt-all-ceilings', onchange: (e) => {
      const kind = e.target.value;
      apply(usable().map((d) => d.id), usable().filter((d) => kindOf(d) === kind).map((d) => d.id), `All ceilings: ${e.target.selectedOptions[0].text}`);
    } }, el('option', { value: '', text: 'As built' }), ...CEILING_KINDS.map((k) => el('option', { value: k.kind, text: k.name })), mixed);
    syncs.push(() => {
      const rooms = new Set(usable().map((d) => d.choice)).size;
      const on = usable().filter((d) => viewer.activeVariants.includes(d.id));
      const kinds = new Set(on.map(kindOf));
      input.value = !on.length ? '' : kinds.size === 1 && on.length === rooms ? [...kinds][0] : MIXED;
    });
    return el('div', { class: 'pick' }, el('label', { for: 'opt-all-ceilings' }, el('strong', { text: 'All rooms' })), input);
  }

  function section([group, title, intro]) {
    const mine = defs.filter((d) => groupOf(d) === group);
    if (!mine.length) return null;
    const count = el('small');
    const box = el('details', { name: 'remodel', class: 'group', ontoggle: (e) => { if (e.target.open) opened = group; else if (opened === group) opened = null; } }, el('summary', {}, document.createTextNode(title), count));
    box.open = opened === group;
    if (intro) box.append(el('p', { text: intro }));
    if (group === 'ceilings') box.append(allCeilings());
    const done = new Set();
    for (const d of mine) {
      if (!d.choice) box.append(checkbox(d));
      else if (!done.has(d.choice)) {
        done.add(d.choice);
        box.append(select(d.choice, mine.filter((o) => o.choice === d.choice)));
      }
    }
    const notes = mine.flatMap((d) => d.assumptions ?? []);
    if (notes.length) box.append(el('details', { class: 'notes' }, el('summary', { text: `Assumptions (${notes.length})` }), el('ul', {}, ...notes.map((a) => el('li', { text: a })))));
    syncs.push(() => {
      const n = mine.filter((d) => viewer.activeVariants.includes(d.id)).length;
      count.textContent = n ? `${n} on` : '';
    });
    return box;
  }

  const sync = () => syncs.forEach((f) => f());

  function content(history) {
    syncs = [history.sync];
    const title = el('h2');
    const tint = el('input', { type: 'checkbox', id: 'opt-highlight', onchange: (e) => viewer.setHighlight(e.target.checked) });
    const reset = el('button', { type: 'button', text: 'Clear all', onclick: () => { viewer.setVariants([], 'Clear options'); announce('All options off'); } });
    syncs.push(() => {
      tint.checked = !!viewer.highlight;
      reset.hidden = !viewer.wanted.length;
      title.textContent = viewer.activeVariants.length ? `Remodel · ${viewer.activeVariants.length} on` : 'Remodel';
    });
    const out = [
      el('div', { class: 'head' }, title, reset, ...history.buttons, el('button', { type: 'button', 'aria-label': 'Close remodel panel', text: '✕', onclick: close })),
      ...SECTIONS.map(section).filter(Boolean),
      el('div', { class: 'row' }, tint, el('label', { for: 'opt-highlight' }, document.createTextNode('Highlight added parts'), el('small', { text: 'Tints what the options add.' }))),
      el('p', { class: 'note', text: ENGINEER_NOTE })
    ];
    sync();
    return out;
  }

  return { content, sync };
}

/** The Designs panel: saved designs, undo and redo, sharing. The work is done in store.js and share.js. */
import { el } from './ui.js';
import { TEXT_MAX, editCount, isBlank, readDesign } from './design.js';
import { decodeDesign, designInAddress, downloadDesign, shareLink } from './share.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const countOf = (d) => {
  const parts = [];
  if (d.options.length) parts.push(plural(d.options.length, 'option'));
  if (editCount(d)) parts.push(plural(editCount(d), 'edit'));
  return parts.join(' · ') || 'no changes yet';
};
const ago = (t) => {
  const min = Math.round((Date.now() - t) / 60000);
  if (!t) return '';
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.round(min / 60)} h ago`;
  return new Date(t).toLocaleDateString();
};

export function mountDesigns(viewer, store, announce, { about, reveal, settle }) {
  let refs = null;
  let message = null; // {text, bad, action: [label, fn], list}
  const say = (text, more = {}) => {
    message = { text, ...more };
    announce(text);
    render();
  };

  // ---------- undo and redo, shared by the panels ----------
  const step = (by) => {
    settle();
    const label = store.step(by);
    announce(label === null ? (by < 0 ? 'Nothing to undo' : 'Nothing to redo') : `${by < 0 ? 'Undone' : 'Redone'}: ${label || 'change'}`);
  };
  function history() {
    const make = (by, text, d) => {
      const b = el('button', { type: 'button', class: 'icon', 'aria-label': text, onclick: () => step(by) });
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
      return b;
    };
    const undo = make(-1, 'Undo', 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3');
    const redo = make(1, 'Redo', 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3');
    const sync = () => {
      for (const [b, label, name] of [[undo, store.undoLabel, 'Undo'], [redo, store.redoLabel, 'Redo']]) {
        // Not `disabled`, which would drop keyboard focus at the last step.
        b.setAttribute('aria-disabled', String(label === null));
        b.title = label === null ? `Nothing to ${name.toLowerCase()}` : `${name}: ${label.toLowerCase()}`;
      }
    };
    sync();
    return { buttons: [undo, redo], sync };
  }
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && /^(text|search|)$/.test(e.target.type ?? ''))) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    step(k === 'y' || e.shiftKey ? 1 : -1);
  });

  // ---------- receiving ----------
  /** `from` is "a link" or "a file". */
  function receive(text, from) {
    const { design, errors, warnings } = readDesign(text, viewer.baseModel, viewer.variantDefs);
    if (!design) {
      say(`That ${from === 'a file' ? 'file' : 'link'} could not be opened. Your own designs are unchanged.`, { bad: true, list: errors.slice(0, 6).concat(errors.length > 6 ? [`…and ${errors.length - 6} more.`] : []) });
      return false;
    }
    settle();
    const { name, known } = store.receive(design);
    say(known ? `Opened “${name}”, which you already had.` : `Opened “${name}” from ${from} and saved it with your designs.`, { list: warnings.slice(0, 6) });
    return true;
  }

  async function fromAddress() {
    let text;
    try {
      text = await designInAddress(location.hash);
      if (text === null) return false;
    } catch {
      say('This link is damaged or incomplete, so its design cannot be opened. Your own designs are unchanged.', { bad: true });
      text = null;
    }
    // The design is saved now; leaving it in the address would bring back this version on every refresh.
    window.history.replaceState(null, '', location.pathname + location.search);
    if (text !== null) receive(text, 'a link');
    return true;
  }
  window.addEventListener('hashchange', async () => { if (await fromAddress()) reveal(); });

  async function openFile(file) {
    if (!file) return;
    if (file.size > TEXT_MAX) { say('That file is too large to be a cabin design.', { bad: true }); return; }
    const text = await file.text();
    // A link saved or pasted as text works too.
    const code = text.length < 20000 && text.match(/#design=([\w-]+)\s*$/)?.[1];
    if (!code) { receive(text, 'a file'); return; }
    try { receive(await decodeDesign(code), 'a file'); } catch { say('The link in that file is damaged.', { bad: true }); }
  }

  // ---------- sending ----------
  async function share() {
    settle();
    const { link, why } = await shareLink(viewer.design, viewer.baseModel);
    if (!link) { say(why, { action: ['Save as file', save] }); return; }
    try {
      await navigator.clipboard.writeText(link);
      say('Link copied. Whoever opens it gets their own copy; later changes here are not sent.', { link });
    } catch {
      say('Copy this link and send it. Whoever opens it gets their own copy.', { link });
    }
  }
  function save() {
    settle();
    downloadDesign(viewer.design, viewer.baseModel);
    say('Saved as a file. Send it to someone, or open it here later with “Open a file”.');
  }
  function remove(id, name) {
    settle();
    const back = store.remove(id);
    say(`Deleted “${name}”.`, { action: ['Undo delete', () => { back(); say(`“${name}” is back.`); }] });
  }

  // ---------- panel ----------
  function render() {
    if (!refs) return;
    const { entry } = store;
    const focus = document.activeElement?.dataset?.key;
    const button = (text, onclick, props = {}) => el('button', { type: 'button', class: 'line', text, onclick, ...props });

    const now = [];
    if (entry?.design) {
      const name = el('input', { type: 'text', id: 'design-name', maxlength: 80, autocomplete: 'off', 'data-key': 'name', onchange: () => { store.rename(name.value); name.value = store.entry.design.name; }, onkeydown: (e) => { if (e.key === 'Enter') name.blur(); } });
      name.value = entry.design.name;
      now.push(
        el('div', { class: 'field' }, el('label', { for: 'design-name', text: 'Name' }), name),
        entry.design.notes ? el('p', { class: 'fine notes', text: entry.design.notes }) : null,
        el('div', { class: 'acts' }, button('Copy link', share, { 'data-key': 'share' }), button('Save as file', save, { 'data-key': 'save' }), button('Duplicate', () => { settle(); store.duplicate(); say(`Now editing “${viewer.design.name}”. The original is unchanged.`); }, { 'data-key': 'dup' }), button('Delete', () => remove(entry.id, entry.design.name), { 'data-key': 'del' }))
      );
    } else now.push(el('p', { text: 'You are looking at today’s cabin. It always stays as it is: changing something starts a new design.' }));

    const m = message && el('div', { class: `msg${message.bad ? ' bad' : ''}` }, el('p', { text: message.text }),
      message.list?.length ? el('ul', {}, ...message.list.map((t) => el('li', { text: t }))) : null,
      message.link ? (() => { const f = el('input', { type: 'text', readonly: true, 'aria-label': 'Link to this design', onfocus: (e) => e.target.select() }); f.value = message.link; return f; })() : null,
      message.action ? button(message.action[0], message.action[1]) : null);

    const list = el('ul', { class: 'designs' });
    const row = (id, title, sub, on, fn) => el('li', {}, el('button', { type: 'button', 'aria-current': on ? 'true' : null, 'data-key': `open-${id}`, onclick: fn }, el('strong', { text: title }), el('small', { text: sub })));
    list.append(row('today', 'Today’s cabin', 'As it is · cannot be changed', !store.current, () => { settle(); message = null; store.open(null); announce('Today’s cabin'); }));
    for (const e of store.list()) {
      if (e.design) list.append(row(e.id, e.design.name, [countOf(e.design), ago(e.updated)].filter(Boolean).join(' · '), e.id === store.current, () => { settle(); message = null; store.open(e.id); announce(`Opened ${e.design.name}`); }));
      else list.append(el('li', { class: 'broken' }, el('strong', { text: e.name }), el('small', { class: 'why', text: e.error }), button('Delete', () => remove(e.id, e.name))));
    }
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => openFile(file.files[0]) });
    refs.body.replaceChildren(...[
      store.trouble ? el('p', { class: 'msg bad', text: store.trouble }) : null,
      m, ...now,
      el('h3', { text: 'All designs' }), list,
      el('div', { class: 'acts' }, button('New design', () => { settle(); store.create(); say(`Started “${viewer.design.name}” from today’s cabin.`); }, { 'data-key': 'new' }), button('Open a file', () => file.click(), { 'data-key': 'file' }), file),
      el('p', { class: 'note', text: 'Designs are kept in this browser, on this device only. Save important ones as files.' }),
      el('div', { class: 'acts' }, button('About this model', about))
    ].filter(Boolean));
    refs.history.sync();
    if (focus) refs.body.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
  }

  function content(close) {
    const h = history();
    refs = { body: el('div'), history: h };
    render();
    return [el('div', { class: 'head' }, el('h2', { text: 'Designs' }), ...h.buttons, el('button', { type: 'button', 'aria-label': 'Close designs panel', text: '✕', onclick: close })), refs.body];
  }

  store.on((type, detail) => {
    if (type === 'started') { message = null; announce(`Saved as ${detail}`); }
    render();
  });

  return { content, closed: () => { refs = null; message = null; }, history, fromAddress, blank: () => isBlank(viewer.design) };
}

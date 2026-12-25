/** Toolbar, panels, labels and accessibility glue. All text from model data is inserted with textContent. */
import { placeName } from './viewer/model.js';
import { mountRemodel } from './remodel.js';
import { mountDesigns, countOf } from './designs.js';
import { mountEdit } from './edit.js';
import { PhotoTextures } from './viewer/photo.js';
import { LATITUDE, SEASONS } from './viewer/sun.js';

export const SURFACES_KEY = 'cabin:surfaces';
const CONF_COLORS = { sketch: '#6fb3a0', photo: '#e9b872', estimate: '#d98a8a' };

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const k of kids) if (k) n.append(k);
  return n;
}

export function mountUI(viewer, store) {
  const $ = (id) => document.getElementById(id);
  const panel = $('panel');
  const live = $('live');
  const hint = $('hint');
  const labelHost = $('labels');
  const buttons = { views: $('btn-views'), rooms: $('btn-rooms'), designs: $('btn-designs'), remodel: $('btn-remodel'), edit: $('btn-edit'), layers: $('btn-layers'), about: $('btn-about') };
  // These stay open beside the model so it can be turned and walked while trying things.
  const DOCKED = new Set(['designs', 'remodel', 'edit', 'layers']);
  let openPanel = null;
  let hintTimer = 0;

  const announce = (msg) => {
    live.textContent = '';
    setTimeout(() => (live.textContent = msg), 30);
  };

  // ---------- hint line ----------
  const touch = matchMedia('(pointer: coarse)').matches;
  const editHint = () => hint.replaceChildren(document.createTextNode(touch ? 'Tap a wall, door, window or item · then move, resize or remove it' : 'Click a wall, door, window or item · then move, resize or remove it · drag elsewhere to turn the view'));
  const orbitHint = () => {
    if (touch) return hint.replaceChildren(document.createTextNode('Drag to orbit · pinch to zoom · two fingers to pan'));
    hint.replaceChildren(
      document.createTextNode('Drag to orbit · scroll to zoom · right-drag to pan · '),
      el('kbd', { text: 'L' }),
      document.createTextNode(' lifts the roof')
    );
  };
  const walkHint = () => {
    if (touch) return hint.replaceChildren(document.createTextNode('Stick to walk · drag to look'));
    hint.replaceChildren(
      el('kbd', { text: 'W' }), el('kbd', { text: 'A' }), el('kbd', { text: 'S' }), el('kbd', { text: 'D' }),
      document.createTextNode(' / arrows to move · drag to look · '),
      el('kbd', { text: 'Shift' }),
      document.createTextNode(' to run · '),
      el('kbd', { text: 'M' }),
      document.createTextNode(' for orbit')
    );
  };
  const showHint = (fn, ms = 9000) => {
    fn();
    hint.classList.remove('faded');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.add('faded'), ms);
  };

  // ---------- panels ----------
  function closePanel(returnFocus = true) {
    if (!openPanel) return;
    const b = buttons[openPanel];
    panel.hidden = true;
    panel.classList.remove('docked');
    const was = openPanel;
    b.setAttribute('aria-expanded', 'false');
    openPanel = null;
    if (was === 'edit') edit.stop();
    if (was === 'designs') designs.closed();
    if (returnFocus) b.focus();
  }

  function togglePanel(name, build) {
    if (openPanel === name) return closePanel();
    if (openPanel) closePanel(false);
    panel.replaceChildren(...build());
    panel.classList.toggle('docked', DOCKED.has(name));
    panel.scrollTop = 0;
    panel.hidden = false;
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', buttons[name].textContent.trim());
    buttons[name].setAttribute('aria-expanded', 'true');
    openPanel = name;
    panel.focus({ preventScroll: true });
    if (name === 'edit') {
      edit.start();
      showHint(editHint, 12000);
    }
  }

  const viewsContent = () => {
    const m = viewer.model;
    const grid = el('div', { class: 'grid' });
    for (const v of m.views) {
      grid.append(el('button', { type: 'button', text: v.name, onclick: () => { viewer.goToView(v.id); announce(`View: ${v.name}`); } }));
    }
    const spots = el('div', { class: 'grid' });
    for (const s of m.spots) {
      spots.append(el('button', { type: 'button', text: s.name, onclick: () => { viewer.goToSpot(s.id); announce(`Walking: ${s.name}`); } }));
    }
    return [el('h2', { text: 'Camera views' }), grid, el('h3', { text: 'Walk outside' }), spots];
  };

  const roomsContent = () => {
    const grid = el('div', { class: 'grid' });
    for (const r of viewer.model.rooms) {
      if (!r.spawn) continue;
      const b = el('button', { type: 'button', onclick: () => { viewer.goToRoom(r.id); announce(`Inside: ${r.name}`); } }, document.createTextNode(r.name));
      if (r.variant) b.append(el('span', { class: 'tag', text: 'proposed' }));
      grid.append(b);
    }
    return [el('h2', { text: 'Step inside' }), el('p', { text: 'Places you at eye level in the room. Use W A S D or the arrow keys to walk, and drag to look around.' }), grid];
  };

  const LAYER_DEFS = [
    ['furnishings', 'Furnishings', 'Furniture, kitchen, bathrooms, lighting'],
    ['vehicles', 'Vehicles and stored items', 'Jeep, SUV, firewood, propane tanks, bins (movable)'],
    ['decor', 'Decor', 'Rugs, art, plants, small items'],
    ['trees', 'Trees', 'Ponderosa forest (placement is a stylised estimate)'],
    ['snow', 'Snow', 'Follows the season until you change it here'],
    ['labels', 'Room labels', 'Visible when the roof is lifted']
  ];

  const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const clock = (h) => {
    const m = Math.round(h * 60);
    const hr = Math.floor(m / 60);
    return `${hr % 12 || 12}:${String(m % 60).padStart(2, '0')} ${hr < 12 ? 'am' : 'pm'}`;
  };

  const sunControls = () => {
    const season = el('select', { id: 'sun-season', onchange: (e) => {
      viewer.setLight({ season: e.target.value });
      sync();
      const snow = $('layer-snow');
      if (snow) snow.checked = viewer.layers.snow;
      announce(`Season: ${viewer.season.name}`);
    } }, ...SEASONS.map((s) => el('option', { value: s.id, text: s.date ? `${s.name} · ${s.date}` : s.name })));
    const time = el('input', { type: 'range', id: 'sun-time', min: 5, max: 21, step: 0.25, oninput: (e) => { viewer.setLight({ hour: +e.target.value }); sync(); } });
    const label = el('label', { for: 'sun-time' });
    const note = el('p', { class: 'fine', id: 'sun-note' });
    const sync = () => {
      const info = viewer.sunInfo();
      season.value = viewer.light.season;
      time.value = viewer.light.hour;
      time.disabled = !info;
      const t = clock(viewer.light.hour);
      label.textContent = info ? `Time · ${t}` : 'Time';
      time.setAttribute('aria-valuetext', t);
      note.textContent = !info
        ? 'The late-afternoon December light of the photos, with the sun set a little higher than it really was. Pick a season to move the sun.'
        : `${info.altitude > 0 ? `Sun ${Math.round(info.altitude)}° up in the ${COMPASS[Math.round(info.azimuth / 45) % 8]}` : 'Sun below the horizon'}. Up about ${clock(info.rise)} to ${clock(info.set)}.`;
    };
    sync();
    return [
      el('h2', { text: 'Sun and season' }),
      el('div', { class: 'pick' }, el('label', { for: 'sun-season', text: 'Season' }), season, label, time),
      note,
      el('p', { class: 'fine', text: `Approximate: worked out for latitude ${LATITUDE}° N, with north taken from the floor-plan sketch and level ground all round. Hills and real tree positions will change when the sun reaches the house. Plant colours and which seasons have snow are assumptions.` })
    ];
  };

  const SURFACE_NOTES = {
    light: 'Drawn textures. Quick to load and easy on older devices.',
    photo: 'Real photographs of similar materials on the fireplace brick, the siding and, without snow, the ground. Everything else is drawn. Colours are matched to the cabin; the exact grain and bricks are not the real ones.',
    loading: 'Loading the photo textures. You can keep moving around.',
    failed: 'The photo textures could not be loaded, so the light look stays. Choose Photo to try again.'
  };
  const syncSurfaces = () => {
    if (!$('surf-light')) return;
    const s = viewer.surfaces;
    $('surf-light').setAttribute('aria-pressed', String(s === 'light' || s === 'failed'));
    $('surf-photo').setAttribute('aria-pressed', String(s === 'photo' || s === 'loading'));
    $('surf-photo').disabled = !PhotoTextures.available;
    $('surf-note').textContent = PhotoTextures.available ? SURFACE_NOTES[s] : 'Photo textures need the web version or the larger, detailed file. This copy was opened from disk and shows the light look.';
  };
  const chooseSurfaces = async (want) => {
    try { localStorage.setItem(SURFACES_KEY, want); } catch { /* the choice lasts until the page closes */ }
    const ok = await viewer.setSurfaces(want);
    if (ok) announce(want === 'photo' ? 'Photo textures on' : 'Light textures on');
    else if (viewer.surfaces === 'failed') announce('Photo textures could not be loaded');
  };
  const surfaceControls = () => {
    queueMicrotask(syncSurfaces);
    return [
      el('h2', { class: 'next', text: 'Surfaces' }),
      el('div', { class: 'seg surfaces', role: 'group', 'aria-label': 'Surface textures' },
        el('button', { type: 'button', id: 'surf-light', text: 'Light', onclick: () => chooseSurfaces('light') }),
        el('button', { type: 'button', id: 'surf-photo', text: 'Photo', onclick: () => chooseSurfaces('photo') })),
      el('p', { class: 'fine', id: 'surf-note' })
    ];
  };

  const layersContent = () => {
    const out = [el('div', { class: 'head' }, el('h2', { text: 'Sun & layers' }), el('button', { type: 'button', 'aria-label': 'Close panel', text: '✕', onclick: () => closePanel() })), ...sunControls(), ...surfaceControls(), el('h2', { class: 'next', text: 'Layers' })];
    for (const [key, name, sub] of LAYER_DEFS) {
      const id = `layer-${key}`;
      const input = el('input', { type: 'checkbox', id, onchange: (e) => viewer.setLayer(key, e.target.checked) });
      input.checked = viewer.layers[key] !== false;
      out.push(el('div', { class: 'row' }, input, el('label', { for: id }, document.createTextNode(name), el('small', { text: sub }))));
    }
    const fx = el('input', { type: 'checkbox', id: 'fx-detail', onchange: (e) => viewer.setDetail(e.target.checked, true) });
    fx.checked = viewer.detail;
    out.push(el('div', { class: 'row' }, fx, el('label', { for: 'fx-detail' }, document.createTextNode('Contact shading'), el('small', { text: 'Softer corners and depth. Turn off if movement feels slow.' }))));
    return out;
  };

  const aboutContent = () => {
    const m = viewer.baseModel;
    const out = [el('h2', { text: 'About this model' }), el('p', { text: m.description })];
    out.push(el('h3', { text: 'Controls' }));
    const ctl = [
      ['Orbit', 'Drag to rotate, scroll or pinch to zoom, right-drag or two fingers to pan. With the canvas focused, arrow keys rotate and + / − zoom.'],
      ['Walk', 'W A S D or arrows to move, Q / E or ← → to turn, drag to look, Shift to run. On touch, use the on-screen stick and drag to look.'],
      ['Roof', 'L lifts or lowers the roof so you can inspect every room from above.'],
      ['Before and after', 'With a design open, B or the Today / Design switch flips between the two from the same spot.'],
      ['Edit', 'Click or tap a wall, door, window or piece of furniture to select it, then drag it. Drag the edges of a window or door to resize it, or type its size. Drag the ends of an inside wall to make it longer or shorter, or type its length. With a wall selected you can add a window or door to it. Delete takes the selected part away; outside walls and the roof stay. Arrow keys move by an inch, Shift + arrows by six, Esc lets go. For furniture, [ and ] or R turn it, and the Add button opens a catalog. Ctrl + Z undoes, Ctrl + Shift + Z redoes.'],
      ['Designs', 'The title in the corner opens your saved designs, and sharing by link or file.'],
      ['Reset', 'R returns to the default three-quarter front view with the roof on.'],
      ['Mode', 'M switches between orbit and walk. H opens this panel, Esc closes panels.']
    ];
    out.push(el('ul', {}, ...ctl.map(([k, v]) => el('li', {}, el('strong', { text: `${k}: ` }), document.createTextNode(v)))));
    out.push(el('h3', { text: 'How accurate is it?' }));
    const legend = el('ul');
    for (const [k, v] of Object.entries(m.confidenceLegend)) {
      legend.append(el('li', {}, el('span', { class: 'swatch', style: `background:${CONF_COLORS[k] ?? '#999'}` }), el('strong', { text: `${k}: ` }), document.createTextNode(v)));
    }
    out.push(legend);
    out.push(el('h3', { text: 'Notable assumptions and estimates' }));
    out.push(el('ul', {}, ...m.assumptions.map((a) => el('li', { text: a }))));
    out.push(el('p', { text: 'Source photographs and sketches are private and are not included in this file.' }));
    return out;
  };

  buttons.views.addEventListener('click', () => togglePanel('views', viewsContent));
  buttons.rooms.addEventListener('click', () => togglePanel('rooms', roomsContent));
  // ---------- before and after ----------
  const syncCompare = () => {
    $('compare').hidden = !viewer.hasDesign;
    $('btn-today').setAttribute('aria-pressed', String(viewer.comparing));
    $('btn-design').setAttribute('aria-pressed', String(!viewer.comparing));
    $('compare-note').textContent = viewer.compareNote();
  };
  $('btn-today').addEventListener('click', () => viewer.setCompare(true));
  $('btn-design').addEventListener('click', () => viewer.setCompare(false));

  const remodel = mountRemodel(viewer, announce, () => closePanel());
  const edit = mountEdit(viewer, store, announce, { stage: $('stage'), panel });
  const designs = mountDesigns(viewer, store, announce, {
    about: () => togglePanel('about', aboutContent),
    reveal: () => { if (openPanel !== 'designs') togglePanel('designs', designsContent); },
    settle: () => edit.flush()
  });
  const designsContent = () => designs.content(() => closePanel());
  let history = null; // undo and redo buttons of the open panel
  const withHistory = (build) => () => build((history = designs.history()));
  store.on(() => { history?.sync(); syncRoom(); syncCompare(); });
  buttons.designs.addEventListener('click', () => togglePanel('designs', designsContent));
  buttons.edit.addEventListener('click', () => togglePanel('edit', withHistory((h) => edit.content(h, () => closePanel()))));
  buttons.remodel.addEventListener('click', () => togglePanel('remodel', withHistory(remodel.content)));
  buttons.layers.addEventListener('click', () => togglePanel('layers', layersContent));
  buttons.about.addEventListener('click', () => togglePanel('about', aboutContent));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePanel();
    else if (e.key.toLowerCase() === 'h' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey) togglePanel('about', aboutContent);
  });
  document.addEventListener('pointerdown', (e) => {
    if (openPanel && !DOCKED.has(openPanel) && !panel.contains(e.target) && !$('toolbar').contains(e.target) && !$('titlechip').contains(e.target)) closePanel(false);
  });

  // ---------- main toolbar ----------
  const btnOrbit = $('btn-orbit');
  const btnWalk = $('btn-walk');
  const btnRoof = $('btn-roof');
  btnOrbit.addEventListener('click', () => { viewer.setMode('orbit'); });
  btnWalk.addEventListener('click', () => { viewer.setMode('walk'); });
  btnRoof.addEventListener('click', () => viewer.toggleRoof());
  $('btn-reset').addEventListener('click', () => { viewer.resetView(); announce('View reset'); });

  const syncMode = () => {
    const walking = viewer.mode === 'walk';
    btnOrbit.setAttribute('aria-pressed', String(!walking));
    btnWalk.setAttribute('aria-pressed', String(walking));
    document.body.classList.toggle('walking', walking);
    $('joystick').hidden = !(walking && matchMedia('(pointer: coarse)').matches);
    showHint(walking ? walkHint : edit.active ? editHint : orbitHint);
    announce(walking ? 'Walk mode' : 'Orbit mode');
  };
  const syncRoof = () => {
    const lifted = !viewer.roofOn;
    btnRoof.setAttribute('aria-pressed', String(lifted));
    $('roof-label').textContent = lifted ? 'Roof lifted' : 'Lift roof';
    announce(lifted ? 'Roof lifted' : 'Roof on');
  };

  // ---------- subtitle: current room ----------
  const subtitle = $('subtitle');
  const baseSubtitle = subtitle.textContent;
  let lastRoom = null;
  const syncRoom = () => {
    if (viewer.mode !== 'walk') {
      subtitle.textContent = viewer.comparing ? 'Today · your design is kept' : store.entry ? `${viewer.design.name} · ${countOf(viewer.design)}` : baseSubtitle;
      lastRoom = null;
      return;
    }
    const place = placeName(viewer.model, viewer.walk.x, viewer.walk.y);
    const name = place ? `Inside · ${place}` : 'Outside';
    if (name !== lastRoom) { lastRoom = name; subtitle.textContent = name; }
  };

  // ---------- labels ----------
  const labelEls = new Map();
  const rebuildLabels = () => {
    labelHost.replaceChildren();
    labelEls.clear();
    for (const l of viewer.content.labels) {
      const s = el('span', { text: l.name, class: l.variant ? 'proposed' : '' });
      s.hidden = true;
      labelHost.append(s);
      labelEls.set(l.id, { el: s, l });
    }
  };
  const placeLabels = () => {
    const show = viewer.layers.labels && !viewer.roofOn && viewer.mode === 'orbit' && !viewer.roofAnim;
    for (const { el: s, l } of labelEls.values()) {
      if (!show) { s.hidden = true; continue; }
      const p = viewer.project(l.pos);
      if (!p) { s.hidden = true; continue; }
      s.hidden = false;
      s.style.left = `${p.x}px`;
      s.style.top = `${p.y}px`;
    }
  };

  viewer.on((type) => {
    if (type === 'surfaces') syncSurfaces();
    if (type === 'rebuilt' || type === 'compare' || type === 'mode' || type === 'room') syncCompare();
    if (type === 'compare') syncRoom();
    if (type === 'mode') { syncMode(); syncRoom(); }
    else if (type === 'roof') syncRoof();
    else if (type === 'rebuilt') {
      rebuildLabels();
      syncRoom();
      if (openPanel === 'remodel') remodel.sync();
      else if (openPanel && !DOCKED.has(openPanel)) closePanel(false);
    }
    else if (type === 'frame') { placeLabels(); }
    else if (type === 'walk') syncRoom();
    else if (type === 'room') syncRoom();
  });
  rebuildLabels();
  showHint(orbitHint, 12000);

  // ---------- touch joystick ----------
  const joy = $('joystick');
  const knob = $('joyknob');
  let joyId = null;
  const moveJoy = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    knob.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
    viewer.setJoystick(dx, dy);
  };
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); moveJoy(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) moveJoy(e); });
  const endJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    knob.style.transform = '';
    viewer.setJoystick(0, 0);
  };
  joy.addEventListener('pointerup', endJoy);
  joy.addEventListener('pointercancel', endJoy);

  return {
    announce,
    /** Reopens the last design, or the one in the address, before the first picture is shown. */
    async begin() {
      if (/^#design=/.test(location.hash)) {
        store.resume();
        if (await designs.fromAddress()) togglePanel('designs', designsContent);
      } else store.resume();
      syncRoom();
    }
  };
}

/**
 * Windows and doors that a design can add. Saved designs name these styles and looks, so an entry may be redrawn but not
 * renamed or removed. Sizes are common ones, in feet: a place to start, not a product.
 */
const FRAMES = [
  { id: 'almond', name: 'Almond', swatch: '#cfc8b4' },
  { id: 'white', name: 'White', swatch: '#f1f0ea' },
  { id: 'black', name: 'Black', swatch: '#26282a' },
  { id: 'wood', name: 'Wood', swatch: '#8a5f38' }
];
const LEAVES = [
  { id: 'white', name: 'White', swatch: '#ecebe4', color: 'doorWhite' },
  { id: 'greige', name: 'Greige', swatch: '#b5ab97', color: '#b5ab97' },
  { id: 'maroon', name: 'Maroon', swatch: '#5b2a2a', color: '#5b2a2a' },
  { id: 'black', name: 'Black', swatch: '#26282a', color: '#26282a' },
  { id: 'sage', name: 'Sage', swatch: '#7d8b74', color: '#7d8b74' },
  { id: 'wood', name: 'Wood', swatch: '#8a5f38', color: 'wood:#8a5f38' }
];

const win = (id, name, about, width, sill, head, wide, set) => ({ id, name, about, group: 'Windows', type: 'window', where: 'any', width, sill, head, wide, looks: FRAMES, set });
const door = (id, name, about, width, wide, more) => ({ id, name, about, group: 'Doors', type: 'door', where: 'any', width, sill: 0, head: 6.67, wide, looks: LEAVES, ...more });

/**
 * `where`: 'inside' styles need an indoor wall. `hinge` means the style has a side to it (hinges, or the way it slides);
 * `swing` means it has a face it opens towards or hangs on.
 */
export const STYLES = [
  win('sliding', 'Sliding', 'Two panes, one slides sideways. Like the cabin’s own windows.', 4, 3, 6.8, [2, 12], { slide: true }),
  win('double-hung', 'Double-hung', 'Two sashes, one above the other.', 3, 2.6, 6.8, [1.5, 12], { bay: 3.4, rails: [0.5] }),
  win('casement', 'Casement', 'Tall sashes, hinged at the side.', 4, 2.8, 6.8, [1.25, 12], { bay: 2.2, sash: true }),
  win('awning', 'Awning', 'Wide and low, hinged at the top.', 4, 5, 6.8, [1.5, 12], { bay: 4.2, sash: true, crank: true }),
  win('picture', 'Picture', 'One fixed pane.', 6, 2, 6.8, [1, 12], { fixed: true, panels: 1 }),
  win('cottage', 'Cottage grid', 'Small panes with bars between them.', 3, 2.8, 6.8, [1.5, 12], { fixed: true, bay: 3, grid: 0.95 }),
  door('panel', 'Panel', 'Two raised panels.', 2.67, [2, 4], { hinge: true, swing: true }),
  door('flush', 'Flush', 'Plain and flat.', 2.67, [2, 4], { hinge: true, swing: true, leaf: { flush: true } }),
  door('half-glass', 'Half glass', 'Glass above, a panel below.', 3, [2, 4], { hinge: true, swing: true, leaf: { half: true } }),
  door('glazed', 'Glass', 'Full height glass with bars.', 3, [2, 4], { hinge: true, swing: true, leaf: { glazed: true } }),
  door('french', 'French', 'A pair of glass doors.', 5, [3.5, 8], { swing: true, leaf: { glazed: true, pair: true } }),
  door('double', 'Double panel', 'A pair of panel doors.', 5, [3.5, 8], { swing: true, leaf: { pair: true } }),
  door('sliding-glass', 'Sliding glass', 'Large panes, one slides sideways.', 6, [4, 12], { type: 'slider', looks: FRAMES }),
  door('barn', 'Barn', 'Hangs on a rail beside the opening.', 3, [2, 6], { type: 'opening', where: 'inside', hinge: true, swing: true, beside: true, looks: [LEAVES[5], LEAVES[0], LEAVES[4], LEAVES[3]] }),
  door('pocket', 'Pocket', 'Slides into the wall.', 2.67, [2, 5], { type: 'opening', where: 'inside', hinge: true, beside: true }),
  door('folding', 'Folding', 'For closets. Shown shut, so you cannot walk through.', 4, [1.5, 8], { type: 'bifold', where: 'inside' }),
  door('cased', 'Cased opening', 'No door, with trim around it.', 4, [2, 16], { type: 'opening', where: 'inside', looks: [] }),
  door('plain', 'Plain opening', 'No door and no trim.', 4, [2, 16], { type: 'opening', where: 'inside', looks: [] })
];
export const STYLE_GROUPS = ['Windows', 'Doors'];

const byId = new Map(STYLES.map((s) => [s.id, s]));
export const styleOf = (id) => byId.get(id);
/** Which end of a wall, and which face of it, a compass letter means. Null when it does not fit the wall's direction. */
export const endOf = (axis, c) => ({ x: { w: 'lo', e: 'hi' }, y: { s: 'lo', n: 'hi' } })[axis][c] ?? null;
export const facesOf = (axis) => (axis === 'x' ? ['s', 'n'] : ['w', 'e']);
export const endsOf = (axis) => (axis === 'x' ? ['w', 'e'] : ['s', 'n']);

/**
 * The opening record `buildWalls` draws, for a wall running along `axis`. `outdoor` is the letter of the face that is
 * outside, or null for a wall with rooms on both sides.
 */
export function openingRecord(id, edit, axis, span, outdoor) {
  const s = byId.get(edit.type);
  const look = s.looks.find((l) => l.id === edit.look) ?? s.looks[0];
  const faces = facesOf(axis);
  const inward = outdoor ? faces.find((f) => f !== outdoor) : faces[1];
  const swing = faces.includes(edit.swing) ? edit.swing : inward;
  const hinge = endOf(axis, edit.hinge) ?? 'lo';
  const o = { id, type: s.type, style: s.id, wide: s.wide, span, sill: s.type === 'window' ? edit.sill ?? s.sill : 0, head: edit.head ?? s.head, edited: true, added: true, ...s.set };
  if (s.hinge) o.hinge = hinge;
  if (s.swing) o.swing = swing;
  if (s.type === 'window' || s.type === 'slider') o.frame = look.id === 'wood' ? 'wood:#8a5f38' : look.swatch;
  else if (s.id === 'barn') { o.barn = { side: swing, park: hinge, color: look.color }; o.lined = true; }
  else if (s.id === 'pocket') { o.pocket = { into: hinge, color: look.color }; o.lined = true; }
  else if (s.id === 'folding') { o.color = look.color; o.panels = 0; }
  else if (s.id === 'cased') o.lined = true;
  else if (s.id === 'plain') o.trim = 'none';
  else if (s.type === 'door') o.leaf = { ...s.leaf, color: look.color, hinge, swing, angle: outdoor ? 0 : 82, mid: !!outdoor, hardware: 'steelDark' };
  return o;
}

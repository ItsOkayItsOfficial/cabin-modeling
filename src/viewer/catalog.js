/**
 * Things that can be added to a design, and what may be done with the things already in the cabin. Pure data, shared
 * by the app, the tests and `npm run check-design`. A design names an entry by `id` and a finish by the look's `id`,
 * so entries can be redrawn later but must not be renamed.
 *
 * where: 'any' = floor, deck or ground · 'ground' = open ground only · 'wall' = hangs on a wall face, `size` is width by height
 */
const look = (id, name, swatch, set) => ({ id, name, swatch, set });
const color = (id, name, c) => look(id, name, c, { color: c });
const FABRICS = [color('oatmeal', 'Oatmeal', '#bfae90'), color('charcoal', 'Charcoal', '#4a4c4e'), color('forest', 'Forest green', '#4b5a43'), color('rust', 'Rust', '#8f4a2c'), color('navy', 'Navy', '#33455c')];
const WOODS = [color('pine', 'Pine', '#a9793f'), color('walnut', 'Walnut', '#5a3520'), color('dark', 'Dark stain', '#2f1b12')];
const OUTDOOR_WOODS = [color('cedar', 'Cedar', '#8f5f38'), color('weathered', 'Weathered', '#7d7468')];

const E = (group, id, name, type, size, more = {}) => ({ id, name, group, type, size, set: {}, looks: [], where: 'any', layer: 'furnishings', ...more });

export const GROUPS = ['Seating', 'Tables', 'Beds and storage', 'Rugs, lamps, pictures', 'Patio', 'Garden'];

const [SEATING, TABLES, BEDS, DECOR, PATIO, GARDEN] = GROUPS;
const patio = { layer: 'vehicles' };
const garden = { layer: 'site', where: 'ground' };

export const CATALOG = [
  E(SEATING, 'sofa', 'Sofa', 'sofa', [7, 3.1], { looks: FABRICS, wide: [4.6, 10] }),
  E(SEATING, 'armchair', 'Armchair', 'tubChair', [2.6, 2.6], { looks: [color('saddle', 'Saddle leather', '#8a4a26'), color('black', 'Black leather', '#2a2624'), color('green', 'Green leather', '#3d4a38')] }),
  E(SEATING, 'wing-chair', 'Carved chair', 'carvedChair', [2.4, 2.2], { looks: [look('plain', 'Plain', '#b8ac94', {}), look('striped', 'Striped', '#8a7b63', { stripes: true })] }),
  E(SEATING, 'ottoman', 'Ottoman', 'ottoman', [1.7, 1.3]),
  E(SEATING, 'dining-chair', 'Dining chair', 'caneChair', [1.6, 1.7]),
  E(SEATING, 'bar-stool', 'Bar stool', 'stool', [1.2, 0.7]),
  E(SEATING, 'bench', 'Bench', 'bench', [4, 1.35, 1.6], { looks: WOODS, wide: [2.5, 7], deep: [1, 2] }),

  E(TABLES, 'coffee-table', 'Coffee table', 'coffeeTable', [3.8, 2], { looks: WOODS, wide: [2.5, 5.5], deep: [1.5, 3.5] }),
  E(TABLES, 'round-table', 'Round dining table', 'roundTable', [4, 4], { looks: WOODS, wide: [3, 5.5], round: true }),
  E(TABLES, 'dining-table', 'Dining table, laid', 'diningTable', [5.4, 3.5]),
  E(TABLES, 'side-table', 'Side table', 'drumTable', [1.8, 1.8], { looks: [look('metal', 'Hammered metal', '#8a7f70', {}), look('cloth', 'With cloth', '#dcdcd8', { cloth: true })], square: true }),
  E(TABLES, 'desk', 'Desk', 'desk', [3.6, 1.9], { wide: [2.2, 6], deep: [1.5, 2.8] }),
  E(TABLES, 'console', 'Console table', 'shelfConsole', [5, 1.3, 2.6], { wide: [3, 7.5], deep: [1, 1.8] }),

  E(BEDS, 'bed', 'Bed', 'ironBed', [5.3, 7], { looks: [look('quilt', 'Blue quilt', '#54697a', { style: 'quilt' }), look('tan', 'Tan quilt', '#b9a27c', { style: 'tan' })], wide: [3.4, 6.7] }),
  E(BEDS, 'bunk-bed', 'Bunk bed', 'bunkBed', [3.6, 6.9], { looks: WOODS, wide: [3.3, 5] }),
  E(BEDS, 'nightstand', 'Bedside table', 'nightstand', [1.7, 1.4], { set: { lamp: 'white' }, wide: [1.3, 2.4], deep: [1.2, 1.8] }),
  E(BEDS, 'dresser', 'Dresser', 'dresser', [4.8, 1.7, 3], { wide: [4, 6.5], deep: [1.4, 2] }),
  E(BEDS, 'wardrobe', 'Wardrobe', 'wardrobe', [3.8, 1.9, 6.8], { looks: WOODS, wide: [2.6, 8], deep: [1.6, 2.4] }),
  E(BEDS, 'bookcase', 'Bookcase', 'bookcase', [5, 1.15, 6.9], { wide: [4.2, 8], deep: [0.9, 1.5] }),
  E(BEDS, 'hutch', 'Hutch', 'hutch', [3.9, 1.75, 7.2]),
  E(BEDS, 'cabinet', 'Low cabinet', 'cabinet', [4, 1.5, 2.4], { looks: [color('white', 'White', '#e9e7e1'), ...WOODS], set: { doors: 2 }, wide: [2, 7], deep: [1.1, 2] }),

  E(DECOR, 'rug', 'Rug', 'rug', [8, 5.5], { layer: 'decor', looks: [look('bokhara', 'Red Bokhara', '#7a2a24', { style: 'bokhara' }), look('heriz', 'Heriz', '#8f4a35', { style: 'heriz' }), look('kilim', 'Kilim', '#a8623c', { style: 'kilim' }), look('faded', 'Faded', '#b3a597', { style: 'faded' }), look('jute', 'Jute', '#b79a68', { style: 'jute' }), look('grey', 'Grey', '#8c8f92', { style: 'grey' }), look('trellis', 'Trellis', '#c9c3b4', { style: 'trellis' })], wide: [2, 14], deep: [2, 11] }),
  E(DECOR, 'floor-lamp', 'Floor lamp', 'archLamp', [1, 1]),
  E(DECOR, 'table-lamp', 'Lamp table', 'lampTable', [1.2, 1.2], { set: { light: true } }),
  E(DECOR, 'floor-plant', 'Large plant', 'floorPlant', [1.6, 1.6], { looks: [look('white', 'White pot', '#e8e6e0', {}), look('basket', 'Basket', '#a98a5c', { pot: 'basket' })] }),
  E(DECOR, 'potted-plant', 'Plant on a stand', 'plant', [1.1, 1.1], { set: { stand: true } }),
  E(DECOR, 'picture', 'Picture', 'frame', [2.6, 2], { layer: 'decor', where: 'wall', z: 3.9, set: { frame: '#2c1d14' }, looks: [['lake', 'Lake', '#5c7f8f'], ['meadow', 'Meadow', '#8a9a58'], ['autumn', 'Autumn', '#b8742e'], ['winter', 'Winter', '#c3ced6'], ['dusk', 'Dusk', '#6a5470'], ['harbor', 'Harbor', '#48687c'], ['farm', 'Farm', '#9a5a40']].map(([id, n, s]) => look(id, n, s, { art: id })), wide: [0.8, 6], deep: [0.8, 4] }),
  E(DECOR, 'mirror', 'Mirror', 'frame', [2, 2.8], { where: 'wall', z: 3.6, set: { art: 'mirror' }, looks: [look('dark', 'Dark frame', '#33211a', { frame: '#33211a' }), look('silver', 'Silver frame', '#b9bcc0', { frame: '#b9bcc0' })], wide: [1, 5], deep: [1, 5] }),
  E(DECOR, 'tv', 'Television', 'tv', [4.2, 2.4], { where: 'wall', z: 3.4, wide: [2.4, 6.6], deep: [1.4, 3.8] }),

  E(PATIO, 'adirondack', 'Adirondack chair', 'adirondack', [2.2, 2.4], patio),
  E(PATIO, 'patio-chair', 'Patio chair', 'patioChair', [2, 1.9], patio),
  E(PATIO, 'umbrella-table', 'Table with umbrella', 'umbrellaTable', [4, 4], { ...patio, looks: [color('green', 'Green', '#44604f'), color('sand', 'Sand', '#c2b496'), color('red', 'Red', '#8e2f2a')] }),
  E(PATIO, 'picnic-table', 'Picnic table', 'picnicTable', [6, 5], { ...patio, looks: OUTDOOR_WOODS, wide: [5, 8] }),
  E(PATIO, 'hot-tub', 'Hot tub', 'hotTub', [7, 7], { ...patio, looks: OUTDOOR_WOODS, wide: [5.5, 8.5], deep: [5.5, 8.5] }),
  E(PATIO, 'grill', 'Gas grill', 'gasGrill', [4.4, 2], patio),
  E(PATIO, 'heater', 'Patio heater', 'patioHeater', [1.4, 1.4], patio),
  E(PATIO, 'hammock', 'Hammock', 'hammock', [11, 3.8], { ...patio, looks: [color('cream', 'Cream', '#cfc3a4'), color('blue', 'Blue', '#4b6a7d')] }),
  E(PATIO, 'planter', 'Barrel planter', 'planter', [1.8, 1.8], { layer: 'site' }),
  E(PATIO, 'storage-box', 'Storage box', 'storageBox', [2.8, 2.1], patio),

  E(GARDEN, 'fire-pit', 'Fire pit', 'firePit', [4.6, 4.6], { ...garden, layer: 'vehicles' }),
  E(GARDEN, 'log-bench', 'Log bench', 'logBench', [5, 1.4], { ...garden, wide: [3, 9] }),
  E(GARDEN, 'woodpile', 'Woodpile', 'firewood', [6, 1.6, 3], { layer: 'vehicles', wide: [3, 12] }),
  E(GARDEN, 'spruce', 'Young spruce', 'spruce', [0.8, 0.8], { ...garden, looks: [look('small', '7 ft', null, { h: 7 }), look('medium', '12 ft', null, { h: 12 }), look('tall', '20 ft', null, { h: 20 })] }),
  E(GARDEN, 'aspen', 'Aspen', 'aspen', [0.6, 0.6], { ...garden, seeded: true, looks: [look('young', '14 ft', null, { h: 14 }), look('medium', '20 ft', null, { h: 20 }), look('tall', '28 ft', null, { h: 28 })] }),
  E(GARDEN, 'shrub', 'Shrub', 'shrub', [3, 2.8], { ...garden, seeded: true, looks: [look('small', 'Small', null, { s: 0.7 }), look('large', 'Large', null, { s: 1.1 })] }),
  E(GARDEN, 'grass', 'Tall grass', 'grassClump', [2, 2], { ...garden, seeded: true }),
  E(GARDEN, 'flowers', 'Flower patch', 'flowers', [4, 3], { ...garden, looks: [look('mixed', 'Mixed', '#c25a7a', { colors: ['#c25a7a', '#e0b23c', '#eee8dc'] }), look('purple', 'Purple', '#7a5aa8', { colors: ['#7a5aa8', '#a58ccc'] }), look('yellow', 'Yellow', '#e0b23c', { colors: ['#e0b23c', '#d98a2a'] })], wide: [2, 10], deep: [2, 8] }),
  E(GARDEN, 'raised-bed', 'Raised bed', 'raisedBed', [6, 3], { ...garden, looks: OUTDOOR_WOODS, wide: [3, 12], deep: [2, 5] }),
  E(GARDEN, 'boulder', 'Boulder', 'boulder', [3.4, 2.6], { ...garden, wide: [1.2, 7], deep: [1, 6] }),
  E(GARDEN, 'path-light', 'Path light', 'pathLight', [0.9, 0.9], garden),
  E(GARDEN, 'shed', 'Garden shed', 'shed', [8, 10], { ...garden, wide: [5, 12], deep: [5, 16] })
];

const byId = new Map(CATALOG.map((e) => [e.id, e]));
export const catalogEntry = (id) => byId.get(id);

/** The model item for a catalog entry placed by a design. Looks this version does not know fall back to the first. */
export function catalogItem(id, { type, pos, facing = 180, size, look: name, z }) {
  const e = byId.get(type);
  const chosen = e.looks.find((l) => l.id === name) ?? e.looks[0];
  const item = { id, name: e.name, type: e.type, pos: [...pos], facing, size: [...e.size], layer: e.layer, ...e.set, ...chosen?.set, entry: e.id, added: true };
  if (size) {
    if (e.wide) item.size[0] = Math.min(Math.max(size[0], e.wide[0]), e.wide[1]);
    if (e.round) item.size[1] = item.size[0];
    else if (e.deep) item.size[1] = Math.min(Math.max(size[1], e.deep[0]), e.deep[1]);
  }
  if (e.where === 'wall') item.z = z ?? e.z;
  if (e.seeded) item.seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  return item;
}

// ---------- things already in the cabin ----------
const MOVABLE = new Set(['rug', 'sofa', 'drumTable', 'tubChair', 'ottoman', 'lampTable', 'cabinet', 'kindling', 'bookcase', 'bin', 'diningTable', 'caneChair', 'shelfConsole', 'cushion', 'stool', 'basketRack', 'coatBench', 'ironBed', 'bench', 'hutch', 'carvedChair', 'globe', 'archLamp', 'nightstand', 'bookTower', 'plant', 'dresser', 'desk', 'officeChair', 'jeep', 'suv', 'firewood', 'kayak', 'wireShelf', 'cartBin', 'tote', 'gasGrill', 'umbrella', 'coveredShape', 'patioChair', 'patioHeater', 'storageBox', 'planter', 'shepherdHook', 'adirondack', 'firePit']);
const GROUND = new Set(['snowyCedar', 'stump', 'spikyPlant', 'bareTree', 'shrub', 'grassClump', 'aspen', ...CATALOG.filter((e) => e.where === 'ground').map((e) => e.type)]);
const WALL = new Set(['frame', 'tv', 'zither', 'star']);
const REMOVABLE = new Set(['bucket', 'stocking', 'garland', 'stringOrnaments', 'duck', 'counterItems', 'sign', 'wreath', 'sunflower', 'plaque', 'birdhouse', 'trayFeeder']);

/** Parts of the building rather than things in it. They come and go with the door or roof they serve. */
const PARTS = new Set(['landing', 'brickStep', 'porchRoof', 'entrySoffit', 'post']);

/** What an item allows: `move` ('any', 'ground', 'wall' or null) and `remove`. `built` marks fixtures: they can go, but not move. */
export function itemRules(item) {
  const move = WALL.has(item.type) ? 'wall' : GROUND.has(item.type) ? 'ground' : MOVABLE.has(item.type) || item.added ? 'any' : null;
  const built = !move && !REMOVABLE.has(item.type);
  return { move, built, remove: !built || !PARTS.has(item.type) };
}

/** Remodel options: which overlays are available, which are in force, and why some cannot be used right now. */

export const CEILING_KINDS = [
  { kind: 'open', name: 'Open rafters', summary: 'Attic floor removed; rafters and roof boards exposed.' },
  { kind: 'cottage', name: 'Low cottage beams', summary: 'Existing height, with timber beams below a board ceiling.' }
];

export const ceilingId = (room, kind) => `ceiling-${room}-${kind}`;

/** One option per room and ceiling kind, for every room under an attic. */
export function ceilingOptions(base, variants = []) {
  const all = [...base.rooms.map((room) => ({ room })), ...variants.flatMap((v) => (v.add?.rooms ?? []).map((room) => ({ room, from: v.id })))];
  return all
    .filter(({ room }) => room.floorZ == null)
    .flatMap(({ room, from }) =>
      CEILING_KINDS.map(({ kind, name, summary }) => ({
        id: ceilingId(room.id, kind), group: 'ceilings', choice: `ceiling-${room.id}`, choiceLabel: room.name,
        asBuilt: from ? (room.ceiling === 'vault' ? 'Vaulted, as drawn' : 'Flat, as drawn') : 'Flat, as built',
        name, summary, needs: from ? [from] : undefined,
        patch: { rooms: { [room.id]: { ceiling: kind } } }
      }))
    );
}

/**
 * Works out which requested options apply. Later requests win within a `choice`; an option is held back while
 * something it `needs` is off or something it is `blockedBy` is on, and returns by itself when that changes.
 */
export function resolveOptions(defs, requested) {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const taken = new Set();
  const wanted = [];
  for (const id of [...new Set([...requested].reverse())]) {
    const d = byId.get(id);
    if (!d || (d.choice && taken.has(d.choice))) continue;
    if (d.choice) taken.add(d.choice);
    wanted.unshift(id);
  }
  const on = (id) => wanted.includes(id) && !reasonFor(id);
  const reasonFor = (id) => {
    const d = byId.get(id);
    const missing = d.needs?.find((n) => !on(n));
    if (missing) return `Needs “${byId.get(missing)?.name ?? missing}”`;
    const clash = d.blockedBy?.find(on);
    return clash ? `Not available with “${byId.get(clash).name}”` : null;
  };
  const reasons = new Map();
  for (const d of defs) {
    const why = reasonFor(d.id);
    if (why) reasons.set(d.id, why);
  }
  // Catalogue order, so the result does not depend on the order in which options were clicked.
  return { wanted, active: defs.filter((d) => on(d.id)).map((d) => d.id), reasons };
}

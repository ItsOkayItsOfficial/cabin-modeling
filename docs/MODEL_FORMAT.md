# Model format

`model/baseline.json` describes the property. The viewer builds everything from it.

## Coordinates

Feet. `x` is east, `y` is north, `z` is up. The origin is the outer south-west corner of the house at the bottom of the siding. `facing` is a compass bearing: 0 north, 90 east, 180 south, 270 west.

## Sections

- **walls**: `axis` (`x` runs east-west, `y` north-south), `at` (centreline), `span`, `t` (thickness), `faces` (finish per side: `n`/`s` or `e`/`w`). `by` and `byN` split a face between rooms as `[from, to, finish]`. `z0`, `top` and `floorZ` override heights.
- **walls[].openings**: `type` is `window`, `slider`, `door`, `opening`, `bifold` or `garageDoor`. `span` is along the wall; `sill` and `head` are heights above the floor. Doors take `leaf` (`color`, `hinge` `lo`/`hi`, `swing`, `angle`).
- **rooms**: `rect` is `[west, south, east, north]`; `rects` adds alcoves. `spawn` is where walking starts.
- **floors**: slabs, with `ceiling: true` for a flat ceiling at `ceilingHeight`.
- **roofs**: gable roofs with an east-west ridge: footprint, `ridgeY`, `eaveZ` `[south, north]`, `pitch`, `overhang`.
- **items**: `type` names a builder in `furniture.js` or `vehicles.js`. `pos`, `facing`, `size` `[width, depth, height]`, `room`, `layer`, and `z` above the floor. `ceiling: true` hangs it from the ceiling.
- **site**: driveway edges, deck, fences, creek, trees, neighbours.
- **views**, **spots**: camera presets and outdoor walking spots.

`conf` records the source: `sketch` (tape measurement), `photo` (solved from photos) or `estimate`.

## Variants

Each JSON file in `model/variants/` holds one remodel option or an array of them, shown under **Remodel** and off by default. The baseline is never modified. Ceiling options are generated for every house room in `src/viewer/options.js`, including rooms that other options add.

```json
{
  "id": "door-example-wide",
  "name": "Wider deck door",
  "summary": "Shown under the control",
  "group": "doors",
  "choice": "door-example",
  "choiceLabel": "Deck door",
  "asBuilt": "Slider, as built",
  "needs": ["other-option"],
  "blockedBy": ["wall-example"],
  "assumptions": ["Listed in the panel"],
  "remove": { "items": ["grill"] },
  "cut": { "liv_s": [[0.46, 17.9]] },
  "patch": {
    "walls": {
      "ext_n": {
        "openings": { "slider_deck": { "span": [3.3, 12.3] }, "win_kitchen": null }
      }
    }
  },
  "add": { "walls": [], "rooms": [], "floors": [], "roofs": [], "decks": [], "items": [] }
}
```

- `patch` changes existing parts by `id`. Within `openings`, `null` deletes one and a new id adds one. Patches are shallow, so give `leaf` whole. An unknown id raises an error.
- `cut` takes stretches out of a wall and leaves the rest, with its openings, standing.
- `endFinish` on a wall names the finish of its end faces. Use it with `cut` when the end belongs to a different room than the wall's own faces.

Ceilings follow the same data. Where a removed wall joins two rooms with the same ceiling, the ceiling runs through; where the ceilings or roofs differ, the wall line carries on above the gap as a header (`ceilingPlan` in `src/viewer/ceilings.js`). Gables and rake boards are clipped where another roof meets them, so no exterior finish shows indoors (`exposedEnd` in `src/viewer/roof.js`).
- Options sharing a `choice` become one dropdown, and the last one picked wins. An option missing something it `needs`, or whose `blockedBy` is on, is held back and returns when the obstacle goes.

Active options merge in stages: every `add`, then every `patch`, `remove` and `cut`. One option can therefore remove a part that another patches. `npm test` merges every pair of options and checks the result.

Run `npm run build` afterwards to include changes in the shareable file.

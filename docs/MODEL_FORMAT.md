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

Each JSON file in `model/variants/` becomes a switch under **Layers**, off by default. Added parts are tinted amber. The baseline is never modified.

```json
{
  "id": "example",
  "name": "Wider deck door",
  "summary": "Shown under the switch",
  "remove": { "items": ["grill"] },
  "patch": {
    "walls": {
      "ext_n": {
        "openings": { "slider_deck": { "span": [3.3, 12.3] }, "win_kitchen": null }
      }
    }
  },
  "add": { "walls": [], "rooms": [], "floors": [], "roofs": [], "items": [] }
}
```

`patch` changes existing parts by `id`. Within `openings`, `null` deletes one and a new id adds one. An unknown id raises an error. Variants cannot change `site` or the chimney yet.

Run `npm run build` afterwards to include a variant in the shareable file.

# cabin-modeling

An interactive Three.js model of the cabin and landscape at 3 E Ponderosa Drive, as photographed in December 2026.

## Open or share it

**`share/3-e-ponderosa-drive.html`** is the whole app in one file (about 0.8 MB). Double-click it, or send it to someone. It needs no server, internet connection or install, only a current desktop or mobile browser with WebGL 2.

The file describes the inside of a private home: room layout, doors, furnishings. Share it with that in mind.

## Controls

| | Mouse / touch | Keyboard |
|---|---|---|
| Orbit | drag, scroll or pinch, right-drag to pan | arrows, `+`, `-` (canvas focused) |
| Walk | drag to look; on-screen stick on touch | `W A S D` or arrows, `Q` / `E` turn, `Shift` run |
| Switch mode | Orbit / Walk | `M` |
| Lift the roof | Lift roof | `L` |
| Reset | Reset | `R` |
| Help and accuracy notes | About | `H` |

**Views** has camera presets, including a floor plan with the roof off. **Rooms** puts you at eye level in a room. **Layers** hides furnishings, vehicles, decor, trees, snow or labels.

## Remodel options

**Remodel** applies changes to the house while you look around. Everything is off at first, which is the cabin as built, and **Back to as-built** clears it all.

- **Ceilings**, room by room: open rafters (the attic crawlspace removed, up to the roof) or low cottage beams under a board ceiling.
- **Remove walls**: six interior walls.
- **Doors**: swing direction, open doorways, double doors, a barn door, French doors to the deck, and new doorways.
- **Western extension**: the 2020 preliminary plan, with its optional windows and deck as separate switches. What the plan leaves open is listed there as assumptions.

Options combine freely. When two cannot exist together, one is held back and the panel says why. The view shows appearance only: removing walls or ceilings needs a structural engineer's review, and nothing here says which walls carry load.

## Work on it

Requires Node 20 or later.

```sh
npm install
npm run dev      # local development server
npm test         # dimension, orientation and variant checks
npm run build    # rebuilds share/3-e-ponderosa-drive.html
```

| Path | Contents |
|---|---|
| `model/baseline.json` | The property: walls, openings, roofs, rooms, items, site, colours. No code. |
| `model/variants/` | Remodel options, as overlays on the baseline. |
| `src/viewer/` | Turns model data into geometry; camera, walking and lighting. |
| `src/ui.js`, `src/remodel.js` | Toolbar and panels. |

See [docs/MODEL_FORMAT.md](docs/MODEL_FORMAT.md) for the data format and how variants work.

## Accuracy

Dimensions come from the photos, not from eyeballing. Lens data in the photos plus several hundred matched points were used to solve where each photo was taken and where walls, openings and roof edges are. The result was scaled to the tape measurements on the two hand sketches, then checked by rendering the model from the same camera positions.

| | Modelled | Basis |
|---|---|---|
| Primary bedroom | 15′2″ × 15′7″ | sketch |
| Guest bedroom | 11′9″ × 12′ | sketch |
| Living room south wall | 19′0″ | sketch |
| House, outside | 38.5 × 32.7 ft | solved, about ±½ ft |
| Garage, outside | 24.1 × 21.9 ft | solved, about ±1 ft |
| Roof pitch | about 4 in 12 | solved |
| Ceilings | 8 ft | solved |

Estimated because no photo shows them: closet interiors, the wall between the primary bath and guest closet, and a small jog in the kitchen's south wall. The more distant forest, neighbouring houses, far creek bank and street are representative. Furniture, vehicles and trees are simplified shapes in measured positions, and framed pictures are generic stand-ins.

This is a visualisation, not a survey. Measure on site before ordering or building anything.

The source photos, sketches and the 2020 western-extension proposal are private and are not in this repository. The extension is an option, not part of the as-built model.

## Later

In-app editing, AI-generated variants and accounts are not built yet. The baseline/variant split is there to support them.

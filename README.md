# cabin-modeling

An interactive Three.js model of the cabin and landscape at 3 E Ponderosa Drive, as photographed in December 2026.

## Open or share it

**`share/3-e-ponderosa-drive.html`** is the whole app in one file (about 0.9 MB). Double-click it, or send it to someone. It needs no server, internet connection or install, only a current desktop or mobile browser with WebGL 2.

The file describes the inside of a private home: room layout, doors, furnishings. Share it with that in mind.

## Controls

| | Mouse / touch | Keyboard |
|---|---|---|
| Orbit | drag, scroll or pinch, right-drag to pan | arrows, `+`, `-` (canvas focused) |
| Walk | drag to look; on-screen stick on touch | `W A S D` or arrows, `Q` / `E` turn, `Shift` run |
| Switch mode | Orbit / Walk | `M` |
| Lift the roof | Lift roof | `L` |
| Before and after | Today / Design | `B` |
| Edit | Edit; tap a part, then drag it | arrows 1″, `Shift` + arrows 6″ |
| Undo and redo | in the Edit, Remodel and Designs panels | `Ctrl` + `Z`, `Ctrl` + `Shift` + `Z` |
| Reset | Reset | `R` |
| Help and accuracy notes | About | `H` |

**Views** has camera presets, including a floor plan with the roof off. **Rooms** puts you at eye level in a room. **Sun & layers** sets the season and time of day, and hides furnishings, vehicles, decor, trees, snow or labels.

## Remodel options

**Remodel** applies changes to the house while you look around. Everything is off at first, which is the cabin as built, and **Clear all** clears it all.

- **Ceilings**, room by room: open rafters (the attic crawlspace removed, up to the roof) or low cottage beams under a board ceiling.
- **Remove walls**: six interior walls.
- **Doors**: swing direction, open doorways, double doors, a barn door, French doors to the deck, and new doorways.
- **Skylights and windows**: skylights in the main rooms, with a boxed shaft under a flat ceiling, and larger windows.
- **Kitchen**: an island, a peninsula bar, a more open plan, or open shelves.
- **Finishes**: siding, trim, roof, plank floors and ceilings.
- **Outdoors**: deck sizes, a covered porch, a fire pit, paths and planting.
- **Western extension**: the 2020 preliminary plan, with its optional windows and deck as separate switches. What the plan leaves open is listed there as assumptions.

Options combine freely. When two cannot exist together, one is held back and the panel says why. The view shows appearance only: removing walls or ceilings needs a structural engineer's review, and nothing here says which walls carry load.

**Today / Design** appears once an option is on. It flips between the cabin as built and your design without moving the camera. If you are standing somewhere that does not exist today, you stay put until you take a step, and a note says so. Changing an option returns to the design.

New sizes, materials and plants are assumptions, listed in each section of the panel.

## Edit walls, doors and windows

**Edit** lets you change the house directly. Tap a wall, door or window, then drag it, use the arrow keys, or type a length such as `12' 6"`. Dimensions update as you drag, and the model rebuilds when you let go. Dragging anywhere else still moves the camera.

- **Inside walls move**, with everything joined to them. Many can only move a few inches because closets and doors are close by; the panel gives the limit and what sets it. Moving the neighbour first makes room.
- **Outside walls stay put**, because the roof and foundation rest on them. Their doors and windows can still be moved and resized.
- **Remodel options keep your edits.** If an option removes something you edited, the panel says so, and the edit returns when the option is off.

Moving a wall here is a visual idea, not an engineering check.

## Designs

The title in the corner opens **Designs**. Changing anything starts a design, saved in this browser as you go. Today's cabin is always first in the list and cannot be changed.

- Rename, duplicate or delete a design, or start another.
- **Copy link** puts the whole design in a web address. It works from the published site; from a file on disk, use the file instead.
- **Save as file** and **Open a file** move a design between devices. Opening someone's design adds it to your list and never replaces yours.

Designs live in this browser only, and clearing site data deletes them, so keep a file of any that matter.

A design is a short JSON file that an AI or a script can write: see [docs/DESIGN_FORMAT.md](docs/DESIGN_FORMAT.md). `npm run check-design -- my.cabin.json` checks one.

## Sun and season

**As photographed** is the look of the photos, not a calculated sun. The other seasons place the sun for the date, clock time and about 40° N. It is approximate: north comes from the floor-plan sketch, the horizon is flat, hills are ignored and clock time can be off by about 15 minutes. The model's trees are partly representative, so treat tree shade as an impression. Only winter has snow; the Snow switch overrides that.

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
| `model/designs/` | A sample design. |
| `src/design.js`, `src/viewer/edits.js` | The design format, and how edits change the model. Used by the app, the tests and `check-design`. |
| `src/edit.js`, `src/designs.js`, `src/store.js`, `src/share.js` | Edit mode, the Designs panel, saving, links and files. |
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

Adding or removing walls freely, a built-in AI assistant and accounts are not built.

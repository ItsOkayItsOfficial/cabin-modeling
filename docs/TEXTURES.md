# Photo textures

The app has two looks, under **Sun & layers → Surfaces**. **Light** draws every texture in code. **Photo** puts photographs of similar materials on the fireplace brick, the siding and the snow-free ground, and draws the rest. Colours still come from the cabin model and the chosen finishes; the exact grain and bricks are not the real ones.

## Where they come from

All three are CC0 (public domain, no attribution needed). Each source page and the two license pages ([Poly Haven](https://polyhaven.com/license), [ambientCG](https://docs.ambientcg.com/license/)) were checked when they were chosen. None of the owner's photos are used.

| File | Used for | Source | License | Size of one repeat |
| --- | --- | --- | --- | --- |
| `brick` | Fireplace | [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) | CC0 | 3.27 ft, scaled so courses match the measured 2.8 in |
| `siding` | Outside walls | [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey) | CC0 | 5 ft, scaled to 12 in boards |
| `ground` | Ground without snow | [Ground073](https://ambientcg.com/view?id=Ground073) | CC0 | 6.56 ft, an estimate |

Materials are shared, so all siding changes, including the garage and the western extension. Siding colours chosen under Remodel tint the photo.

A trial also covered floors, painted walls, ceilings, shingles, snow and asphalt. Those looked no better than the drawn versions, so they were dropped.

## How it works

- `src/viewer/photo-textures.json` lists the textures, their scale and the surfaces they cover. `src/viewer/photo.js` loads and applies them.
- Each has a colour and a normal map, 1024 px WebP. Crevice shading is baked into the colour.
- The app opens in Light, then loads the photos from `textures/` next to the page and switches once all have arrived. If any fail, it stays in Light and says so. It never contacts another site.
- It does not load them if the visitor chose Light before, or has data saving on.
- A page opened from disk cannot read the files next to it, so the small file stays in Light there. The detailed file has the photos inside.

## Changing them

Edit the list, then run `node scripts/textures.mjs` (needs ImageMagick 7 and unzip) and `npm run build`. To try another size without touching the repo: `node scripts/textures.mjs 2048 /tmp/textures`.

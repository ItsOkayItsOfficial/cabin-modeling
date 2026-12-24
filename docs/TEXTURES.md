# Photo textures (trial)

The app has two looks, under **Sun & layers → Surfaces**. **Light** draws every texture in code. **Photo** puts photographs of similar materials on the large surfaces. Colours still come from the cabin model and the chosen finishes; the exact grain and bricks are not the real ones.

## Where they come from

All eight are CC0 (public domain, no attribution needed). Each source page and the two license pages ([Poly Haven](https://polyhaven.com/license), [ambientCG](https://docs.ambientcg.com/license/)) were checked when the trial was made. None of the owner's photos are used.

| File | Used for | Source | License | Size of one repeat |
| --- | --- | --- | --- | --- |
| `floor` | Plank floors | [Laminate Floor 02](https://polyhaven.com/a/laminate_floor_02) | CC0 | 5.58 ft, from the source |
| `brick` | Fireplace | [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) | CC0 | 3.27 ft, scaled so courses match the measured 2.8 in |
| `plaster` | Painted walls, white ceilings | [Plastered Wall](https://polyhaven.com/a/plastered_wall) | CC0 | 6.56 ft, from the source |
| `siding` | Outside walls | [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey) | CC0 | 5 ft, scaled to 12 in boards |
| `shingles` | Roof without snow | [RoofingTiles003](https://ambientcg.com/view?id=RoofingTiles003) | CC0 | 7.5 × 6.25 ft, an estimate from standard tabs |
| `snow` | Snow on ground and roof | [Snow010A](https://ambientcg.com/view?id=Snow010A) | CC0 | 9 ft, an estimate |
| `ground` | Ground without snow | [Ground073](https://ambientcg.com/view?id=Ground073) | CC0 | 6.56 ft, an estimate |
| `asphalt` | Driveway | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | CC0 | 9.84 ft, from the source |

Materials are shared, so these surfaces change everywhere in the cabin, not only in the living room and at the front. Everything else keeps the drawn look, as do finishes with a different pattern: slate floors, metal roofs and pine ceilings.

## How it works

- `src/viewer/photo-textures.json` lists the textures, their scale and the surfaces they cover. `src/viewer/photo.js` loads and applies them.
- Each has a colour and a normal map, 1024 px WebP. Crevice shading is baked into the colour.
- The app opens in Light, then loads the photos from `textures/` next to the page and switches once all have arrived. If any fail, it stays in Light and says so. It never contacts another site.
- It does not load them if the visitor chose Light before, or has data saving on.
- A page opened from disk cannot read the files next to it, so the small file stays in Light there. The detailed file has the photos inside.

## Changing them

Edit the list, then run `node scripts/textures.mjs` (needs ImageMagick 7 and unzip) and `npm run build`. To try another size without touching the repo: `node scripts/textures.mjs 2048 /tmp/textures`.

# Design format

A design is a small JSON file listing what differs from the cabin as built. It never contains the cabin itself, so nothing in it can change `model/baseline.json`. The app saves, shares and opens designs in this format, and a person or an AI can write one directly.

[model/designs/bright-living-room.cabin.json](../model/designs/bright-living-room.cabin.json) changes the house, and [model/designs/fire-circle.cabin.json](../model/designs/fire-circle.cabin.json) changes furniture and landscaping. Both were written by hand.

## Write one

1. List the ids and limits: `npm run check-design -- --ids`. Add a design file to see them with that design's options and edits applied.
2. Write the file.
3. Check it: `npm run check-design -- my.cabin.json`. Exit code 0 means valid, 1 means the app would refuse it, 2 means the file could not be read.
4. Open it in the app: the title in the corner → **Open a file**. Or add `--link <address of the app>` in step 3 to print a link that opens it.

```json
{
  "format": "cabin-design",
  "version": 2,
  "name": "Deeper closet",
  "options": ["ceiling-living-open", "skylight-living"],
  "edits": {
    "walls": { "mas_closet": { "move": -3 } },
    "openings": { "win_picture": { "width": 10, "sill": 1.5 } },
    "items": {
      "sofa": { "removed": true },
      "new_sofa": { "type": "sofa", "pos": [9, 20], "facing": 0, "look": "forest" },
      "new_firepit": { "type": "fire-pit", "pos": [72, -22] }
    }
  }
}
```

## Fields

| Field | | Meaning |
|---|---|---|
| `format` | required | Always `"cabin-design"`. |
| `version` | required | `2`, or `1` for a design without `edits.items`. |
| `name` | optional | Up to 80 characters. |
| `notes` | optional | Up to 2,000 characters, shown as plain text. |
| `baseline` | optional | `{id, rev}` of the house model the design was made for. The app writes it. Leave it out when writing by hand. |
| `options` | optional | Ids of Remodel options, in the order they were chosen. |
| `edits.walls` | optional | `{wallId: {move}}` |
| `edits.openings` | optional | `{openingId: {move, width, sill, head}}`; give only what changes. |
| `edits.items` | optional | Furniture and landscaping, by item id. See [Items](#items). |

All lengths are decimal feet.

- `move` is measured from where the part stands with the same options and no edits. Positive is north or east, negative south or west.
- `width` is the new clear width, not a difference. `sill` and `head` are the new heights of the bottom and top above the floor. `sill` only affects windows.
- When a wall moves, everything joined to it follows, so an opening in a joined wall needs no edit of its own.

## Items

`npm run check-design -- --ids` lists everything already in the cabin, and the catalog with sizes and looks.

**Something already there** is named by its id. Give `{"removed": true}`, or any of `pos`, `facing` and `z`.

**Something new** needs an id starting with `new_`, of your choice:

| Field | | Meaning |
|---|---|---|
| `type` | required | Id of a catalog entry. |
| `pos` | required | `[x, y]` of its centre in feet: x to the east, y to the north, from the house's south-west corner. x runs from -60 to 120, y from -125 to 95. |
| `facing` | optional | Compass direction its front points: 0 north, 90 east, 180 south (the default), 270 west. |
| `look` | optional | One of the entry's looks. The first is used if left out. |
| `size` | optional | `[width, depth]`, or `[width, height]` for things on a wall, within the entry's limits. |
| `z` | optional | Height of the bottom above the floor, for things on a wall only. |
| `room` | optional | Give it when the item stands in a room that an option adds, such as `x_bed`. It then waits while that option is off. |

- The app works out what an item stands on: a floor, a deck, or the ground with or without snow.
- Entries marked `wall` are put against the nearest wall face. Entries marked `ground` need open ground.
- Rooms' `floors` and walls in `model/baseline.json` give the coordinates to aim for.
- Moving furniture carries what stands on it. Removing it removes that too.
- Kitchen and bath fixtures, stairs, ceiling fans and lights cannot be moved or removed. Remodel options change some of them.
- An item put into a wall is moved out of it, and the message says how far. Items in each other's way, or in a doorway, are allowed and noted.

## Errors and warnings

**Errors** mean the design cannot be opened: invalid JSON, an unknown field, a wrong type, a number out of range, or a `version` newer than the app.

**Warnings** mean it opens, but something has no effect or is limited. Nothing is removed from the design:

- an option or part id this cabin does not have;
- an option that clashes with another, or waits for one that is off;
- a catalog entry, look or size this version of the app does not have;
- a wall, opening or item that an option removes. The edit returns when that option is turned off;
- a wall that cannot go as far as asked. It goes as far as it can, and the message says what stops it;
- a `baseline` that differs from the current model.

## What can change

Inside walls can move. Outside walls stay put, because the roof and foundation rest on them, but their doors and windows can be moved and resized. A wall stops:

- 1½ ft short of the next parallel wall, or 1 ft before the far end of a wall it joins;
- where a door in a joined wall has no more space to shift;
- at the fireplace.

Several walls in this house can move only a few inches because closets and doors are close by. Edits apply together, so moving the neighbour as well makes more room.

Attached fixtures and pictures move with a wall, and furniture in its path is pushed along. The checker prints a note when a window had to shift, a picture was taken down, or furniture ends up in a wall or doorway.

These are visual studies. The format does not know which walls carry load.

## Links

`#design=` followed by one letter and URL-safe base64 of the file: `z` for raw DEFLATE, `j` for plain UTF-8. The part after `#` is not sent to the web server.

## Changing the format

`src/design.js` reads, checks and applies designs for both the app and the checker. Version 2 added `edits.items`; designs without items are still written as version 1, so older copies of the app can open them. Raise `VERSION` when older apps could not read a file correctly, and keep reading older versions. Catalog entries live in `src/viewer/catalog.js`; saved designs name them, so an entry or look may be redrawn but not renamed or removed.

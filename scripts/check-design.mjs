/**
 * Checks a saved design without opening the app.
 *   npm run check-design -- my.cabin.json [--link https://…]   exit code 1 when the design cannot be used
 *   npm run check-design -- --ids [my.cabin.json]              everything a design can refer to, with limits
 */
import { readFileSync, readdirSync } from 'node:fs';
import { applyDesign, emptyDesign, readDesign, wallReach } from '../src/design.js';
import { encodeDesign } from '../src/share.js';
import { ceilingOptions } from '../src/viewer/options.js';
import { findOpening, listParts, openingLimits } from '../src/viewer/edits.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const base = read('../model/baseline.json');
const authored = readdirSync(new URL('../model/variants/', import.meta.url)).filter((f) => f.endsWith('.json')).sort().flatMap((f) => read(`../model/variants/${f}`));
const defs = [...ceilingOptions(base, authored), ...authored];

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, name === '--link' ? 2 : 1); };
const link = flag('--link')?.[1];
const ids = flag('--ids');
const file = args[0];
if (!file && !ids) {
  console.error('Usage: npm run check-design -- <file.json> [--link <app address>]\n       npm run check-design -- --ids [file.json]');
  process.exit(2);
}

let design = emptyDesign();
if (file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { console.error(`Cannot read ${file}: ${e.message}`); process.exit(2); }
  const got = readDesign(text, base, defs);
  for (const t of got.errors) console.error(`error    ${t}`);
  for (const t of got.warnings) console.log(`warning  ${t}`);
  if (!got.design) process.exit(1);
  design = got.design;
}

const { model, report } = applyDesign(base, defs, design);
const ft = (v) => v.toFixed(2);
if (ids) {
  console.log('Lengths in feet. `move` is measured from where the part is with these options but no edits; + is north or east.\n\nOPTIONS');
  for (const d of defs) console.log(`  ${d.id.padEnd(26)} ${d.name}${d.choice ? `  [one of: ${d.choice}]` : ''}${d.needs?.length ? `  [needs: ${[].concat(d.needs).join(', ')}]` : ''}`);
  const parts = listParts(model);
  console.log('\nWALLS (allowed move)');
  for (const p of parts.walls) {
    if (p.fixed) { console.log(`  ${p.id.padEnd(16)} fixed            ${p.name}`); continue; }
    const { lo, hi } = wallReach(base, defs, design, p.id);
    console.log(`  ${p.id.padEnd(16)} ${`${ft(lo.at)} to ${ft(hi.at)}`.padEnd(16)} ${p.name}`);
  }
  console.log('\nOPENINGS (as it stands; the span it can use along the wall)');
  for (const p of parts.openings) {
    const { opening: o } = findOpening(model, p.id);
    const l = openingLimits(model, p.id);
    console.log(`  ${p.id.padEnd(16)} ${`${o.type} ${ft(o.span[1] - o.span[0])} wide, sill ${ft(o.sill)}, head ${ft(o.head)}, at ${ft(o.span[0])}-${ft(o.span[1])} in ${ft(l.lo)}-${ft(l.hi)}`.padEnd(82)} ${p.name}`);
  }
} else {
  for (const r of report) console.log(`${r.level === 'note' ? 'note     ' : 'warning  '}${r.kind === 'note' ? '' : `${r.kind} ${r.id}: `}${r.text}`);
  console.log(`ok       “${design.name}” is a valid design.`);
  if (link) console.log(`\n${link.replace(/#.*$/, '')}#design=${await encodeDesign(design, base)}`);
}

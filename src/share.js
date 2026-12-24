/** Designs as links and files. Nothing is sent anywhere: a link carries the whole design after the `#`. */
import { TEXT_MAX, toFile } from './design.js';

const KEY = 'design';
const LINK_MAX = 8000;
const UNPACKED_MAX = 500_000;

const toBase64 = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function drain(stream, max) {
  const reader = stream.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error('too large'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** `z` marks packed text, `j` plain text for browsers that cannot pack. */
export async function encodeDesign(design, base) {
  const bytes = new TextEncoder().encode(JSON.stringify(toFile(design, base)));
  if (typeof CompressionStream === 'undefined') return `j${toBase64(bytes)}`;
  return `z${toBase64(await drain(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')), Infinity))}`;
}

export async function decodeDesign(code) {
  if (code.length > TEXT_MAX) throw new Error('too large');
  const bytes = fromBase64(code.slice(1));
  if (code[0] === 'j') return new TextDecoder().decode(bytes);
  if (code[0] !== 'z') throw new Error('unknown kind');
  return new TextDecoder().decode(await drain(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')), UNPACKED_MAX));
}

/** The design text in the address, or null when there is none. Throws when it is damaged. */
export async function designInAddress(hash) {
  const code = hash.match(/^#design=([\s\S]*)$/)?.[1];
  return code === undefined ? null : decodeDesign(code.trim());
}

/** A link to this page with the design in it, or null when a file is the better way. */
export async function shareLink(design, base, here = location) {
  if (!/^https?:$/.test(here.protocol)) return { link: null, why: 'The app was opened from your disk, so a link would only work on this computer. Send the design as a file, or share from the online version.' };
  const link = `${here.origin}${here.pathname}${here.search}#${KEY}=${await encodeDesign(design, base)}`;
  if (link.length > LINK_MAX) return { link: null, why: 'This design has too many changes for a link. Send it as a file.' };
  return { link, why: '' };
}

export const fileName = (name) => `${name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'design'}.cabin.json`;

export function downloadDesign(design, base) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(toFile(design, base), null, 2)}\n`], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName(design.name) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Outlines, dimension lines and drag handles, drawn as SVG and HTML over the 3D picture so that they stay crisp. */
import * as THREE from 'three';
import { el } from './ui.js';
import { toV3 } from './viewer/units.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (q[1] - out.at(-2)[1]) - (out.at(-1)[1] - out.at(-2)[1]) * (q[0] - out.at(-2)[0]) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

/** Corners of a box given in model feet, turned by `facing` about its centre. */
export function boxCorners({ x, y, z, w, d, h, facing = 0 }) {
  const a = (facing * Math.PI) / 180;
  const out = [];
  for (const dz of [0, h]) for (const v of [-d / 2, d / 2]) for (const u of [-w / 2, w / 2]) {
    out.push(toV3(x + u * Math.cos(a) + v * Math.sin(a), y - u * Math.sin(a) + v * Math.cos(a), z + dz));
  }
  return out;
}

export class Marks {
  constructor(viewer, host) {
    this.viewer = viewer;
    this.svg = svg('svg', { class: 'marks' });
    this.svg.setAttribute('aria-hidden', 'true');
    this.tags = el('div', { class: 'tags', 'aria-hidden': 'true' });
    host.append(this.svg, this.tags);
    this.boxes = []; // {corners, class}
    this.lines = []; // {a, b, text, off}
    this.handles = []; // {el, at, along?, push?}
    this.seen = '';
  }

  set({ boxes = [], lines = [] }) {
    this.boxes = boxes;
    this.lines = lines;
    this.seen = '';
    this.draw();
  }

  /** Replaces the handles; each keeps its element while it is dragged, so only positions change after this. */
  setHandles(list) {
    for (const h of this.handles) if (!list.includes(h)) h.el.remove();
    for (const h of list) if (!h.el.isConnected) this.tags.append(h.el);
    this.handles = list;
    this.seen = '';
  }

  /** Screen ends of a segment, cut where it passes behind the camera; null when all of it is behind. */
  segment(a, b) {
    const { camera, canvas } = this.viewer;
    const p = a.clone().applyMatrix4(camera.matrixWorldInverse);
    const q = b.clone().applyMatrix4(camera.matrixWorldInverse);
    const near = -0.08;
    if (p.z > near && q.z > near) return null;
    if (p.z > near) p.lerp(q, (p.z - near) / (p.z - q.z));
    else if (q.z > near) q.lerp(p, (q.z - near) / (q.z - p.z));
    return [p, q].map((v) => {
      v.applyMatrix4(camera.projectionMatrix);
      return [(v.x * 0.5 + 0.5) * canvas.clientWidth, (-v.y * 0.5 + 0.5) * canvas.clientHeight];
    });
  }

  draw() {
    const { camera, canvas } = this.viewer;
    const key = `${camera.matrixWorld.elements.map((v) => v.toFixed(4))}|${camera.fov}|${canvas.clientWidth}x${canvas.clientHeight}`;
    if (key === this.seen) return;
    this.seen = key;
    camera.updateMatrixWorld();
    const out = [];
    for (const { corners, class: c } of this.boxes) {
      const segs = EDGES.map(([i, j]) => this.segment(corners[i], corners[j]));
      const eye = new THREE.Vector3();
      const whole = corners.every((v) => eye.copy(v).applyMatrix4(camera.matrixWorldInverse).z < -0.08);
      const g = svg('g', { class: c });
      if (whole) g.append(svg('polygon', { points: hull(segs.filter(Boolean).flat()).map((p) => p.map((v) => v.toFixed(1)).join()).join(' ') }));
      g.append(svg('path', { d: segs.filter(Boolean).map(([p, q]) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('') }));
      out.push(g);
    }
    for (const t of this.tags.querySelectorAll('.dim')) t.remove();
    for (const { a, b, text, off = 0 } of this.lines) {
      const s = this.segment(a, b);
      if (!s) continue;
      const [p, q] = s;
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const n = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
      const at = ([x, y], k) => `${(x + n[0] * k).toFixed(1)} ${(y + n[1] * k).toFixed(1)}`;
      out.push(svg('path', { class: 'dimline', d: `M${at(p, off)}L${at(q, off)}M${at(p, off - 6)}L${at(p, off + 6)}M${at(q, off - 6)}L${at(q, off + 6)}` }));
      const tag = el('span', { class: 'dim', text });
      const side = off ? Math.sign(off) * 14 : 0;
      tag.style.left = `${(p[0] + q[0]) / 2 + n[0] * (off + side)}px`;
      tag.style.top = `${(p[1] + q[1]) / 2 + n[1] * (off + side)}px`;
      this.tags.append(tag);
    }
    this.svg.replaceChildren(...out);
    for (const h of this.handles) {
      const s = this.segment(h.at, h.at);
      h.el.hidden = !s;
      if (!s) continue;
      let [x, y] = s[0];
      if (h.from) {
        // Kept clear of the middle handle when the part is small on screen.
        const m = this.segment(h.from, h.from)?.[0];
        if (m) {
          const d = Math.hypot(x - m[0], y - m[1]) || 1;
          const reach = Math.max(d + 16, 42);
          x = m[0] + ((x - m[0]) / d) * reach;
          y = m[1] + ((y - m[1]) / d) * reach;
        }
      }
      h.el.style.left = `${x}px`;
      h.el.style.top = `${y}px`;
      if (h.axis) {
        const e = this.segment(h.at, h.axis);
        if (e) h.el.style.setProperty('--turn', `${Math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0])}rad`);
      }
    }
  }
}

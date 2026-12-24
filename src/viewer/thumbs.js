import * as THREE from 'three';
import { buildItem } from './model.js';
import { FT } from './units.js';
import { catalogItem } from './catalog.js';

const SIZE = 176; // device pixels
const AWAY = 900; // metres; beyond the reach of the house's shadows

/**
 * Small pictures of catalog entries, drawn with the viewer's own renderer and lights just before the main picture is,
 * so nothing extra is downloaded and no second WebGL context is needed. One per frame keeps the view responsive.
 */
export class Thumbs {
  constructor(viewer) {
    this.viewer = viewer;
    this.done = new Map();
    this.queue = [];
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 80);
  }

  /** A canvas for the entry, filled in as soon as it has been drawn. */
  get(entry) {
    let c = this.done.get(entry.id);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = SIZE;
      this.done.set(entry.id, c);
      this.queue.push({ entry, canvas: c });
    }
    return c;
  }

  /** Draws the next picture. Call right before the main render, which has to follow in the same frame. */
  step() {
    const next = this.queue.find((q) => q.canvas.isConnected);
    if (!next) return;
    this.queue.splice(this.queue.indexOf(next), 1);
    const { viewer: v } = this;
    const { renderer: r, scene } = v;
    const item = catalogItem('new_x', { type: next.entry.id, pos: [0, 0], facing: 158 });
    const g = buildItem(item, v.mats);
    const holder = new THREE.Group();
    holder.scale.setScalar(FT);
    holder.position.x = AWAY;
    holder.add(g);
    const kept = { background: scene.background, fog: scene.fog, env: scene.environmentIntensity, sun: v.sun.intensity, fill: v.fill.intensity, exposure: r.toneMappingExposure, clear: r.autoClear };
    const hidden = scene.children.filter((o) => o.visible && !o.isLight && !o.isCamera);
    for (const o of hidden) o.visible = false;
    scene.add(holder);
    scene.background = new THREE.Color('#d9d6cf');
    scene.fog = null;
    scene.environmentIntensity = Math.max(0.9, kept.env);
    v.sun.intensity = Math.max(1.1, kept.sun);
    r.toneMappingExposure = 1.1;
    r.autoClear = true;
    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(holder);
    const ball = box.getBoundingSphere(new THREE.Sphere());
    this.camera.position.copy(ball.center).add(new THREE.Vector3(0.1, next.entry.type === 'rug' ? 1.1 : 0.42, 1).normalize().multiplyScalar(ball.radius * 4.1));
    this.camera.lookAt(ball.center);
    const px = SIZE / r.getPixelRatio();
    const size = r.getSize(new THREE.Vector2());
    r.setRenderTarget(null);
    r.setViewport(0, 0, px, px);
    r.setScissor(0, 0, px, px);
    r.setScissorTest(true);
    r.render(scene, this.camera);
    next.canvas.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    scene.remove(holder);
    g.traverse((o) => o.geometry?.dispose());
    Object.assign(scene, { background: kept.background, fog: kept.fog, environmentIntensity: kept.env });
    v.sun.intensity = kept.sun;
    r.toneMappingExposure = kept.exposure;
    r.autoClear = kept.clear;
    for (const o of hidden) o.visible = true;
    v.invalidate();
  }
}

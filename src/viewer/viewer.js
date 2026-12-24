import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FT, toV3, cameraYawFromFacing } from './units.js';
import { Materials } from './materials.js';
import { buildModel, indoors, roomAt } from './model.js';
import { resolveOptions } from './options.js';
import { applyDesign, contentKey, editCount, sameHouse, emptyDesign } from '../design.js';
import { makeSky } from './sky.js';
import { OcclusionRenderer } from './occlusion.js';
import { Thumbs } from './thumbs.js';
import { SEASONS, dayLength, lightFor, sunPosition } from './sun.js';

const LIFT = 26; // feet the roof rises before it is hidden
const EYE_FT = 5.4;
const WALK_R = 0.75; // body radius, feet
const ORBIT_FOV = 42;
const WALK_FOV = 74;

// Photographic response: linear through the mid-tones, soft highlight shoulder. Keeps the measured paint colours true.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color = pow(max(color, 0.0) * toneMappingExposure, vec3(1.2)) * 1.18;
    float p = max(color.r, max(color.g, color.b));
    const float s = 0.6;
    if (p <= s) return color;
    float d = 1.0 - s;
    float n = 1.0 - d * d / (p + d - s);
    return mix(vec3(n), color * n / p, 1.0 / (0.2 * (p - n) + 1.0));
  }`
);

// Late-afternoon December light from the south-west, matched to the photos by eye.
const PHOTO_SUN = new THREE.Vector3(-0.62, 0.44, 0.66).normalize();
const CHRISTMAS = new Set(['stocking', 'garland', 'stringOrnaments', 'wreath', 'sign']);

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class CabinViewer {
  constructor(canvas, baseModel, variantDefs = []) {
    this.canvas = canvas;
    this.baseModel = baseModel;
    this.variantDefs = variantDefs;
    this.activeVariants = [];
    this.wanted = [];
    this.design = emptyDesign();
    this.report = []; // edits that could not be carried out in full
    this.highlight = false;
    this.comparing = false; // true while today's cabin is shown instead of the design
    this.stash = null; // the side of the comparison that is not on screen; today's cabin stays valid as options change
    this.light = { season: 'photo', hour: 15 };
    this.surfaces = 'light'; // or 'photo', 'loading', 'failed'; see setSurfaces
    this.listeners = new Set();
    this.mode = 'orbit';
    this.roofOn = true;
    this.roofAnim = null;
    this.layers = { furnishings: true, vehicles: true, site: true, decor: true, trees: true, snow: true, labels: true };
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.walk = { x: 0, y: 0, yaw: 0, pitch: 0, eye: 0 };
    this.flight = null;
    this.detail = !window.matchMedia?.('(pointer: coarse)').matches;
    this.slow = 0;
    this.dirty = 2;
    this.movedAt = 0;

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.CustomToneMapping;
    r.toneMappingExposure = 1.32;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#aab2b5', 80, 430);
    this.camera = new THREE.PerspectiveCamera(ORBIT_FOV, 1, 0.06, 1200);
    this.mats = new Materials(baseModel.palette);

    this.sunDir = PHOTO_SUN.clone();
    this.sky = makeSky(this.sunDir);
    this.scene.add(this.sky);
    this.envSky = makeSky(this.sunDir, true);
    this.envScene = new THREE.Scene();
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.updateEnvironment();

    this.sun = new THREE.DirectionalLight('#ffeedb', 1.15);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -25, right: 25, top: 21, bottom: -21, near: 10, far: 190 });
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    // Fill for dusk and night only: moonlight outside, the glow of unmodelled bounce from the lamps inside.
    this.fill = new THREE.HemisphereLight('#ffffff', '#ffffff', 0);
    this.scene.add(this.fill);
    // A few real lights follow the viewer to the nearest lamps; lighting all of them would slow every pixel.
    this.lamps = Array.from({ length: 3 }, () => new THREE.PointLight('#ffffff', 0, 9, 1.7));
    this.scene.add(...this.lamps, this.camera);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 2.5, maxDistance: 120, maxPolarAngle: Math.PI * 0.497, screenSpacePanning: false });

    this.occlusion = new OcclusionRenderer(r);
    this.thumbs = new Thumbs(this);

    this.content = null;
    this.reasons = resolveOptions(variantDefs, []).reasons;
    this.rebuild();
    this.bindInput();
    this.resize();
    this.goToView('default', { instant: true });
    this.timer = new THREE.Timer();
    r.setAnimationLoop((t) => this.frame(t));
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type, detail) {
    for (const fn of this.listeners) fn(type, detail);
  }

  get model() {
    return this.merged;
  }

  rebuild({ itemsOnly = false } = {}) {
    const old = this.content;
    const built = applyDesign(this.baseModel, this.variantDefs, this.comparing ? emptyDesign() : this.design);
    this.merged = built.model;
    // `plain` is the design without its free-form edits, which are measured from it.
    if (!this.comparing) Object.assign(this, { report: built.report, plain: built.plain });
    if (itemsOnly) {
      old.updateItems(this.merged);
      this.show();
      return;
    }
    this.mats.setFinish(this.merged.finish);
    this.content = buildModel(this.merged, this.mats, { highlight: this.highlight, reuse: old });
    if (old) {
      this.scene.remove(old.root);
      if (this.stash?.content !== old) old.dispose();
    }
    this.show();
  }

  /** Puts the current build on screen and applies everything that is not part of it. */
  show() {
    this.scene.add(this.content.root);
    this.placeSun();
    this.lampSpots = this.content.lights.map(({ item, z }) => {
      const garage = item.type === 'opener';
      return {
        pos: toV3(item.pos[0], item.pos[1], z),
        color: garage ? '#fff0d6' : item.ceiling && !item.crystal ? '#fff1de' : '#ffd6a8',
        power: garage ? 6 : item.type === 'lampTable' ? 3.6 : item.crystal ? 2.4 : 1.2
      };
    });
    this.applyLayers();
    this.applyRoof();
    this.emit('rebuilt', this.merged);
  }

  /**
   * Shows today's cabin (`true`) or the design (`false`) from the same viewpoint. The chosen options are kept. A walker
   * is not moved, even where today there is a wall or no floor, until they take a step.
   */
  setCompare(on) {
    if (on === this.comparing || (on && !this.hasDesign)) return;
    this.comparing = on;
    this.walk.hold = this.mode === 'walk' && (on || !!this.walk.hold);
    const other = this.stash;
    this.stash = { content: this.content, merged: this.merged };
    if (other) {
      this.scene.remove(this.content.root);
      Object.assign(this, other);
      this.content.root.add(this.content.site.group); // both sides may share the grounds
      this.show();
    } else this.rebuild();
    if (this.mode === 'walk' && !this.walk.hold) {
      this.collide(this.walk);
      this.applyWalkCamera();
    }
    this.updateMood();
    this.emit('compare', on);
  }

  /** What today's cabin has at the walker's spot, when standing there would not be possible or is outdoors. */
  compareNote() {
    if (!this.comparing || this.mode !== 'walk' || !this.walk.hold) return '';
    const { x, y } = this.walk;
    const room = roomAt(this.stash.merged, x, y);
    if (room && !indoors(this.merged, x, y)) return `Today this spot is outside. ${room.name} is part of the design.`;
    const inside = this.content.colliders.some((b) => x > b.minx - 0.3 && x < b.maxx + 0.3 && y > b.miny - 0.3 && y < b.maxy + 0.3);
    return inside ? 'You are standing where there is a wall or fixture today. Step away to see past it.' : '';
  }

  /** The model of the design, also while today's cabin is on screen. */
  get designed() {
    return this.comparing ? this.stash.merged : this.merged;
  }

  /** True when the design differs from today's cabin. */
  get hasDesign() {
    return this.activeVariants.length > 0 || editCount(this.design) > 0;
  }

  /** Requests a set of remodel options by id. Clashing ones are resolved (see options.js); `[]` turns them all off. */
  setVariants(ids, label = 'Remodel options') {
    const known = new Set(this.variantDefs.map((d) => d.id));
    // Options from another version of the app stay in the design, although nothing here can show them.
    const foreign = this.design.options.filter((id) => !known.has(id));
    this.setDesign({ ...this.design, options: [...resolveOptions(this.variantDefs, ids).wanted, ...foreign] }, { label });
  }

  /** The one way a design changes. `label` names the step for undo; without one, the change is not a new step. */
  setDesign(design, { label = null } = {}) {
    // A change belongs to the design, so that is what comes back on screen.
    this.setCompare(false);
    const before = this.design;
    const { wanted, active, reasons } = resolveOptions(this.variantDefs, design.options);
    const same = active.join() === this.activeVariants.join() && contentKey({ ...design, options: [] }) === contentKey({ ...before, options: [] });
    Object.assign(this, { design, wanted, activeVariants: active, reasons });
    if (same) this.emit('rebuilt', this.merged);
    else {
      this.rebuild({ itemsOnly: !this.highlight && sameHouse(design, before) });
      if (this.mode === 'walk') {
        this.collide(this.walk);
        this.applyWalkCamera();
      }
    }
    this.emit('design', { label, before });
  }

  /** Tints parts that options have added. */
  setHighlight(on) {
    this.setCompare(false);
    this.highlight = on;
    this.rebuild();
  }

  applyLayers() {
    const L = this.layers;
    for (const r of this.content.registry) r.obj.visible = this.shown(r);
    this.interiorHidden = false;
    this.content.trees.visible = L.trees;
    this.content.setSnow(L.snow);
    this.mats.setSnow(L.snow);
    this.refreshShadows();
    this.emit('layers', this.layers);
  }

  /** Christmas decorations go away with the season. */
  shown(r) {
    return this.layers[r.layer] !== false && (this.season.christmas || !CHRISTMAS.has(r.item.type));
  }

  /**
   * Chooses between the drawn textures (`light`) and photo textures (`photo`). The drawn ones stay on screen until every
   * photo is ready, and for good if any fails. Resolves to whether the wanted look is showing.
   */
  async setSurfaces(want) {
    const state = (s) => { this.surfaces = s; this.emit('surfaces', s); };
    this.wantPhoto = want === 'photo';
    if (this.wantPhoto) {
      if (!this.mats.photo.sets) state('loading');
      try {
        await this.mats.photo.load();
      } catch (err) {
        console.warn('Photo textures could not be loaded.', err);
        if (this.wantPhoto) state('failed');
        return false;
      }
      if (!this.wantPhoto) return false;
      // One upload per frame, so that moving around stays smooth meanwhile.
      const maps = this.mats.photoMaterials.flatMap((m) => { const p = this.mats.photo.mapsFor(m.userData); return [p.map, p.normalMap]; });
      for (const t of new Set(maps)) {
        await new Promise((next) => setTimeout(next, 16));
        if (!this.wantPhoto) return false;
        this.renderer.initTexture(t);
      }
    }
    this.mats.setPhoto(this.wantPhoto);
    if (this.highlight) this.rebuild(); // tinted copies were made from the other look
    this.refreshShadows();
    state(this.wantPhoto ? 'photo' : 'light');
    return true;
  }

  // ---------- sun and season ----------
  get season() {
    return SEASONS.find((s) => s.id === this.light.season);
  }

  /** Sets the season and clock time. `photo` is the fixed light of the photographs; other seasons use the real sun path. */
  setLight(change) {
    const before = this.light.season;
    this.light = { ...this.light, ...change };
    if (this.light.season !== before) {
      this.mats.setSeason(this.season.tint);
      this.layers.snow = !!this.season.snow;
      this.applyLayers();
    }
    this.lightStale = true;
    this.placeSun();
  }

  sunInfo() {
    const { day, clock } = this.season;
    return day ? { ...sunPosition(day, this.light.hour, clock), ...dayLength(day, clock) } : null;
  }

  placeSun() {
    const info = this.sunInfo();
    const L = info ? lightFor(info.altitude) : { day: 1, dusk: 0, direct: 1, warm: 0 };
    this.lit = L;
    if (info) {
      const alt = THREE.MathUtils.degToRad(info.altitude);
      const az = THREE.MathUtils.degToRad(info.azimuth);
      this.sunDir.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
      this.sun.color.set('#fff3e2').lerp(new THREE.Color('#ff9950'), L.warm * 0.85);
      this.sun.intensity = (this.layers.snow ? 1.2 : 1.75) * L.direct;
    } else {
      this.sunDir.copy(PHOTO_SUN);
      this.sun.color.set('#ffeedb');
      this.sun.intensity = 1.15;
    }
    for (const { material: { uniforms: u } } of [this.sky, this.envSky]) {
      u.day.value = L.day;
      u.dusk.value = L.dusk;
      u.cover.value = info ? 0.45 : 0.85;
      if (this.layers.snow) u.ground.value.setRGB(0.42, 0.43, 0.45, THREE.LinearSRGBColorSpace);
      else if (info) u.ground.value.setRGB(0.2, 0.18, 0.13, THREE.LinearSRGBColorSpace);
    }
    this.scene.fog.color.set('#0b0f16').lerp(new THREE.Color('#aab2b5'), L.day);
    this.content.setDaylight(L.day);
    this.sun.target.position.copy(toV3(30, 10, 0));
    this.sun.position.copy(this.sunDir).multiplyScalar(95).add(this.sun.target.position);
    this.updateMood();
    this.refreshShadows();
  }

  updateEnvironment() {
    const old = this.envMap;
    this.envMap = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 2000);
    this.scene.environment = this.envMap.texture;
    this.mats.setOutdoorLight(this.envMap.texture);
    old?.dispose();
    this.lightStale = false;
  }

  /** Furnishings are not drawn when only solid walls and distant dark windows would be in front of them. */
  cullInterior() {
    const c = this.camera.position;
    const x = c.x / FT;
    const y = -c.z / FT;
    const away = Math.min(...this.merged.floors.filter((f) => f.ceiling).map(({ rect: [a, b, d, e] }) => Math.hypot(Math.max(a - x, 0, x - d), Math.max(b - y, 0, y - e))));
    const hide = this.roofOn && !this.roofAnim && away > 38;
    if (hide === this.interiorHidden) return;
    this.interiorHidden = hide;
    this.invalidate();
    for (const r of this.content.registry) if (r.item.room && r.item.room !== 'garage') r.obj.visible = !hide && this.shown(r);
  }

  refreshShadows() {
    this.renderer.shadowMap.needsUpdate = true;
    this.invalidate();
  }

  setLayer(name, on) {
    this.layers[name] = on;
    this.applyLayers();
    if (name === 'snow' && this.season.day) {
      this.lightStale = true;
      this.placeSun();
    }
  }

  // ---------- roof ----------
  setRoof(on, { instant = false } = {}) {
    if (on === this.roofOn && !this.roofAnim) return;
    this.roofOn = on;
    if (instant || this.reducedMotion) {
      this.applyRoof();
    } else {
      const from = this.content.roofGroup.position.y;
      this.content.roofGroup.visible = true;
      this.roofAnim = { t: 0, from, to: on ? 0 : LIFT };
    }
    this.updateMood();
    this.emit('roof', on);
  }

  applyRoof() {
    const g = this.content.roofGroup;
    g.position.y = this.roofOn ? 0 : LIFT;
    g.visible = this.roofOn;
    this.roofAnim = null;
    this.refreshShadows();
    this.updateMood();
  }

  toggleRoof() {
    this.setRoof(!this.roofOn);
  }

  // ---------- views ----------
  viewDef(id) {
    return this.merged.views.find((v) => v.id === id);
  }

  goToView(id, { instant = false } = {}) {
    const v = this.viewDef(id) ?? this.merged.views[0];
    if (this.mode === 'walk') this.setMode('orbit', { keepCamera: true });
    this.setRoof(v.roof !== 'lifted', { instant });
    this.flyTo(toV3(...v.position), toV3(...v.target), instant);
    this.emit('view', v);
  }

  flyTo(pos, target, instant = false) {
    if (instant || this.reducedMotion) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this.flight = null;
      return;
    }
    this.flight = { t: 0, dur: 1.1, p0: this.camera.position.clone(), p1: pos, t0: this.controls.target.clone(), t1: target };
  }

  /** Turns the walker's head towards `point`. */
  lookAt(point) {
    const d = point.clone().sub(this.camera.position);
    this.walk.yaw = Math.atan2(-d.x, -d.z);
    this.walk.pitch = Math.max(-0.9, Math.min(0.5, Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.6));
    this.applyWalkCamera();
    this.invalidate();
  }

  /** Slides the orbit view so that `point` is in the middle, without turning it. */
  panTo(point) {
    const { target } = this.controls;
    const d = point.clone().sub(target);
    this.flight = { t: 0, dur: this.reducedMotion ? 0.01 : 0.6, p0: this.camera.position.clone(), p1: this.camera.position.clone().add(d), t0: target.clone(), t1: point.clone() };
  }

  /** Straight down on the house with the roof lifted, fitted to the part of the window that `inset` (pixels) leaves free. */
  goToPlan(inset = {}) {
    if (this.mode === 'walk') this.setMode('orbit', { keepCamera: true });
    this.setRoof(false);
    const rects = this.merged.floors.filter((f) => f.ceiling).map((f) => f.rect);
    const [x0, y0, x1, y1] = [0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...rects.map((r) => r[i])));
    const { clientWidth: W, clientHeight: H } = this.canvas;
    const { left = 0, right = 0, top = 0, bottom = 0 } = inset;
    const free = [Math.max(80, W - left - right), Math.max(80, H - top - bottom)];
    const ftPerPx = Math.max((x1 - x0) / free[0], (y1 - y0) / free[1]) * 1.12;
    const height = (ftPerPx * H) / 2 / Math.tan(THREE.MathUtils.degToRad(ORBIT_FOV / 2));
    const x = (x0 + x1) / 2 + ((right - left) / 2) * ftPerPx;
    const y = (y0 + y1) / 2 - ((bottom - top) / 2) * ftPerPx;
    const z = this.merged.floorZ + this.merged.ceilingHeight;
    this.flyTo(toV3(x, y - 0.02, z + height), toV3(x, y, z));
  }

  resetView() {
    this.goToView('default');
    this.emit('reset');
  }

  // ---------- modes ----------
  setMode(mode, { keepCamera = false } = {}) {
    if (mode === this.mode) return;
    if (mode === 'walk') {
      const room = this.merged.rooms.find((r) => r.id === 'living') ?? this.merged.rooms[0];
      this.enterWalkAt(room.spawn.pos, room.spawn.facing);
      return;
    }
    this.mode = 'orbit';
    this.flight = null;
    this.controls.enabled = true;
    this.camera.fov = ORBIT_FOV;
    this.camera.rotation.set(0, 0, 0);
    this.camera.updateProjectionMatrix();
    if (!keepCamera && this.savedOrbit) {
      this.camera.position.copy(this.savedOrbit.pos);
      this.controls.target.copy(this.savedOrbit.target);
    }
    this.controls.update();
    this.updateMood();
    this.emit('mode', 'orbit');
  }

  enterWalkAt(pos, facing) {
    if (this.mode !== 'walk') {
      this.savedOrbit = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
      this.mode = 'walk';
      this.controls.enabled = false;
      this.camera.fov = WALK_FOV;
      this.camera.updateProjectionMatrix();
    }
    this.flight = null;
    this.walk.hold = false;
    this.walk.x = pos[0];
    this.walk.y = pos[1];
    this.walk.yaw = cameraYawFromFacing(facing);
    this.walk.pitch = -0.04;
    this.walk.eye = this.content.standZ(pos[0], pos[1]) + EYE_FT;
    this.applyWalkCamera();
    this.updateMood();
    for (const l of this.lamps) l.intensity = 0;
    this.updateLamps(1);
    this.updateLamps(1);
    this.emit('mode', 'walk');
  }

  goToRoom(id) {
    const r = this.merged.rooms.find((x) => x.id === id);
    if (r?.spawn) {
      if (!this.roofOn) this.setRoof(true, { instant: true });
      this.enterWalkAt(r.spawn.pos, r.spawn.facing);
      this.emit('room', r);
    }
  }

  goToSpot(id) {
    const s = this.merged.spots.find((x) => x.id === id);
    if (!s) return;
    if (!this.roofOn) this.setRoof(true, { instant: true });
    this.enterWalkAt(s.pos, s.facing);
    this.emit('walk', this.walk);
  }

  /** Indoors the sky contributes only through windows, so ambient light is turned down and lamps take over. */
  updateMood() {
    const inside = this.mode === 'walk' && this.roofOn && indoors(this.merged, this.walk.x, this.walk.y);
    const { day, direct } = this.lit;
    // Bare ground is far darker than snow, so the eye (or a camera) opens up for it.
    const open = this.season.day && !this.layers.snow && !inside ? 1.22 : 1;
    this.mood = { env: inside ? 0.62 : 0.92, exposure: (inside ? 1.06 : 0.98) * open * (1 + 0.45 * (1 - day)) * (1 + 0.22 * (1 - direct) * day) };
    this.fill.color.set(inside ? '#ffdcb0' : '#8fa6d8');
    this.fill.groundColor.set(inside ? '#b98a5c' : '#2c3448');
    this.fill.intensity = (inside ? 0.75 : 0.55) * (1 - day);
    // From outside in daylight the panes read as dark reflections; from inside they are clear.
    const g = this.mats.get('glass');
    const clear = inside || !this.roofOn;
    g.opacity = clear ? 0.1 : 0.2 + 0.6 * day;
    g.color.set(clear ? '#b9cdd6' : '#10181b');
    g.emissive.set('#ffb765');
    g.emissiveIntensity = clear ? 0 : 0.75 * (1 - day);
  }

  applyWalkCamera() {
    const w = this.walk;
    this.camera.position.set(w.x * FT, w.eye * FT, -w.y * FT);
    this.camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
  }

  // ---------- input ----------
  bindInput() {
    const c = this.canvas;
    c.tabIndex = 0;
    let look = null;
    c.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'walk') return;
      look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.mode !== 'walk' || !look || look.id !== e.pointerId) return;
      const dx = e.clientX - look.x;
      const dy = e.clientY - look.y;
      look.x = e.clientX;
      look.y = e.clientY;
      this.walk.yaw -= dx * 0.005;
      this.walk.pitch = THREE.MathUtils.clamp(this.walk.pitch - dy * 0.004, -1.2, 1.2);
    });
    const end = (e) => {
      if (look && look.id === e.pointerId) look = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener(
      'wheel',
      (e) => {
        if (this.mode === 'walk') {
          this.walk.pitch = THREE.MathUtils.clamp(this.walk.pitch - e.deltaY * 0.0008, -1.2, 1.2);
          e.preventDefault();
        }
      },
      { passive: false }
    );

    const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    window.addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'shift', 'q', 'e'].includes(k) && this.mode === 'walk') {
        this.keys.add(k);
        if (k.startsWith('arrow')) e.preventDefault();
        return;
      }
      if (e.target.tagName === 'BUTTON' && (k === ' ' || k === 'enter')) return;
      if (k === 'r') this.resetView();
      else if (k === 'b') this.setCompare(!this.comparing);
      else if (k === 'm') this.setMode(this.mode === 'walk' ? 'orbit' : 'walk');
      else if (k === 'l') this.toggleRoof();
      else if (this.mode === 'orbit' && e.target === c && !e.defaultPrevented) this.orbitKey(e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  orbitKey(e) {
    const off = this.camera.position.clone().sub(this.controls.target);
    const s = new THREE.Spherical().setFromVector3(off);
    const step = 0.08;
    let used = true;
    switch (e.key) {
      case 'ArrowLeft': s.theta -= step; break;
      case 'ArrowRight': s.theta += step; break;
      case 'ArrowUp': s.phi = Math.max(0.05, s.phi - step); break;
      case 'ArrowDown': s.phi = Math.min(Math.PI * 0.495, s.phi + step); break;
      case '+': case '=': s.radius = Math.max(this.controls.minDistance, s.radius * 0.88); break;
      case '-': case '_': s.radius = Math.min(this.controls.maxDistance, s.radius / 0.88); break;
      default: used = false;
    }
    if (used) {
      e.preventDefault();
      off.setFromSpherical(s);
      this.flight = null;
      this.camera.position.copy(this.controls.target).add(off);
    }
  }

  setJoystick(x, y) {
    this.joy.x = x;
    this.joy.y = y;
  }

  // ---------- frame ----------
  resize() {
    const p = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, p.clientWidth);
    const h = Math.max(1, p.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.getDrawingBufferSize(this.bufferSize ??= new THREE.Vector2());
    this.occlusion.setSize(this.bufferSize.x, this.bufferSize.y);
    this.invalidate();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  stepWalk(dt) {
    const w = this.walk;
    const k = this.keys;
    const run = k.has('shift') ? 2 : 1;
    let fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0) - this.joy.y;
    let strafe = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0) + this.joy.x;
    const turn = (k.has('arrowleft') || k.has('q') ? 1 : 0) - (k.has('arrowright') || k.has('e') ? 1 : 0);
    w.yaw += turn * 1.7 * dt;
    const len = Math.hypot(fwd, strafe);
    if (len > 1) {
      fwd /= len;
      strafe /= len;
    }
    const speed = 5.2 * run;
    // Camera yaw 0 looks toward -z (north, +y feet); positive yaw turns left (counter-clockwise from above).
    const fx = -Math.sin(w.yaw);
    const fy = Math.cos(w.yaw);
    const mx = (fx * fwd + fy * strafe) * speed * dt;
    const my = (fy * fwd - fx * strafe) * speed * dt;
    if (mx || my) {
      if (w.hold) {
        w.hold = false;
        this.emit('compare', this.comparing);
      }
      w.x += mx;
      w.y += my;
      this.collide(w);
      this.updateMood();
      this.emit('walk', { x: w.x, y: w.y });
    }
    w.x = THREE.MathUtils.clamp(w.x, -95, 135);
    w.y = THREE.MathUtils.clamp(w.y, -150, 71);
    if (!w.hold) w.eye += (this.content.standZ(w.x, w.y) + EYE_FT - w.eye) * Math.min(1, dt * 9);
    this.applyWalkCamera();
  }

  collide(w) {
    const c = this.content;
    for (let it = 0; it < 3; it++) {
      for (const b of c.colliders) {
        const cx = THREE.MathUtils.clamp(w.x, b.minx, b.maxx);
        const cy = THREE.MathUtils.clamp(w.y, b.miny, b.maxy);
        const dx = w.x - cx;
        const dy = w.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < WALK_R * WALK_R) {
          if (d2 < 1e-9) {
            const l = w.x - b.minx, r = b.maxx - w.x, bo = w.y - b.miny, t = b.maxy - w.y;
            const m = Math.min(l, r, bo, t);
            if (m === l) w.x = b.minx - WALK_R;
            else if (m === r) w.x = b.maxx + WALK_R;
            else if (m === bo) w.y = b.miny - WALK_R;
            else w.y = b.maxy + WALK_R;
          } else {
            const d = Math.sqrt(d2);
            w.x = cx + (dx / d) * WALK_R;
            w.y = cy + (dy / d) * WALK_R;
          }
        }
      }
      for (const o of c.obbs) {
        if (this.layers[o.layer] === false) continue;
        const a = THREE.MathUtils.degToRad(o.facing);
        // Item front points toward compass `facing`; local x runs to the item's right.
        const fx = Math.sin(a), fy = Math.cos(a);
        const rx = Math.cos(a), ry = -Math.sin(a);
        const px = w.x - o.cx, py = w.y - o.cy;
        const lx = px * rx + py * ry;
        const ly = px * fx + py * fy;
        const qx = THREE.MathUtils.clamp(lx, -o.hw, o.hw);
        const qy = THREE.MathUtils.clamp(ly, -o.hd, o.hd);
        const ddx = lx - qx;
        const ddy = ly - qy;
        const d2 = ddx * ddx + ddy * ddy;
        const R = 0.35; // people squeeze past furniture
        if (d2 < R * R && d2 > 1e-9) {
          const d = Math.sqrt(d2);
          const push = R - d;
          const nx = ddx / d, ny = ddy / d;
          w.x += (nx * rx + ny * fx) * push;
          w.y += (nx * ry + ny * fy) * push;
        }
      }
      for (const t of c.circles) {
        const dx = w.x - t.x;
        const dy = w.y - t.y;
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) continue;
        const d2 = dx * dx + dy * dy;
        const min = t.r + WALK_R * 0.7;
        if (d2 < min * min && d2 > 1e-9) {
          const d = Math.sqrt(d2);
          w.x = t.x + (dx / d) * min;
          w.y = t.y + (dy / d) * min;
        }
      }
    }
  }

  frame(now) {
    if (this.lightStale) this.updateEnvironment();
    this.timer.update(now);
    const raw = this.timer.getDelta();
    const dt = Math.min(0.1, raw);
    if (this.roofAnim) {
      const a = this.roofAnim;
      a.t += dt / 1.0;
      this.content.roofGroup.position.y = a.from + (a.to - a.from) * ease(Math.min(1, a.t));
      if (a.t >= 1) this.applyRoof();
    }
    if (this.flight) {
      const f = this.flight;
      f.t += dt / f.dur;
      const k = ease(Math.min(1, f.t));
      this.camera.position.lerpVectors(f.p0, f.p1, k);
      this.controls.target.lerpVectors(f.t0, f.t1, k);
      if (f.t >= 1) this.flight = null;
    }
    if (this.mode === 'walk') this.stepWalk(dt);
    else this.controls.update();
    const q = Math.min(1, dt * 3.5);
    this.scene.environmentIntensity += (this.mood.env - this.scene.environmentIntensity) * q;
    this.renderer.toneMappingExposure += (this.mood.exposure - this.renderer.toneMappingExposure) * q;

    this.updateLamps(dt);
    this.cullInterior();

    this.thumbs.step();
    this.present(now, raw);
    this.emit('frame');
  }

  /** Marks the picture as out of date. Nothing is drawn while the view is unchanged. */
  invalidate() {
    this.dirty = 2;
  }

  /** Draws when needed: at reduced resolution while moving on slower machines, and sharp again once still. */
  present(now, raw) {
    this.camera.updateMatrixWorld();
    const lampSum = this.lamps.reduce((t, l) => t + l.intensity, 0);
    const look = `${this.scene.environmentIntensity.toFixed(3)}|${this.renderer.toneMappingExposure.toFixed(3)}|${lampSum.toFixed(2)}`;
    const moving = !this.lastView?.equals(this.camera.matrixWorld) || !!this.roofAnim;
    if (moving) {
      this.prevMoved = this.movedAt;
      this.movedAt = now;
      this.lastView = (this.lastView ?? new THREE.Matrix4()).copy(this.camera.matrixWorld);
    }
    if (look !== this.lastLook) {
      this.lastLook = look;
      this.invalidate();
    }
    const full = Math.min(window.devicePixelRatio || 1, 2);
    const ratio = now - this.movedAt < 220 ? Math.min(full, this.moveRatio ?? full) : full;
    if (Math.abs(ratio - this.renderer.getPixelRatio()) > 0.01) {
      this.renderer.setPixelRatio(ratio);
      this.resize();
    }
    if (moving) this.invalidate();
    else if (this.wasMoving && now - this.movedAt >= 220) {
      this.wasMoving = false;
      this.invalidate();
    }
    if (this.dirty <= 0) return;
    this.dirty -= 1;

    // Learn a comfortable resolution from consecutive moving frames; contact shading is dropped last.
    if (moving && now - this.prevMoved < 400 && now > 4000 && raw < 0.4) {
      this.slow = raw > 0.03 ? this.slow + 1 : Math.max(0, this.slow - 1);
      if (this.slow > 24) {
        this.slow = 0;
        const floor = Math.min(1, full) * 0.65;
        const k = this.moveRatio ?? full;
        if (k > floor + 0.01) this.moveRatio = Math.max(floor, k * 0.8);
        else if (!this.detailPinned && raw > 0.04) this.moveDetail = false;
      }
    }
    if (moving) this.wasMoving = true;
    const settled = now - this.movedAt >= 220;
    if (this.detail && (settled || this.moveDetail !== false)) this.occlusion.render(this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Moves the light pool to the lamps nearest the eye (walking) or the orbit target, fading as they switch. */
  updateLamps(dt) {
    const eye = this.mode === 'walk' ? this.camera.position : this.controls.target;
    const want = this.lampSpots.map((s) => ({ s, d: s.pos.distanceToSquared(eye) })).sort((a, b) => a.d - b.d).slice(0, this.lamps.length).map((q) => q.s);
    for (const l of this.lamps) {
      if (l.spot && want.includes(l.spot)) want.splice(want.indexOf(l.spot), 1);
      else l.leaving = true;
    }
    for (const l of this.lamps) {
      const step = l.spot ? l.spot.power * dt * 4 : 0;
      if (l.leaving) {
        l.intensity = Math.max(0, l.intensity - step);
        if (l.intensity > 0) continue;
        l.spot = want.shift();
        l.leaving = false;
        if (!l.spot) continue;
        l.position.copy(l.spot.pos);
        l.color.set(l.spot.color);
      } else l.intensity = Math.min(l.spot.power, l.intensity + step);
    }
  }

  setDetail(on, pin = false) {
    this.detail = on;
    this.detailPinned = pin;
    this.moveDetail = undefined;
    this.slow = 0;
    this.invalidate();
    this.emit('detail', on);
  }

  /** Screen position (CSS px) of a world point, or null when behind the camera. */
  project(v) {
    const p = v.clone().project(this.camera);
    if (p.z > 1 || p.z < -1) return null;
    const r = this.canvas.getBoundingClientRect();
    return { x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height };
  }

  getState() {
    return {
      mode: this.mode,
      roofOn: this.roofOn,
      layers: { ...this.layers },
      variants: [...this.activeVariants],
      requested: [...this.wanted],
      edits: structuredClone(this.design.edits),
      comparing: this.comparing,
      light: { ...this.light },
      camera: this.camera.position.toArray().map((n) => +(n / FT).toFixed(1)),
      walk: { ...this.walk }
    };
  }
}

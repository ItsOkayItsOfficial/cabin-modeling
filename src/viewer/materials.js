import * as THREE from 'three';
import * as TX from './textures.js';
import { PhotoTextures } from './photo.js';

const S = (o) => new THREE.MeshStandardMaterial(o);

/** Lazy material cache. Keys: a named surface, a palette colour name, '#rrggbb', or 'rug:x' / 'art:x' / 'quilt:x'. */
export class Materials {
  constructor(palette) {
    this.palette = this.basePalette = palette;
    this.cache = new Map();
    this.finish = {};
    this.snow = true;
    this.photo = new PhotoTextures();
    this.photoOn = false;
  }

  /**
   * Remodel finishes, taken from the options' `finish` (see docs/MODEL_FORMAT.md). Each finish gets its own cached
   * materials, so builds with different finishes can exist side by side. Call before building.
   */
  setFinish(finish = {}) {
    this.finish = finish;
    const p = { ...this.basePalette };
    for (const k of ['siding', 'trim']) if (finish[k]) p[k] = finish[k].color;
    this.palette = p;
  }

  /** The part of the finish a surface depends on, or undefined when it is as built. */
  finishFor(key) {
    const f = this.finish;
    if (key === 'siding' || key === 'soffit') return f.siding;
    if (key === 'roof') return f.roof;
    if (key === 'floorLVP') return f.floor;
    if (['ceiling', 'plankCeiling', 'roofBoards', 'rafter'].includes(key)) return f.ceiling?.[key];
  }

  makeFinish(key, f) {
    if (key === 'soffit') return this.tiled(TX.planks([f.color, f.color], 8, { contrast: 0.2 }), [8, 4], { roughness: 0.85 });
    if (key === 'rafter') return this.tinted('wood', f.color, [1, 5], { roughness: 0.8 });
    if (f.kind === 'boards') return this.tiled(TX.planks(f.colors, 8, { contrast: f.contrast ?? 0.3 }), key === 'floorLVP' ? [9, 4.67] : [10, 4.4], { roughness: f.roughness ?? 0.8, normalScale: new THREE.Vector2(0.5, 0.5) });
    if (f.kind === 'tile') return this.tiled(TX.masonry(f.colors, f.grout, 3, 4, 1, 0.14), [6, 4], { roughness: f.roughness ?? 0.6 });
    if (f.kind === 'seam') return this.tiled(TX.seam(f.color), [4, 4], { roughness: 0.42, metalness: 0.35 });
    if (key === 'roof') return this.tiled(TX.shingles(f.color), [4, 3.3], { roughness: 0.95 });
    if (key === 'siding') return this.tiled(TX.siding(f.color), [4, 8], { roughness: 0.78 });
    return this.tinted('plaster', f.color, [2.4, 2.4], { roughness: 0.97, normalScale: new THREE.Vector2(0.3, 0.3) });
  }

  /** Plain colour with chosen finish. */
  c(hex, rough = 0.75, metal = 0) {
    const h = this.palette[hex] ?? hex;
    const key = `${h}|${rough}|${metal}`;
    if (!this.cache.has(key)) this.cache.set(key, S({ color: h, roughness: rough, metalness: metal }));
    return this.cache.get(key);
  }

  /** One neutral texture per finish, tinted by the material colour, so extra colours cost nothing to generate. */
  tinted(kind, hex, tile, o) {
    const key = `neutral:${kind}`;
    if (!this.cache.has(key)) this.cache.set(key, { fabric: () => TX.fabric('#ffffff'), leather: () => TX.leather('#ffffff'), wood: () => TX.veneer('#ffffff', 0.24), plaster: () => TX.plaster('#ffffff', 0.05) }[kind]());
    return this.tiled({ ...this.cache.get(key), color: hex }, tile, o);
  }

  tiled(tex, tile, o = {}) {
    const m = S({ ...tex, roughness: 0.9, ...o });
    if (o.bump) m.normalScale.setScalar(o.bump);
    m.userData.tile = tile;
    return m;
  }

  get(key) {
    if (key?.isMaterial) return key;
    const f = this.finishFor(key);
    const id = f ? `${key}:${JSON.stringify(f)}` : key;
    if (!this.cache.has(id)) {
      const m = f ? this.makeFinish(key, f) : this.make(key);
      Object.assign(m.userData, { surface: key, kind: f?.kind });
      if (this.photoOn) this.photo.apply(m, true);
      this.cache.set(id, m);
    }
    return this.cache.get(id);
  }

  /** Materials that a photo texture can replace, once those are loaded. */
  get photoMaterials() {
    return [...this.cache.values()].filter((m) => m.isMaterial && m.userData.surface && this.photo.mapsFor(m.userData));
  }

  setPhoto(on) {
    this.photoOn = on;
    for (const m of this.photoMaterials) this.photo.apply(m, on);
  }

  make(key) {
    const p = this.palette;
    if (key.startsWith('rug:')) return S({ map: TX.rug(key.slice(4)), roughness: 1 });
    if (key.startsWith('art:')) return key === 'art:mirror' ? S({ color: '#e8eef0', roughness: 0.04, metalness: 1 }) : S({ map: TX.art(key.slice(4)), roughness: 0.55 });
    if (key.startsWith('quilt:')) return S({ map: TX.quilt(key.slice(6)), roughness: 1 });
    if (key.startsWith('fabric:')) return this.tinted('fabric', key.slice(7), [1.2, 1.2], { roughness: 1, normalScale: new THREE.Vector2(0.22, 0.22) });
    if (key.startsWith('leather:')) return this.tinted('leather', key.slice(8), [2, 2], { roughness: 0.48 });
    if (key.startsWith('wood:')) return this.tinted('wood', key.slice(5), [2, 3], { roughness: 0.42 });
    if (/^wall[A-Z]/.test(key)) return this.tinted('plaster', p[key], [3, 3], { roughness: 0.94, normalScale: new THREE.Vector2(0.12, 0.12) });
    switch (key) {
      case 'siding': return this.tiled(TX.siding(p.siding), [4, 8], { roughness: 0.78 });
      case 'soffit': return this.tiled(TX.planks([p.siding, '#1b3835'], 8, { contrast: 0.2 }), [8, 4], { roughness: 0.85 });
      case 'brickExt': return this.tiled(TX.masonry([p.brickExt, '#9a8070', '#a99281'], '#85776b', 4, 8, 3, 0.12), [4, 4], { roughness: 0.95 });
      case 'brickInt': return this.tiled(TX.masonry([p.brickInt, '#74463a', '#4e2d26', '#7f5545', '#452c29'], '#8b8078', 4, 12, 4, 0.4), [2.8, 2.8], { roughness: 0.95 });
      case 'floorLVP': return this.tiled(TX.planks(['#8a735b', '#77624e', '#9a846b', '#6a5847', '#816b55'], 8, { contrast: 0.42 }), [9, 4.67], { roughness: 0.46, normalScale: new THREE.Vector2(0.5, 0.5) });
      case 'deck': return this.tiled(TX.planks([p.deck, '#6b5644', '#8c7560'], 8, { gap: 0.04, ends: 1 }), [12, 3.7], { roughness: 0.9 });
      case 'concrete': return this.tiled(TX.ground(p.concrete, { k: 0.24, f: 4, relief: 1 }), [9, 9], { roughness: 0.92 });
      case 'asphalt': return this.tiled(TX.asphalt(p.asphalt), [22, 22], { roughness: 0.88 });
      case 'roof': return this.tiled(TX.shingles(p.roof), [4, 3.3], { roughness: 0.95 });
      case 'snowTop': return this.tiled(TX.ground('#f4f4f3', { k: 0.06, f: 6, relief: 1.6 }), [7, 7], { roughness: 0.86, side: THREE.DoubleSide });
      case 'terrain': return this.tiled(TX.ground('#fffdf9', { k: 0.08, f: 6, relief: 1.8 }), [9, 9], { roughness: 0.9, vertexColors: true });
      case 'terrainDry': return this.tiled(TX.ground('#ffffff', { k: 0.5, f: 10, relief: 2 }), [8, 8], { roughness: 1, vertexColors: true });
      case 'bark': return S({ ...TX.bark('#4a3228', '#6b4a3a'), roughness: 1 });
      case 'barkDark': return S({ ...TX.bark('#352b27', '#51443c'), roughness: 1 });
      case 'maple': return this.tinted('wood', p.maple, [2.4, 4], { roughness: 0.4 });
      case 'stud': return this.tinted('wood', '#9a6c42', [1, 4], { roughness: 0.9 });
      case 'ply': return this.tinted('wood', '#6f4c30', [4, 8], { roughness: 0.95 });
      case 'rafter': return this.tinted('wood', '#8a5c36', [1, 5], { roughness: 0.8 });
      case 'roofBoards': return this.tiled(TX.planks(['#b98b5a', '#a97a4a', '#c39a68', '#b0824f'], 8, { contrast: 0.3 }), [10, 4.4], { roughness: 0.8 });
      case 'plankCeiling': return this.tiled(TX.planks(['#e4dfd2', '#dcd6c8', '#e9e5da'], 8, { contrast: 0.12 }), [10, 4], { roughness: 0.8 });
      case 'showerTile': return this.tiled(TX.masonry(['#dfe3e0', '#d5dad7', '#e6e9e6'], '#aeb3af', 4, 8, 2, 0.06), [2.67, 2.67], { roughness: 0.2 });
      case 'floorTile': return this.tiled(TX.masonry(['#8b8f8d', '#82878a', '#949894'], '#6f7371', 2, 2, 1, 0.12), [2, 4], { roughness: 0.4 });
      case 'studs': return S({ color: '#1f1d1b', roughness: 0.96 });
      case 'garageDrywall': return this.tinted('plaster', p.garageDrywall, [5, 5], { roughness: 0.95 });
      case 'ceiling': return this.tinted('plaster', p.ceiling, [2.4, 2.4], { roughness: 0.97, normalScale: new THREE.Vector2(0.3, 0.3) });
      case 'brush': return S({ side: THREE.DoubleSide, roughness: 1 });
      case 'flagstone': return this.tiled(TX.masonry(['#8d8980', '#7b776f', '#a09a8c', '#6f7274'], '#5a5146', 3, 3, 3, 0.3), [6, 5], { roughness: 0.92 });
      case 'gravel': return this.tiled(TX.ground('#a39b8d', { k: 0.8, f: 30, relief: 3 }), [4, 4], { roughness: 1 });
      case 'leafAspen': return S({ color: '#7f9440', side: THREE.DoubleSide, roughness: 0.9 });
      case 'leafShrub': return S({ color: '#5f6d47', side: THREE.DoubleSide, roughness: 1 });
      case 'grassTuft': return S({ color: '#a08d58', side: THREE.DoubleSide, roughness: 1 });
      case 'flame': return S({ color: '#e07a20', emissive: '#ff5a08', emissiveIntensity: 1.1, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      case 'fence': return this.tinted('wood', p.fence, [1.5, 4], { roughness: 0.9 });
      case 'glass': {
        const m = new THREE.MeshPhysicalMaterial({ color: '#b9cdd6', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.17, envMapIntensity: 1.6, depthWrite: false });
        return m;
      }
      case 'glassFrost': return S({ color: '#c3ccd0', roughness: 0.65, transparent: true, opacity: 0.93, emissive: '#cfe0ea', emissiveIntensity: 0.1, depthWrite: false });
      case 'glassShower': return S({ color: '#8f9c98', roughness: 0.4, transparent: true, opacity: 0.62, depthWrite: false });
      case 'glassDark': return S({ color: '#0d1114', roughness: 0.06, metalness: 0.35, envMapIntensity: 1.5 });
      case 'screen': return S({ color: '#07090b', roughness: 0.12, metalness: 0.2 });
      case 'steel': return S({ color: '#a9adb0', roughness: 0.3, metalness: 0.9 });
      case 'steelDark': return S({ color: '#3f4146', roughness: 0.32, metalness: 0.75 });
      case 'chrome': return S({ color: '#d9dde0', roughness: 0.12, metalness: 1 });
      case 'nickel': return S({ color: '#a7a29a', roughness: 0.28, metalness: 0.95 });
      case 'brass': return S({ color: '#a8803c', roughness: 0.32, metalness: 0.9 });
      case 'iron': return S({ color: '#1c1c1d', roughness: 0.5, metalness: 0.6 });
      case 'porcelain': return S({ color: '#f1f1ee', roughness: 0.16 });
      case 'quartz': return S({ color: '#eeede8', roughness: 0.2 });
      case 'granite': return this.tiled(TX.ground('#9d968a', { k: 0.9, f: 24, relief: 0.2 }), [1.5, 1.5], { roughness: 0.25 });
      case 'hammered': {
        const t = TX.hammered('#5d5650');
        t.map.repeat.set(5, 2);
        t.normalMap.repeat.set(5, 2);
        return S({ ...t, roughness: 0.38, metalness: 0.75 });
      }
      case 'cane': return S({ map: TX.cane(), roughness: 0.85, side: THREE.DoubleSide });
      case 'lace': return this.tiled({ map: TX.lace() }, [2.8, 2.8], { roughness: 1 });
      case 'tartan': return this.tiled({ map: TX.tartan() }, [1.3, 1.3], { roughness: 1 });
      case 'firewood': return this.tiled({ map: TX.firewood() }, [4.4, 2.2], { roughness: 1 });
      case 'curtain': return this.tinted('fabric', '#b8a78a', [1.2, 1.2], { roughness: 1, side: THREE.DoubleSide });
      case 'shade': return S({ color: '#1d1b18', roughness: 1, side: THREE.DoubleSide, emissive: '#8a6a3c', emissiveIntensity: 0.12 });
      case 'shadeWhite': return S({ color: '#e6e2d8', roughness: 0.95, side: THREE.DoubleSide, emissive: '#ffe2b5', emissiveIntensity: 0.1 });
      case 'glow': return S({ color: '#fff2da', emissive: '#ffdfae', emissiveIntensity: 1.5 });
      case 'headlight': return S({ color: '#dfe6ea', roughness: 0.12, metalness: 0.35, emissive: '#aab4ba', emissiveIntensity: 0.15 });
      case 'blind': return S({ color: '#c2b3a9', roughness: 1 });
      case 'blindDark': return S({ color: '#b0a199', roughness: 1 });
      case 'tire': return S({ color: '#17181a', roughness: 0.92 });
      case 'bough': return this.foliage(false);
      case 'boughFir': return this.foliage(true);
      case 'water': return S({ color: '#18211f', roughness: 0.18, metalness: 0 });
      default: return this.c(key);
    }
  }

  foliage(dense) {
    const maps = { snow: TX.bough(true, dense), bare: TX.bough(false, dense) };
    const m = S({ map: maps.snow, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, vertexColors: true, envMapIntensity: 1.15 });
    m.userData.maps = maps;
    return m;
  }

  /** Outdoor surfaces keep full sky light even while the interior ambient is dimmed for walking indoors. */
  setOutdoorLight(env) {
    for (const [k, i] of [['terrain', 0.92], ['terrainDry', 0.92], ['snowTop', 0.92], ['bough', 1.05], ['boughFir', 1.05], ['bark', 0.95], ['barkDark', 0.95], ['deck', 0.92], ['fence', 0.92], ['water', 0.13], ['leafAspen', 1], ['leafShrub', 1], ['grassTuft', 1], ['flagstone', 0.92], ['gravel', 0.92]]) {
      const m = this.get(k);
      m.envMap = env;
      m.envMapIntensity = i;
    }
  }

  /** Tints leaves and ground cover. Without a season they keep their own colours. */
  setSeason(tint = {}) {
    const own = { ground: ['terrainDry', '#ffffff'], aspen: ['leafAspen', '#7f9440'], shrub: ['leafShrub', '#5f6d47'], grass: ['grassTuft', '#a08d58'], brush: ['brush', '#ffffff'] };
    for (const [k, [mat, color]] of Object.entries(own)) {
      const m = this.get(mat);
      m.color.set(tint[k] ?? color);
      if (m.userData.gain) m.color.multiply(new THREE.Color(...m.userData.gain));
    }
  }

  setSnow(on) {
    this.snow = on;
    for (const k of ['bough', 'boughFir']) {
      const m = this.get(k);
      m.map = on ? m.userData.maps.snow : m.userData.maps.bare;
      m.needsUpdate = true;
    }
  }
}

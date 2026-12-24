import './styles.css';
import baseline from '../model/baseline.json';
import { CabinViewer } from './viewer/viewer.js';
import { ceilingOptions } from './viewer/options.js';
import { DesignStore } from './store.js';
import { mountUI, SURFACES_KEY } from './ui.js';
import { PhotoTextures } from './viewer/photo.js';

// Each JSON file in model/variants/ holds one remodel option or a list of them, all overlays on the baseline.
const variantModules = import.meta.glob('../model/variants/*.json', { eager: true, import: 'default' });
const authored = Object.values(variantModules).flat();
const variants = [...ceilingOptions(baseline, authored), ...authored];

const canvas = document.getElementById('view');
try {
  const viewer = new CabinViewer(canvas, baseline, variants);
  let storage = null;
  try { storage = window.localStorage; } catch { /* blocked; the store explains */ }
  const store = new DesignStore(viewer, storage);
  const ui = mountUI(viewer, store);
  window.cabin = viewer; // handy for console experiments and automated checks
  await ui.begin();
  requestAnimationFrame(() => document.getElementById('loading').classList.add('done'));
  // Photo textures come after the app is open and drawing, never before.
  let chosen = null;
  try { chosen = storage?.getItem(SURFACES_KEY); } catch { /* use the default */ }
  if (PhotoTextures.available && (chosen ?? (navigator.connection?.saveData ? 'light' : 'photo')) === 'photo') setTimeout(() => viewer.setSurfaces('photo'), 600);
} catch (err) {
  console.error(err);
  const msg = document.getElementById('loading');
  msg.textContent = 'This browser could not start WebGL, so the 3D model cannot be shown.';
}

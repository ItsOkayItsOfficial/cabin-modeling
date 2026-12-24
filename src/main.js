import './styles.css';
import baseline from '../model/baseline.json';
import { CabinViewer } from './viewer/viewer.js';
import { ceilingOptions } from './viewer/options.js';
import { mountUI } from './ui.js';

// Each JSON file in model/variants/ holds one remodel option or a list of them, all overlays on the baseline.
const variantModules = import.meta.glob('../model/variants/*.json', { eager: true, import: 'default' });
const authored = Object.values(variantModules).flat();
const variants = [...ceilingOptions(baseline, authored), ...authored];

const canvas = document.getElementById('view');
try {
  const viewer = new CabinViewer(canvas, baseline, variants);
  mountUI(viewer);
  window.cabin = viewer; // handy for console experiments and automated checks
  requestAnimationFrame(() => document.getElementById('loading').classList.add('done'));
} catch (err) {
  console.error(err);
  const msg = document.getElementById('loading');
  msg.textContent = 'This browser could not start WebGL, so the 3D model cannot be shown.';
}

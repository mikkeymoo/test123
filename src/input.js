// Relative drag movement, double-tap dash, plus keyboard and mouse for desktop testing.
import { world } from './world.js';

export const input = {
  pendX: 0,       // world-space displacement requested by the finger, not yet applied
  pendZ: 0,
  keyX: 0,
  keyZ: 0,
  dragging: false,
  dashQueued: false,
  bombQueued: false,
};

const SENS = 1.55;
let activeId = null;
let lastX = 0;
let lastY = 0;
let downT = 0;
let downX = 0;
let downY = 0;
let moved = 0;
let lastTapT = -1;
let lastTapX = 0;
let lastTapY = 0;
const keys = new Set();

export function initInput(canvas, isActive) {
  const opts = { passive: false };

  canvas.addEventListener('pointerdown', (e) => {
    if (!isActive()) return;
    e.preventDefault();
    const now = performance.now();
    // a second quick tap after a tap = dash
    if (lastTapT > 0 && now - lastTapT < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 70) {
      input.dashQueued = true;
      lastTapT = -1;
    }
    if (activeId !== null) return;
    activeId = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
    downT = now;
    moved = 0;
    input.dragging = true;
  }, opts);

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    const k = world.worldPerPx * SENS;
    input.pendX += dx * k;
    input.pendZ += dy * k;
  }, opts);

  const up = (e) => {
    if (e.pointerId !== activeId) return;
    activeId = null;
    input.dragging = false;
    const now = performance.now();
    if (now - downT < 230 && moved < 24) {
      lastTapT = now;
      lastTapX = downX;
      lastTapY = downY;
    }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'ShiftLeft') input.dashQueued = true;
    if (e.code === 'KeyB' || e.code === 'KeyE') input.bombQueued = true;
    updateKeys();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    updateKeys();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    updateKeys();
    activeId = null;
    input.dragging = false;
  });

  // stop iOS double-tap zoom and long-press menus
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

function updateKeys() {
  input.keyX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  input.keyZ = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
}

export function clearInput() {
  input.pendX = 0;
  input.pendZ = 0;
  input.dashQueued = false;
  input.bombQueued = false;
}

// Touch controls: floating joystick (default) or relative drag, double-tap dash.
// Keyboard and mouse also work for desktop testing.
import { world } from './world.js';
import { saveData } from './save.js';

export const input = {
  pendX: 0,       // drag mode: world-space displacement not yet applied
  pendZ: 0,
  joyX: 0,        // joystick mode: -1..1 stick vector
  joyZ: 0,
  joyActive: false,
  keyX: 0,
  keyZ: 0,
  dragging: false,
  dashQueued: false,
  bombQueued: false,
  touched: false,
};

const JOY_R = 58; // px the stick travels before the base starts following the finger
let activeId = null;
let lastX = 0;
let lastY = 0;
let downT = 0;
let downX = 0;
let downY = 0;
let moved = 0;
let ox = 0;
let oy = 0;
let lastTapT = -1;
let lastTapX = 0;
let lastTapY = 0;
const keys = new Set();
let joyBase;
let joyKnob;

export function initInput(canvas, isActive) {
  const opts = { passive: false };
  joyBase = document.getElementById('joy');
  joyKnob = document.getElementById('joy-knob');

  canvas.addEventListener('pointerdown', (e) => {
    if (!isActive()) return;
    e.preventDefault();
    input.touched = true;
    const now = performance.now();
    // a second quick tap after a tap = dash
    if (lastTapT > 0 && now - lastTapT < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 80) {
      input.dashQueued = true;
      lastTapT = -1;
    }
    if (activeId !== null) return;
    activeId = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    lastX = downX = ox = e.clientX;
    lastY = downY = oy = e.clientY;
    downT = now;
    moved = 0;
    input.dragging = true;
    if (saveData.control === 'joystick') {
      input.joyActive = true;
      input.joyX = 0;
      input.joyZ = 0;
      showJoy(true);
      placeJoy(e.clientX, e.clientY);
    }
  }, opts);

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (saveData.control === 'joystick') {
      let vx = e.clientX - ox;
      let vy = e.clientY - oy;
      const len = Math.hypot(vx, vy);
      if (len > JOY_R) {
        // drag the base along so the stick never runs out of room
        ox = e.clientX - (vx / len) * JOY_R;
        oy = e.clientY - (vy / len) * JOY_R;
        vx = e.clientX - ox;
        vy = e.clientY - oy;
      }
      const mag = Math.min(1, Math.hypot(vx, vy) / JOY_R);
      // dead zone, then a curve that makes small corrections easier
      const m = mag < 0.12 ? 0 : Math.pow((mag - 0.12) / 0.88, 0.8);
      const l = Math.hypot(vx, vy) || 1;
      input.joyX = (vx / l) * m;
      input.joyZ = (vy / l) * m;
      placeJoy(ox, oy, vx, vy);
    } else {
      const k = world.worldPerPx * 1.55 * (saveData.sens || 1);
      input.pendX += dx * k;
      input.pendZ += dy * k;
    }
  }, opts);

  const up = (e) => {
    if (e.pointerId !== activeId) return;
    activeId = null;
    input.dragging = false;
    input.joyActive = false;
    input.joyX = 0;
    input.joyZ = 0;
    showJoy(false);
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
  window.addEventListener('blur', releaseAll);

  // stop iOS double-tap zoom and long-press menus
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

function showJoy(on) {
  if (!joyBase) return;
  joyBase.classList.toggle('on', on);
}

function placeJoy(x, y, kx = 0, ky = 0) {
  if (!joyBase) return;
  joyBase.style.transform = `translate(${x}px, ${y}px)`;
  joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
}

function updateKeys() {
  input.keyX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  input.keyZ = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
}

export function releaseAll() {
  keys.clear();
  updateKeys();
  activeId = null;
  input.dragging = false;
  input.joyActive = false;
  input.joyX = 0;
  input.joyZ = 0;
  showJoy(false);
}

export function clearInput() {
  input.pendX = 0;
  input.pendZ = 0;
  input.dashQueued = false;
  input.bombQueued = false;
}

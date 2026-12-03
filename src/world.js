// Scene, camera, floor, star field, bloom, resize and quality guard.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G } from './state.js';

export const world = {
  renderer: null,
  scene: null,
  camera: null,
  composer: null,
  bloom: null,
  floor: null,
  stars: null,
  nebula: [],
  // visible ground area around the player, as offsets (computed on resize)
  view: { left: -12, right: 12, top: -30, bottom: 20, corners: [] },
  worldPerPx: 0.05,
  camShake: 0,
  camPos: new THREE.Vector3(),
  look: new THREE.Vector3(),
  pixelRatio: 1,
  maxPixelRatio: 2,
  bloomOn: true,
  frameTimes: [],
  qualityTimer: 0,
};

const CAM_PITCH = THREE.MathUtils.degToRad(62);
const HALF_WIDTH = 12; // world units visible left/right of the player at the focus point
const FOV = 50;

export function initWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  world.renderer = renderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04020c);
  world.scene = scene;

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 500);
  world.camera = camera;

  scene.add(new THREE.HemisphereLight(0x6a7bff, 0x220833, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(8, 20, 6);
  scene.add(sun);

  buildFloor();
  buildStars();
  buildNebula();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.4, 0.42);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  world.composer = composer;
  world.bloom = bloom;

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
}

function buildFloor() {
  const geo = new THREE.PlaneGeometry(260, 260, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uCenter: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uDanger: { value: 0 },
      uPulse: { value: 0 },
      uColorA: { value: new THREE.Color(0x1a6cff) },
      uColorB: { value: new THREE.Color(0xff2bd6) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uCenter;
      uniform float uTime;
      uniform float uDanger;
      uniform float uPulse;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vWorld;
      float gridLine(vec2 p, float w) {
        vec2 g = abs(fract(p - 0.5) - 0.5) / (fwidth(p) * w);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        vec2 p = vWorld.xz;
        float d = length(p - uCenter);
        float minor = gridLine(p / 2.5, 1.2);
        float major = gridLine(p / 12.5, 1.4);
        float wave = sin(d * 0.35 - uTime * 2.2) * 0.5 + 0.5;
        float ring = smoothstep(0.0, 1.5, 1.0 - abs(d - uPulse * 60.0) / 2.0) * step(0.001, uPulse);
        vec3 base = mix(uColorA, uColorB, clamp(uDanger + wave * 0.15, 0.0, 1.0));
        float fade = 1.0 - smoothstep(14.0, 60.0, d);
        float a = (minor * 0.22 + major * 0.4) * fade;
        vec3 col = base * (minor * 0.5 + major * 0.9) * (0.75 + wave * 0.35);
        col += vec3(1.0, 0.85, 0.4) * ring * 2.0;
        a += ring * 0.8 * fade;
        // faint glow pool under the player
        float pool = exp(-d * d * 0.02) * 0.10;
        col += uColorA * pool;
        a += pool;
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }
    `,
  });
  const floor = new THREE.Mesh(geo, mat);
  floor.renderOrder = -1;
  world.scene.add(floor);
  world.floor = floor;
}

function buildStars() {
  const COUNT = 1400;
  const pos = new Float32Array(COUNT * 3);
  const size = new Float32Array(COUNT);
  const col = new Float32Array(COUNT * 3);
  const palette = [new THREE.Color(0x9fdcff), new THREE.Color(0xffffff), new THREE.Color(0xff9ff0), new THREE.Color(0xc0a8ff)];
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = Math.random() * 300;
    pos[i * 3 + 1] = -20 - Math.random() * 70;
    pos[i * 3 + 2] = Math.random() * 300;
    size[i] = Math.random() < 0.08 ? 3.5 + Math.random() * 2 : 1.2 + Math.random() * 1.6;
    const c = palette[(Math.random() * palette.length) | 0];
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uCam: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uPR: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float size;
      attribute vec3 color;
      uniform vec2 uCam;
      uniform float uTime;
      uniform float uPR;
      varying vec3 vColor;
      varying float vTw;
      void main() {
        vec3 p = position;
        // parallax: deeper stars move less, then wrap around the camera
        float depth = clamp((-p.y - 20.0) / 70.0, 0.0, 1.0);
        vec2 off = uCam * (0.25 + depth * 0.45);
        p.xz = mod(p.xz - off, 300.0) - 150.0 + uCam;
        vColor = color;
        vTw = 0.6 + 0.4 * sin(uTime * 2.0 + position.x * 0.7 + position.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = size * uPR * (60.0 / -mv.z) * 1.6;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTw;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vColor * a * vTw * 1.4, a);
      }
    `,
  });
  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  stars.renderOrder = -3;
  world.scene.add(stars);
  world.stars = stars;
}

function radialTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildNebula() {
  const defs = [
    { color: 'rgba(120,40,255,', x: -40, z: -60, s: 120 },
    { color: 'rgba(255,40,180,', x: 50, z: -20, s: 100 },
    { color: 'rgba(20,140,255,', x: 10, z: 50, s: 130 },
    { color: 'rgba(40,255,200,', x: -70, z: 30, s: 90 },
  ];
  for (const d of defs) {
    const tex = radialTexture([[0, d.color + '0.55)'], [0.4, d.color + '0.18)'], [1, d.color + '0)']]);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.5,
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(d.s, 1, d.s);
    m.position.set(d.x, -95, d.z);
    m.userData.base = { x: d.x, z: d.z };
    m.renderOrder = -4;
    world.scene.add(m);
    world.nebula.push(m);
  }
}

export function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const { renderer, camera, composer, bloom } = world;
  world.pixelRatio = Math.min(window.devicePixelRatio || 1, world.maxPixelRatio);
  renderer.setPixelRatio(world.pixelRatio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(world.pixelRatio);
  composer.setSize(w, h);
  const bloomScale = G.quality >= 1 ? 0.35 : 0.5;
  bloom.resolution.set(Math.max(64, w * bloomScale), Math.max(64, h * bloomScale));
  camera.aspect = w / h;
  // keep a fixed world width visible, so portrait and wider screens both work
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const aspect = Math.min(camera.aspect, 0.75);
  world.camDist = HALF_WIDTH / (tanHalf * aspect);
  camera.updateProjectionMatrix();
  if (world.stars) world.stars.material.uniforms.uPR.value = world.pixelRatio;
  computeView();
}

// Project the four screen corners onto the ground plane to know where the
// visible area ends (enemies spawn just beyond it).
function computeView() {
  const { camera } = world;
  const dist = world.camDist;
  camera.position.set(0, Math.sin(CAM_PITCH) * dist, Math.cos(CAM_PITCH) * dist);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const corners = [];
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  for (const [sx, sy] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    ray.setFromCamera(new THREE.Vector2(sx, sy), camera);
    if (ray.ray.intersectPlane(plane, hit)) corners.push({ x: hit.x, z: hit.z });
    else corners.push({ x: sx * 30, z: sy > 0 ? -60 : 30 });
  }
  world.view.corners = corners;
  world.view.top = Math.min(corners[0].z, corners[1].z);
  world.view.bottom = Math.max(corners[2].z, corners[3].z);
  world.view.left = Math.max(corners[0].x, corners[3].x);
  world.view.right = Math.min(corners[1].x, corners[2].x);
  // world units per screen pixel near the player
  world.worldPerPx = (corners[2].x - corners[3].x) / window.innerWidth;
}

// Random point just outside the visible area, as an absolute world position.
export function spawnPoint(px, pz, margin = 2.5) {
  const c = world.view.corners;
  const edges = [];
  let total = 0;
  for (let i = 0; i < 4; i++) {
    const a = c[i];
    const b = c[(i + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    edges.push([a, b, len]);
    total += len;
  }
  let r = Math.random() * total;
  let e = edges[0];
  for (const ed of edges) {
    if (r < ed[2]) { e = ed; break; }
    r -= ed[2];
  }
  const f = Math.random();
  let x = e[0].x + (e[1].x - e[0].x) * f;
  let z = e[0].z + (e[1].z - e[0].z) * f;
  const len = Math.hypot(x, z) || 1;
  x += (x / len) * margin;
  z += (z / len) * margin;
  return { x: px + x, z: pz + z };
}

export function viewRadius() {
  let m = 0;
  for (const c of world.view.corners) m = Math.max(m, Math.hypot(c.x, c.z));
  return m;
}

const _target = new THREE.Vector3();
export function updateCamera(dt, px, pz, vx, vz) {
  const { camera } = world;
  const dist = world.camDist;
  // lead a little in the move direction
  _target.set(px + vx * 0.12, 0, pz + vz * 0.12 - 3);
  const k = 1 - Math.exp(-dt * 6);
  world.look.lerp(_target, k);
  const shake = world.camShake;
  const sx = (Math.random() - 0.5) * shake;
  const sz = (Math.random() - 0.5) * shake;
  world.camShake = Math.max(0, shake - dt * (2.5 + shake * 4));
  camera.position.set(
    world.look.x + sx,
    Math.sin(CAM_PITCH) * dist,
    world.look.z + Math.cos(CAM_PITCH) * dist + sz
  );
  camera.lookAt(world.look.x + sx * 0.5, 0, world.look.z + sz * 0.5);

  const fu = world.floor.material.uniforms;
  world.floor.position.set(px, 0, pz);
  fu.uCenter.value.set(px, pz);
  fu.uTime.value = G.realT;
  const su = world.stars.material.uniforms;
  su.uCam.value.set(world.look.x, world.look.z);
  su.uTime.value = G.realT;
  for (const n of world.nebula) {
    n.position.x = n.userData.base.x + world.look.x * 0.85;
    n.position.z = n.userData.base.z + world.look.z * 0.85;
  }
}

export function snapCamera(px, pz) {
  world.look.set(px, 0, pz - 3);
}

export function render(dtReal) {
  if (world.bloomOn) world.composer.render(dtReal);
  else world.renderer.render(world.scene, world.camera);
  qualityGuard(dtReal);
}

// Step quality down when frames are slow for a sustained period.
function qualityGuard(dt) {
  if (G.state !== 'playing' || G.debug.hifx) return;
  world.frameTimes.push(dt);
  world.qualityTimer += dt;
  if (world.qualityTimer < 3) return;
  const avg = world.frameTimes.reduce((a, b) => a + b, 0) / world.frameTimes.length;
  world.frameTimes.length = 0;
  world.qualityTimer = 0;
  if (avg > 0.022 && G.quality < 4) setQuality(G.quality + 1);
}

export function setQuality(q) {
  G.quality = q;
  if (q >= 3) world.maxPixelRatio = 1;
  else if (q >= 2) world.maxPixelRatio = 1.5;
  else world.maxPixelRatio = 2;
  world.bloomOn = q < 4;
  world.bloom.strength = q >= 1 ? 0.75 : 0.85;
  resize();
}

// Instanced mesh pool: one draw call for many copies of the same shape.
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

export class InstPool {
  constructor(scene, geometry, material, capacity, { color = false } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    if (color) {
      mesh.setColorAt(0, _c.setRGB(1, 1, 1));
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    mesh.count = 0;
    scene.add(mesh);
    this.mesh = mesh;
    this.cap = capacity;
    this.n = 0;
  }
  begin() {
    this.n = 0;
  }
  // position, euler rotation, scale, optional linear RGB color
  push(x, y, z, rx, ry, rz, sx, sy, sz, r, g, b) {
    if (this.n >= this.cap) return;
    _p.set(x, y, z);
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    this.mesh.setMatrixAt(this.n, _m);
    if (r !== undefined && this.mesh.instanceColor) {
      _c.setRGB(r, g, b);
      this.mesh.setColorAt(this.n, _c);
    }
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export function hexToRGB(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

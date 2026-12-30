import * as THREE from 'three';

/**
 * Radial sprite built as a DataTexture so it also works without a DOM (node tests).
 * `profile` maps distance from centre (0..1) to alpha (0..1).
 */
function radialTexture(profile, size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, profile(r))));
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const softGlowTexture = radialTexture((r) => Math.max(0, 1 - r) ** 2);
export const discTexture = radialTexture((r) => (1 - r) * 9);

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _color = new THREE.Color();
const _euler = new THREE.Euler();

/** One draw call for up to `capacity` short-lived objects. Refilled every frame: begin() -> add()... -> end(). */
export class InstancedBatch {
  constructor(scene, geometry, material, capacity, renderOrder = 0) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.count = 0;
    this.count = 0;
    scene.add(this.mesh);
  }

  begin() {
    this.count = 0;
  }

  /** `rotation` is a Quaternion (billboards) or an object with x/y/z Euler angles. */
  add(position, rotation, sx, sy, sz, color, brightness = 1) {
    if (this.count >= this.capacity) return;
    _pos.copy(position);
    if (rotation.isQuaternion) _quat.copy(rotation);
    else _quat.setFromEuler(_euler.set(rotation.x || 0, rotation.y || 0, rotation.z || 0));
    _matrix.compose(_pos, _quat, _scale.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.count, _matrix);
    _color.set(color).multiplyScalar(brightness);
    this.mesh.setColorAt(this.count, _color);
    this.count++;
  }

  end() {
    this.mesh.count = this.count;
    if (this.count === 0) return;
    for (const attribute of [this.mesh.instanceMatrix, this.mesh.instanceColor]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}

export function glowMaterial(options = {}) {
  return new THREE.MeshBasicMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    ...options
  });
}

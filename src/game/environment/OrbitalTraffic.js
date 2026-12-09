import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const PHASE_DENSITY = {
  satellites: [0.85, 1, 1, 0.45],
  patrols: [0.38, 0.88, 1, 0],
  cargo: [1, 0.82, 0.42, 0],
  platforms: [0.72, 1, 1, 0.35],
  fleet: [0.72, 0.86, 1, 0]
};

const HULL = 0x1e2e42;
const TRIM = 0x33465a;
const PANEL = 0x233b54;
const STRIP = 0x456987;
const ROTOR_HEIGHT = 1.56;

function buildGeometry(kind, detail) {
  const parts = [];
  const color = new THREE.Color();
  const add = (geo, x, y, z, tint) => {
    const normals = geo.attributes.normal;
    const colors = new Float32Array(normals.count * 3);
    color.setHex(tint);
    for (let i = 0; i < normals.count; i++) {
      const shade = 0.72 + 0.28 * normals.getY(i) + 0.1 * Math.abs(normals.getZ(i));
      colors[i * 3] = color.r * shade;
      colors[i * 3 + 1] = color.g * shade;
      colors[i * 3 + 2] = color.b * shade;
    }
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geo.translate(x, y, z));
  };
  const box = (w, h, d, x, y, z, tint) => add(new THREE.BoxGeometry(w, h, d), x, y, z, tint);

  switch (kind) {
    case 'satellites':
      box(0.64, 0.47, 0.83, 0, 0, 0, TRIM);
      box(2.7, 0.11, 0.15, 0, 0, 0, HULL);
      for (const side of [-1, 1]) {
        box(1.08, 0.08, 0.62, side * 1.02, 0, 0, PANEL);
        box(0.86, 0.025, 0.055, side * 1.02, 0.05, 0.2, STRIP);
        if (detail === 2) box(0.05, 0.035, 0.62, side * 1.06, 0.048, 0, TRIM);
      }
      if (detail > 0) box(0.06, 0.41, 0.06, 0.17, 0.36, -0.22, TRIM);
      break;
    case 'platforms':
      add(new THREE.CylinderGeometry(1.9, 2.25, 0.66, detail === 2 ? 10 : 6), 0, 0, 0, HULL);
      box(2.36, 0.28, 1.5, 0, 0.4, 0, TRIM);
      box(0.18, 1.14, 0.18, 0, 0.98, 0, TRIM);
      for (const side of [-1, 1]) {
        box(0.67, 0.15, 1.38, side * 1.79, 0.2, 0, PANEL);
        box(0.07, 0.035, 0.85, side * 2.01, 0.29, 0, STRIP);
        if (detail > 0) box(0.07, 0.58, 0.07, side * 0.88, 0.82, -0.52, TRIM);
      }
      break;
    case 'rotors':
      box(1.38, 0.12, 0.24, 0, 0, 0, TRIM);
      box(0.62, 0.2, 0.46, 0.35, 0.08, 0, PANEL);
      if (detail > 0) box(0.46, 0.028, 0.055, 0.35, 0.19, 0.07, STRIP);
      break;
    case 'patrols':
      box(0.88, 0.37, 2.43, 0, 0, -0.1, HULL);
      box(0.77, 0.24, 0.78, 0, 0.25, -0.53, TRIM);
      box(2.4, 0.13, 0.48, 0, -0.02, 0.42, PANEL);
      for (const side of [-1, 1]) {
        box(0.38, 0.32, 1.68, side * 0.94, 0, 0.18, TRIM);
        box(0.065, 0.023, 0.86, side * 0.99, 0.174, 0.18, STRIP);
      }
      break;
    case 'cargo':
      box(2.5, 0.6, 8.5, 0, 0, 0, HULL);
      box(1.98, 0.93, 1.23, 0, 0.62, -3.28, TRIM);
      for (let i = 0; i < 3; i++) {
        box(2.15, 0.95, 1.62, 0, 0.6, i * 1.77 - 1.57, i === 1 ? TRIM : PANEL);
      }
      for (const side of [-1, 1]) {
        box(0.14, 0.15, 5.99, side * 1.17, 0.32, 0.44, TRIM);
        box(0.055, 0.065, 2.29, side * 1.26, 0.33, 0.65, STRIP);
        if (detail > 0) box(0.45, 0.55, 1.1, side * 0.95, 0.18, 3.65, PANEL);
      }
      break;
    case 'fleet':
      box(2.68, 0.83, 10.7, 0, 0, 0, HULL);
      box(3.62, 0.55, 4.95, 0, 0.13, 1.35, TRIM);
      box(1.45, 0.51, 2.42, 0, 0.55, 1.17, PANEL);
      if (detail === 2) box(1.05, 0.12, 0.55, 0, 0.86, 1.39, TRIM);
      break;
  }

  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

function makeTraffic(kind, count, seed) {
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };

  return Array.from({ length: count }, (_, i) => {
    const offset = (i * 0.618034 + random() * 0.32) % 1;
    const phase = offset * TAU;
    const size = lerp(0.83, 1.17, random());
    const side = i % 2 === 0 ? 1 : -1;
    switch (kind) {
      case 'satellites': {
        const radius = 11.5 + (i % 4) * 3.2 + random() * 2.6;
        const tilt = side * lerp(0.23, 0.52, random());
        const minor = radius * lerp(0.62, 0.84, random());
        const node = random() * TAU;
        return { size, phase, radius, rise: minor * Math.sin(tilt), depth: minor * Math.cos(tilt),
          sinNode: Math.sin(node), cosNode: Math.cos(node), speed: lerp(0.2, 0.4, random()) };
      }
      case 'patrols':
        return { size, side, phase, offset, y: -16 - random() * 4.5,
          z: -67 - (i % 3) * 5 - random() * 7, rate: 1 / lerp(18, 24, random()) };
      case 'cargo':
        return { size, side, phase, offset, y: -23 - random() * 5,
          z: -85 - random() * 14, rate: 1 / lerp(36, 48, random()) };
      case 'platforms':
        return { size, phase, x: side * lerp(27, 39, random()), y: -25 - random() * 7,
          z: -61 - random() * 21, yaw: random() * TAU, spin: side * lerp(0.6, 1.1, random()) };
      case 'fleet':
        return { size, phase, x: side * lerp(36, 72, random()), y: -33 - random() * 11,
          z: -112 - random() * 25, yaw: side * lerp(0.62, 1.1, random()) };
    }
  });
}

function makeBatch(kind, detail, material, capacity) {
  const mesh = new THREE.InstancedMesh(buildGeometry(kind, detail), material, capacity);
  mesh.name = `Orbital traffic: ${kind}`;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // These small batches span several lanes and move outside their initial bounds.
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  return mesh;
}

export class OrbitalTraffic {
  constructor(profile) {
    this.root = new THREE.Group();
    this.root.name = 'Sector 01 Orbital Traffic';
    this.material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.batches = [];
    this.transform = new THREE.Object3D();
    this.transform.rotation.order = 'YXZ';
    this.rotorMatrix = new THREE.Matrix4();

    let seed = 0x71ac1e93;
    for (const [kind, density] of Object.entries(PHASE_DENSITY)) {
      seed += 0x19e3779b;
      const count = Math.floor(profile[kind]);
      if (!Number.isFinite(count) || count <= 0) continue;
      const mesh = makeBatch(kind, profile.detail, this.material, count);
      const rotor = kind === 'platforms' ? makeBatch('rotors', profile.detail, this.material, count) : null;
      this.root.add(mesh);
      if (rotor) this.root.add(rotor);
      this.batches.push({ kind, density, mesh, rotor, items: makeTraffic(kind, count, seed) });
    }
  }

  update(dt, age, phaseBlend, activity, stationPosition) {
    if (!this.material) return;
    // Absolute age keeps routes independent of frame cadence and profile changes.
    const phase = clamp(phaseBlend, 0, 3);
    const stage = Math.min(2, Math.floor(phase));
    const activityGain = 0.78 + 0.22 * clamp(activity, 0, 1) * (1 - smoothstep(phase, 2, 3));
    const sx = stationPosition?.x ?? -21;
    const sy = stationPosition?.y ?? -30;
    const sz = stationPosition?.z ?? -58;
    const transform = this.transform;

    for (let b = 0; b < this.batches.length; b++) {
      const { kind, density, mesh, rotor, items } = this.batches[b];
      const nominal = items.length * activityGain * lerp(density[stage], density[stage + 1], phase - stage);
      const budget = kind === 'satellites' ? Math.max(1, nominal) : nominal;
      let slot = 0;

      for (let i = 0; i < items.length; i++) {
        let presence = smoothstep(budget - i, 0.07, 0.93);
        if (presence === 0) break;
        const item = items[i];
        if (kind === 'satellites') {
          const angle = item.phase + age * item.speed;
          const c = Math.cos(angle), s = Math.sin(angle);
          const x = item.radius * c, z = item.depth * s;
          const dx = -item.radius * s, dz = item.depth * c;
          const vx = dx * item.cosNode + dz * item.sinNode;
          const vz = dz * item.cosNode - dx * item.sinNode;
          // Keep the entire silhouette below the combat plane even at the orbit crest.
          transform.position.set(sx + x * item.cosNode + z * item.sinNode,
            Math.min(-13, sy + item.rise * s), sz + z * item.cosNode - x * item.sinNode);
          transform.rotation.set(0.6 * Math.atan2(item.rise * c, Math.hypot(vx, vz)),
            Math.atan2(-vx, -vz), 0.15 + 0.13 * s);
        } else if (kind === 'patrols' || kind === 'cargo') {
          const cycle = age * item.rate + item.offset;
          const t = cycle - Math.floor(cycle);
          // Ease out to zero at the lane ends before wrapping, including on ultrawide.
          presence *= smoothstep(t, 0, 0.12) * smoothstep(1 - t, 0, 0.12);
          if (presence === 0) continue;
          if (kind === 'patrols') {
            const bend = Math.sin(t * Math.PI);
            transform.position.set(item.side * lerp(-118, 118, t),
              item.y + 0.8 * Math.sin(t * TAU + item.phase), item.z + 12 * bend);
            transform.rotation.set(0, Math.atan2(-item.side * 236, -12 * Math.PI * Math.cos(t * Math.PI)),
              item.side * (0.3 * bend + 0.12 * Math.sin(t * TAU + item.phase)));
          } else {
            transform.position.set(item.side * lerp(-150, 150, t),
              item.y + 0.38 * Math.sin(t * TAU + item.phase), item.z + 14 * (t - 0.5));
            transform.rotation.set(0, Math.atan2(-item.side * 300, -14), 0);
          }
        } else if (kind === 'platforms') {
          const drift = age * 0.22 + item.phase;
          transform.position.set(item.x, item.y + 0.45 * Math.sin(drift), item.z);
          transform.rotation.set(0, item.yaw + 0.1 * Math.cos(drift), 0.045 * Math.sin(drift));
        } else {
          const drift = age * 0.075 + item.phase;
          transform.position.set(item.x + 4 * Math.sin(drift), item.y, item.z + 3 * Math.cos(drift));
          transform.rotation.set(0, item.yaw + 0.07 * Math.cos(drift), 0);
        }

        transform.scale.setScalar(item.size * presence);
        transform.updateMatrix();
        mesh.setMatrixAt(slot, transform.matrix);
        if (rotor) {
          this.rotorMatrix.makeRotationY(item.phase + age * item.spin);
          this.rotorMatrix.setPosition(0, ROTOR_HEIGHT, 0);
          this.rotorMatrix.premultiply(transform.matrix);
          rotor.setMatrixAt(slot, this.rotorMatrix);
        }
        slot++;
      }

      mesh.count = slot;
      if (slot > 0) mesh.instanceMatrix.needsUpdate = true;
      if (rotor) {
        rotor.count = slot;
        if (slot > 0) rotor.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose() {
    if (!this.material) return;
    this.root.removeFromParent();
    for (const { mesh, rotor } of this.batches) {
      mesh.dispose();
      mesh.geometry.dispose();
      if (rotor) {
        rotor.dispose();
        rotor.geometry.dispose();
      }
    }
    this.material.dispose();
    this.material = null;
    this.root.clear();
    this.batches.length = 0;
  }
}

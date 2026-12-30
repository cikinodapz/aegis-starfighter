import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { discTexture } from './InstancedBatch.js';

/**
 * Noctis-style 3-layer volumetric NOS plasma + vapor wake ShaderMaterial.
 * Combines a white-hot Mach shock-diamond core, vibrant mid plasma sheath,
 * and a soft billowing outer vapor wake that surges with throttle & ultimate.
 */
export function createVolumetricNosPlumeMaterial({
  outer = [0.06, 0.44, 0.96],
  mid = [0.09, 0.72, 0.98],
  core = [0.96, 0.99, 1.0],
  vapor = [0.36, 0.62, 0.82]
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      throttle: { value: 0.35 },
      ult: { value: 0 },
      uOuter: { value: new THREE.Vector3(...outer) },
      uMid: { value: new THREE.Vector3(...mid) },
      uCore: { value: new THREE.Vector3(...core) },
      uVapor: { value: new THREE.Vector3(...vapor) }
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float time, throttle, ult;
      uniform vec3 uOuter, uMid, uCore, uVapor;
      void main() {
        float d = vUv.y;
        float spread = 0.22 + 0.24 * pow(d, 0.72);
        float axis = (vUv.x - 0.5) / spread;
        axis += 0.045 * d * sin(d * 20.0 - time * 14.0);
        float coreMask = exp(-11.0 * axis * axis) * pow(max(0.0, 1.0 - d), 1.95);
        float sheath = exp(-3.6 * axis * axis) * pow(max(0.0, 1.0 - d), 1.1);
        float mist = exp(-1.55 * axis * axis) * pow(max(0.0, 1.0 - d), 0.78) * smoothstep(0.02, 0.28, d);
        float shock = 1.0 + (0.30 + 0.22 * ult) * cos(32.0 * d - time * 16.0) * (1.0 - d);
        vec3 sheathCol = mix(uOuter, uMid, clamp(sheath * 1.15 + 0.25 * ult, 0.0, 1.0));
        vec3 rgb = uVapor * mist * 0.30
          + sheathCol * sheath * (0.76 + 0.36 * throttle + 0.20 * ult)
          + uCore * coreMask * shock;
        float alpha = clamp((0.58 + 0.38 * throttle + 0.22 * ult) * (coreMask + sheath * 0.78 + mist * 0.38), 0.0, 1.0);
        gl_FragColor = vec4(rgb, alpha);
        #include <colorspace_fragment>
      }
    `
  });
}

/**
 * Builds a 4-fin radial crossed plume mesh oriented along +Z from the nozzle mouth.
 */
export function createRadialPlumeMesh(radius, length, material, name = 'NOS Plume') {
  const fins = Array.from({ length: 4 }, (_, k) =>
    new THREE.PlaneGeometry(radius * 4.1, length)
      .rotateX(Math.PI / 2)
      .translate(0, 0, length * 0.5)
      .rotateZ((Math.PI * k) / 4)
  );
  const geo = mergeGeometries(fins);
  fins.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Adds Noctis-style 4-piece machined NOS nozzle hardware (gunmetal barrel shroud,
 * titanium lip collar, glowing afterburner ring, and white-hot plasma core disc)
 * using the ship's existing batching helper `plate(mat, hex, geo)`.
 */
export function addNosNozzleParts(plate, mats, pos, radius, colors = {}) {
  const [x, y, z] = pos;
  const {
    barrelMat = mats.alloy,
    lipMat = mats.alloy,
    lampsMat = mats.lamps,
    gunmetal = 0x2a333b,
    titanium = 0x8694a0,
    ring = 0x6ef0ff,
    core = 0xf6feff
  } = colors;

  plate(
    barrelMat,
    gunmetal,
    new THREE.CylinderGeometry(radius * 1.06, radius * 1.2, 0.36, 20)
      .rotateX(Math.PI / 2)
      .translate(x, y, z - 0.14)
  );
  plate(lipMat, titanium, new THREE.TorusGeometry(radius, Math.max(0.018, radius * 0.13), 8, 24).translate(x, y, z + 0.03));
  plate(lampsMat, ring, new THREE.TorusGeometry(radius * 0.78, Math.max(0.018, radius * 0.14), 8, 22).translate(x, y, z + 0.045));
  plate(lampsMat, core, new THREE.CircleGeometry(radius * 0.64, 22).translate(x, y, z + 0.048));
}

/**
 * Creates a Noctis-style GPU-friendly NOS vapor/ember particle wake streaming rearward from nozzle anchors.
 * `anchors` is an array of `{ x, y, z, spread?, travel? }`.
 */
export function createNosParticleWake(anchors, colorHex = 0xa6f4ff, count = 24, size = 0.14) {
  const positions = new Float32Array(count * 3);
  const seeds = Array.from({ length: count }, (_, i) => ({
    anchor: anchors[i % anchors.length],
    phase: Math.random(),
    speed: 1.45 + Math.random() * 1.1,
    driftX: (Math.random() - 0.5) * 0.22,
    driftY: (Math.random() - 0.4) * 0.16
  }));

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size,
    map: discTexture,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 2;

  return {
    points,
    update(elapsed, throttle, charge = 0) {
      for (let i = 0; i < count; i++) {
        const s = seeds[i];
        const a = s.anchor;
        const u = (s.phase + elapsed * s.speed * (0.42 + 0.26 * throttle)) % 1.0;
        const travel = (a.travel ?? 2.8) + 1.8 * throttle + 1.1 * charge;
        positions[i * 3] = a.x + s.driftX * (a.spread ?? 1.0) * u;
        positions[i * 3 + 1] = a.y + s.driftY * u + Math.sin(elapsed * 8 + i) * 0.02;
        positions[i * 3 + 2] = a.z + u * travel;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 0.42 + 0.32 * throttle + 0.22 * charge;
    }
  };
}

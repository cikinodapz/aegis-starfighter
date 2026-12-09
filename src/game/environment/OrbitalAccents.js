import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ORBITAL_SPEED } from './EnvironmentConfig.js';
import { seededRandom, wrap } from './EnvironmentMotion.js';

const { smoothstep } = THREE.MathUtils;

export class OrbitalAccents {
  constructor(profile) {
    this.root = new THREE.Group();
    this.root.name = 'Pooled debris, drift streaks and distant activity';
    this.transform = new THREE.Object3D();
    const random = seededRandom(931603);
    this.fragments = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0x384655 }), profile.fragments);
    this.fragments.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fragments.frustumCulled = false;
    this.fragmentPaths = Array.from({ length: profile.fragments }, (_, i) => {
      this.fragments.setColorAt(i, new THREE.Color(i % 4 ? 0xa9b8c3 : 0x9ac5e2).multiplyScalar(0.44 + random() * 0.5));
      return { x: (i % 2 ? 1 : -1) * (14 + random() * 47), y: -8 - random() * 22, z: -142 + random() * 211,
        speed: ORBITAL_SPEED.debris * (0.80 + random() * 0.55), size: 0.045 + random() * 0.26, tilt: random() * 6 };
    });
    this.root.add(this.fragments);

    const brokenFrame = [
      new THREE.BoxGeometry(4.9, 0.18, 0.25).translate(0, 0, -0.8),
      new THREE.BoxGeometry(4.0, 0.25, 0.31).rotateY(-0.15).translate(-0.40, -0.09, 0.64),
      new THREE.BoxGeometry(0.3, 0.27, 1.9).translate(-1.7, -0.04, 0),
      new THREE.BoxGeometry(3.1, 0.32, 1.02).rotateY(-0.09).translate(-0.65, 0.21, -0.42),
      new THREE.BoxGeometry(0.18, 0.18, 1.6).rotateY(0.62).translate(0.88, -0.08, 0.02)
    ];
    this.wreckage = new THREE.InstancedMesh(mergeGeometries(brokenFrame),
      new THREE.MeshStandardMaterial({ color: 0x354657, roughness: 0.82, metalness: 0.25 }), 1 + profile.detail);
    for (const part of brokenFrame) part.dispose();
    this.wreckage.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wreckage.frustumCulled = false;
    this.wreckage.visible = false;
    this.root.add(this.wreckage);

    this.bossRim = new THREE.Mesh(new THREE.PlaneGeometry(23, 20).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { opacity: { value: 0 } },
      vertexShader: `
        varying vec2 panel;
        void main() {
          panel = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 panel;
        uniform float opacity;
        void main() {
          float r = length(panel);
          float glow = exp(-3.4 * r * r) * (1.0 - smoothstep(0.68, 1.0, r));
          gl_FragColor = vec4(0.12, 0.29, 0.42, glow * opacity);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    }));
    this.bossRim.name = 'Vanguard arrival backlight';
    this.bossRim.visible = false;
    this.root.add(this.bossRim);

    if (profile.streaks) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(profile.streaks * 6), 3).setUsage(THREE.DynamicDrawUsage));
      const colors = new Float32Array(profile.streaks * 6);
      for (let i = 0; i < profile.streaks; i++) colors.set([0.015, 0.021, 0.04, 0.11, 0.23, 0.32], i * 6);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      this.streaks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.60, depthWrite: false }));
      this.streaks.frustumCulled = false;
      this.root.add(this.streaks);
      this.streakPaths = Array.from({ length: profile.streaks }, (_, i) => ({
        x: (i % 2 ? 1 : -1) * (23 + random() * 17), y: -5 - random() * 9,
        z: -142 + random() * 211, speed: ORBITAL_SPEED.streak * (0.87 + random() * 0.34)
      }));
    }

    this.flashGeometry = new THREE.IcosahedronGeometry(0.78, 0);
    this.beamGeometry = new THREE.BufferGeometry();
    this.beamGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
    this.events = Array.from({ length: profile.events }, (_, i) => {
      const flash = new THREE.Mesh(this.flashGeometry,
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0x619bac : 0xa07a67, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const beam = new THREE.Line(this.beamGeometry,
        new THREE.LineBasicMaterial({ color: 0x4a819f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      flash.visible = beam.visible = false;
      this.root.add(flash, beam);
      return { flash, beam, period: 5.7 + i * 3.15, offset: i * 3.47,
        x: (i % 2 ? -1 : 1) * (35 + random() * 19), y: -16 - random() * 13, z: -52 - random() * 30 };
    });
  }

  update(age, phaseBlend, activity, reducedMotion, bossPosition, bossAge) {
    const { transform, fragments } = this;
    const debris = smoothstep(phaseBlend, 0, 2);
    const density = this.fragmentPaths.length * (0.32 + 0.58 * debris) * (0.55 + 0.45 * activity);
    fragments.count = Math.ceil(density);
    for (let i = 0; i < fragments.count; i++) {
      const p = this.fragmentPaths[i];
      const z = wrap(p.z + p.speed * age, -142, 69);
      const fade = smoothstep(z, -142, -122) * (1 - smoothstep(z, 54, 69));
      const gain = THREE.MathUtils.clamp((density - i) * 0.7, 0, 1);
      transform.position.set(p.x + Math.sin(p.tilt + age * 0.30) * 1.9, p.y, z);
      transform.rotation.set(p.tilt + age * 0.43, p.tilt * 2 - age * 0.58, 0.7);
      transform.scale.set(p.size * fade * gain, p.size * 0.58 * fade * gain, p.size * 1.9 * fade * gain);
      transform.updateMatrix();
      fragments.setMatrixAt(i, transform.matrix);
    }
    fragments.instanceMatrix.needsUpdate = true;

    const wreckagePresence = smoothstep(phaseBlend, 1.25, 1.95) * (0.35 + 0.65 * activity);
    this.wreckage.visible = wreckagePresence > 0.02;
    if (this.wreckage.visible) {
      for (let i = 0; i < this.wreckage.count; i++) {
        const z = wrap(-143 + i * 54 + age * (8.4 + i * 1.7), -143, 61);
        const edge = smoothstep(z, -143, -112) * (1 - smoothstep(z, 32, 61));
        transform.position.set((i % 2 ? -1 : 1) * (24 + i * 5) + 2 * Math.sin(age * 0.19 + i), -17 - i * 3.8, z);
        transform.rotation.set(age * (0.19 - i * 0.033) + i * 2, 0.4 - age * 0.27, 0.3 + i * 0.56);
        transform.scale.setScalar(wreckagePresence * edge * (1 - i * 0.15));
        transform.updateMatrix();
        this.wreckage.setMatrixAt(i, transform.matrix);
      }
      this.wreckage.instanceMatrix.needsUpdate = true;
    }

    const rim = !reducedMotion && bossPosition ? smoothstep(bossAge, 0, 0.54) * (1 - smoothstep(bossAge, 0.72, 2.8)) : 0;
    this.bossRim.visible = rim > 0.001;
    if (this.bossRim.visible) {
      this.bossRim.position.set(bossPosition.x, bossPosition.y - 5.5, bossPosition.z - 4.0);
      this.bossRim.material.uniforms.opacity.value = rim * 0.20;
    }

    if (this.streaks) {
      this.streaks.visible = !reducedMotion && activity > 0.08;
      if (this.streaks.visible) {
        this.streaks.material.opacity = activity * 0.57;
        const attr = this.streaks.geometry.attributes.position;
        for (let i = 0; i < this.streakPaths.length; i++) {
          const p = this.streakPaths[i];
          const z = wrap(p.z + p.speed * age, -142, 69);
          const span = 3.4 * smoothstep(z, -69, -49) * (1 - smoothstep(z, 29, 49));
          attr.setXYZ(i * 2, p.x, p.y, z - span);
          attr.setXYZ(i * 2 + 1, p.x, p.y, z);
        }
        attr.needsUpdate = true;
      }
    }

    const conflict = reducedMotion ? 0 : smoothstep(phaseBlend, 1.30, 1.95) * activity;
    for (const event of this.events) {
      const t = (age + event.offset) % event.period;
      event.beam.visible = conflict > 0.08 && t < 0.25;
      event.flash.visible = conflict > 0.08 && t >= 0.18 && t < 0.95;
      const x = event.x + 3.1 * Math.sin(age * 0.16 + event.offset);
      if (event.beam.visible) {
        event.beam.position.set(x - Math.sign(x) * 19, event.y - 5, event.z - 6);
        event.beam.rotation.set(0, -Math.sign(x) * 0.29, Math.sign(x) * 0.25);
        event.beam.scale.x = Math.sign(x) * (3 + smoothstep(t, 0, 0.20) * 16);
        event.beam.material.opacity = conflict * (1 - smoothstep(t, 0.14, 0.25)) * 0.60;
      }
      if (event.flash.visible) {
        event.flash.position.set(x, event.y, event.z);
        event.flash.scale.setScalar(0.45 + 2.1 * smoothstep(t, 0.18, 0.95));
        event.flash.material.opacity = conflict * smoothstep(t, 0.18, 0.24) * (1 - smoothstep(t, 0.24, 0.91)) * 0.48;
      }
    }
  }

  dispose() {
    for (const mesh of [this.fragments, this.wreckage, this.bossRim]) {
      if (mesh.isInstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.streaks?.geometry.dispose();
    this.streaks?.material.dispose();
    this.flashGeometry.dispose();
    this.beamGeometry.dispose();
    for (const { beam, flash } of this.events) {
      beam.material.dispose();
      flash.material.dispose();
    }
    this.root.clear();
  }
}

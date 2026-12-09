import * as THREE from 'three';
import { ORBITAL_SPEED } from './EnvironmentConfig.js';
import { MainStation } from './MainStation.js';
import { OrbitalTraffic } from './OrbitalTraffic.js';
import { OrbitalAccents } from './OrbitalAccents.js';

const { damp, lerp, smoothstep } = THREE.MathUtils;

function makePlanet(detail) {
  const geometry = new THREE.SphereGeometry(32, 36 + detail * 11, 24 + detail * 4);
  const material = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 surface, normalView, view;
      void main() {
        surface = normalize(position);
        normalView = normalize(normalMatrix * normal);
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        view = -vp.xyz;
        gl_Position = projectionMatrix * vp;
      }`,
    fragmentShader: `
      varying vec3 surface, normalView, view;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x),
                       mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
                       mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 p = normalize(surface);
        float sun = dot(p, normalize(vec3(-0.70, 0.64, 0.32)));
        float lit = smoothstep(-0.09, 0.58, sun);
        float broad = noise(p * 5.5);
        float detail = noise(p * 17.0 + broad * vec3(2.5, 1.0, 2.0));
        float cloud = smoothstep(0.43, 0.77, broad * 0.70 + detail * 0.30);
        float latitude = 0.5 + 0.5 * sin(p.y * 36.0 + broad * 4.0);
        vec3 ocean = mix(vec3(0.004,0.010,0.023),vec3(0.018,0.046,0.078), broad);
        vec3 weather = mix(vec3(0.018,0.042,0.066),vec3(0.065,0.106,0.153),latitude * 0.46 + detail * 0.54);
        float rim = pow(1.0 - max(0.0, dot(normalize(normalView), normalize(view))), 5.5);
        vec3 color = vec3(0.003,0.006,0.014) + mix(ocean, weather, cloud * 0.68) * lit;
        color += vec3(0.043,0.135,0.223) * rim * (0.04 + lit * 0.93);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'POLESTAR / Distant atmosphere';
  return mesh;
}

export class OrbitalOutpost {
  constructor(profile) {
    this.profile = profile;
    this.root = new THREE.Group();
    this.root.name = 'SECTOR 01 / ORBITAL OUTPOST CINEMATIC';
    this.planet = makePlanet(profile.detail);
    this.station = new MainStation(profile);
    this.traffic = new OrbitalTraffic(profile);
    this.accents = new OrbitalAccents(profile);
    this.root.add(this.planet, this.station.root, this.traffic.root, this.accents.root);
    this.age = 0;
    this.phase = 0;
    this.phaseBlend = 0;
    this.approach = 0;
    this.activity = 1;
    this.bossAge = 0;
    this.station.root.rotation.set(0.16, -0.28, -0.23, 'YXZ');
  }

  update(dt, phase, portrait, reducedMotion, bossPosition) {
    this.age += dt;
    this.phase = phase;
    this.phaseBlend = damp(this.phaseBlend, phase, 1.2, dt);
    this.approach = damp(this.approach, Math.min(2, phase) / 2, 0.66, dt);
    this.activity = 1 - 0.87 * smoothstep(this.phaseBlend, 2, 3);
    if (bossPosition) this.bossAge += dt;

    const drift = 13 * (1 - Math.exp(-this.age * ORBITAL_SPEED.station / 13));
    const x = lerp(portrait ? -11.5 : -21, portrait ? -14 : -24, this.approach);
    this.station.root.position.set(x + 1.7 * Math.sin(this.age * 0.10),
      -24.5 + this.approach * 1.4 + 0.8 * Math.sin(this.age * 0.073),
      -82 + drift + this.approach * 4.7 + 1.7 * Math.sin(this.age * 0.077));
    this.planet.position.set((portrait ? 28 : 43) + 2.3 * Math.sin(this.age * 0.028), -52,
      -124 + 6.5 * (1 - Math.exp(-this.age * 0.046)));
    this.planet.rotation.y = -0.28 + this.age * 0.012;

    this.station.update(dt, this.age, this.approach);
    this.traffic.update(dt, this.age, this.phaseBlend, this.activity, this.station.root.position);
    this.accents.update(this.age, this.phaseBlend, this.activity, reducedMotion, bossPosition, this.bossAge);
  }

  dispose() {
    this.root.removeFromParent();
    this.planet.geometry.dispose();
    this.planet.material.dispose();
    this.station.dispose();
    this.traffic.dispose();
    this.accents.dispose();
    this.root.clear();
  }
}

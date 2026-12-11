import * as THREE from 'three';

const TAU = Math.PI * 2;

const PALETTES = {
  nova_barrage: {
    outer: new THREE.Color(0x006cff),
    mid: new THREE.Color(0x18d0ff),
    core: new THREE.Color(0xe8fbff),
    accent: new THREE.Color(0xffc145),
    ringA: new THREE.Color(0x18d0ff),
    ringB: new THREE.Color(0xffb838)
  },
  ion_tempest: {
    outer: new THREE.Color(0x1254ff),
    mid: new THREE.Color(0x00f4ff),
    core: new THREE.Color(0xeaffff),
    accent: new THREE.Color(0x7068ff),
    ringA: new THREE.Color(0x00f6ff),
    ringB: new THREE.Color(0x7a6bff)
  },
  crimson_storm: {
    outer: new THREE.Color(0x9b0dff),
    mid: new THREE.Color(0xff1848),
    core: new THREE.Color(0xffe6ef),
    accent: new THREE.Color(0xc26bff),
    ringA: new THREE.Color(0xff1e4d),
    ringB: new THREE.Color(0xb452ff)
  },
  arc_convergence: {
    outer: new THREE.Color(0x0a4dff),
    mid: new THREE.Color(0x00f0ff),
    core: new THREE.Color(0xf0ffff),
    accent: new THREE.Color(0x5c9eff),
    ringA: new THREE.Color(0x00f4ff),
    ringB: new THREE.Color(0x3b7bff)
  },
  cryo_scissor: {
    outer: new THREE.Color(0x0b58ff),
    mid: new THREE.Color(0x38eaff),
    core: new THREE.Color(0xf4feff),
    accent: new THREE.Color(0xff2654),
    ringA: new THREE.Color(0x46eaff),
    ringB: new THREE.Color(0xff2858)
  },
  cryo_scissor_crimson: {
    outer: new THREE.Color(0x8c0eff),
    mid: new THREE.Color(0xff2856),
    core: new THREE.Color(0xfff0f6),
    accent: new THREE.Color(0x54ecff),
    ringA: new THREE.Color(0xff2856),
    ringB: new THREE.Color(0x54ecff)
  },
  prism_refraction: {
    outer: new THREE.Color(0x286cff),
    mid: new THREE.Color(0x74eeff),
    core: new THREE.Color(0xffffff),
    accent: new THREE.Color(0xc48aff),
    ringA: new THREE.Color(0x78efff),
    ringB: new THREE.Color(0xb978ff)
  },
  prism_cyan: {
    outer: new THREE.Color(0x1664ff),
    mid: new THREE.Color(0x58e4ff),
    core: new THREE.Color(0xf2fdff),
    accent: new THREE.Color(0x9cefff),
    ringA: new THREE.Color(0x58e4ff),
    ringB: new THREE.Color(0x2878ff)
  },
  prism_violet: {
    outer: new THREE.Color(0x5d24ff),
    mid: new THREE.Color(0xb874ff),
    core: new THREE.Color(0xf8f0ff),
    accent: new THREE.Color(0x74d8ff),
    ringA: new THREE.Color(0xb874ff),
    ringB: new THREE.Color(0x6e48ff)
  },
  prism_rose: {
    outer: new THREE.Color(0xb518ff),
    mid: new THREE.Color(0xff52b8),
    core: new THREE.Color(0xfff0f8),
    accent: new THREE.Color(0x8ae8ff),
    ringA: new THREE.Color(0xff52b8),
    ringB: new THREE.Color(0xb518ff)
  }
};

function createBeamMaterial(pal, speed = 28.0, twist = 3.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      env: { value: 0 },
      outerCol: { value: pal.outer },
      midCol: { value: pal.mid },
      coreCol: { value: pal.core },
      speed: { value: speed },
      twist: { value: twist }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal, vEye;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vEye = normalize(-mv.xyz);
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormal, vEye;
      uniform float time, env, speed, twist;
      uniform vec3 outerCol, midCol, coreCol;
      void main() {
        float along = vUv.y;
        float theta = vUv.x * ${TAU.toFixed(6)};
        float fresnel = pow(abs(dot(normalize(vNormal), normalize(vEye))), 1.35);

        float helix = 0.5 + 0.5 * sin(theta * twist + along * 34.0 - time * speed);
        float pulse = 0.5 + 0.5 * cos(along * 48.0 - time * (speed * 1.35));
        float shock = pow(pulse, 4.0);

        float muzzle = smoothstep(0.0, 0.04, along);
        float tipFade = 1.0 - smoothstep(0.84, 1.0, along);
        float edge = fresnel;

        vec3 col = mix(outerCol, midCol, clamp(edge * 0.85 + helix * 0.35, 0.0, 1.0));
        col = mix(col, coreCol, pow(edge, 2.2) * (0.55 + 0.45 * shock));

        float alpha = (0.18 + 0.56 * edge + 0.24 * helix * edge + 0.22 * shock * edge) * muzzle * tipFade * env;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });
}

function createRibbonMaterial(pal, speed = 34.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      env: { value: 0 },
      outerCol: { value: pal.outer },
      midCol: { value: pal.mid },
      coreCol: { value: pal.core },
      speed: { value: speed }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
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
      uniform float time, env, speed;
      uniform vec3 outerCol, midCol, coreCol;
      void main() {
        float along = vUv.y;
        float across = abs(vUv.x * 2.0 - 1.0);
        float wave = sin(along * 36.0 - time * speed) * 0.08;
        float radial = clamp(across + wave * (1.0 - across), 0.0, 1.0);

        float body = 1.0 - smoothstep(0.08, 0.98, radial);
        float shock = pow(0.5 + 0.5 * cos(along * 52.0 - time * (speed * 1.4)), 4.0);
        float core = 1.0 - smoothstep(0.02, 0.22 + 0.16 * shock, radial);
        float muzzle = smoothstep(0.0, 0.035, along);
        float tipFade = 1.0 - smoothstep(0.85, 1.0, along);

        vec3 col = mix(outerCol, midCol, body);
        col = mix(col, coreCol, core * (0.94 - 0.18 * along));
        float alpha = (0.34 * body + 0.85 * core + 0.22 * shock * body) * muzzle * tipFade * env;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });
}

function createVolumetricBeam(pal, radius, length, speed, twist) {
  const grp = new THREE.Group();

  // Outer soft Fresnel plasma sheath oriented along -Z
  const sheathGeo = new THREE.CylinderGeometry(radius * 0.86, radius, length, 22, 1, true);
  sheathGeo.translate(0, length * 0.5, 0);
  sheathGeo.rotateX(-Math.PI / 2);
  const sheathMat = createBeamMaterial(pal, speed, twist);
  const sheath = new THREE.Mesh(sheathGeo, sheathMat);
  sheath.renderOrder = 2;

  // Crossed volumetric ribbons for crisp white-hot core visible from top-down AND chase camera
  const ribGeo = new THREE.PlaneGeometry(radius * 2.35, length, 1, 20);
  ribGeo.translate(0, length * 0.5, 0);
  ribGeo.rotateX(-Math.PI / 2);
  const ribMat = createRibbonMaterial(pal, speed * 1.15);
  const ribH = new THREE.Mesh(ribGeo, ribMat);
  const ribV = new THREE.Mesh(ribGeo, ribMat);
  ribV.rotation.z = Math.PI / 2;
  ribH.renderOrder = 3;
  ribV.renderOrder = 3;

  grp.add(sheath, ribH, ribV);
  grp.userData.materials = [sheathMat, ribMat];
  return grp;
}

function createMuzzleFlare(pal, size = 2.4) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      env: { value: 0 },
      midCol: { value: pal.mid },
      coreCol: { value: pal.core },
      accentCol: { value: pal.accent }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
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
      uniform float time, env;
      uniform vec3 midCol, coreCol, accentCol;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x + 1e-5);
        float halo = exp(-r * r * 5.2) * (1.0 - smoothstep(0.55, 1.0, r));
        float core = exp(-r * r * 22.0);
        float star = exp(-abs(p.x) * 11.0) * exp(-abs(p.y) * 2.0) + exp(-abs(p.y) * 11.0) * exp(-abs(p.x) * 2.0);
        float ring = exp(-pow((r - 0.58) * 14.0, 2.0)) * (0.55 + 0.45 * cos(a * 6.0 - time * 11.0));
        float flicker = 0.88 + 0.12 * sin(time * 21.0);
        vec3 col = mix(midCol, accentCol, 0.25 * ring);
        col = mix(col, coreCol, clamp(core + star * 0.5, 0.0, 1.0));
        float alpha = (0.52 * halo + 0.95 * core + 0.58 * star + 0.48 * ring) * (1.0 - smoothstep(0.75, 1.0, r)) * flicker * env;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });
  const geo = new THREE.PlaneGeometry(size, size);
  const flat = new THREE.Mesh(geo, mat);
  flat.rotation.x = -Math.PI / 2;
  const cross = new THREE.Mesh(geo, mat);
  const grp = new THREE.Group();
  grp.add(flat, cross);
  grp.renderOrder = 4;
  return grp;
}

function createPhaseDome(type, pal, radius) {
  const isCrimson = type === 'crimson_storm';
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      env: { value: 0 },
      colA: { value: pal.ringA },
      colB: { value: pal.ringB },
      coreCol: { value: pal.core },
      isCrimson: { value: isCrimson ? 1.0 : 0.0 }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec3 vLocal, vN, vEye;
      void main() {
        vLocal = position;
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vEye = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vLocal, vN, vEye;
      uniform float time, env, isCrimson;
      uniform vec3 colA, colB, coreCol;
      void main() {
        float rim = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vEye))), 0.0, 1.0), 2.2);
        vec3 q = vLocal * 1.45;
        float wave1 = 0.5 + 0.5 * sin(q.y * 5.2 - time * 7.2 + sin(q.x * 2.6 + time * 2.8) * 1.4);
        float wave2 = 0.5 + 0.5 * cos(q.x * 4.4 + q.z * 4.4 + time * 5.6);
        float lattice = smoothstep(0.74, 0.98, wave1 * 0.58 + wave2 * 0.42);
        float scan = exp(-pow(fract(vLocal.y * 0.32 - time * 1.05) - 0.5, 2.0) * 44.0);

        vec3 tint = mix(colA, colB, 0.35 + 0.45 * wave2);
        tint = mix(tint, coreCol, lattice * 0.55 + rim * 0.42);
        float strength = (rim * 0.78 + lattice * (0.22 + 0.34 * rim) + scan * (0.20 + 0.28 * isCrimson)) * env;
        gl_FragColor = vec4(tint * strength, strength);
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 30, 20), mat);
  mesh.renderOrder = 3;
  return mesh;
}

function createAuraRing(type, pal, radius) {
  const mode = type === 'nova_barrage' ? 0.0 : type === 'ion_tempest' ? 1.0 : 2.0;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      env: { value: 0 },
      colA: { value: pal.ringA },
      colB: { value: pal.ringB },
      coreCol: { value: pal.core },
      mode: { value: mode }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 p;
      uniform float time, env, mode;
      uniform vec3 colA, colB, coreCol;
      void main() {
        float r = length(p);
        float a = atan(p.y, p.x + 1e-5);

        float outerRim = exp(-pow((r - 0.92) * 32.0, 2.0));
        float innerRim = exp(-pow((r - 0.72) * 36.0, 2.0));
        float halo = exp(-pow((r - 0.84) * 9.0, 2.0));

        float segs = mode < 0.5
          ? smoothstep(-0.15, 0.25, cos(a * 8.0 + time * 3.8))
          : mode < 1.5
            ? pow(0.5 + 0.5 * cos(a * 6.0 - time * 9.5), 2.5)
            : 0.45 + 0.55 * sin(a * 5.0 + r * 14.0 - time * 8.0);

        float ticks = mode < 0.5
          ? smoothstep(0.65, 0.98, cos(a * 24.0 - time * 2.2))
          : pow(0.5 + 0.5 * sin(a * 12.0 + time * 12.0), 4.0);

        vec3 col = mix(colA, colB, 0.35 + 0.5 * sin(a * 3.0 + time * 4.0));
        col = mix(col, coreCol, (outerRim + ticks * 0.5) * 0.65);

        float alpha = (halo * 0.24 + outerRim * (0.45 + 0.55 * segs) + innerRim * (0.35 + 0.5 * ticks)) * env;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.48, 1.04, 64), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.setScalar(radius);
  mesh.renderOrder = 2;
  return mesh;
}

function createSparkStream(type, pal, count) {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const hues = new Float32Array(count);
  const energies = new Float32Array(count);

  const seeds = Array.from({ length: count }, (_, i) => {
    const s1 = Math.sin((i + 1) * 91.7 + 13.3) * 43758.5453;
    const s2 = Math.sin((i + 1) * 173.1 + 41.9) * 29431.7123;
    const s3 = Math.sin((i + 1) * 257.9 + 7.1) * 19384.2391;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);
    sizes[i] = 0.24 + r1 * 0.42;
    hues[i] = r2;
    return { phase: r1, lane: (r2 - 0.5) * 2.0, angle: r3 * TAU, speed: 0.7 + r3 * 0.9 };
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('hue', new THREE.BufferAttribute(hues, 1));
  geo.setAttribute('energy', new THREE.BufferAttribute(energies, 1).setUsage(THREE.DynamicDrawUsage));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      env: { value: 0 },
      viewportHeight: { value: 720 },
      colA: { value: pal.mid },
      colB: { value: pal.accent },
      coreCol: { value: pal.core }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      attribute float size, hue, energy;
      uniform float viewportHeight;
      varying float vHue, vEnergy;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * viewportHeight * 0.5 * projectionMatrix[1][1] / max(0.1, -mv.z), 1.5, 22.0);
        vHue = hue;
        vEnergy = energy;
      }
    `,
    fragmentShader: `
      varying float vHue, vEnergy;
      uniform float env;
      uniform vec3 colA, colB, coreCol;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = dot(p, p);
        float glow = exp(-r * 3.8) * (1.0 - smoothstep(0.65, 1.0, r));
        float core = exp(-r * 13.0);
        vec3 col = mix(mix(colA, colB, vHue), coreCol, core * 0.85);
        float a = (glow * 0.55 + core * 0.75) * vEnergy * env;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  const viewport = new THREE.Vector4();
  points.onBeforeRender = (renderer) => {
    mat.uniforms.viewportHeight.value = renderer.getCurrentViewport(viewport).w;
  };
  points.frustumCulled = false;
  points.renderOrder = 4;

  return { points, seeds, positions, energies, type };
}

/**
 * High-craft GLSL Ultimate VFX Controller for Valkyrie, Viper, and Sovereign.
 * Provides smooth ignition/fade envelopes, volumetric crossed-ribbon beams,
 * Fresnel phase shields, rotating orbital/vortex rings, starburst muzzle flares,
 * and GPU particle streams.
 */
export class ShipUltVFX {
  constructor(scene, type, duration, playerPos, quality = 'high') {
    this.scene = scene;
    this.type = type;
    this.duration = duration;
    this.age = 0;
    this.root = new THREE.Group();
    this.root.name = `UltVFX_${type}`;

    const pal = PALETTES[type] || PALETTES.nova_barrage;
    const sparkCount = quality === 'low' ? 36 : quality === 'medium' ? 60 : 96;

    this.beams = [];
    this.muzzles = [];
    this.auraRings = [];
    this.travelRings = [];
    this.dome = null;
    this.prismNode = null;

    if (type === 'nova_barrage') {
      // AEGIS VALKYRIE MK-I: Twin Hyper-Rail Beams pinned to forward fork-prong emitters + Orbital Lock Halo
      [-0.74, 0.74].forEach((offsetX) => {
        const beam = createVolumetricBeam(pal, 0.96, 66, 36.0, 2.5);
        beam.position.set(offsetX, 0.04, -3.25);
        this.root.add(beam);
        this.beams.push({ mesh: beam, baseX: offsetX, sweepIdx: -1 });

        const flare = createMuzzleFlare(pal, 2.95);
        flare.position.set(offsetX, 0.06, -3.25);
        this.root.add(flare);
        this.muzzles.push({ mesh: flare, baseX: offsetX, sweepIdx: -1 });
      });

      const innerHalo = createAuraRing(type, pal, 3.25);
      innerHalo.position.set(0, -0.18, -0.2);
      const outerHalo = createAuraRing(type, pal, 4.55);
      outerHalo.position.set(0, -0.22, -0.2);
      this.root.add(innerHalo, outerHalo);
      this.auraRings.push({ mesh: innerHalo, spin: 1.5 }, { mesh: outerHalo, spin: -0.95 });
    } else if (type === 'crimson_storm') {
      // CRIMSON SOVEREIGN: Abyssal Phase Dome + Colossal Blood-Violet Singularity Beam + Event Horizon Vortex
      this.dome = createPhaseDome(type, pal, 3.15);
      this.root.add(this.dome);

      const beam = createVolumetricBeam(pal, 1.72, 68, 28.0, 4.5);
      beam.position.set(0, 0.06, -3.32);
      this.root.add(beam);
      this.beams.push({ mesh: beam, baseX: 0, sweepIdx: -1 });

      const flare = createMuzzleFlare(pal, 4.6);
      flare.position.set(0, 0.08, -3.32);
      this.root.add(flare);
      this.muzzles.push({ mesh: flare, baseX: 0, sweepIdx: -1 });

      const vortex = createAuraRing(type, pal, 4.85);
      vortex.position.set(0, -0.22, -0.2);
      this.root.add(vortex);
      this.auraRings.push({ mesh: vortex, spin: 2.5 });
    } else if (type === 'arc_convergence') {
      // AETHER ARC-LANCE: Arc Phase Dome + Tri-Beam Hyper-Rail Convergence + Prong Halo
      this.dome = createPhaseDome(type, pal, 3.1);
      this.root.add(this.dome);

      // Central Hyper-Rail Mega-Beam fired from the forward prong trench
      const coreBeam = createVolumetricBeam(pal, 1.48, 68, 42.0, 4.0);
      coreBeam.position.set(0, 0.06, -2.15);
      this.root.add(coreBeam);
      this.beams.push({ mesh: coreBeam, baseX: 0, sweepIdx: -1 });

      const coreFlare = createMuzzleFlare(pal, 4.4);
      coreFlare.position.set(0, 0.08, -2.15);
      this.root.add(coreFlare);
      this.muzzles.push({ mesh: coreFlare, baseX: 0, sweepIdx: -1 });

      // Twin Outer Rail-Lance Beams pinned to the flank rail-cannons
      [[-1.14, 0], [1.14, 2]].forEach(([offsetX, sweepIdx]) => {
        const beam = createVolumetricBeam(pal, 0.62, 66, 46.0, 3.0);
        beam.position.set(offsetX, -0.02, -2.75);
        this.root.add(beam);
        this.beams.push({ mesh: beam, baseX: offsetX, sweepIdx });

        const flare = createMuzzleFlare(pal, 2.6);
        flare.position.set(offsetX, 0.0, -2.75);
        this.root.add(flare);
        this.muzzles.push({ mesh: flare, baseX: offsetX, sweepIdx });
      });

      // Counter-rotating ship aura ring + forward prong convergence halo
      const shipRing = createAuraRing(type, pal, 4.35);
      shipRing.position.set(0, -0.22, -0.2);
      const prongHalo = createAuraRing(type, pal, 1.85);
      prongHalo.position.set(0, 0.04, -2.25);
      this.root.add(shipRing, prongHalo);
      this.auraRings.push({ mesh: shipRing, spin: 2.2 }, { mesh: prongHalo, spin: -4.5 });
    } else if (type === 'cryo_scissor') {
      // NOCTIS VEGA: Interlocking Quad Cryo-Crimson Scissor Beams + Forward Hex Prism + Traveling Beam Shock Rings
      const crimPal = PALETTES.cryo_scissor_crimson;

      // 1. Twin Primary Intake Cryo-Scissor Beams (wide X-cross sweep)
      [[-0.90, -1], [0.90, 1]].forEach(([offsetX, side]) => {
        const beam = createVolumetricBeam(pal, 0.84, 68, 44.0, 3.5 * side);
        beam.position.set(offsetX, -0.02, -3.05);
        this.root.add(beam);
        this.beams.push({ mesh: beam, baseX: offsetX, scissorSide: side, scissorRole: 'inner' });

        const flare = createMuzzleFlare(pal, 2.85);
        flare.position.set(offsetX, 0.0, -3.05);
        this.root.add(flare);
        this.muzzles.push({ mesh: flare, baseX: offsetX });
      });

      // 2. Twin Outer Wing-Blade Crimson-Ion Pincer Beams (counter-phase sweep)
      [[-2.78, -1], [2.78, 1]].forEach(([offsetX, side]) => {
        const beam = createVolumetricBeam(crimPal, 0.56, 64, 50.0, -4.0 * side);
        beam.position.set(offsetX, 0.04, 0.52);
        this.root.add(beam);
        this.beams.push({ mesh: beam, baseX: offsetX, scissorSide: side, scissorRole: 'outer' });

        const flare = createMuzzleFlare(crimPal, 2.25);
        flare.position.set(offsetX, 0.06, 0.52);
        this.root.add(flare);
        this.muzzles.push({ mesh: flare, baseX: offsetX });
      });

      // 3. Tactical Ring under hull + Forward Hexagonal Cryo-Prism Ring ahead of nose
      const shipRing = createAuraRing(type, pal, 4.1);
      shipRing.position.set(0, -0.22, -0.1);
      const prismRing = createAuraRing('ion_tempest', crimPal, 2.15);
      prismRing.position.set(0, 0.04, -3.35);
      this.root.add(shipRing, prismRing);
      this.auraRings.push({ mesh: shipRing, spin: -2.8 }, { mesh: prismRing, spin: 5.2 });

      // 4. Four Kinetic Shock Rings that shoot forward down the scissor corridor
      for (let i = 0; i < 4; i++) {
        const ringGeo = new THREE.RingGeometry(1.12, 1.23, 6);
        const ringMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x62f0ff : 0xff3662,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.renderOrder = 3;
        this.root.add(ring);
        this.travelRings.push({ mesh: ring, mat: ringMat, phase: i / 4 });
      }
    } else if (type === 'prism_refraction') {
      // LUMINA VEIL GT: Concentrated Prism Core Lance -> Forward Focal Crystal -> 7 Chromatic Fan Beams
      const focalZ = -7.15;
      const coreBeam = createVolumetricBeam(pal, 1.15, 4.15, 46.0, 3.5);
      coreBeam.position.set(0, 0.06, -3.35);
      this.root.add(coreBeam);
      this.beams.push({ mesh: coreBeam, baseX: 0, sweepIdx: -1 });

      const noseFlare = createMuzzleFlare(pal, 3.45);
      noseFlare.position.set(0, 0.08, -3.35);
      const focalFlare = createMuzzleFlare(PALETTES.prism_violet, 4.75);
      focalFlare.position.set(0, 0.08, focalZ);
      this.root.add(noseFlare, focalFlare);
      this.muzzles.push({ mesh: noseFlare, baseX: 0 }, { mesh: focalFlare, baseX: 0 });

      // Rotating crystalline focal prism that splits the core beam into 7 chromatic rays
      this.prismNode = new THREE.Group();
      this.prismNode.position.set(0, 0.08, focalZ);
      const crystalOuter = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.96, 0),
        new THREE.MeshBasicMaterial({
          color: 0x74eeff,
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false
        })
      );
      const crystalCore = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.54, 0),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false
        })
      );
      const crystalWire = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.04, 0),
        new THREE.MeshBasicMaterial({
          color: 0xd8b2ff,
          wireframe: true,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false
        })
      );
      crystalOuter.renderOrder = 4;
      crystalCore.renderOrder = 4;
      crystalWire.renderOrder = 4;
      this.prismNode.add(crystalOuter, crystalCore, crystalWire);
      this.root.add(this.prismNode);

      // 7 Refracted Chromatic Fan Beams fanning across the arena
      const fanSpecs = [
        [-0.36, PALETTES.prism_rose, 0.44, 48.0],
        [-0.24, PALETTES.prism_violet, 0.52, 46.0],
        [-0.12, PALETTES.prism_cyan, 0.62, 44.0],
        [0.0, pal, 0.86, 52.0],
        [0.12, PALETTES.prism_cyan, 0.62, 44.0],
        [0.24, PALETTES.prism_violet, 0.52, 46.0],
        [0.36, PALETTES.prism_rose, 0.44, 48.0]
      ];
      fanSpecs.forEach(([angle, rayPal, rad, spd], idx) => {
        const ray = createVolumetricBeam(rayPal, rad, 64, spd, (idx - 3) * 1.4);
        ray.position.set(0, 0.08, focalZ);
        this.root.add(ray);
        this.beams.push({ mesh: ray, baseX: 0, prismAngle: angle });
      });

      const shipRing = createAuraRing(type, pal, 4.05);
      shipRing.position.set(0, -0.20, -0.15);
      const prismRing = createAuraRing('ion_tempest', PALETTES.prism_violet, 2.25);
      prismRing.position.set(0, 0.06, focalZ);
      this.root.add(shipRing, prismRing);
      this.auraRings.push({ mesh: shipRing, spin: 2.6 }, { mesh: prismRing, spin: -4.8 });

      // 4 Diamond refraction shock rings shooting down the beam corridor
      for (let i = 0; i < 4; i++) {
        const ringGeo = new THREE.RingGeometry(1.10, 1.24, 4);
        const ringMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x78efff : 0xc688ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.renderOrder = 3;
        this.root.add(ring);
        this.travelRings.push({ mesh: ring, mat: ringMat, phase: i / 4, startZ: focalZ });
      }
    } else {
      // PHANTOM VIPER-X: Fresnel Stealth Phase Shield + Sweeping Twin Wing Ion Lances + Center Piercer
      this.dome = createPhaseDome(type, pal, 3.0);
      this.root.add(this.dome);

      [-1.81, 0, 1.81].forEach((offsetX, idx) => {
        const isCenter = idx === 1;
        const beam = createVolumetricBeam(pal, isCenter ? 0.78 : 0.64, 66, 38.0, 3.0);
        const startZ = isCenter ? -3.32 : -1.02;
        beam.position.set(offsetX, isCenter ? 0.02 : -0.04, startZ);
        this.root.add(beam);
        this.beams.push({ mesh: beam, baseX: offsetX, startZ, sweepIdx: isCenter ? -1 : idx });

        const flare = createMuzzleFlare(pal, isCenter ? 2.65 : 2.35);
        flare.position.set(offsetX, isCenter ? 0.04 : -0.04, startZ);
        this.root.add(flare);
        this.muzzles.push({ mesh: flare, baseX: offsetX, startZ, sweepIdx: isCenter ? -1 : idx });
      });

      const tempestRing = createAuraRing(type, pal, 3.85);
      tempestRing.position.set(0, -0.2, 0);
      this.root.add(tempestRing);
      this.auraRings.push({ mesh: tempestRing, spin: -3.2 });
    }

    this.sparks = createSparkStream(type, pal, sparkCount);
    this.root.add(this.sparks.points);

    this.root.position.copy(playerPos);
    this.scene.add(this.root);
    this.update(0, 0, playerPos);
  }

  update(dt, elapsed, playerPos) {
    this.age += dt;
    this.root.position.copy(playerPos);

    const fadeIn = THREE.MathUtils.smoothstep(this.age, 0.0, 0.22);
    const fadeOut = 1.0 - THREE.MathUtils.smoothstep(this.age, Math.max(0.25, this.duration - 0.45), this.duration);
    const env = fadeIn * fadeOut;

    const beamWidthPulse = (0.94 + 0.08 * Math.sin(elapsed * 28.0)) * (0.45 + 0.55 * fadeIn);
    const scissorWave = Math.sin(this.age * 4.2);

    for (const b of this.beams) {
      let sweepYaw = 0;
      let widthScale = beamWidthPulse;
      if (b.scissorRole === 'inner') {
        // Cross inward over the nose, then slash wide outward like twin cryo-scythes
        sweepYaw = b.scissorSide * (0.21 * scissorWave - 0.03);
        widthScale *= 0.92 + 0.24 * Math.abs(scissorWave);
      } else if (b.scissorRole === 'outer') {
        // Counter-phase pincer sweep from the swept wing blades
        sweepYaw = -b.scissorSide * (0.12 + 0.17 * scissorWave);
        widthScale *= 0.88 + 0.18 * Math.max(0, -scissorWave);
      } else if (b.prismAngle !== undefined) {
        sweepYaw = b.prismAngle + (b.prismAngle === 0 ? 0 : Math.sin(elapsed * 3.4 + Math.abs(b.prismAngle) * 5.0) * 0.028 * Math.sign(b.prismAngle));
        widthScale *= b.prismAngle === 0 ? (1.02 + 0.08 * Math.sin(elapsed * 18.0)) : 0.96;
      } else if (b.sweepIdx >= 0) {
        sweepYaw = Math.sin(elapsed * 6.0 + (b.sweepIdx === 0 ? 0 : Math.PI * 0.85)) * 0.145;
      }
      b.mesh.position.x = b.baseX;
      b.mesh.rotation.y = sweepYaw;
      b.mesh.scale.set(widthScale, widthScale, 1.0);
      for (const mat of b.mesh.userData.materials) {
        mat.uniforms.time.value = elapsed;
        mat.uniforms.env.value = env;
      }
    }

    if (this.prismNode) {
      this.prismNode.rotation.y += dt * 4.2;
      this.prismNode.rotation.z += dt * 2.8;
      this.prismNode.scale.setScalar((0.8 + 0.2 * fadeIn) * (0.94 + 0.08 * Math.sin(elapsed * 16.0)));
      for (const child of this.prismNode.children) {
        child.material.opacity = child === this.prismNode.children[1] ? 0.92 * env : 0.58 * env;
      }
    }

    for (const tr of this.travelRings) {
      const u = (tr.phase + this.age * 1.45) % 1.0;
      tr.mesh.position.set(0, 0.04, (tr.startZ ?? -3.1) - u * 44.0);
      tr.mesh.rotation.z = this.age * (tr.phase * 2 > 0.8 ? 4.2 : -4.2) + u * 2.5;
      tr.mesh.scale.setScalar(0.85 + u * 3.4);
      tr.mat.opacity = Math.sin(u * Math.PI) * 0.78 * env;
    }

    for (const m of this.muzzles) {
      m.mesh.position.x = m.baseX;
      const mat = m.mesh.children[0].material;
      mat.uniforms.time.value = elapsed;
      mat.uniforms.env.value = env;
      const s = (0.92 + 0.14 * Math.sin(elapsed * 24.0)) * (0.5 + 0.5 * fadeIn);
      m.mesh.scale.setScalar(s);
    }

    if (this.dome) {
      this.dome.rotation.y += dt * (this.type === 'crimson_storm' ? 1.4 : 2.1);
      this.dome.material.uniforms.time.value = elapsed;
      this.dome.material.uniforms.env.value = env;
      this.dome.scale.setScalar(0.86 + 0.14 * fadeIn + 0.03 * Math.sin(elapsed * 9.0));
    }

    for (const r of this.auraRings) {
      r.mesh.rotation.z += dt * r.spin;
      r.mesh.material.uniforms.time.value = elapsed;
      r.mesh.material.uniforms.env.value = env;
    }

    // Update GPU spark particles
    const { seeds, positions, energies, points, type } = this.sparks;
    for (let i = 0; i < seeds.length; i++) {
      const sd = seeds[i];
      const u = (sd.phase + this.age * sd.speed * 1.35) % 1.0;
      if (type === 'arc_convergence' && i % 3 === 0) {
        // 1/3 of Aether's sparks spiral tightly into the forward prong focal core
        const r = THREE.MathUtils.lerp(3.4, 0.16, u);
        const ang = sd.angle + this.age * 6.4 + u * 4.2;
        positions[i * 3] = Math.cos(ang) * r;
        positions[i * 3 + 1] = 0.04 + Math.sin(u * Math.PI) * 0.46;
        positions[i * 3 + 2] = -2.25 + Math.sin(ang) * r * 0.55;
      } else if (type === 'crimson_storm' && i % 3 === 0) {
        // 1/3 of Sovereign's sparks spiral inward around the Abyssal Dome
        const r = THREE.MathUtils.lerp(5.2, 1.1, u);
        const ang = sd.angle + this.age * 4.5 + u * 3.2;
        positions[i * 3] = Math.cos(ang) * r;
        positions[i * 3 + 1] = Math.sin(u * Math.PI) * 1.1 - 0.1;
        positions[i * 3 + 2] = Math.sin(ang) * r - 1.2;
      } else if (type === 'cryo_scissor' && i % 3 === 0) {
        // 1/3 of Noctis's sparks weave in a figure-8 scissor helix ahead of the nose
        const z = -2.4 - u * 42.0;
        const amp = 1.1 + u * 5.2;
        const twist = u * 10.0 - this.age * 5.5 + sd.angle;
        positions[i * 3] = Math.sin(twist) * amp;
        positions[i * 3 + 1] = Math.cos(twist * 2.0) * 0.55;
        positions[i * 3 + 2] = z;
      } else if (type === 'prism_refraction' && i % 3 === 0) {
        // 1/3 of Lumina's sparks orbit tightly around the forward focal prism
        const r = THREE.MathUtils.lerp(2.6, 0.18, u);
        const ang = sd.angle + this.age * 7.0 + u * 3.8;
        positions[i * 3] = Math.cos(ang) * r;
        positions[i * 3 + 1] = 0.08 + Math.sin(u * Math.PI) * 0.45;
        positions[i * 3 + 2] = -7.15 + Math.sin(ang) * r * 0.65;
      } else if (type === 'prism_refraction') {
        // 2/3 of Lumina's sparks stream out along the 7 refracted prism beam angles
        const fanAngles = [-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36];
        const rayAngle = fanAngles[i % 7];
        const dist = u * 52.0;
        positions[i * 3] = -Math.sin(rayAngle) * dist + sd.lane * (0.28 + u * 0.65);
        positions[i * 3 + 1] = 0.08 + Math.sin(sd.angle + u * 6.0) * 0.48;
        positions[i * 3 + 2] = -7.15 - Math.cos(rayAngle) * dist;
      } else {
        // High-speed plasma sparks streaming along the beams
        const spreadX =
          type === 'ion_tempest' ? 4.2 : type === 'crimson_storm' ? 2.4 : type === 'cryo_scissor' ? 1.5 : type === 'arc_convergence' ? 0.9 : 1.7;
        // 2/3 of Aether's sparks ride the three converging rail beams
        const baseOffset =
          type === 'arc_convergence'
            ? [-1.14, 0, 1.14][i % 3]
            : type === 'cryo_scissor'
              ? [-2.78, -0.90, 0.90, 2.78][i % 4]
              : type === 'nova_barrage'
                ? i % 2 === 0 ? -0.74 : 0.74
                : 0;
        positions[i * 3] = baseOffset + sd.lane * spreadX * (0.35 + u * 0.75);
        positions[i * 3 + 1] = Math.sin(sd.angle + u * 6.0) * 0.65;
        positions[i * 3 + 2] = -2.8 - u * 54.0;
      }
      energies[i] = Math.sin(u * Math.PI);
    }
    points.geometry.attributes.position.needsUpdate = true;
    points.geometry.attributes.energy.needsUpdate = true;
    points.material.uniforms.env.value = env;
  }

  dispose() {
    this.scene.remove(this.root);
    const geometries = new Set();
    const materials = new Set();
    this.root.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
      else if (obj.material) materials.add(obj.material);
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    this.beams = [];
    this.muzzles = [];
    this.auraRings = [];
    this.travelRings = [];
    this.dome = null;
    this.prismNode = null;
  }
}

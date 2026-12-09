import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  addNosNozzleParts,
  createNosParticleWake,
  createRadialPlumeMesh,
  createVolumetricNosPlumeMaterial
} from './ThrusterVFX.js';

const TAU = 2 * Math.PI;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const curve = (points) => new THREE.CatmullRomCurve3(points);

// Evaluate a superellipse-like cross-section so chined stealth hulls stay sleek without boxy corners.
function sectionPoint(x, y, w, top, bottom, angle, chine = 1.0) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const h = s >= 0 ? top : bottom;
  const cx = Math.sign(c) * Math.pow(Math.abs(c), chine);
  const sy = Math.sign(s) * Math.pow(Math.abs(s), chine);
  return vec(x + w * cx, y + h * sy, 0);
}

// Spline-lofted hull/canopy/nacelle builder: stations = [z, x, w, y, top, bottom, chine?]
function loft(stations, sides = 24, canopy = false) {
  const positions = [];
  const indices = [];
  const steps = (stations.length - 1) * 3;
  const count = canopy ? sides + 1 : sides;

  for (let j = 0; j < count; j++) {
    const a = (canopy ? Math.PI : TAU) * j / sides;
    const rail = curve(
      stations.map(([z, x, w, y, top, bottom, chine = 1.0]) => {
        const pt = sectionPoint(x, y, w, top, bottom, a, chine);
        pt.z = z;
        return pt;
      })
    );
    for (const p of rail.getPoints(steps)) {
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let j = 0; j < sides; j++) {
    const next = (j + 1) % count;
    for (let i = 0; i < steps; i++) {
      const a = j * (steps + 1) + i;
      const b = next * (steps + 1) + i;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  if (!canopy) {
    for (const i of [0, steps]) {
      const [z, x, , y] = stations[i === 0 ? 0 : stations.length - 1];
      const center = positions.length / 3;
      positions.push(x, y, z);
      for (let j = 0; j < sides; j++) {
        const a = j * (steps + 1) + i;
        const b = ((j + 1) % sides) * (steps + 1) + i;
        indices.push(center, i === 0 ? b : a, i === 0 ? a : b);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Hard-ridged 4-strip armor strake with rolled-under underside lip.
// rows = [z, ix, iy, cx, cy, ox, oy] ordered by increasing z, with ix <= cx <= ox.
function strake(side, rows) {
  const positions = [];
  const indices = [];
  for (let edge = 0; edge < 4; edge++) {
    const strip = positions.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [z, ix, iy, cx, cy, ox, oy] = rows[i];
      const lipY = Math.min(iy, oy) - Math.min(0.11, Math.max(0.02, (ox - ix) * 0.22));
      const section = [[ix, iy], [cx, cy], [ox, oy], [cx, lipY]];
      const [ax, ay] = section[edge];
      const [bx, by] = section[(edge + 1) % 4];
      positions.push(side * ax, ay, z, side * bx, by, z);
      if (i === 0) continue;
      const a = strip + (i - 1) * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Smooth cambered airfoil wing/stabilizer/fin lofted along span stations.
// stations = [xAbs, zLead, zTrail, yCenter, thickTop, thickBot, camber?]
function airfoilWing(side, stations, chordSteps = 12) {
  const profileCount = chordSteps * 2;
  const positions = [];
  const indices = [];

  for (let i = 0; i < stations.length; i++) {
    const [xAbs, zLead, zTrail, yCenter, thickTop, thickBot, camber = 0.03] = stations[i];
    const x = side * xAbs;
    const chord = zTrail - zLead;
    // Closed loop: leading -> upper surface -> trailing -> lower surface -> back to leading
    for (let j = 0; j < profileCount; j++) {
      const upper = j < chordSteps;
      const u = upper ? j / chordSteps : 1 - (j - chordSteps) / chordSteps;
      // NACA-style smooth thickness distribution: rounded nose, razor-sharp trailing edge
      const halfT = 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1036 * u * u * u * u);
      const tNorm = Math.max(0, halfT);
      const z = zLead + chord * u;
      const arc = camber * Math.sin(Math.PI * u);
      const y = yCenter + arc + (upper ? thickTop * tNorm : -thickBot * tNorm);
      positions.push(x, y, z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < profileCount; j++) {
      const nextJ = (j + 1) % profileCount;
      const a = i * profileCount + j;
      const aNext = i * profileCount + nextJ;
      const b = (i + 1) * profileCount + j;
      const bNext = (i + 1) * profileCount + nextJ;
      if (side > 0) {
        indices.push(a, aNext, b, aNext, bNext, b);
      } else {
        indices.push(a, b, aNext, aNext, b, bNext);
      }
    }
  }

  // Cap root and tip cleanly
  for (const endIdx of [0, stations.length - 1]) {
    const [xAbs, zLead, zTrail, yCenter] = stations[endIdx];
    const center = positions.length / 3;
    positions.push(side * xAbs, yCenter, (zLead + zTrail) * 0.5);
    const isRoot = endIdx === 0;
    for (let j = 0; j < profileCount; j++) {
      const nextJ = (j + 1) % profileCount;
      const a = endIdx * profileCount + j;
      const b = endIdx * profileCount + nextJ;
      const flip = (side > 0) !== isRoot;
      if (flip) indices.push(center, a, b);
      else indices.push(center, b, a);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Smooth cambered vertical/canted V-tail blade lofted from root (t=0) to tip (t=1).
// stations = [y, xAbs, zLead, zTrail, halfThick, leanBias?]
function cantedFin(side, stations, chordSteps = 10) {
  const profileCount = chordSteps * 2;
  const positions = [];
  const indices = [];

  for (let i = 0; i < stations.length; i++) {
    const [y, xAbs, zLead, zTrail, halfThick] = stations[i];
    const chord = zTrail - zLead;
    // Loop around fin cross-section: leading -> outer(+side) -> trailing -> inner(-side)
    for (let j = 0; j < profileCount; j++) {
      const outer = j < chordSteps;
      const u = outer ? j / chordSteps : 1 - (j - chordSteps) / chordSteps;
      const halfT = 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1036 * u * u * u * u);
      const tNorm = Math.max(0, halfT);
      const z = zLead + chord * u;
      const x = side * (xAbs + (outer ? halfThick * tNorm : -halfThick * tNorm));
      positions.push(x, y, z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < profileCount; j++) {
      const nextJ = (j + 1) % profileCount;
      const a = i * profileCount + j;
      const aNext = i * profileCount + nextJ;
      const b = (i + 1) * profileCount + j;
      const bNext = (i + 1) * profileCount + nextJ;
      if (side > 0) {
        indices.push(a, b, aNext, aNext, b, bNext);
      } else {
        indices.push(a, aNext, b, aNext, bNext, b);
      }
    }
  }

  // Cap root and tip
  for (const endIdx of [0, stations.length - 1]) {
    const [y, xAbs, zLead, zTrail] = stations[endIdx];
    const center = positions.length / 3;
    positions.push(side * xAbs, y, (zLead + zTrail) * 0.5);
    const isRoot = endIdx === 0;
    for (let j = 0; j < profileCount; j++) {
      const nextJ = (j + 1) % profileCount;
      const a = endIdx * profileCount + j;
      const b = endIdx * profileCount + nextJ;
      const flip = (side > 0) === isRoot;
      if (flip) indices.push(center, a, b);
      else indices.push(center, b, a);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function ellipsoid(x, y, z, w, h, d, segW = 14, segH = 9) {
  return new THREE.SphereGeometry(1, segW, segH).scale(w, h, d).translate(x, y, z);
}

function piping(points, radius, segments = (points.length - 1) * 4, radial = 6) {
  return new THREE.TubeGeometry(curve(points.map((p) => vec(...p))), segments, radius, radial, false);
}

function tint(geometry, hex) {
  geometry.deleteAttribute('uv');
  const color = new THREE.Color(hex);
  const rgb = new Float32Array(3 * geometry.attributes.position.count);
  for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}

export function buildSovereignMesh() {
  const ship = new THREE.Group();
  ship.name = 'CRIMSON SOVEREIGN';
  ship.scale.setScalar(0.78);

  // Obsidian-titanium clearcoat carapace with synthetic studio reflection bands + crimson edge sheen
  const carapace = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.68,
    roughness: 0.25,
    clearcoat: 0.86,
    clearcoatRoughness: 0.16,
    emissive: 0xff1844,
    emissiveIntensity: 0
  });
  carapace.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float studioBand = 1.0 - smoothstep(0.02, 0.24, abs(reflected.y + 0.30 * reflected.x - 0.44));
      float rimEdge = 1.0 - smoothstep(0.012, 0.09, abs(reflected.y - 0.32 * reflected.x + 0.14));
      float fresnel = pow(1.0 - clamp(dot(normal, eyeDir), 0.0, 1.0), 2.4);
      vec3 sheenTint = mix(vec3(0.32, 0.36, 0.48), diffuseColor.rgb, 0.5);
      outgoingLight += studioBand * sheenTint * vec3(0.85, 0.88, 1.05)
                     + rimEdge * vec3(0.32, 0.08, 0.22)
                     + fresnel * vec3(0.16, 0.04, 0.12);
      #include <opaque_fragment>
      `
    );
  };

  // Brushed dark gunmetal / titanium alloy with crisp metallic rim highlights
  const steel = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.78,
    roughness: 0.27
  });
  steel.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float band = 1.0 - smoothstep(0.03, 0.26, abs(reflected.y + 0.25 * reflected.x - 0.40));
      outgoingLight += band * diffuseColor.rgb * vec3(0.55, 0.60, 0.76);
      #include <opaque_fragment>
      `
    );
  };

  const carbon = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.35,
    roughness: 0.56
  });

  const veins = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false
  });

  const obsidian = 0x141720;
  const gunmetal = 0x465066;
  const titanium = 0x6c7892;
  const brightSteel = 0x8d9bb8;
  const matteDark = 0x090b11;
  const crimson = 0xff1644;
  const crimsonBright = 0xff4d72;
  const crimsonHot = 0xffbfd0;

  const batches = new Map();
  function plate(mat, color, geo) {
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(tint(geo, color));
  }
  function component(name, geo, mat, parent = ship) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  // 1. SLEEK NEEDLE-NOSE PREDATOR FUSELAGE + CHINED UNDERBELLY KEEL
  plate(carapace, obsidian, loft([
    [-4.25, 0, 0.015, -0.09, 0.022, 0.020, 0.90],
    [-3.70, 0, 0.200, -0.05, 0.145, 0.125, 0.88],
    [-2.95, 0, 0.420, 0.00, 0.260, 0.220, 0.84],
    [-2.10, 0, 0.630, 0.05, 0.350, 0.290, 0.82],
    [-1.20, 0, 0.790, 0.09, 0.410, 0.320, 0.82],
    [-0.25, 0, 0.890, 0.10, 0.430, 0.340, 0.84],
    [0.75, 0, 0.900, 0.10, 0.410, 0.350, 0.86],
    [1.65, 0, 0.780, 0.09, 0.360, 0.310, 0.88],
    [2.28, 0, 0.440, 0.08, 0.240, 0.210, 0.92],
    [2.56, 0, 0.090, 0.08, 0.075, 0.070, 1.00]
  ], 26));

  // Sculpted ventral keel & lower spine spine-belly tying jaw, intakes, and rear together
  plate(carbon, matteDark, loft([
    [-3.85, 0, 0.02, -0.14, 0.04, 0.04, 0.85],
    [-2.85, 0, 0.24, -0.21, 0.10, 0.11, 0.82],
    [-1.80, 0, 0.44, -0.25, 0.14, 0.14, 0.84],
    [-0.60, 0, 0.60, -0.27, 0.17, 0.15, 0.86],
    [0.65, 0, 0.62, -0.26, 0.17, 0.15, 0.88],
    [1.70, 0, 0.46, -0.22, 0.14, 0.13, 0.90],
    [2.32, 0, 0.18, -0.14, 0.09, 0.08, 0.95]
  ], 18));

  // Upper armored nose ridge / dorsal carapace hood ahead of canopy (lighter brushed titanium contrast!)
  plate(steel, titanium, loft([
    [-4.16, 0, 0.016, -0.05, 0.032, 0.012, 0.84],
    [-3.35, 0, 0.165, 0.05, 0.130, 0.038, 0.78],
    [-2.45, 0, 0.300, 0.17, 0.185, 0.055, 0.76],
    [-1.72, 0, 0.365, 0.27, 0.180, 0.055, 0.78],
    [-1.38, 0, 0.350, 0.29, 0.120, 0.045, 0.82]
  ], 18));

  // 2. SEGMENTED METALLIC DORSAL VERTEBRAE SPINE + TOWERING REAR SPIKE
  plate(steel, gunmetal, loft([
    [-0.18, 0, 0.31, 0.36, 0.14, 0.08, 0.82],
    [0.45, 0, 0.29, 0.42, 0.17, 0.08, 0.80],
    [1.15, 0, 0.25, 0.41, 0.17, 0.08, 0.80],
    [1.82, 0, 0.19, 0.36, 0.14, 0.07, 0.82],
    [2.28, 0, 0.06, 0.28, 0.06, 0.04, 0.90]
  ], 16));

  // 7 interlocking biomechanical vertebrae ribs + glowing crimson spine core beneath them
  plate(veins, crimson, piping([[0, 0.44, -0.10], [0, 0.50, 0.55], [0, 0.48, 1.25], [0, 0.40, 1.92]], 0.048, 18));
  for (let r = 0; r < 7; r++) {
    const z = -0.06 + r * 0.285;
    const t = r / 6;
    const w = 0.27 - t * 0.10;
    const yBase = 0.45 + Math.sin(t * Math.PI) * 0.07;
    plate(steel, r % 2 === 0 ? brightSteel : titanium, loft([
      [z - 0.10, 0, w * 0.75, yBase, 0.065, 0.03, 0.78],
      [z + 0.01, 0, w, yBase + 0.038, 0.098, 0.03, 0.76],
      [z + 0.11, 0, w * 0.68, yBase - 0.01, 0.045, 0.025, 0.80]
    ], 12));
  }

  // Sleek central dorsal spine spike rising behind the engines
  for (const s of [-1, 1]) {
    plate(carapace, obsidian, cantedFin(s, [
      [0.36, 0.00, 1.05, 2.02, 0.038],
      [0.72, 0.00, 1.48, 2.10, 0.026],
      [1.12, 0.00, 1.88, 2.22, 0.014],
      [1.38, 0.00, 2.20, 2.28, 0.004]
    ], 8));
  }
  plate(veins, crimson, piping([[0, 0.45, 1.12], [0, 0.78, 1.56], [0, 1.16, 2.02]], 0.016, 10));

  // 3. DOMED GLOSSY CANOPY + COCKPIT INTERIOR + BLAZING CRIMSON CYCLOPS EYE
  const canopyProfile = [
    [-1.68, 0, 0.04, 0.30, 0.04, 0.03],
    [-1.40, 0, 0.24, 0.35, 0.24, 0.05],
    [-1.02, 0, 0.36, 0.37, 0.38, 0.07],
    [-0.60, 0, 0.37, 0.38, 0.39, 0.07],
    [-0.22, 0, 0.28, 0.38, 0.26, 0.06],
    [0.06, 0, 0.06, 0.37, 0.05, 0.04]
  ];
  // Dark cockpit tub & pilot seat silhouette inside the glass
  plate(carbon, matteDark, loft(canopyProfile.map(([z, x, w, y, , b]) => [z, x, w * 0.92, y, 0.02, b]), 14));
  plate(steel, gunmetal, ellipsoid(0, 0.47, -0.58, 0.19, 0.20, 0.26, 12, 8));
  plate(steel, titanium, ellipsoid(0, 0.56, -0.78, 0.11, 0.13, 0.12, 10, 8));

  // Smoked obsidian-violet glossy canopy glass with Fresnel reflection & studio sheen
  const glass = component('Predator canopy', loft(canopyProfile, 22, true), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vEye, vSurf;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vEye = -mv.xyz;
        vSurf = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vEye, vSurf;
      void main() {
        vec3 n = normalize(vSurf);
        vec3 eye = normalize(vEye);
        float rim = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 2.1);
        vec3 r = reflect(-eye, n);
        float band = 1.0 - smoothstep(0.015, 0.11, abs(r.y - 0.42 + 0.28 * r.x));
        float glint = 1.0 - smoothstep(0.008, 0.045, abs(r.y - 0.62 + 0.24 * r.x));
        vec3 base = mix(vec3(0.05, 0.04, 0.10), vec3(0.32, 0.18, 0.44), rim);
        base = mix(base, vec3(0.65, 0.72, 0.96), band * 0.65);
        base = mix(base, vec3(1.0, 0.55, 0.68), glint * 0.85);
        gl_FragColor = vec4(base, min(0.84, 0.22 + 0.44 * rim + 0.28 * band + 0.34 * glint));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  glass.renderOrder = 2;

  // Armored canopy gasket frame & glowing crimson Cyclops Eye
  const canopyGasket = canopyProfile.map(([z, , w, y]) => [w, y, z]);
  for (const s of [-1, 1]) {
    plate(steel, gunmetal, piping(canopyGasket.map(([x, y, z]) => [s * x, y, z]), 0.036));
    plate(veins, crimson, piping([
      [s * 0.20, 0.38, -1.42],
      [s * 0.34, 0.41, -1.06],
      [s * 0.35, 0.41, -0.60],
      [s * 0.25, 0.40, -0.22]
    ], 0.012));
  }

  // Blazing Crimson Cyclops Eye orb at the canopy brow + anamorphic horizontal lens-flare
  plate(steel, titanium, ellipsoid(0, 0.49, -1.27, 0.155, 0.13, 0.19, 14, 10));
  plate(veins, crimson, ellipsoid(0, 0.50, -1.36, 0.12, 0.105, 0.13, 12, 8));
  plate(veins, crimsonHot, ellipsoid(0, 0.505, -1.41, 0.065, 0.06, 0.08, 10, 8));

  const flareMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: 1 } },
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
      uniform float time, power;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float horiz = exp(-abs(p.y) * 9.5) * exp(-abs(p.x) * 1.9);
        float core = exp(-dot(p * vec2(1.4, 2.4), p * vec2(1.4, 2.4)) * 6.5);
        float pulse = 0.88 + 0.12 * sin(time * 7.5);
        vec3 col = mix(vec3(1.0, 0.08, 0.26), vec3(1.0, 0.76, 0.86), core);
        float alpha = (horiz * 0.90 + core * 0.98) * pulse * power;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });
  const flareGeo = mergeGeometries([
    new THREE.PlaneGeometry(2.35, 0.40),
    new THREE.PlaneGeometry(2.35, 0.40).rotateX(Math.PI / 2)
  ]);
  const cyclopsFlare = component('Cyclops anamorphic flare', flareGeo, flareMat);
  cyclopsFlare.position.set(0, 0.51, -1.44);
  cyclopsFlare.renderOrder = 3;

  const tipFlares = [];
  const wingTipBurstGeo = mergeGeometries([
    new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2),
    new THREE.PlaneGeometry(1.05, 1.05).rotateY(Math.PI / 4)
  ]);
  const wingTipBurstMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: 1 } },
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
      uniform float time, power;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float d = length(p);
        float star = exp(-abs(p.x) * 10.0) * exp(-abs(p.y) * 2.2) + exp(-abs(p.y) * 10.0) * exp(-abs(p.x) * 2.2);
        float orb = exp(-d * d * 9.5);
        float flicker = 0.85 + 0.15 * sin(time * 13.0);
        vec3 col = mix(vec3(1.0, 0.08, 0.30), vec3(1.0, 0.85, 0.92), orb);
        float a = (orb * 0.9 + star * 0.55) * (1.0 - smoothstep(0.65, 1.0, d)) * flicker * power;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }
    `
  });

  // 4. SYMMETRICAL PREDATOR ANATOMY (JAW VENTS, CHEEK BLADES, INTAKES, WINGS, MISSILES, NACELLES, V-TAILS)
  const rotorParts = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      0.06, -0.02, -0.04, 0.24, 0.04, -0.03, 0.28, 0.11, 0.0, 0.22, 0.11, -0.02, 0.09, 0.03, -0.05
    ], 3));
    g.setIndex([0, 1, 4, 1, 2, 3, 1, 3, 4]);
    g.computeVertexNormals();
    rotorParts.push(tint(g.rotateZ((i * TAU) / 12), i % 3 === 0 ? 0x6b283f : 0x282d3b));
  }
  const rotorGeometry = mergeGeometries(rotorParts);
  const intakeRotors = [];

  for (const s of [-1, 1]) {
    // 4A. GLOWING CRIMSON "DEMON JAW / SHARK TEETH" CAVITY ALONG LOWER NOSE CHEEKS
    // Vivid recessed glowing crimson plasma jaw strip visible from front 3/4 and flank
    plate(veins, crimson, piping([
      [s * 0.16, -0.13, -3.56],
      [s * 0.30, -0.14, -2.98],
      [s * 0.43, -0.13, -2.36],
      [s * 0.52, -0.10, -1.74]
    ], 0.086, 14));
    plate(veins, crimsonHot, piping([
      [s * 0.17, -0.13, -3.48],
      [s * 0.31, -0.14, -2.96],
      [s * 0.44, -0.13, -2.36],
      [s * 0.53, -0.10, -1.80]
    ], 0.042, 14));

    // Upper & lower interlocking jagged fangs biting across the outer jaw rim (high-contrast silhouette!)
    for (let t = 0; t < 7; t++) {
      const u = t / 6;
      const z = -3.48 + u * 1.62;
      const x = 0.19 + u * 0.37;
      // Upper sharp fang jutting down-back across the crimson glow
      plate(steel, titanium, strake(s, [
        [z - 0.06, x - 0.02, -0.01, x + 0.04, 0.02, x + 0.09, -0.04],
        [z + 0.03, x - 0.01, -0.16, x + 0.05, -0.14, x + 0.11, -0.18],
        [z + 0.09, x, -0.05, x + 0.04, -0.03, x + 0.08, -0.07]
      ]));
      // Lower sharp fang jutting up-back between upper fangs
      if (t < 6) {
        const zl = z + 0.13;
        const xl = x + 0.03;
        plate(carapace, obsidian, strake(s, [
          [zl - 0.06, xl - 0.02, -0.24, xl + 0.04, -0.22, xl + 0.09, -0.26],
          [zl + 0.02, xl - 0.01, -0.11, xl + 0.05, -0.09, xl + 0.11, -0.14],
          [zl + 0.08, xl, -0.21, xl + 0.04, -0.19, xl + 0.08, -0.23]
        ]));
      }
    }

    // Forward lower chin tusk/fang & curved armored biomechanical throat conduit
    plate(steel, gunmetal, strake(s, [
      [-2.82, 0.20, -0.23, 0.25, -0.19, 0.30, -0.24],
      [-2.52, 0.22, -0.34, 0.27, -0.30, 0.32, -0.36],
      [-2.32, 0.24, -0.25, 0.28, -0.21, 0.33, -0.26]
    ]));
    plate(steel, titanium, piping([
      [s * 0.32, -0.24, -2.55],
      [s * 0.48, -0.29, -2.05],
      [s * 0.68, -0.26, -1.45],
      [s * 0.86, -0.21, -0.85]
    ], 0.046, 16));
    // Ribbed rings along the chin conduit
    for (let k = 0; k < 5; k++) {
      const kt = k / 4;
      plate(carbon, matteDark, ellipsoid(
        s * (0.36 + kt * 0.44),
        -0.25 - Math.sin(kt * Math.PI) * 0.04,
        -2.38 + kt * 1.35,
        0.065, 0.065, 0.045, 8, 6
      ));
    }

    // 4B. SWEPT PREDATORY CHEEK ARMOR BLADES FLANKING THE COCKPIT
    plate(carapace, obsidian, strake(s, [
      [-1.92, 0.36, 0.06, 0.46, 0.15, 0.56, 0.02],
      [-1.36, 0.44, 0.12, 0.72, 0.27, 0.94, 0.06],
      [-0.78, 0.46, 0.16, 0.96, 0.35, 1.34, 0.12],
      [-0.18, 0.48, 0.18, 1.02, 0.34, 1.44, 0.10],
      [0.42, 0.52, 0.16, 0.88, 0.28, 1.18, 0.08]
    ]));
    // Forward swept cheek blade horn tip + glowing crimson side slit
    plate(steel, titanium, strake(s, [
      [-1.25, 0.86, 0.08, 0.94, 0.18, 1.02, 0.08],
      [-0.86, 0.94, 0.14, 1.16, 0.26, 1.32, 0.12],
      [-0.45, 0.98, 0.16, 1.24, 0.26, 1.42, 0.14]
    ]));
    plate(veins, crimson, piping([[s * 0.62, 0.24, -1.32], [s * 0.92, 0.31, -0.78], [s * 1.16, 0.28, -0.20]], 0.016, 10));

    // Braided bio-pipe tucking into the cockpit shoulder recess (matches artwork beside canopy)
    plate(steel, titanium, piping([
      [s * 0.34, 0.32, -1.25],
      [s * 0.46, 0.37, -1.00],
      [s * 0.48, 0.33, -0.72],
      [s * 0.42, 0.28, -0.46]
    ], 0.032, 12));

    // 4C. UNDERSLUNG GLOWING BLOOD-RED AIR-INTAKE PODS WITH SHARK-GILL FLANKS
    plate(carapace, obsidian, loft([
      [-0.76, s * 1.02, 0.28, -0.18, 0.22, 0.21, 0.72],
      [-0.36, s * 1.05, 0.38, -0.20, 0.26, 0.26, 0.74],
      [0.24, s * 1.06, 0.39, -0.20, 0.26, 0.25, 0.78],
      [0.86, s * 1.02, 0.31, -0.17, 0.22, 0.20, 0.82],
      [1.28, s * 0.96, 0.16, -0.12, 0.13, 0.12, 0.88]
    ], 20));
    // Dark recessed intake mouth + glowing crimson-hot core + spinning rotor blades inside
    plate(carbon, matteDark, ellipsoid(s * 1.02, -0.19, -0.58, 0.27, 0.19, 0.18, 14, 10));
    plate(veins, crimson, ellipsoid(s * 1.02, -0.19, -0.60, 0.18, 0.13, 0.10, 12, 8));
    plate(veins, crimsonHot, ellipsoid(s * 1.02, -0.19, -0.64, 0.08, 0.06, 0.06, 10, 8));
    plate(veins, crimson, new THREE.TorusGeometry(0.24, 0.022, 7, 22).scale(1.12, 0.78, 1).translate(s * 1.02, -0.19, -0.73));

    const rotor = new THREE.Mesh(rotorGeometry, steel);
    rotor.position.set(s * 1.02, -0.19, -0.66);
    rotor.scale.set(0.85, 0.65, 0.8);
    ship.add(rotor);
    intakeRotors.push(rotor);

    // 3 swept-back shark-gill serrations on the outer flank of each intake pod (signature artwork detail!)
    for (let gIdx = 0; gIdx < 3; gIdx++) {
      const gz = -0.35 + gIdx * 0.34;
      plate(steel, gunmetal, strake(s, [
        [gz - 0.12, 1.24, -0.26, 1.32, -0.21, 1.40, -0.26],
        [gz + 0.06, 1.28, -0.25, 1.42, -0.19, 1.58, -0.25],
        [gz + 0.16, 1.24, -0.24, 1.31, -0.20, 1.38, -0.24]
      ]));
    }

    // 4D. WIDE PREDATORY SWEPT AIRFOIL WINGS + LAYERED CUFFS + CRIMSON VEIN NETWORK
    plate(carapace, obsidian, airfoilWing(s, [
      [0.72, -0.72, 1.88, 0.04, 0.18, 0.14, 0.035],
      [1.45, -0.38, 1.78, 0.04, 0.15, 0.11, 0.030],
      [2.55, 0.08, 1.62, 0.03, 0.12, 0.09, 0.024],
      [3.65, 0.54, 1.44, 0.02, 0.085, 0.065, 0.018],
      [4.32, 0.84, 1.28, 0.015, 0.042, 0.032, 0.010]
    ], 12));

    // Raised sculpted titanium leading-edge cuff & inner wing armor plate
    plate(steel, gunmetal, strake(s, [
      [-0.64, 0.78, 0.06, 0.98, 0.22, 1.18, 0.10],
      [-0.12, 0.82, 0.08, 1.32, 0.20, 1.92, 0.08],
      [0.44, 1.25, 0.07, 2.25, 0.16, 3.25, 0.06],
      [0.86, 2.65, 0.05, 3.55, 0.11, 4.18, 0.03]
    ]));

    // Swept razor wingtip winglet fin
    plate(steel, obsidian, cantedFin(s, [
      [0.01, 4.26, 0.84, 1.28, 0.022],
      [0.18, 4.38, 1.00, 1.36, 0.014],
      [0.34, 4.46, 1.18, 1.40, 0.005]
    ], 6));

    // Surface-hugging 3D branching crimson bio-vein network across the wings & nose!
    // Main wing trunk vein + 3 sharp forked branches
    plate(veins, crimson, piping([
      [s * 0.92, 0.16, 0.22],
      [s * 1.75, 0.14, 0.45],
      [s * 2.72, 0.11, 0.68],
      [s * 3.65, 0.08, 0.88],
      [s * 4.26, 0.045, 1.04]
    ], 0.019, 14));
    plate(veins, crimsonBright, piping([
      [s * 1.75, 0.14, 0.45],
      [s * 2.22, 0.125, 0.88],
      [s * 2.85, 0.105, 1.26]
    ], 0.014, 8));
    plate(veins, crimsonBright, piping([
      [s * 2.72, 0.11, 0.68],
      [s * 3.12, 0.095, 1.08],
      [s * 3.45, 0.078, 1.34]
    ], 0.013, 8));
    plate(veins, crimson, piping([
      [s * 2.10, 0.13, 0.52],
      [s * 2.58, 0.12, 0.28],
      [s * 3.15, 0.095, 0.46]
    ], 0.012, 8));
    // Leading-edge crimson glow hairline
    plate(veins, crimson, piping([
      [s * 0.86, 0.11, -0.62],
      [s * 2.25, 0.09, -0.02],
      [s * 3.55, 0.06, 0.56],
      [s * 4.28, 0.03, 0.92]
    ], 0.012, 12));

    // Nose & cheek surface-hugging crimson vein cracks
    plate(veins, crimson, piping([
      [s * 0.03, -0.02, -4.08],
      [s * 0.15, 0.05, -3.46],
      [s * 0.28, 0.15, -2.74],
      [s * 0.35, 0.23, -2.02]
    ], 0.014, 12));
    plate(veins, crimsonBright, piping([
      [s * 0.15, 0.05, -3.46],
      [s * 0.22, 0.13, -3.02],
      [s * 0.20, 0.20, -2.48]
    ], 0.011, 8));
    plate(veins, crimsonBright, piping([
      [s * 0.18, 0.02, -3.28],
      [s * 0.34, -0.01, -2.78],
      [s * 0.46, 0.04, -2.22]
    ], 0.011, 8));
    // Intake pod glowing crimson vein cracks
    plate(veins, crimson, piping([
      [s * 0.92, -0.04, -0.45],
      [s * 1.18, -0.10, -0.15],
      [s * 1.32, -0.18, 0.22]
    ], 0.015, 8));

    // Blazing crimson wingtip flare orb + crisp star-flare plane
    plate(veins, crimsonHot, ellipsoid(s * 4.30, 0.04, 1.04, 0.09, 0.09, 0.14, 10, 8));
    const tipFlare = component(`${s < 0 ? 'Port' : 'Starboard'} wingtip flare`, wingTipBurstGeo, wingTipBurstMat);
    tipFlare.position.set(s * 4.32, 0.05, 1.04);
    tipFlare.renderOrder = 3;
    tipFlares.push(tipFlare);

    // 4E. 4 SERRATED UNDERWING HEAVY MISSILES (2 per wing, faithfully slung beneath wings)
    [2.05, 2.96].forEach((mx, idx) => {
      const mz = 0.52 + idx * 0.34;
      // Aerodynamic pylon
      plate(carbon, matteDark, loft([
        [mz - 0.34, s * mx, 0.04, -0.10, 0.10, 0.10, 0.75],
        [mz + 0.32, s * mx, 0.04, -0.10, 0.10, 0.10, 0.75]
      ], 10));
      // Missile body + seeker cone
      plate(steel, gunmetal, loft([
        [mz - 0.88, s * mx, 0.012, -0.26, 0.012, 0.012],
        [mz - 0.62, s * mx, 0.088, -0.26, 0.088, 0.088],
        [mz + 0.45, s * mx, 0.092, -0.26, 0.092, 0.092],
        [mz + 0.54, s * mx, 0.068, -0.26, 0.068, 0.068]
      ], 12));
      plate(veins, crimson, loft([
        [mz - 0.94, s * mx, 0.008, -0.26, 0.008, 0.008],
        [mz - 0.68, s * mx, 0.072, -0.26, 0.072, 0.072]
      ], 10));
      plate(veins, crimson, ellipsoid(s * mx, -0.26, mz + 0.54, 0.055, 0.055, 0.04, 8, 6));
      // Cruciform serrated missile fins (front + rear)
      for (const fz of [mz - 0.28, mz + 0.34]) {
        plate(steel, obsidian, new THREE.BoxGeometry(0.30, 0.022, 0.16).translate(s * mx, -0.26, fz));
        plate(steel, obsidian, new THREE.BoxGeometry(0.022, 0.30, 0.16).translate(s * mx, -0.26, fz));
      }
    });

    // 4F. TWIN MUSCULAR CYLINDRICAL DORSAL ENGINE NACELLES + AFTERBURNER NOZZLES
    plate(steel, titanium, loft([
      [-0.28, s * 0.58, 0.08, 0.32, 0.08, 0.06, 0.92],
      [-0.08, s * 0.58, 0.33, 0.34, 0.31, 0.24, 0.92],
      [0.38, s * 0.59, 0.41, 0.36, 0.38, 0.28, 0.94],
      [1.15, s * 0.59, 0.41, 0.36, 0.38, 0.28, 0.94],
      [1.88, s * 0.58, 0.36, 0.34, 0.34, 0.26, 0.95],
      [2.16, s * 0.58, 0.31, 0.33, 0.30, 0.24, 0.96]
    ], 24));

    // Sculpted armored front cowl cap + glowing crimson crescent cowl slit (visible on engine shoulders in artwork!)
    plate(carapace, obsidian, loft([
      [-0.30, s * 0.58, 0.06, 0.32, 0.07, 0.05, 0.85],
      [-0.06, s * 0.58, 0.34, 0.35, 0.33, 0.22, 0.86],
      [0.24, s * 0.59, 0.39, 0.37, 0.36, 0.24, 0.88]
    ], 20));
    plate(veins, crimson, piping([
      [s * 0.36, 0.46, 0.18],
      [s * 0.54, 0.58, 0.06],
      [s * 0.74, 0.52, 0.14],
      [s * 0.84, 0.36, 0.26]
    ], 0.022, 10));
    // Dorsal nacelle armor ridge rib
    plate(steel, titanium, loft([
      [0.25, s * 0.59, 0.12, 0.70, 0.06, 0.03, 0.80],
      [1.05, s * 0.59, 0.14, 0.72, 0.07, 0.03, 0.80],
      [1.90, s * 0.58, 0.10, 0.67, 0.05, 0.03, 0.82]
    ], 12));

    // Noctis-style machined NOS nozzle + glowing crimson-violet plasma throat
    plate(carbon, matteDark, loft([
      [2.12, s * 0.58, 0.33, 0.33, 0.31, 0.26],
      [2.38, s * 0.58, 0.29, 0.33, 0.28, 0.24]
    ], 20));
    addNosNozzleParts(
      plate,
      { alloy: steel, lamps: veins },
      [s * 0.58, 0.33, 2.48],
      0.235,
      { gunmetal: matteDark, titanium: brightSteel, ring: crimson, core: 0xffeef4 }
    );

    // 4G. TOWERING OUTWARD-CANTED V-TAIL FINS + BRANCHING CRIMSON VEINS
    // Cant outward smoothly from nacelle shoulder (x=0.84, y=0.38) up to razor tip (x=1.78, y=2.22)
    plate(carapace, obsidian, cantedFin(s, [
      [0.34, 0.84, 0.42, 1.98, 0.068],
      [0.85, 1.09, 0.92, 2.15, 0.050],
      [1.45, 1.40, 1.48, 2.38, 0.032],
      [1.96, 1.66, 2.02, 2.58, 0.016],
      [2.24, 1.80, 2.42, 2.66, 0.005]
    ], 10));
    // Glowing crimson leading-edge + branching lightning veins climbing both faces of V-tail
    plate(veins, crimson, piping([
      [s * 0.86, 0.42, 0.58],
      [s * 1.15, 0.95, 1.12],
      [s * 1.46, 1.54, 1.72],
      [s * 1.74, 2.12, 2.38]
    ], 0.016, 12));
    plate(veins, crimsonBright, piping([
      [s * 1.18, 0.96, 1.38],
      [s * 1.34, 1.28, 1.78],
      [s * 1.48, 1.62, 2.18]
    ], 0.013, 8));
    plate(veins, crimson, piping([
      [s * 1.28, 1.15, 1.55],
      [s * 1.12, 0.85, 1.82],
      [s * 0.98, 0.54, 1.88]
    ], 0.011, 8));

    // 4H. SECONDARY LOWER REAR HORIZONTAL STABILIZER BLADE
    plate(carapace, obsidian, airfoilWing(s, [
      [0.74, 1.38, 2.16, 0.02, 0.08, 0.06, 0.015],
      [1.52, 1.64, 2.24, -0.04, 0.055, 0.045, 0.010],
      [2.28, 1.88, 2.32, -0.10, 0.025, 0.020, 0.004]
    ], 8));
    plate(veins, crimson, piping([[s * 0.88, 0.06, 1.68], [s * 1.56, 0.01, 1.88], [s * 2.12, -0.06, 2.08]], 0.011, 8));
  }

  // Merge all static hull plates per material (ultra-low draw call count!)
  for (const [mat, pieces] of batches) {
    const label =
      mat === carapace ? 'Obsidian carapace'
      : mat === steel ? 'Titanium armor & conduits'
      : mat === carbon ? 'Carbon intakes & keel'
      : 'Crimson bio-veins';
    component(label, mergeGeometries(pieces), mat);
  }

  // 5. NOCTIS-STYLE 4-FIN VOLUMETRIC CRIMSON-VIOLET NOS PLUMES + EMBER WAKE
  const afterburnerMat = createVolumetricNosPlumeMaterial({
    outer: [0.54, 0.04, 0.94],
    mid: [1.0, 0.10, 0.34],
    core: [1.0, 0.90, 0.95],
    vapor: [0.64, 0.18, 0.74]
  });
  const jets = [];
  for (const s of [-1, 1]) {
    const jet = createRadialPlumeMesh(0.24, 3.6, afterburnerMat, `${s < 0 ? 'Port' : 'Starboard'} afterburner plume`);
    jet.position.set(s * 0.58, 0.33, 2.53);
    ship.add(jet);
    jets.push(jet);
  }
  const nosWake = createNosParticleWake(
    [
      { x: -0.58, y: 0.33, z: 2.65, travel: 3.2 },
      { x: 0.58, y: 0.33, z: 2.65, travel: 3.2 }
    ],
    0xff6894,
    20,
    0.15
  );
  ship.add(nosWake.points);

  // 6. COILING VIOLET-WHITE BIO-LIGHTNING PLASMA TENDRILS (Matches artwork's sinuous energy arcs!)
  const tendrilMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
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
      uniform float time, power;
      void main() {
        float core = pow(abs(dot(vNormal, vEye)), 1.5);
        float endFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
        float wave1 = 0.5 + 0.5 * sin(vUv.x * 26.0 - time * 14.0);
        float wave2 = 0.5 + 0.5 * sin(vUv.x * 47.0 + time * 19.0);
        float surge = smoothstep(0.25, 0.95, wave1 * 0.65 + wave2 * 0.35);
        vec3 aura = mix(vec3(0.45, 0.16, 1.0), vec3(0.82, 0.58, 1.0), core);
        vec3 col = mix(aura, vec3(1.0, 0.94, 1.0), pow(core, 2.4) * (0.55 + 0.45 * surge));
        float alpha = endFade * (0.28 + 0.58 * core) * (0.52 + 0.48 * surge) * power;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });

  const tendrilCurves = [];
  for (const s of [-1, 1]) {
    // Upper sweeping bio-lightning arc coiling from wing root over engine shoulder to V-tail tip
    tendrilCurves.push(
      new THREE.TubeGeometry(curve([
        vec(s * 0.88, 0.36, 0.05),
        vec(s * 1.42, 0.72, 0.58),
        vec(s * 1.72, 1.06, 1.18),
        vec(s * 1.48, 1.56, 1.82),
        vec(s * 1.78, 2.18, 2.52)
      ]), 28, 0.068, 8, false),
      // Wide dramatic plasma loop whipping from outer wing around rear stabilizer & behind V-tail
      new THREE.TubeGeometry(curve([
        vec(s * 1.85, 0.20, 0.45),
        vec(s * 2.85, 0.38, 0.95),
        vec(s * 3.12, 0.62, 1.78),
        vec(s * 2.45, 1.12, 2.38),
        vec(s * 1.76, 1.85, 2.45)
      ]), 28, 0.055, 8, false)
    );
  }
  const tendrils = component('Bio-lightning plasma tendrils', mergeGeometries(tendrilCurves), tendrilMat);
  tendrils.renderOrder = 2;

  // 7. CRACKLING HIGH-VOLTAGE 3D LIGHTNING BOLTS (Animated by GameEngine's lightningRig)
  const lightningAnchorPairs = [
    { a: vec(-0.98, 0.28, 0.06), b: vec(-4.26, 0.08, 1.04), jag: 0.34, color: 0xc98eff },
    { a: vec(0.98, 0.28, 0.06), b: vec(4.26, 0.08, 1.04), jag: 0.34, color: 0xc98eff },
    { a: vec(-1.74, 2.08, 2.42), b: vec(-2.72, 0.18, 0.80), jag: 0.40, color: 0xdcb4ff },
    { a: vec(1.74, 2.08, 2.42), b: vec(2.72, 0.18, 0.80), jag: 0.40, color: 0xdcb4ff },
    { a: vec(-1.68, 1.98, 2.36), b: vec(1.68, 1.98, 2.36), jag: 0.48, color: 0xecd6ff },
    { a: vec(0.0, 1.32, 2.20), b: vec(-1.65, 1.88, 2.32), jag: 0.30, color: 0xff5a8a },
    { a: vec(0.0, 1.32, 2.20), b: vec(1.65, 1.88, 2.32), jag: 0.30, color: 0xff5a8a }
  ];

  const segments = 10;
  const lightningBolts = lightningAnchorPairs.map((pair) => {
    const positions = new Float32Array((segments + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const outerMat = new THREE.LineBasicMaterial({
      color: pair.color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const coreMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const outerLine = new THREE.Line(geo, outerMat);
    const coreLine = new THREE.Line(geo, coreMat);
    coreLine.position.y += 0.025;
    ship.add(outerLine);
    ship.add(coreLine);
    return {
      a: pair.a,
      b: pair.b,
      jag: pair.jag,
      segments,
      geo,
      outerLine,
      coreLine,
      outerMat,
      coreMat,
      active: true
    };
  });

  const engineLight = new THREE.PointLight(0xff1e56, 3.2, 13);
  engineLight.position.set(0, 0.65, 2.55);
  ship.add(engineLight);

  const stormLight = new THREE.PointLight(0xb86bff, 2.2, 10);
  stormLight.position.set(0, 1.45, 1.25);
  ship.add(stormLight);

  ship.userData.tipFlares = tipFlares;
  ship.userData.lightningRig = {
    bolts: lightningBolts,
    stormLight,
    timer: 0
  };

  // Smooth frame-coherent system updates (same architectural pattern as LuminaMesh)
  let lastElapsed = 0;
  let rotorPhase = 0;
  let throttle = 0.35;
  ship.userData.updateSystems = (elapsed, ultActive = false, boost = 1.05) => {
    const dt = Math.max(0, elapsed - lastElapsed);
    lastElapsed = elapsed;
    const target = ultActive ? 1.0 : THREE.MathUtils.clamp((boost - 0.65) / 1.25, 0, 1);
    throttle = THREE.MathUtils.damp(throttle, target, 10, dt);

    const charge = ultActive ? 1.0 : 0.0;
    afterburnerMat.uniforms.time.value = elapsed;
    afterburnerMat.uniforms.throttle.value = throttle;
    afterburnerMat.uniforms.ult.value = charge;
    flareMat.uniforms.time.value = elapsed;
    flareMat.uniforms.power.value = ultActive ? 1.35 : 1.0;
    wingTipBurstMat.uniforms.time.value = elapsed;
    wingTipBurstMat.uniforms.power.value = ultActive ? 1.4 : 1.0;
    tendrilMat.uniforms.time.value = elapsed;
    tendrilMat.uniforms.power.value = ultActive ? 1.35 : 0.92;

    for (let i = 0; i < jets.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 31 + i * 2.1);
      const width = 0.88 + 0.28 * throttle + 0.14 * charge;
      jets[i].scale.set(width, width, (0.78 + 0.68 * throttle + 0.38 * charge) * flicker);
    }
    nosWake.update(elapsed, throttle, charge);

    rotorPhase += dt * (2.5 + 8.5 * throttle);
    for (let i = 0; i < intakeRotors.length; i++) {
      intakeRotors[i].rotation.z = (i === 0 ? -1 : 1) * rotorPhase;
    }

    const veinPulse = 0.5 + 0.5 * Math.sin(elapsed * 4.4);
    veins.color.setScalar(1.0 + 0.08 * veinPulse + charge * (0.24 + 0.14 * Math.sin(elapsed * 12)));
    carapace.emissiveIntensity = charge * (0.08 + 0.05 * veinPulse);
    engineLight.intensity = 2.6 + throttle * 1.8 + charge * 1.2;
  };
  ship.userData.updateSystems(0);

  return ship;
}

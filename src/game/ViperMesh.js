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

// Evaluate a superellipse-like cross-section so chined stealth hulls stay razor-sleek without boxy corners.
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

// Smooth cambered airfoil wing lofted along span stations.
// stations = [xAbs, zLead, zTrail, yCenter, thickTop, thickBot, camber?]
function airfoilWing(side, stations, chordSteps = 12) {
  const profileCount = chordSteps * 2;
  const positions = [];
  const indices = [];

  for (let i = 0; i < stations.length; i++) {
    const [xAbs, zLead, zTrail, yCenter, thickTop, thickBot, camber = 0.028] = stations[i];
    const x = side * xAbs;
    const chord = zTrail - zLead;
    for (let j = 0; j < profileCount; j++) {
      const upper = j < chordSteps;
      const u = upper ? j / chordSteps : 1 - (j - chordSteps) / chordSteps;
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
      if (side > 0) indices.push(a, aNext, b, aNext, bNext, b);
      else indices.push(a, b, aNext, aNext, b, bNext);
    }
  }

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

// Smooth cambered vertical/canted stabilizer fin lofted from root (t=0) to tip (t=1).
// stations = [y, xAbs, zLead, zTrail, halfThick]
function cantedFin(side, stations, chordSteps = 10) {
  const profileCount = chordSteps * 2;
  const positions = [];
  const indices = [];

  for (let i = 0; i < stations.length; i++) {
    const [y, xAbs, zLead, zTrail, halfThick] = stations[i];
    const chord = zTrail - zLead;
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
      if (side > 0) indices.push(a, b, aNext, aNext, b, bNext);
      else indices.push(a, aNext, b, aNext, bNext, b);
    }
  }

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

/**
 * Ship 2: PHANTOM VIPER-X
 * Ultra-agile stealth ion interceptor faithfully matching public/assets/ship_viper.jpg:
 * - Brushed steel-blue & obsidian-carbon chined stealth hull with razor-sharp needle nose
 * - Smooth elongated smoked teardrop canopy with interior cockpit & illuminated HUD
 * - Signature boomerang white-cyan flank intake pockets + swept cambered stealth wings with micro-HUD grid
 * - Raised contoured aerodynamic outboard engine nacelles with spinning intake rotors
 * - Hero feature: Twin protruding wing-mounted glowing electric-cyan Plasma Lance Cannons with animated GLSL energy sheaths & starburst root flares
 */
export function buildViperMesh() {
  const ship = new THREE.Group();
  ship.name = 'PHANTOM VIPER-X';
  ship.scale.setScalar(0.80);

  // Dark stealth steel-blue clearcoat carapace with synthetic studio reflection bands + electric-cyan rim sheen
  const carapace = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.72,
    roughness: 0.23,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    emissive: 0x00d8ff,
    emissiveIntensity: 0
  });
  carapace.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float studioBand = 1.0 - smoothstep(0.02, 0.22, abs(reflected.y + 0.30 * reflected.x - 0.44));
      float rimBand = 1.0 - smoothstep(0.012, 0.085, abs(reflected.y - 0.32 * reflected.x + 0.14));
      float fresnel = pow(1.0 - clamp(dot(normal, eyeDir), 0.0, 1.0), 2.3);
      vec3 sheenTint = mix(vec3(0.28, 0.44, 0.68), diffuseColor.rgb, 0.5);
      outgoingLight += studioBand * sheenTint * vec3(0.86, 0.94, 1.16)
                     + rimBand * vec3(0.08, 0.42, 0.74)
                     + fresnel * vec3(0.05, 0.24, 0.48);
      #include <opaque_fragment>
      `
    );
  };

  // Brushed dark gunmetal / alloy mechanical cowlings, louvers, and cannon collars
  const steel = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.82,
    roughness: 0.25
  });
  steel.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float band = 1.0 - smoothstep(0.028, 0.24, abs(reflected.y + 0.25 * reflected.x - 0.40));
      outgoingLight += band * diffuseColor.rgb * vec3(0.58, 0.72, 0.94);
      #include <opaque_fragment>
      `
    );
  };

  const carbon = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.30,
    roughness: 0.56
  });

  const lamps = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false
  });

  // Concept-art palette: brushed blue-steel, deep slate, obsidian-carbon, and crisp electric cyan/ice accents
  const brightSteel = 0x6f87a6;
  const midSteel = 0x455873;
  const darkSlate = 0x263245;
  const obsidian = 0x131924;
  const matteDark = 0x090d14;
  const cyan = 0x00f0ff;
  const ice = 0xb8ffff;
  const deepBlue = 0x0a84ff;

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

  // 1. RAZOR-SHARP STEALTH NEEDLE-NOSE & CHINED CENTRAL FUSELAGE
  plate(carapace, midSteel, loft([
    [-4.18, 0, 0.025, -0.06, 0.025, 0.025, 0.72],
    [-3.72, 0, 0.175, -0.03, 0.090, 0.075, 0.70],
    [-3.02, 0, 0.340, 0.02, 0.165, 0.135, 0.70],
    [-2.12, 0, 0.530, 0.06, 0.250, 0.195, 0.72],
    [-1.12, 0, 0.740, 0.09, 0.320, 0.240, 0.74],
    [-0.10, 0, 0.890, 0.10, 0.365, 0.265, 0.76],
    [0.95, 0, 0.920, 0.10, 0.360, 0.260, 0.78],
    [1.82, 0, 0.780, 0.08, 0.285, 0.220, 0.82],
    [2.26, 0, 0.440, 0.07, 0.175, 0.150, 0.88]
  ], 26));

  // Sculpted dark obsidian underbelly stealth keel + glowing cyan ventral sensor channel
  plate(carbon, matteDark, loft([
    [-3.95, 0, 0.03, -0.10, 0.03, 0.04, 0.72],
    [-2.85, 0, 0.26, -0.17, 0.07, 0.09, 0.72],
    [-1.45, 0, 0.54, -0.20, 0.11, 0.12, 0.74],
    [0.10, 0, 0.78, -0.21, 0.13, 0.13, 0.78],
    [1.45, 0, 0.68, -0.18, 0.11, 0.11, 0.82],
    [2.12, 0, 0.36, -0.12, 0.08, 0.08, 0.86]
  ], 18));
  plate(lamps, deepBlue, piping([[0, -0.28, -2.95], [0, -0.32, -1.25], [0, -0.32, 0.55], [0, -0.26, 1.75]], 0.022, 14));
  plate(lamps, ice, piping([[0, -0.29, -2.55], [0, -0.33, -1.10], [0, -0.32, 0.25]], 0.010, 12));

  // Brushed upper nose hood ridge & dark obsidian nose louver plate ahead of canopy
  plate(carapace, brightSteel, loft([
    [-4.08, 0, 0.030, -0.02, 0.032, 0.015, 0.68],
    [-3.32, 0, 0.185, 0.05, 0.105, 0.030, 0.68],
    [-2.35, 0, 0.330, 0.16, 0.145, 0.040, 0.70],
    [-1.82, 0, 0.365, 0.23, 0.130, 0.035, 0.72]
  ], 18));
  plate(steel, obsidian, loft([
    [-3.72, 0, 0.075, 0.04, 0.030, 0.012, 0.65],
    [-3.05, 0, 0.140, 0.12, 0.045, 0.015, 0.65],
    [-2.42, 0, 0.160, 0.21, 0.040, 0.015, 0.68]
  ], 14));
  plate(lamps, cyan, new THREE.BoxGeometry(0.11, 0.020, 0.06).translate(0, 0.005, -4.12));

  // 2. ELONGATED SMOKED TEARDROP CANOPY + COCKPIT INTERIOR + VENTED DORSAL ENGINE DECK
  const canopyProfile = [
    [-2.14, 0, 0.05, 0.24, 0.04, 0.02, 0.85],
    [-1.78, 0, 0.25, 0.28, 0.20, 0.04, 0.82],
    [-1.25, 0, 0.40, 0.32, 0.32, 0.05, 0.80],
    [-0.62, 0, 0.44, 0.35, 0.36, 0.05, 0.80],
    [-0.02, 0, 0.37, 0.37, 0.30, 0.05, 0.82],
    [0.42, 0, 0.14, 0.38, 0.10, 0.03, 0.88]
  ];
  // Cockpit tub, pilot seat, helmet silhouette, & cyan holographic HUD
  plate(carbon, matteDark, loft(canopyProfile.map(([z, x, w, y, , b]) => [z, x, w * 0.92, y, 0.016, b]), 14));
  plate(steel, darkSlate, ellipsoid(0, 0.42, -0.58, 0.17, 0.18, 0.24, 12, 8));
  plate(steel, brightSteel, ellipsoid(0, 0.52, -0.74, 0.095, 0.11, 0.10, 10, 8));
  plate(lamps, cyan, ellipsoid(0, 0.52, -0.82, 0.062, 0.032, 0.04, 8, 6));
  plate(lamps, cyan, new THREE.BoxGeometry(0.24, 0.04, 0.32).rotateX(0.26).translate(0, 0.35, -1.32));

  const canopyGlass = component('Viper teardrop canopy', loft(canopyProfile, 24, true), new THREE.ShaderMaterial({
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
        float band = 1.0 - smoothstep(0.015, 0.105, abs(r.y - 0.44 + 0.26 * r.x));
        float glint = 1.0 - smoothstep(0.008, 0.042, abs(r.y - 0.64 + 0.24 * r.x));
        vec3 base = mix(vec3(0.02, 0.05, 0.12), vec3(0.06, 0.38, 0.88), rim);
        base = mix(base, vec3(0.56, 0.86, 1.0), band * 0.72);
        base = mix(base, vec3(0.86, 0.98, 1.0), glint * 0.92);
        gl_FragColor = vec4(base, min(0.84, 0.24 + 0.44 * rim + 0.28 * band + 0.34 * glint));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  canopyGlass.renderOrder = 2;

  // Sleek metallic canopy side sills & rear canopy brow scoop (exact artwork detail!)
  const canopyGasket = canopyProfile.map(([z, , w, y]) => [w, y, z]);
  for (const s of [-1, 1]) {
    plate(steel, obsidian, piping(canopyGasket.map(([x, y, z]) => [s * x, y, z]), 0.028));
  }
  // Brow hood & arched dorsal spine flowing smoothly behind canopy
  plate(carapace, brightSteel, loft([
    [0.12, 0, 0.34, 0.42, 0.20, 0.05, 0.76],
    [0.65, 0, 0.56, 0.44, 0.22, 0.06, 0.74],
    [1.35, 0, 0.62, 0.39, 0.20, 0.06, 0.76],
    [1.98, 0, 0.52, 0.31, 0.15, 0.05, 0.82]
  ], 20));
  // Dark recessed brow air scoop directly behind canopy glass + 4 proud dorsal radiator louver vents
  plate(carbon, matteDark, new THREE.BoxGeometry(0.32, 0.08, 0.22).translate(0, 0.61, 0.30));
  for (let v = 0; v < 4; v++) {
    plate(carbon, obsidian, new THREE.BoxGeometry(0.54 - v * 0.04, 0.055, 0.12).translate(0, 0.645 - v * 0.032, 0.78 + v * 0.25));
  }
  // Central micro dorsal shark-fin crest
  for (const s of [-1, 1]) {
    plate(carapace, midSteel, cantedFin(s, [
      [0.46, 0.00, 0.92, 1.82, 0.024],
      [0.68, 0.00, 1.32, 1.86, 0.014],
      [0.84, 0.00, 1.68, 1.92, 0.005]
    ], 6));
  }

  // 3. SYMMETRICAL STEALTH ANATOMY: NOSE CHINES, BOOMERANG SIDE INTAKES, SWEPT WINGS, OUTBOARD NACELLES & HERO PLASMA LANCES
  const rotorParts = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      0.05, -0.02, -0.04, 0.22, 0.04, -0.02, 0.26, 0.10, 0.0, 0.20, 0.10, -0.02, 0.08, 0.03, -0.04
    ], 3));
    g.setIndex([0, 1, 4, 1, 2, 3, 1, 3, 4]);
    g.computeVertexNormals();
    rotorParts.push(tint(g.rotateZ((i * TAU) / 12), i % 3 === 0 ? 0x4b7094 : 0x1e2838));
  }
  const rotorGeometry = mergeGeometries(rotorParts);
  const intakeRotors = [];

  for (const s of [-1, 1]) {
    // 3A. SLEEK NOSE CHINES + DARK RECESSED LOWER FLANK GILLS + CYAN EDGE LINES
    plate(lamps, cyan, piping([
      [s * 0.14, 0.03, -3.96],
      [s * 0.34, 0.14, -3.05],
      [s * 0.56, 0.25, -2.02],
      [s * 0.70, 0.27, -1.15]
    ], 0.015, 14));
    // Lower dark stealth flank gill pocket along nose sides
    plate(carbon, matteDark, strake(s, [
      [-3.55, 0.18, -0.02, 0.23, -0.02, 0.27, -0.11],
      [-2.75, 0.34, 0.01, 0.40, 0.00, 0.45, -0.14],
      [-1.95, 0.48, 0.04, 0.55, 0.02, 0.61, -0.15]
    ]));
    for (let g = 0; g < 3; g++) {
      plate(steel, darkSlate, new THREE.BoxGeometry(0.06, 0.12, 0.04).translate(s * (0.31 + g * 0.08), -0.06, -2.95 + g * 0.32));
    }

    // 3B. SIGNATURE SIDE-FLANK STEALTH AIR-INTAKE POCKET WITH WHITE-CYAN BOOMERANG LED TRIM!
    plate(carapace, midSteel, strake(s, [
      [-1.85, 0.48, 0.02, 0.68, 0.14, 0.86, -0.04],
      [-1.18, 0.66, 0.06, 0.92, 0.20, 1.18, -0.06],
      [-0.38, 0.76, 0.10, 1.02, 0.24, 1.24, -0.04],
      [0.25, 0.78, 0.12, 0.96, 0.26, 1.12, 0.02]
    ]));
    // Dark recessed trapezoidal intake cavity & diagonal ribs
    plate(carbon, matteDark, strake(s, [
      [-1.58, 0.64, -0.08, 0.76, 0.06, 0.88, -0.12],
      [-0.95, 0.82, -0.08, 0.98, 0.08, 1.14, -0.13],
      [-0.42, 0.86, -0.06, 1.00, 0.09, 1.12, -0.12]
    ]));
    // Crisp white-cyan boomerang LED trim along leading lip + cyan upper shoulder accent
    plate(lamps, ice, piping([
      [s * 0.78, -0.05, -1.66],
      [s * 1.12, 0.02, -1.32],
      [s * 1.16, -0.09, -0.92]
    ], 0.020, 8));
    plate(lamps, cyan, piping([
      [s * 0.82, 0.19, -1.08],
      [s * 1.08, 0.22, -0.64],
      [s * 1.14, 0.22, -0.22]
    ], 0.017, 8));

    // 3C. WIDE SCULPTED CAMBERED STEALTH WINGS + STEPPED ARMOR STRAKES + CYAN TRIM & MICRO-GRID
    plate(carapace, obsidian, airfoilWing(s, [
      [0.74, -1.08, 1.72, 0.02, 0.17, 0.13, 0.028],
      [1.55, -0.52, 1.62, 0.02, 0.14, 0.10, 0.024],
      [2.45, 0.04, 1.52, 0.03, 0.11, 0.08, 0.018],
      [3.38, 0.56, 1.48, 0.05, 0.075, 0.055, 0.012]
    ], 12));

    // Brushed metallic upper wing armor plate catching studio reflection bands
    plate(carapace, brightSteel, strake(s, [
      [-0.78, 0.84, 0.08, 1.06, 0.22, 1.32, 0.10],
      [-0.12, 0.86, 0.10, 1.48, 0.21, 2.15, 0.08],
      [0.48, 0.92, 0.10, 1.98, 0.18, 2.95, 0.07],
      [1.18, 0.98, 0.08, 1.95, 0.15, 2.86, 0.05]
    ]));
    // Recessed dark stealth mid-wing panel & crisp cyan trailing-step accent line
    plate(steel, darkSlate, strake(s, [
      [-0.22, 1.12, 0.17, 1.48, 0.23, 1.82, 0.13],
      [0.34, 1.18, 0.17, 1.82, 0.21, 2.38, 0.11],
      [0.88, 1.24, 0.15, 1.78, 0.18, 2.28, 0.09]
    ]));
    plate(lamps, cyan, piping([
      [s * 1.12, 0.20, 0.14],
      [s * 1.98, 0.17, 0.58],
      [s * 2.75, 0.13, 0.96]
    ], 0.015, 10));

    // Micro holographic cyan grid dots near outer wingtip (iconic detail from artwork!)
    for (let gx = 0; gx < 3; gx++) {
      for (let gz = 0; gz < 2; gz++) {
        plate(lamps, gx === 1 ? ice : cyan, new THREE.BoxGeometry(0.055, 0.025, 0.055).translate(s * (2.68 + gx * 0.11), 0.12, 1.16 + gz * 0.11));
      }
    }

    // 3D. CONTOURED AERODYNAMIC OUTBOARD ENGINE NACELLE PODS (WITH SPINNING TURBINE ROTORS!)
    plate(carapace, midSteel, loft([
      [-0.18, s * 3.16, 0.34, 0.22, 0.22, 0.20, 0.72],
      [0.35, s * 3.22, 0.40, 0.26, 0.26, 0.22, 0.74],
      [1.12, s * 3.24, 0.40, 0.26, 0.25, 0.22, 0.76],
      [1.82, s * 3.18, 0.33, 0.22, 0.21, 0.19, 0.82],
      [2.16, s * 3.14, 0.24, 0.20, 0.16, 0.15, 0.88]
    ], 22));
    // Sculpted bright metallic upper cowling crest atop outboard pod
    plate(carapace, brightSteel, loft([
      [0.04, s * 3.18, 0.24, 0.42, 0.10, 0.04, 0.66],
      [0.75, s * 3.22, 0.26, 0.48, 0.11, 0.04, 0.66],
      [1.52, s * 3.18, 0.22, 0.43, 0.09, 0.04, 0.70]
    ], 16));
    // Faceted dark front air-intake mouth + metallic ice rim + spinning turbine rotor inside!
    plate(carbon, matteDark, ellipsoid(s * 3.16, 0.22, -0.14, 0.28, 0.16, 0.14, 14, 10));
    plate(lamps, deepBlue, ellipsoid(s * 3.16, 0.22, -0.17, 0.16, 0.10, 0.06, 10, 6));
    plate(steel, brightSteel, new THREE.TorusGeometry(0.24, 0.028, 7, 20).scale(1.14, 0.72, 1).translate(s * 3.16, 0.22, -0.22));
    plate(lamps, ice, new THREE.TorusGeometry(0.22, 0.012, 6, 18).scale(1.12, 0.70, 1).translate(s * 3.16, 0.22, -0.20));

    const rotor = new THREE.Mesh(rotorGeometry, steel);
    rotor.position.set(s * 3.16, 0.22, -0.18);
    rotor.scale.set(0.84, 0.54, 0.75);
    ship.add(rotor);
    intakeRotors.push(rotor);

    // Side cooling vent slit & cyan trim on outer pod flank
    plate(lamps, cyan, piping([[s * 3.46, 0.28, 0.42], [s * 3.54, 0.24, 1.05], [s * 3.44, 0.20, 1.62]], 0.015, 8));

    // Outboard pod rear NOS nozzle
    plate(carbon, matteDark, loft([
      [2.08, s * 3.14, 0.25, 0.20, 0.18, 0.17, 0.90],
      [2.30, s * 3.14, 0.21, 0.20, 0.16, 0.15, 0.94]
    ], 18));
    addNosNozzleParts(
      plate,
      { alloy: steel, lamps },
      [s * 3.14, 0.20, 2.29],
      0.165,
      { gunmetal: matteDark, titanium: brightSteel, ring: cyan, core: ice }
    );

    // 3E. TWIN WING-MOUNTED PHYSICAL ION LANCE PROJECTOR CANNONS (sleek hardware barrel, no frozen laser!)
    // Contoured armored underwing cannon nacelle & cylindrical barrel housing
    plate(carapace, obsidian, loft([
      [-0.65, s * 2.26, 0.20, -0.04, 0.14, 0.14, 0.76],
      [-0.15, s * 2.26, 0.30, -0.05, 0.20, 0.20, 0.84],
      [0.45, s * 2.26, 0.28, -0.05, 0.19, 0.19, 0.86],
      [0.98, s * 2.26, 0.20, -0.04, 0.14, 0.14, 0.90]
    ], 18));
    plate(steel, brightSteel, loft([
      [-1.18, s * 2.26, 0.18, -0.05, 0.18, 0.18, 0.92],
      [-0.86, s * 2.26, 0.23, -0.05, 0.23, 0.23, 0.95],
      [-0.48, s * 2.26, 0.27, -0.05, 0.27, 0.27, 0.96],
      [-0.12, s * 2.26, 0.28, -0.05, 0.28, 0.28, 0.96]
    ], 20));
    // Segmented dark cooling grooves & twin forward metallic rail-emitter jaws
    for (const cz of [-0.52, -0.74, -0.96, -1.16]) {
      const r = cz < -1.0 ? 0.20 : 0.26;
      plate(carbon, matteDark, new THREE.TorusGeometry(r, 0.022, 7, 20).translate(s * 2.26, -0.05, cz));
    }
    for (const rOff of [-0.14, 0.14]) {
      plate(steel, darkSlate, new THREE.BoxGeometry(0.065, 0.13, 0.68).translate(s * 2.26 + rOff, -0.05, -1.24));
      plate(lamps, cyan, new THREE.BoxGeometry(0.022, 0.04, 0.56).translate(s * 2.26 + rOff * 0.72, -0.05, -1.24));
    }
    // Dark recessed muzzle bore + glowing cyan ion emitter lens nestled cleanly inside the barrel mouth
    plate(carbon, matteDark, ellipsoid(s * 2.26, -0.05, -1.22, 0.14, 0.14, 0.08, 12, 8));
    plate(lamps, cyan, new THREE.TorusGeometry(0.14, 0.020, 8, 20).translate(s * 2.26, -0.05, -1.24));
    plate(lamps, ice, ellipsoid(s * 2.26, -0.05, -1.25, 0.085, 0.085, 0.05, 10, 8));

    // 3F. SWEPT DORSAL STEALTH TAIL FINS + SHOULDER SLATTED VENTS + MAIN ENGINE NOZZLES
    // Dorsal shoulder louver housing behind wings (matches artwork!)
    plate(steel, darkSlate, loft([
      [0.25, s * 0.72, 0.18, 0.42, 0.14, 0.06, 0.70],
      [0.82, s * 0.78, 0.20, 0.44, 0.15, 0.06, 0.72],
      [1.48, s * 0.74, 0.16, 0.36, 0.12, 0.05, 0.76]
    ], 14));
    plate(lamps, cyan, piping([[s * 0.88, 0.36, 0.88], [s * 0.94, 0.34, 1.32]], 0.016, 6));

    // Canted 2-tone dorsal stealth tail fins
    plate(carapace, midSteel, cantedFin(s, [
      [0.34, 0.84, 0.42, 1.72, 0.046],
      [0.64, 1.02, 0.84, 1.80, 0.034],
      [0.94, 1.20, 1.24, 1.90, 0.018],
      [1.08, 1.28, 1.46, 1.94, 0.008]
    ], 8));
    plate(steel, obsidian, cantedFin(s, [
      [0.34, 0.84, 1.12, 1.78, 0.036],
      [0.64, 1.02, 1.32, 1.84, 0.026],
      [0.92, 1.19, 1.52, 1.91, 0.014]
    ], 6));
    plate(lamps, cyan, piping([[s * 0.86, 0.40, 0.52], [s * 1.06, 0.74, 1.02], [s * 1.24, 1.04, 1.46]], 0.014, 8));

    // Main central twin engine shrouds + Noctis-style machined NOS nozzles
    plate(steel, obsidian, loft([
      [1.76, s * 0.48, 0.30, 0.08, 0.26, 0.22, 0.90],
      [2.12, s * 0.48, 0.28, 0.08, 0.24, 0.21, 0.94],
      [2.32, s * 0.48, 0.23, 0.08, 0.20, 0.18, 0.96]
    ], 20));
    addNosNozzleParts(
      plate,
      { alloy: steel, lamps },
      [s * 0.48, 0.08, 2.30],
      0.215,
      { gunmetal: obsidian, titanium: brightSteel, ring: cyan, core: ice }
    );
  }

  // Merge all static hull plates per material
  for (const [mat, pieces] of batches) {
    const label =
      mat === carapace ? 'Viper stealth carapace'
      : mat === steel ? 'Viper brushed alloy & collars'
      : mat === carbon ? 'Viper carbon keel & intakes'
      : 'Viper cyan plasma & HUD';
    component(label, mergeGeometries(pieces), mat);
  }

  // 4. NOCTIS-STYLE 4-FIN VOLUMETRIC NOS PLASMA + VAPOR WAKE (Main twin + outboard pods!)
  const afterburnerMat = createVolumetricNosPlumeMaterial({
    outer: [0.03, 0.44, 0.98],
    mid: [0.05, 0.88, 1.0],
    core: [0.95, 1.0, 1.0],
    vapor: [0.32, 0.66, 0.86]
  });

  const mainJets = [];
  const podJets = [];
  for (const s of [-1, 1]) {
    const jet = createRadialPlumeMesh(0.22, 3.6, afterburnerMat, `${s < 0 ? 'Port' : 'Starboard'} main ion plume`);
    jet.position.set(s * 0.48, 0.08, 2.35);
    ship.add(jet);
    mainJets.push(jet);

    const podJet = createRadialPlumeMesh(0.17, 2.55, afterburnerMat, `${s < 0 ? 'Port' : 'Starboard'} pod ion plume`);
    podJet.position.set(s * 3.14, 0.20, 2.34);
    ship.add(podJet);
    podJets.push(podJet);
  }

  const nosWake = createNosParticleWake(
    [
      { x: -0.48, y: 0.08, z: 2.45, travel: 3.1 },
      { x: 0.48, y: 0.08, z: 2.45, travel: 3.1 },
      { x: -3.14, y: 0.20, z: 2.42, travel: 2.4 },
      { x: 3.14, y: 0.20, z: 2.42, travel: 2.4 }
    ],
    0x90f8ff,
    20,
    0.14
  );
  ship.add(nosWake.points);

  const engineLight = new THREE.PointLight(0x00f0ff, 3.4, 13);
  engineLight.position.set(0, 0.45, 2.55);
  ship.add(engineLight);

  // Smooth frame-coherent system updates
  let lastElapsed = 0;
  let rotorPhase = 0;
  let throttle = 0.38;
  ship.userData.updateSystems = (elapsed, ultActive = false, boost = 1.05) => {
    const dt = Math.max(0, elapsed - lastElapsed);
    lastElapsed = elapsed;
    const target = ultActive ? 1.0 : THREE.MathUtils.clamp((boost - 0.65) / 1.25, 0, 1);
    throttle = THREE.MathUtils.damp(throttle, target, 11, dt);
    const charge = ultActive ? 1.0 : 0.0;

    afterburnerMat.uniforms.time.value = elapsed;
    afterburnerMat.uniforms.throttle.value = throttle;
    afterburnerMat.uniforms.ult.value = charge;

    for (let i = 0; i < mainJets.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 32 + i * 2.1);
      const width = 0.88 + 0.28 * throttle + 0.14 * charge;
      mainJets[i].scale.set(width, width, (0.80 + 0.70 * throttle + 0.38 * charge) * flicker);
    }
    for (let i = 0; i < podJets.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 35 + i * 1.8);
      const width = 0.86 + 0.26 * throttle + 0.12 * charge;
      podJets[i].scale.set(width, width, (0.76 + 0.64 * throttle + 0.34 * charge) * flicker);
    }
    nosWake.update(elapsed, throttle, charge);

    rotorPhase += dt * (2.8 + 9.0 * throttle);
    for (let i = 0; i < intakeRotors.length; i++) {
      intakeRotors[i].rotation.z = (i === 0 ? -1 : 1) * rotorPhase;
    }

    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.8);
    lamps.color.setScalar(1.0 + 0.07 * pulse + charge * (0.28 + 0.16 * Math.sin(elapsed * 13)));
    carapace.emissiveIntensity = charge * (0.08 + 0.05 * pulse);
    engineLight.intensity = 2.8 + throttle * 1.8 + charge * 1.3;
  };
  ship.userData.updateSystems(0);

  return ship;
}

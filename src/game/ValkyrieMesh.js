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

// Evaluate a superellipse-like cross-section so chined stealth hulls stay crisp without boxy corners.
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
      const lipY = Math.min(iy, oy) - Math.min(0.12, Math.max(0.025, (ox - ix) * 0.22));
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

// Smooth cambered airfoil wing/stabilizer lofted along span stations.
// stations = [xAbs, zLead, zTrail, yCenter, thickTop, thickBot, camber?]
function airfoilWing(side, stations, chordSteps = 12) {
  const profileCount = chordSteps * 2;
  const positions = [];
  const indices = [];

  for (let i = 0; i < stations.length; i++) {
    const [xAbs, zLead, zTrail, yCenter, thickTop, thickBot, camber = 0.024] = stations[i];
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
 * Ship 1: AEGIS VALKYRIE MK-I
 * Heavy tactical deep-space striker matching public/assets/ship_valkyrie.jpg:
 * - Sculpted silver-titanium & slate chined hull with dual forward armored fork-prongs
 * - Deep glowing electric-blue mechanical intake bays nestled between nose & prongs
 * - Multi-pane transparent cockpit canopy with illuminated cyan HUD + aft auxiliary reactor dome
 * - Wide swept-delta wings with outer wingtip cutout truss, top thruster vents, & underwing autocannons
 * - Quad canted dorsal & outboard stabilizer fins + twin heavy afterburner nacelles with GLSL shock plumes
 */
export function buildValkyrieMesh() {
  const ship = new THREE.Group();
  ship.name = 'AEGIS VALKYRIE MK-I';
  ship.scale.setScalar(0.80);

  // Polished tactical aerospace titanium armor with synthetic studio reflection bands + cyan rim sheen
  const armor = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.62,
    roughness: 0.28,
    clearcoat: 0.78,
    clearcoatRoughness: 0.19,
    emissive: 0x1090ff,
    emissiveIntensity: 0
  });
  armor.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float studioBand = 1.0 - smoothstep(0.025, 0.23, abs(reflected.y + 0.30 * reflected.x - 0.44));
      float edgeBand = 1.0 - smoothstep(0.012, 0.088, abs(reflected.y - 0.28 * reflected.x + 0.12));
      float fresnel = pow(1.0 - clamp(dot(normal, eyeDir), 0.0, 1.0), 2.5);
      vec3 sheenTint = mix(vec3(0.36, 0.46, 0.64), diffuseColor.rgb, 0.54);
      outgoingLight += studioBand * sheenTint * vec3(0.82, 0.90, 1.10)
                     + edgeBand * vec3(0.14, 0.36, 0.74)
                     + fresnel * vec3(0.08, 0.22, 0.44);
      #include <opaque_fragment>
      `
    );
  };

  // Brushed gunmetal / dark alloy mechanical shrouds, cannons, and fin trim
  const titanium = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.80,
    roughness: 0.27
  });
  titanium.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float band = 1.0 - smoothstep(0.03, 0.25, abs(reflected.y + 0.24 * reflected.x - 0.42));
      outgoingLight += band * diffuseColor.rgb * vec3(0.56, 0.66, 0.86);
      #include <opaque_fragment>
      `
    );
  };

  const carbon = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.32,
    roughness: 0.56
  });

  const lamps = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false
  });

  // Concept-art palette: crisp silver-titanium upper plates, slate mid-armor, charcoal inlays, electric cyan & crimson accents
  const silverLight = 0xd2dae6;
  const silverMid = 0xb0bac9;
  const slateMid = 0x768296;
  const gunmetal = 0x3b4454;
  const obsidian = 0x1a202b;
  const matteDark = 0x0b0f17;
  const cyan = 0x18c8ff;
  const ice = 0xa8f2ff;
  const deepBlue = 0x0078ff;
  const crimson = 0xff2244;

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

  // 1. CENTRAL STEALTH FUSELAGE + CHINED NOSE + VENTRAL KEEL
  plate(armor, silverMid, loft([
    [-3.74, 0, 0.145, -0.06, 0.055, 0.055, 0.64],
    [-3.32, 0, 0.255, -0.02, 0.125, 0.095, 0.68],
    [-2.58, 0, 0.410, 0.04, 0.205, 0.165, 0.72],
    [-1.68, 0, 0.565, 0.08, 0.275, 0.220, 0.74],
    [-0.70, 0, 0.780, 0.08, 0.355, 0.270, 0.76],
    [0.35, 0, 0.960, 0.08, 0.400, 0.300, 0.78],
    [1.35, 0, 0.940, 0.07, 0.375, 0.290, 0.80],
    [2.12, 0, 0.760, 0.06, 0.290, 0.240, 0.82],
    [2.44, 0, 0.420, 0.06, 0.180, 0.160, 0.86]
  ], 26));

  // Faceted flat-snout gunmetal nose cap & chin sensor housing
  plate(titanium, gunmetal, loft([
    [-3.82, 0, 0.125, -0.07, 0.042, 0.045, 0.62],
    [-3.48, 0, 0.195, -0.04, 0.095, 0.075, 0.64],
    [-3.20, 0, 0.250, -0.01, 0.125, 0.095, 0.68]
  ], 18));
  plate(lamps, deepBlue, new THREE.BoxGeometry(0.18, 0.024, 0.04).translate(0, -0.08, -3.81));

  // Heavy dark mechanical underbelly chassis tying wings, prongs, and central hull together
  plate(carbon, matteDark, loft([
    [-3.45, 0, 0.16, -0.14, 0.04, 0.06, 0.70],
    [-2.35, 0, 0.42, -0.19, 0.08, 0.10, 0.74],
    [-1.05, 0, 0.82, -0.22, 0.12, 0.13, 0.76],
    [0.20, 0, 1.14, -0.22, 0.14, 0.14, 0.78],
    [1.45, 0, 1.06, -0.20, 0.13, 0.13, 0.80],
    [2.22, 0, 0.68, -0.15, 0.10, 0.10, 0.84]
  ], 20));
  // Ventral underside blue energy keel conduit (visible when banking or in hangar orbit)
  plate(lamps, deepBlue, piping([[0, -0.32, -2.50], [0, -0.36, -1.05], [0, -0.36, 0.45], [0, -0.31, 1.65]], 0.026, 16));
  plate(lamps, ice, piping([[0, -0.33, -2.10], [0, -0.37, -0.95], [0, -0.36, 0.25]], 0.012, 12));

  // 2. UPPER BEVELED DORSAL SPINE + ICONIC CHARCOAL CENTER ARMOR STRIP + REAR AUXILIARY DOME
  // Main dorsal carapace deck sweeping back behind the forward canopy
  plate(armor, silverLight, loft([
    [-0.96, 0, 0.34, 0.38, 0.14, 0.05, 0.72],
    [-0.35, 0, 0.56, 0.44, 0.17, 0.06, 0.72],
    [0.45, 0, 0.66, 0.44, 0.17, 0.06, 0.74],
    [1.15, 0, 0.64, 0.40, 0.15, 0.06, 0.76],
    [1.82, 0, 0.54, 0.34, 0.13, 0.05, 0.80]
  ], 20));

  // Iconic dark-charcoal tapered center inlay along the dorsal deck (prominent in artwork!)
  plate(titanium, obsidian, loft([
    [-0.90, 0, 0.21, 0.52, 0.06, 0.03, 0.70],
    [-0.30, 0, 0.33, 0.59, 0.065, 0.03, 0.70],
    [0.35, 0, 0.30, 0.59, 0.065, 0.03, 0.72],
    [0.88, 0, 0.24, 0.55, 0.05, 0.03, 0.74]
  ], 16));

  // Faceted stealth nose ridge ahead of canopy + twin iconic crimson nose sensor slits!
  plate(armor, silverLight, loft([
    [-3.68, 0, 0.125, -0.02, 0.055, 0.025, 0.56],
    [-3.26, 0, 0.215, 0.06, 0.085, 0.030, 0.56],
    [-2.78, 0, 0.285, 0.17, 0.075, 0.030, 0.60]
  ], 16));
  plate(titanium, gunmetal, loft([
    [-3.72, 0, 0.085, 0.02, 0.035, 0.015, 0.54],
    [-3.22, 0, 0.130, 0.11, 0.055, 0.018, 0.54],
    [-2.82, 0, 0.160, 0.20, 0.045, 0.018, 0.58]
  ], 14));
  for (const s of [-1, 1]) {
    // Nose cheek beveled strake flanking the canopy sill
    plate(armor, silverLight, strake(s, [
      [-3.32, 0.15, 0.04, 0.21, 0.11, 0.27, 0.01],
      [-2.74, 0.24, 0.18, 0.31, 0.25, 0.39, 0.08],
      [-2.05, 0.34, 0.25, 0.42, 0.32, 0.50, 0.12],
      [-1.28, 0.36, 0.29, 0.47, 0.37, 0.57, 0.16],
      [-0.78, 0.30, 0.34, 0.44, 0.43, 0.58, 0.22]
    ]));
    // Twin crimson nose sensor slits visibly nestled right ahead of windscreen
    plate(lamps, crimson, piping([[s * 0.105, 0.15, -3.26], [s * 0.135, 0.23, -2.92]], 0.024, 6));
    // Crisp dark panel seam lines along dorsal nose cheeks
    plate(carbon, obsidian, piping([[s * 0.18, 0.18, -3.12], [s * 0.34, 0.31, -2.25], [s * 0.39, 0.39, -1.25]], 0.011, 10));
  }

  // 3. FORWARD MULTI-PANE TRANSPARENT CANOPY + COCKPIT INTERIOR + REAR AUXILIARY DOME
  const canopyProfile = [
    [-2.82, 0, 0.06, 0.21, 0.04, 0.02, 0.85],
    [-2.48, 0, 0.24, 0.25, 0.18, 0.04, 0.78],
    [-2.02, 0, 0.35, 0.29, 0.28, 0.05, 0.75],
    [-1.50, 0, 0.36, 0.34, 0.28, 0.05, 0.76],
    [-1.06, 0, 0.28, 0.38, 0.18, 0.04, 0.80],
    [-0.82, 0, 0.09, 0.40, 0.06, 0.03, 0.85]
  ];
  // Cockpit interior: dark tub, reclined seat, armored pilot helmet, glowing holographic HUD console
  plate(carbon, matteDark, loft(canopyProfile.map(([z, x, w, y, , b]) => [z, x, w * 0.92, y, 0.018, b]), 14));
  plate(titanium, gunmetal, ellipsoid(0, 0.38, -1.48, 0.16, 0.18, 0.20, 12, 8));
  plate(armor, silverLight, ellipsoid(0, 0.48, -1.60, 0.095, 0.11, 0.10, 10, 8));
  plate(lamps, cyan, ellipsoid(0, 0.48, -1.68, 0.065, 0.035, 0.04, 8, 6));
  // Illuminated electric-blue holographic instrument console & MFD panels inside nose glass
  plate(lamps, cyan, new THREE.BoxGeometry(0.24, 0.045, 0.36).rotateX(0.28).translate(0, 0.32, -2.08));
  plate(lamps, ice, new THREE.BoxGeometry(0.16, 0.02, 0.18).rotateX(0.32).translate(0, 0.35, -2.14));

  const glassShader = {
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
        float rim = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 2.15);
        vec3 r = reflect(-eye, n);
        float band = 1.0 - smoothstep(0.015, 0.105, abs(r.y - 0.44 + 0.26 * r.x));
        float glint = 1.0 - smoothstep(0.008, 0.042, abs(r.y - 0.64 + 0.24 * r.x));
        vec3 base = mix(vec3(0.03, 0.08, 0.18), vec3(0.10, 0.48, 0.96), rim);
        base = mix(base, vec3(0.68, 0.88, 1.0), band * 0.68);
        base = mix(base, vec3(0.90, 0.97, 1.0), glint * 0.90);
        gl_FragColor = vec4(base, min(0.82, 0.16 + 0.46 * rim + 0.26 * band + 0.34 * glint));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  };
  const canopyGlassMat = new THREE.ShaderMaterial(glassShader);
  const canopyGlass = component('Valkyrie forward canopy', loft(canopyProfile, 22, true), canopyGlassMat);
  canopyGlass.renderOrder = 2;

  // Crisp multi-pane canopy frame mullions (side sills, center front strut, 3 angled cross-arches)
  const canopyGasket = canopyProfile.map(([z, , w, y]) => [w, y, z]);
  for (const s of [-1, 1]) {
    plate(titanium, obsidian, piping(canopyGasket.map(([x, y, z]) => [s * x, y, z]), 0.028));
  }
  plate(titanium, obsidian, piping([[0, 0.22, -2.80], [0, 0.42, -2.44], [0, 0.56, -1.96]], 0.020, 10));
  for (const [z, w, yTop] of [[-2.35, 0.27, 0.46], [-1.92, 0.35, 0.57], [-1.42, 0.35, 0.59]]) {
    plate(titanium, obsidian, piping([[-w, yTop - 0.15, z], [-w * 0.55, yTop - 0.02, z], [0, yTop, z], [w * 0.55, yTop - 0.02, z], [w, yTop - 0.15, z]], 0.018, 10));
  }

  // Rear auxiliary canopy / reactor dome integrated into dorsal spine (dark mechanical turret bay under smoked glass!)
  const rearDomeProfile = [
    [0.72, 0, 0.08, 0.52, 0.05, 0.03, 0.85],
    [0.98, 0, 0.28, 0.52, 0.22, 0.04, 0.82],
    [1.38, 0, 0.33, 0.50, 0.25, 0.05, 0.82],
    [1.78, 0, 0.27, 0.46, 0.20, 0.04, 0.85],
    [2.04, 0, 0.08, 0.42, 0.05, 0.03, 0.90]
  ];
  plate(carbon, matteDark, loft(rearDomeProfile.map(([z, x, w, y, , b]) => [z, x, w * 1.02, y, 0.022, b]), 16));
  plate(titanium, gunmetal, ellipsoid(0, 0.56, 1.36, 0.20, 0.14, 0.34, 12, 8));
  plate(titanium, slateMid, ellipsoid(0, 0.62, 1.24, 0.12, 0.08, 0.18, 10, 6));
  for (const rz of [1.14, 1.38, 1.62]) {
    plate(carbon, obsidian, new THREE.TorusGeometry(0.18, 0.018, 6, 14).scale(1.0, 0.72, 1.0).translate(0, 0.56, rz));
  }
  plate(lamps, cyan, new THREE.BoxGeometry(0.10, 0.022, 0.14).translate(0, 0.67, 1.18));
  plate(lamps, deepBlue, new THREE.BoxGeometry(0.16, 0.018, 0.08).translate(0, 0.63, 1.56));
  const rearDomeGlass = component('Valkyrie aft dome', loft(rearDomeProfile, 18, true), canopyGlassMat);
  rearDomeGlass.renderOrder = 2;
  for (const s of [-1, 1]) {
    plate(titanium, obsidian, piping([[s * 0.26, 0.54, 0.98], [s * 0.32, 0.53, 1.38], [s * 0.24, 0.49, 1.78]], 0.022, 8));
    plate(titanium, obsidian, piping([[s * 0.14, 0.56, 0.86], [s * 0.17, 0.70, 1.38], [s * 0.13, 0.54, 1.88]], 0.016, 10));
  }
  plate(titanium, obsidian, piping([[0, 0.56, 0.74], [0, 0.75, 1.38], [0, 0.64, 1.82], [0, 0.45, 2.02]], 0.022, 10));

  // 4. SYMMETRICAL HEAVY TACTICAL ANATOMY (FORK-PRONGS, GLOWING BAYS, INTAKES, WINGS, CUTOUT STRUTS, QUAD FINS, CANNONS, ENGINES)
  const rotorParts = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      0.05, -0.02, -0.04, 0.22, 0.04, -0.02, 0.26, 0.10, 0.0, 0.20, 0.10, -0.02, 0.08, 0.03, -0.04
    ], 3));
    g.setIndex([0, 1, 4, 1, 2, 3, 1, 3, 4]);
    g.computeVertexNormals();
    rotorParts.push(tint(g.rotateZ((i * TAU) / 12), i % 3 === 0 ? 0x5c7394 : 0x252d3c));
  }
  const rotorGeometry = mergeGeometries(rotorParts);
  const intakeRotors = [];

  for (const s of [-1, 1]) {
    // 4A. ICONIC FORWARD ARMORED FORK-PRONGS (wide shoulder flares spearing forward past the nose!)
    plate(armor, silverLight, strake(s, [
      [-4.04, 0.80, -0.06, 0.92, 0.03, 1.04, -0.07],
      [-3.72, 0.75, -0.02, 0.95, 0.14, 1.12, -0.04],
      [-2.85, 0.72, 0.02, 0.98, 0.22, 1.24, -0.02],
      [-1.78, 0.76, 0.06, 1.06, 0.26, 1.36, 0.01],
      [-0.75, 0.82, 0.10, 1.16, 0.29, 1.48, 0.04],
      [0.28, 0.74, 0.08, 1.12, 0.26, 1.50, 0.02]
    ]));
    // Lower beveled under-sponson of each fork-prong (gives solid thick 3D wedge cross-section!)
    plate(titanium, gunmetal, strake(s, [
      [-4.00, 0.82, -0.08, 0.92, -0.15, 1.02, -0.09],
      [-3.20, 0.75, -0.08, 0.96, -0.22, 1.16, -0.10],
      [-1.80, 0.76, -0.08, 1.04, -0.24, 1.32, -0.10],
      [-0.50, 0.80, -0.06, 1.14, -0.22, 1.46, -0.08]
    ]));
    // Dark charcoal angled accent plate along outer forward nose of each prong (matches artwork!)
    plate(titanium, obsidian, strake(s, [
      [-3.82, 0.82, 0.08, 0.95, 0.13, 1.08, 0.02],
      [-3.18, 0.84, 0.15, 1.02, 0.20, 1.18, 0.06],
      [-2.58, 0.88, 0.18, 1.06, 0.23, 1.22, 0.09]
    ]));
    // Crisp longitudinal dark recessed armor groove on top of each prong
    plate(carbon, obsidian, piping([[s * 0.92, 0.16, -3.55], [s * 0.98, 0.23, -2.55], [s * 1.10, 0.28, -1.25], [s * 1.18, 0.28, -0.25]], 0.015, 12));

    // Glowing electric-cyan LED emitter tip flush at the front of each fork-prong
    plate(lamps, cyan, strake(s, [
      [-4.12, 0.82, -0.05, 0.92, 0.01, 1.02, -0.06],
      [-4.01, 0.80, -0.02, 0.92, 0.05, 1.04, -0.03]
    ]));
    plate(lamps, ice, new THREE.BoxGeometry(0.14, 0.04, 0.06).rotateY(s * -0.25).translate(s * 0.92, -0.01, -4.08));

    // 4B. DEEP GLOWING BLUE MECHANICAL BAY BETWEEN CENTRAL NOSE & PRONGS!
    // Recessed dark chassis deck bridging nose & prong (solid bolted floor, zero gap!)
    plate(carbon, matteDark, loft([
      [-3.05, s * 0.56, 0.26, -0.10, 0.08, 0.08, 0.75],
      [-1.95, s * 0.62, 0.30, -0.10, 0.09, 0.09, 0.75],
      [-0.75, s * 0.68, 0.32, -0.08, 0.10, 0.10, 0.75]
    ], 12));
    // Vivid glowing electric-blue radiator coils + 5 mechanical louver ribs inside the bay!
    plate(lamps, deepBlue, piping([
      [s * 0.50, 0.00, -2.75],
      [s * 0.58, 0.02, -2.10],
      [s * 0.64, 0.04, -1.40],
      [s * 0.66, 0.04, -0.75]
    ], 0.095, 14));
    plate(lamps, cyan, piping([
      [s * 0.51, 0.03, -2.65],
      [s * 0.59, 0.05, -2.05],
      [s * 0.65, 0.06, -1.42],
      [s * 0.66, 0.06, -0.85]
    ], 0.045, 14));
    for (let r = 0; r < 5; r++) {
      const rz = -2.52 + r * 0.42;
      const rx = 0.52 + r * 0.038;
      plate(titanium, gunmetal, new THREE.BoxGeometry(0.32, 0.065, 0.075).rotateY(s * 0.28).translate(s * rx, 0.09, rz));
    }

    // 4C. SHOULDER INTAKE HOUSINGS + SPINNING TURBINE ROTORS + DORSAL REACTOR PODS
    plate(armor, silverMid, loft([
      [-0.45, s * 0.88, 0.26, 0.32, 0.18, 0.16, 0.68],
      [0.05, s * 0.90, 0.30, 0.34, 0.21, 0.18, 0.70],
      [0.72, s * 0.88, 0.31, 0.34, 0.21, 0.18, 0.72],
      [1.48, s * 0.84, 0.33, 0.32, 0.22, 0.19, 0.74],
      [1.98, s * 0.80, 0.30, 0.28, 0.20, 0.18, 0.76]
    ], 18));
    // Dark slatted front intake grille on shoulder housing + spinning turbine rotor inside
    plate(carbon, matteDark, ellipsoid(s * 0.88, 0.32, -0.42, 0.22, 0.14, 0.12, 12, 8));
    plate(lamps, deepBlue, ellipsoid(s * 0.88, 0.32, -0.44, 0.15, 0.09, 0.06, 10, 6));
    const rotor = new THREE.Mesh(rotorGeometry, titanium);
    rotor.position.set(s * 0.88, 0.32, -0.45);
    rotor.scale.set(0.74, 0.52, 0.75);
    ship.add(rotor);
    intakeRotors.push(rotor);
    for (let v = -1; v <= 1; v++) {
      plate(titanium, gunmetal, new THREE.BoxGeometry(0.36, 0.022, 0.05).translate(s * 0.88, 0.32 + v * 0.055, -0.48));
    }

    // Raised dorsal shoulder armor module & mechanical conduit trench beside the rear dome (matches artwork!)
    plate(armor, silverLight, loft([
      [0.12, s * 0.88, 0.22, 0.54, 0.09, 0.04, 0.66],
      [0.65, s * 0.90, 0.24, 0.57, 0.10, 0.04, 0.66],
      [1.22, s * 0.88, 0.24, 0.55, 0.10, 0.04, 0.68],
      [1.72, s * 0.84, 0.21, 0.49, 0.08, 0.04, 0.72]
    ], 16));
    // Stepped tactical equipment latch & recessed louver vents atop dorsal shoulder module
    plate(titanium, gunmetal, new THREE.BoxGeometry(0.24, 0.055, 0.44).translate(s * 0.88, 0.63, 0.62));
    for (let lv = 0; lv < 3; lv++) {
      plate(carbon, obsidian, new THREE.BoxGeometry(0.22, 0.03, 0.055).translate(s * 0.88, 0.66, 0.46 + lv * 0.13));
    }
    plate(lamps, crimson, new THREE.BoxGeometry(0.06, 0.025, 0.10).translate(s * 1.02, 0.59, 0.28));
    // Braided metallic cooling pipes along inner trench beside aft dome
    plate(titanium, slateMid, piping([[s * 0.52, 0.48, 0.82], [s * 0.55, 0.51, 1.25], [s * 0.50, 0.48, 1.72]], 0.036, 10));
    plate(carbon, obsidian, piping([[s * 0.58, 0.46, 0.88], [s * 0.61, 0.49, 1.30], [s * 0.56, 0.46, 1.74]], 0.024, 10));
    // Glowing blue dorsal vent bar atop rear engine shoulder (iconic artwork detail!)
    plate(lamps, cyan, new THREE.BoxGeometry(0.18, 0.035, 0.26).translate(s * 0.86, 0.57, 1.56));
    plate(lamps, ice, new THREE.BoxGeometry(0.10, 0.04, 0.16).translate(s * 0.86, 0.575, 1.56));

    // 4D. WIDE SWEPT-DELTA AIRFOIL WINGS + LAYERED ARMOR PLATES + WING-TOP BLUE VENTS
    plate(armor, slateMid, airfoilWing(s, [
      [0.82, -0.78, 1.78, 0.04, 0.18, 0.14, 0.022],
      [1.58, -0.36, 1.62, 0.03, 0.15, 0.11, 0.020],
      [2.62, 0.12, 1.44, 0.02, 0.12, 0.09, 0.016],
      [3.65, 0.54, 1.32, 0.01, 0.085, 0.065, 0.012],
      [4.18, 0.78, 1.36, 0.00, 0.055, 0.045, 0.008]
    ], 12));

    // Raised bright-titanium upper wing armor strake + dark charcoal leading-edge cuff
    plate(armor, silverLight, strake(s, [
      [-0.25, 0.92, 0.12, 1.25, 0.26, 1.72, 0.14],
      [0.24, 1.12, 0.10, 1.88, 0.22, 2.68, 0.10],
      [0.68, 1.36, 0.08, 2.55, 0.17, 3.55, 0.06],
      [1.12, 1.42, 0.06, 2.38, 0.14, 3.38, 0.04]
    ]));
    plate(titanium, gunmetal, strake(s, [
      [-0.72, 0.88, 0.04, 1.02, 0.16, 1.24, 0.06],
      [-0.08, 1.24, 0.04, 1.68, 0.15, 2.18, 0.05],
      [0.44, 2.25, 0.03, 2.95, 0.11, 3.65, 0.03],
      [0.80, 3.55, 0.01, 3.92, 0.07, 4.18, 0.00]
    ]));
    // Crisp recessed tactical panel seam grooves across the upper wing armor
    plate(carbon, obsidian, piping([[s * 1.42, 0.23, 0.22], [s * 2.18, 0.19, 0.52], [s * 3.12, 0.13, 0.82]], 0.012, 10));
    plate(carbon, obsidian, piping([[s * 1.65, 0.21, 0.96], [s * 2.42, 0.16, 1.06], [s * 3.25, 0.10, 1.12]], 0.012, 10));

    // Signature glowing square cyan wing-top vent recessed in dark bezel collar
    plate(titanium, obsidian, new THREE.BoxGeometry(0.42, 0.045, 0.34).rotateY(s * -0.18).translate(s * 2.78, 0.14, 0.72));
    plate(lamps, cyan, new THREE.BoxGeometry(0.30, 0.055, 0.22).rotateY(s * -0.18).translate(s * 2.78, 0.148, 0.72));
    plate(lamps, ice, new THREE.BoxGeometry(0.18, 0.06, 0.12).rotateY(s * -0.18).translate(s * 2.78, 0.152, 0.72));

    // 4E. OUTER WINGTIP POD + ANGULAR CUTOUT BRACE STRUT (Iconic artwork wingtip truss!)
    plate(armor, silverMid, strake(s, [
      [0.64, 3.36, 0.02, 3.84, 0.11, 4.24, -0.02],
      [1.08, 3.44, 0.01, 3.94, 0.11, 4.28, -0.03],
      [1.54, 3.58, -0.01, 3.98, 0.09, 4.26, -0.04]
    ]));
    plate(titanium, gunmetal, strake(s, [
      [0.74, 3.82, 0.04, 4.06, 0.09, 4.26, -0.04],
      [1.14, 3.86, 0.04, 4.10, 0.09, 4.30, -0.04],
      [1.52, 3.88, 0.02, 4.08, 0.08, 4.28, -0.05]
    ]));
    // Swept diagonal rear brace strut closing the outer wingtip back into the aft engine shoulder (creates open angular cutout!)
    plate(armor, silverMid, strake(s, [
      [1.42, 3.64, -0.02, 3.95, 0.09, 4.24, -0.03],
      [1.82, 2.86, 0.00, 3.16, 0.11, 3.45, -0.02],
      [2.12, 2.02, 0.02, 2.34, 0.14, 2.66, -0.01],
      [2.26, 1.56, 0.02, 1.92, 0.15, 2.24, -0.02]
    ]));
    // Cyan outer wingtip LED bar & crimson trailing-edge / rear-elbow nav lights (matching artwork!)
    plate(lamps, cyan, new THREE.BoxGeometry(0.10, 0.075, 0.56).translate(s * 4.28, 0.01, 1.12));
    plate(lamps, crimson, piping([[s * 4.18, 0.02, 1.48], [s * 3.68, 0.02, 1.62]], 0.026, 6));
    plate(lamps, crimson, piping([[s * 2.52, 0.08, 2.06], [s * 2.06, 0.09, 2.22]], 0.024, 6));

    // 4F. QUAD CANTED STABILIZER FINS (2 per side — 2-tone sculpted inner V-fins + outer rear tail fins!)
    // Inner primary canted V-fin rising from dorsal shoulder (silver-slate outer hull + dark gunmetal aft trim)
    plate(armor, silverMid, cantedFin(s, [
      [0.36, 1.00, 0.06, 1.44, 0.054],
      [0.70, 1.22, 0.42, 1.56, 0.040],
      [1.04, 1.44, 0.78, 1.66, 0.024],
      [1.22, 1.54, 0.98, 1.70, 0.010]
    ], 8));
    plate(titanium, gunmetal, cantedFin(s, [
      [0.36, 1.00, 0.92, 1.52, 0.042],
      [0.70, 1.22, 1.12, 1.62, 0.032],
      [1.04, 1.44, 1.32, 1.70, 0.020],
      [1.20, 1.53, 1.42, 1.73, 0.008]
    ], 6));
    // Crisp silver-titanium leading edge bevel along inner V-fin
    plate(armor, silverLight, piping([[s * 1.01, 0.42, 0.14], [s * 1.27, 0.80, 0.56], [s * 1.52, 1.18, 1.00]], 0.022, 8));

    // Outer rear tail fin rising from aft strut shoulder
    plate(armor, silverMid, cantedFin(s, [
      [0.14, 1.88, 1.18, 2.16, 0.044],
      [0.44, 2.02, 1.44, 2.24, 0.032],
      [0.72, 2.16, 1.70, 2.32, 0.018],
      [0.84, 2.22, 1.86, 2.34, 0.008]
    ], 8));
    plate(lamps, crimson, ellipsoid(s * 2.22, 0.82, 2.28, 0.028, 0.028, 0.045, 6, 6));

    // 4G. UNDERWING TWIN HEAVY AUTOCANNON PODS + OUTBOARD MISSILE RAILS + TWIN REAR MAIN ENGINE NACELLES
    // Sleek underwing weapon nacelle & twin forward-protruding heavy rotary barrels
    plate(titanium, gunmetal, loft([
      [-0.36, s * 2.02, 0.14, -0.14, 0.09, 0.10, 0.72],
      [0.15, s * 2.02, 0.22, -0.15, 0.12, 0.13, 0.74],
      [0.88, s * 2.02, 0.18, -0.14, 0.10, 0.11, 0.78]
    ], 14));
    [-0.12, 0.12].forEach((bOff) => {
      plate(titanium, obsidian, new THREE.CylinderGeometry(0.036, 0.044, 1.18, 8).rotateX(Math.PI / 2).translate(s * 2.02 + bOff, -0.16, -0.68));
      plate(titanium, silverMid, new THREE.CylinderGeometry(0.046, 0.046, 0.16, 8).rotateX(Math.PI / 2).translate(s * 2.02 + bOff, -0.16, -1.24));
    });
    // Outboard underwing tactical missile rails (visible beneath outer wings in artwork!)
    for (const mx of [2.62, 2.98]) {
      const mz = 0.62 + (mx - 2.62) * 0.45;
      plate(titanium, obsidian, loft([
        [mz - 0.58, s * mx, 0.012, -0.14, 0.012, 0.012],
        [mz - 0.36, s * mx, 0.055, -0.14, 0.055, 0.055],
        [mz + 0.34, s * mx, 0.055, -0.14, 0.055, 0.055]
      ], 10));
    }

    // Twin heavy main engine nacelles + Noctis-style machined NOS nozzles
    plate(armor, silverMid, loft([
      [1.48, s * 0.64, 0.32, 0.14, 0.26, 0.24, 0.86],
      [1.92, s * 0.64, 0.36, 0.14, 0.29, 0.26, 0.88],
      [2.28, s * 0.64, 0.34, 0.14, 0.28, 0.25, 0.90]
    ], 22));
    addNosNozzleParts(
      plate,
      { alloy: titanium, lamps },
      [s * 0.64, 0.14, 2.58],
      0.245,
      { gunmetal: obsidian, titanium: silverMid, ring: cyan, core: ice }
    );

    // Secondary outboard auxiliary thruster pod + machined NOS nozzle
    plate(titanium, gunmetal, loft([
      [1.68, s * 1.82, 0.20, 0.06, 0.14, 0.14, 0.86],
      [2.16, s * 1.82, 0.18, 0.06, 0.13, 0.13, 0.90],
      [2.36, s * 1.82, 0.14, 0.06, 0.10, 0.10, 0.94]
    ], 16));
    addNosNozzleParts(
      plate,
      { alloy: titanium, lamps },
      [s * 1.82, 0.06, 2.33],
      0.13,
      { gunmetal, titanium: silverMid, ring: cyan, core: ice }
    );
  }

  // Merge all static hull geometry per material for crisp low-draw-call rendering
  for (const [mat, pieces] of batches) {
    const label =
      mat === armor ? 'Valkyrie titanium armor'
      : mat === titanium ? 'Valkyrie gunmetal trim & cannons'
      : mat === carbon ? 'Valkyrie chassis & intakes'
      : 'Valkyrie tactical lighting';
    component(label, mergeGeometries(pieces), mat);
  }

  // 5. NOCTIS-STYLE 4-FIN VOLUMETRIC NOS PLASMA + VAPOR WAKE
  const afterburnerMat = createVolumetricNosPlumeMaterial({
    outer: [0.05, 0.42, 0.98],
    mid: [0.09, 0.78, 1.0],
    core: [0.95, 0.99, 1.0],
    vapor: [0.35, 0.62, 0.84]
  });

  const mainJets = [];
  const auxJets = [];
  for (const s of [-1, 1]) {
    const jet = createRadialPlumeMesh(0.245, 3.55, afterburnerMat, `${s < 0 ? 'Port' : 'Starboard'} main plasma plume`);
    jet.position.set(s * 0.64, 0.14, 2.63);
    ship.add(jet);
    mainJets.push(jet);

    const auxJet = createRadialPlumeMesh(0.13, 2.15, afterburnerMat, `${s < 0 ? 'Port' : 'Starboard'} aux plasma plume`);
    auxJet.position.set(s * 1.82, 0.06, 2.38);
    ship.add(auxJet);
    auxJets.push(auxJet);
  }

  const nosWake = createNosParticleWake(
    [
      { x: -0.64, y: 0.14, z: 2.75, travel: 3.1 },
      { x: 0.64, y: 0.14, z: 2.75, travel: 3.1 },
      { x: -1.82, y: 0.06, z: 2.45, travel: 2.3 },
      { x: 1.82, y: 0.06, z: 2.45, travel: 2.3 }
    ],
    0x9cf2ff,
    20,
    0.14
  );
  ship.add(nosWake.points);

  const engineLight = new THREE.PointLight(0x20c8ff, 3.2, 12);
  engineLight.position.set(0, 0.45, 2.7);
  ship.add(engineLight);

  // Smooth frame-coherent system updates (same architectural contract as Noctis, Lumina & Sovereign)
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

    for (let i = 0; i < mainJets.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 30 + i * 2.2);
      const width = 0.88 + 0.28 * throttle + 0.14 * charge;
      mainJets[i].scale.set(width, width, (0.78 + 0.68 * throttle + 0.38 * charge) * flicker);
    }
    for (let i = 0; i < auxJets.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 34 + i * 1.7);
      const width = 0.86 + 0.26 * throttle + 0.12 * charge;
      auxJets[i].scale.set(width, width, (0.76 + 0.64 * throttle + 0.34 * charge) * flicker);
    }
    nosWake.update(elapsed, throttle, charge);

    rotorPhase += dt * (2.6 + 8.5 * throttle);
    for (let i = 0; i < intakeRotors.length; i++) {
      intakeRotors[i].rotation.z = (i === 0 ? -1 : 1) * rotorPhase;
    }

    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.2);
    lamps.color.setScalar(1.0 + 0.06 * pulse + charge * (0.24 + 0.14 * Math.sin(elapsed * 12)));
    armor.emissiveIntensity = charge * (0.07 + 0.04 * pulse);
    engineLight.intensity = 2.6 + throttle * 1.7 + charge * 1.2;
  };
  ship.userData.updateSystems(0);

  return ship;
}

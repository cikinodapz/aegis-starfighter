import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { airfoilWing, loft } from './ShipGeometry.js';
import {
  addNosNozzleParts,
  createRadialPlumeMesh,
  createVolumetricNosPlumeMaterial
} from './ThrusterVFX.js';

const TAU = 2 * Math.PI;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const curve = (points) => new THREE.CatmullRomCurve3(points);

// Four-strip beveled armor strake with a rolled-under lip. rows = [z, ix, iy, cx, cy, ox, oy]
function strake(side, rows) {
  const positions = [], indices = [];
  for (let edge = 0; edge < 4; edge++) {
    const strip = positions.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [z, ix, iy, cx, cy, ox, oy] = rows[i];
      const lipY = Math.min(iy, oy) - Math.min(0.10, Math.max(0.015, (ox - ix) * 0.20));
      const section = [[ix, iy], [cx, cy], [ox, oy], [cx, lipY]];
      const [ax, ay] = section[edge], [bx, by] = section[(edge + 1) % 4];
      positions.push(side * ax, ay, z, side * bx, by, z);
      if (i === 0) continue;
      const a = strip + (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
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

// Outward-canted vertical stabilizer. stations = [y, xAbs, zLead, zTrail, halfThick]
function cantedFin(side, stations, chordSteps = 10) {
  const profileCount = chordSteps * 2;
  const positions = [], indices = [];

  for (let i = 0; i < stations.length; i++) {
    const [y, xAbs, zLead, zTrail, halfThick] = stations[i];
    const chord = zTrail - zLead;
    for (let j = 0; j < profileCount; j++) {
      const outer = j < chordSteps;
      const u = outer ? j / chordSteps : 1 - (j - chordSteps) / chordSteps;
      const halfT = 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1036 * u * u * u * u);
      const tNorm = Math.max(0, halfT);
      const z = zLead + chord * u;
      positions.push(side * (xAbs + (outer ? halfThick * tNorm : -halfThick * tNorm)), y, z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < profileCount; j++) {
      const nextJ = (j + 1) % profileCount;
      const a = i * profileCount + j, aNext = i * profileCount + nextJ;
      const b = (i + 1) * profileCount + j, bNext = (i + 1) * profileCount + nextJ;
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
      const a = endIdx * profileCount + j, b = endIdx * profileCount + nextJ;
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

// Razor-sharp PCB inlay: prism segments between waypoints plus octagonal node pads at
// every corner so the 45/90 degree jogs read as authentic etched circuitry.
function miteredCircuit(points, radius = 0.015, nodeRadius = 0.030) {
  const up = vec(0, 1, 0);
  const parts = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = vec(...points[i]);
    const b = vec(...points[i + 1]);
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) continue;
    const seg = new THREE.CylinderGeometry(radius, radius, len, 6, 1);
    seg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    seg.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(seg);
  }
  for (let i = 0; i < points.length; i++) {
    const pad = new THREE.CylinderGeometry(nodeRadius, nodeRadius, radius * 1.6, 8, 1);
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dir = vec(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]);
    if (dir.lengthSq() > 1e-8) {
      pad.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    }
    pad.translate(points[i][0], points[i][1], points[i][2]);
    parts.push(pad);
  }
  return mergeGeometries(parts);
}

/**
 * Ship 5: AETHER ARC-LANCE
 * Twin-prong arc-rail interceptor matching public/assets/ship_aether.jpg:
 * - Cobalt/steel twin spear-prongs bridged by a chined central fuselage with a
 *   recessed forward reactor mouth and an additive plasma wash spilling between the prongs
 * - Faceted cockpit pod with a dual-pane framed smoked canopy, mullioned arches, and an
 *   instrumented interior
 * - Twin heavy outer flank rail-cannons with machined cooling rings, accelerator channels
 *   and animated starburst muzzle flares
 * - Swept cambered delta wings, wingtip needle lances, four underwing ordnance pods
 * - Twin ribbed cylindrical engine nacelles with louvered intakes, spinning 12-blade
 *   turbines, stepped petal nozzles and spark-filled exhaust trails
 * - Tall outward-canted twin tail fins plus lower rear anhedral stabilizer winglets
 * - Mitered glowing cyan circuit-vein network, crackling lightning rig and custom GLSL
 */
export function buildAetherMesh() {
  const ship = new THREE.Group();
  ship.name = 'AETHER ARC-LANCE';
  ship.scale.setScalar(0.78);

  const cobaltBright = 0x5c8ad0;
  const cobaltMid = 0x2f5088;
  const cobaltDeep = 0x1c3159;
  const steelBright = 0x829ec4;
  const gunmetal = 0x3b4860;
  const obsidian = 0x0e1628;
  const matteDark = 0x070b14;
  const cyanCore = 0x00f4ff;
  const cyanElectric = 0x24c6ff;
  const iceWhite = 0xe2ffff;

  // 1. ARMOR (MeshPhysicalMaterial) — studio reflection bands, cobalt specular, cyan Fresnel rim
  const armor = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 0.90,
    clearcoatRoughness: 0.13,
    emissive: 0x00c8ff,
    emissiveIntensity: 0
  });
  armor.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float upperBand = 1.0 - smoothstep(0.020, 0.215, abs(reflected.y + 0.31 * reflected.x - 0.45));
      float lowerBand = 1.0 - smoothstep(0.014, 0.120, abs(reflected.y - 0.29 * reflected.x + 0.12));
      float spec = pow(clamp(dot(normal, normalize(eyeDir + vec3(0.35, 0.85, 0.28))), 0.0, 1.0), 46.0);
      float fresnel = pow(1.0 - clamp(dot(normal, eyeDir), 0.0, 1.0), 2.35);
      vec3 sheenTint = mix(vec3(0.30, 0.46, 0.72), diffuseColor.rgb, 0.56);
      outgoingLight += upperBand * sheenTint * vec3(0.90, 0.96, 1.18)
                     + lowerBand * vec3(0.06, 0.26, 0.52)
                     + spec * vec3(0.28, 0.38, 0.56)
                     + fresnel * vec3(0.04, 0.30, 0.56);
      #include <opaque_fragment>
      `
    );
  };

  // 2. ALLOY (MeshStandardMaterial) — brushed metallic band for barrels, housings and mullions
  const alloy = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.84,
    roughness: 0.24
  });
  alloy.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float brush = 0.5 + 0.5 * sin((reflected.x * 92.0) + (reflected.y * 17.0));
      float band = 1.0 - smoothstep(0.030, 0.235, abs(reflected.y + 0.24 * reflected.x - 0.40));
      outgoingLight += band * diffuseColor.rgb * vec3(0.62, 0.74, 0.96)
                     + brush * band * diffuseColor.rgb * 0.22;
      #include <opaque_fragment>
      `
    );
  };

  // 3. CARBON — matte structural composite for keels, slots and intake bays
  const carbon = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.32,
    roughness: 0.56
  });

  // 4. CIRCUIT — animated electric-cyan energy pulse traveling rear -> nose through the veins
  const circuitMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, throttle: { value: 0.35 }, ult: { value: 0 } },
    toneMapped: false,
    vertexShader: `
      attribute vec3 color;
      varying vec3 vCol, vLocalPos;
      void main() {
        vCol = color;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vCol, vLocalPos;
      uniform float time, throttle, ult;
      void main() {
        float wave = pow(0.5 + 0.5 * sin(vLocalPos.z * 2.2 + abs(vLocalPos.x) * 1.1 + time * mix(4.5, 11.0, max(throttle, ult))), 5.0);
        float shimmer = 0.5 + 0.5 * sin(vLocalPos.z * 31.0 - time * 12.0 + vLocalPos.x * 23.0);
        float boostGlow = 1.0 + 0.38 * wave + throttle * 0.25 + ult * 0.75 + shimmer * 0.10;
        vec3 col = mix(vCol, vec3(0.86, 1.0, 1.0), wave * (0.28 + 0.36 * ult));
        col = mix(col, vec3(1.0), ult * wave * 0.30);
        gl_FragColor = vec4(col * boostGlow, 1.0);
      }
    `
  });

  // 5. LAMPS — static hot cores (reactor, muzzles, thruster rings, cockpit HUD)
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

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

  // ---------------------------------------------------------------------------
  // A. CENTRAL FUSELAGE, KEEL & FORWARD REACTOR MOUTH
  // ---------------------------------------------------------------------------
  plate(armor, cobaltMid, loft([
    [-1.80, 0, 0.22, 0.02, 0.16, 0.14, 0.70],
    [-1.20, 0, 0.48, 0.05, 0.28, 0.20, 0.72],
    [-0.40, 0, 0.70, 0.08, 0.32, 0.24, 0.74],
    [0.60, 0, 0.86, 0.09, 0.34, 0.26, 0.76],
    [1.45, 0, 0.84, 0.08, 0.30, 0.24, 0.80],
    [2.15, 0, 0.62, 0.05, 0.22, 0.18, 0.86]
  ], 26));
  // Chined cobalt top deck catching the key light along the spine
  plate(armor, cobaltBright, loft([
    [-1.62, 0, 0.14, 0.20, 0.08, 0.03, 0.66],
    [-0.90, 0, 0.36, 0.30, 0.13, 0.04, 0.68],
    [0.10, 0, 0.52, 0.34, 0.15, 0.05, 0.72],
    [0.95, 0, 0.50, 0.33, 0.14, 0.05, 0.76],
    [1.62, 0, 0.34, 0.28, 0.10, 0.04, 0.82]
  ], 20));

  // Carbon underbelly keel that ties the two prongs together
  plate(carbon, matteDark, loft([
    [-1.60, 0, 0.06, -0.20, 0.05, 0.05, 0.70],
    [-1.00, 0, 0.28, -0.24, 0.10, 0.10, 0.72],
    [-0.10, 0, 0.50, -0.26, 0.14, 0.13, 0.74],
    [0.90, 0, 0.58, -0.24, 0.14, 0.13, 0.78],
    [1.85, 0, 0.44, -0.20, 0.10, 0.09, 0.84],
    [2.20, 0, 0.20, -0.16, 0.05, 0.05, 0.88]
  ], 18));
  // Ventral cyan conduit strip + ice-white sensor core
  plate(lamps, cyanElectric, piping([[0, -0.30, -1.30], [0, -0.36, -0.40], [0, -0.36, 0.60], [0, -0.31, 1.80]], 0.022, 16));
  plate(lamps, iceWhite, piping([[0, -0.32, -1.10], [0, -0.38, -0.30], [0, -0.37, 0.70]], 0.010, 14));

  // Forward recessed reactor mouth at z = -1.76, framed in beveled gunmetal cowling
  plate(alloy, gunmetal, new THREE.BoxGeometry(0.88, 0.10, 0.16).translate(0, 0.21, -1.74));
  plate(alloy, gunmetal, new THREE.BoxGeometry(0.88, 0.10, 0.16).translate(0, -0.17, -1.74));
  plate(alloy, gunmetal, new THREE.BoxGeometry(0.11, 0.42, 0.16).translate(-0.435, 0.02, -1.74));
  plate(alloy, gunmetal, new THREE.BoxGeometry(0.11, 0.42, 0.16).translate(0.435, 0.02, -1.74));
  plate(alloy, steelBright, new THREE.BoxGeometry(0.80, 0.030, 0.10).translate(0, 0.255, -1.80));
  // Deep dark recess with blazing reactor core bars
  plate(carbon, matteDark, new THREE.BoxGeometry(0.72, 0.30, 0.20).translate(0, 0.02, -1.66));
  for (const ox of [-0.19, 0, 0.19]) {
    plate(lamps, cyanCore, new THREE.BoxGeometry(0.085, 0.215, 0.045).translate(ox, 0.02, -1.70));
  }
  plate(lamps, iceWhite, new THREE.BoxGeometry(0.53, 0.055, 0.035).translate(0, 0.02, -1.69));
  plate(carbon, obsidian, new THREE.BoxGeometry(0.66, 0.028, 0.03).translate(0, 0.115, -1.69));
  plate(carbon, obsidian, new THREE.BoxGeometry(0.66, 0.028, 0.03).translate(0, -0.075, -1.69));

  // ---------------------------------------------------------------------------
  // B. FACETED COCKPIT POD, FRAMED CANOPY & INTERIOR
  // ---------------------------------------------------------------------------
  // Stepped sloped cobalt nose brow hood overlapping the reactor mouth
  plate(armor, cobaltBright, loft([
    [-1.74, 0, 0.10, 0.20, 0.06, 0.05, 0.66],
    [-1.50, 0, 0.26, 0.26, 0.12, 0.06, 0.68],
    [-1.28, 0, 0.34, 0.30, 0.14, 0.06, 0.70],
    [-1.10, 0, 0.38, 0.33, 0.13, 0.05, 0.72]
  ], 20));
  plate(carbon, obsidian, new THREE.BoxGeometry(0.52, 0.05, 0.30).translate(0, 0.20, -1.46));

  const canopyStations = [
    [-1.16, 0, 0.10, 0.34, 0.10, 0.02, 0.86],
    [-0.90, 0, 0.28, 0.34, 0.26, 0.03, 0.84],
    [-0.50, 0, 0.38, 0.34, 0.38, 0.03, 0.82],
    [0.00, 0, 0.40, 0.35, 0.42, 0.03, 0.82],
    [0.36, 0, 0.32, 0.35, 0.34, 0.03, 0.84],
    [0.62, 0, 0.14, 0.35, 0.14, 0.02, 0.88]
  ];
  // Opaque cockpit floor stops at the sill so the pilot stays visible under the glass
  plate(carbon, matteDark, loft(canopyStations.map(([z, x, w, y, , bottom]) => [z, x, w * 0.94, y, 0.016, bottom, 0.86]), 16));

  const canopyGlass = component('Aether framed canopy', loft(canopyStations, 24, true), new THREE.ShaderMaterial({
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
        float rim = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 2.25);
        vec3 r = reflect(-eye, n);
        float streakA = 1.0 - smoothstep(0.012, 0.098, abs(r.y - 0.46 + 0.27 * r.x));
        float streakB = 1.0 - smoothstep(0.007, 0.042, abs(r.y - 0.68 + 0.22 * r.x));
        vec3 glass = mix(vec3(0.014, 0.038, 0.104), vec3(0.05, 0.34, 0.86), max(rim * 0.92, streakA));
        glass = mix(glass, vec3(0.72, 0.92, 1.0), max(streakB, rim * rim));
        gl_FragColor = vec4(glass, min(0.84, 0.20 + 0.46 * rim + 0.26 * streakA + 0.36 * streakB));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  canopyGlass.renderOrder = 2;

  // Crisp alloy canopy mullions: side sills, longitudinal center-bar, two transverse arches
  function canopySection(z) {
    for (let i = 0; i < canopyStations.length - 1; i++) {
      const [z0, , w0, y0, t0] = canopyStations[i];
      const [z1, , w1, y1, t1] = canopyStations[i + 1];
      if (z >= z0 && z <= z1) {
        const k = (z - z0) / (z1 - z0);
        return {
          w: THREE.MathUtils.lerp(w0, w1, k),
          y: THREE.MathUtils.lerp(y0, y1, k),
          crown: THREE.MathUtils.lerp(t0, t1, k)
        };
      }
    }
    const last = canopyStations[canopyStations.length - 1];
    return { w: last[2], y: last[3], crown: last[4] };
  }
  const canopySpine = [-1.12, -0.86, -0.50, -0.10, 0.28, 0.58];
  for (const s of [-1, 1]) {
    plate(alloy, gunmetal, piping(canopySpine.map((z) => {
      const sec = canopySection(z);
      return [s * (sec.w + 0.008), sec.y + 0.006, z];
    }), 0.024, 18));
  }
  plate(alloy, steelBright, piping(canopySpine.map((z) => {
    const sec = canopySection(z);
    return [0, sec.y + sec.crown + 0.008, z];
  }), 0.020, 18));
  for (const archZ of [-0.62, 0.16]) {
    const sec = canopySection(archZ);
    const arch = [];
    for (let i = 0; i <= 10; i++) {
      const a = 0.10 + (Math.PI - 0.20) * (i / 10);
      arch.push([Math.cos(a) * (sec.w + 0.010), sec.y + Math.sin(a) * (sec.crown + 0.010), archZ]);
    }
    plate(alloy, gunmetal, piping(arch, 0.019, 16, 5));
  }
  plate(carbon, obsidian, new THREE.BoxGeometry(0.60, 0.055, 0.15).translate(0, 0.40, -1.10));

  // Interior: bucket seat, reclined pilot with cyan visor, twin instrument bars
  plate(alloy, gunmetal, ellipsoid(0, 0.36, -0.42, 0.20, 0.16, 0.24, 12, 8));
  plate(carbon, obsidian, ellipsoid(0, 0.52, -0.30, 0.17, 0.20, 0.13, 12, 8));
  plate(alloy, steelBright, ellipsoid(0, 0.62, -0.40, 0.095, 0.105, 0.10, 12, 8));
  plate(lamps, cyanCore, ellipsoid(0, 0.63, -0.47, 0.070, 0.036, 0.045, 10, 7));
  plate(alloy, gunmetal, ellipsoid(0, 0.44, -0.16, 0.20, 0.13, 0.16, 12, 8));
  plate(lamps, cyanCore, new THREE.BoxGeometry(0.30, 0.022, 0.018).translate(0, 0.42, -0.62));
  plate(lamps, iceWhite, new THREE.BoxGeometry(0.16, 0.014, 0.016).translate(0, 0.38, -0.66));

  // Aft dorsal spine cowling nestled between the engine nacelles + status chevrons
  plate(armor, cobaltMid, loft([
    [0.55, 0, 0.26, 0.40, 0.14, 0.06, 0.72],
    [1.10, 0, 0.34, 0.44, 0.16, 0.06, 0.74],
    [1.70, 0, 0.30, 0.38, 0.14, 0.05, 0.78],
    [2.15, 0, 0.20, 0.30, 0.09, 0.04, 0.84]
  ], 20));
  for (let i = 0; i < 3; i++) {
    plate(lamps, i === 1 ? iceWhite : cyanElectric, new THREE.BoxGeometry(0.20, 0.028, 0.022).translate(0, 0.575 - i * 0.012, 0.86 + i * 0.30));
  }

  // ---------------------------------------------------------------------------
  // C. TWIN LONG FORWARD SPEAR-PRONGS (port / starboard)
  // ---------------------------------------------------------------------------
  const rotorBlades = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      0.06, -0.030, -0.030, 0.30, 0.050, -0.020, 0.345, 0.130, 0.0, 0.285, 0.130, -0.020, 0.090, 0.040, -0.035
    ], 3));
    g.setIndex([0, 1, 4, 1, 2, 3, 1, 3, 4]);
    g.computeVertexNormals();
    rotorBlades.push(tint(g.rotateZ((i * TAU) / 12), i % 3 === 0 ? 0x6c8ab4 : 0x22324a));
  }
  const rotorGeometry = mergeGeometries(rotorBlades);
  const intakeRotors = [];

  const jets = [];
  const muzzleFlares = [];

  // Shared animated plasma materials: inner rail-slot ribbon, muzzle starburst, exhaust plume
  const trenchArcMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, throttle: { value: 0 }, ult: { value: 0 } },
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
      uniform float time, throttle, ult;
      void main() {
        float along = vUv.x;
        float across = abs(vUv.y * 2.0 - 1.0);
        float travel = fract(along * 2.4 - time * mix(1.6, 4.2, max(throttle, ult)));
        float crackle = pow(0.5 + 0.5 * sin(along * 74.0 + time * 26.0 + sin(along * 21.0 - time * 9.0) * 3.4), 3.0);
        float pulse = pow(0.5 + 0.5 * sin(travel * 12.566371), 6.0);
        float body = 1.0 - smoothstep(0.30, 1.0, across);
        float hot = 1.0 - smoothstep(0.0, 0.42 + 0.28 * crackle, across);
        vec3 col = mix(vec3(0.02, 0.46, 1.0), vec3(0.34, 1.0, 1.0), body);
        col = mix(col, vec3(0.94, 1.0, 1.0), hot * (0.55 + 0.45 * pulse));
        float alpha = (0.24 * body + 0.72 * hot) * (0.62 + 0.38 * crackle) * (0.55 + 0.65 * pulse) * (0.72 + 0.42 * throttle + 0.55 * ult);
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });

  const muzzleFlareMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, throttle: { value: 0 }, ult: { value: 0 } },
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
      uniform float time, throttle, ult;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x + 1e-5);
        float halo = exp(-r * r * 6.4) * (1.0 - smoothstep(0.55, 1.0, r));
        float core = exp(-r * r * 26.0);
        float spikes = exp(-abs(p.x) * 13.0) * exp(-abs(p.y) * 2.4) + exp(-abs(p.y) * 13.0) * exp(-abs(p.x) * 2.4);
        float ripple = exp(-pow((r - 0.52) * 15.0, 2.0)) * (0.5 + 0.5 * cos(a * 6.0 - time * 13.0));
        float power = 0.78 + 0.30 * throttle + 0.62 * ult;
        vec3 col = mix(vec3(0.0, 0.62, 1.0), vec3(0.62, 1.0, 1.0), clamp(core + spikes * 0.45, 0.0, 1.0));
        float alpha = (0.40 * halo + 0.90 * core + 0.46 * spikes + 0.36 * ripple) * (1.0 - smoothstep(0.80, 1.0, r)) * power;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `
  });

  const afterburnerMat = createVolumetricNosPlumeMaterial({
    outer: [0.03, 0.38, 0.98],
    mid: [0.06, 0.86, 1.0],
    core: [0.96, 1.0, 1.0],
    vapor: [0.30, 0.60, 0.86]
  });

  for (const s of [-1, 1]) {
    // 1. Upper beveled armor strake with a sharp central ridge
    plate(armor, cobaltBright, strake(s, [
      [-4.62, 0.800, 0.000, 0.855, 0.045, 0.910, 0.000],
      [-3.90, 0.720, 0.020, 0.800, 0.110, 0.900, 0.030],
      [-3.10, 0.640, 0.020, 0.800, 0.170, 0.980, 0.030],
      [-2.30, 0.580, 0.020, 0.840, 0.220, 1.100, 0.020],
      [-1.50, 0.560, 0.010, 0.900, 0.260, 1.240, 0.010],
      [-0.60, 0.560, 0.010, 0.940, 0.280, 1.320, 0.000],
      [0.40, 0.560, 0.010, 0.950, 0.280, 1.340, 0.000],
      [1.15, 0.600, 0.000, 0.940, 0.240, 1.260, 0.000]
    ]));
    // 2. Lower beveled alloy under-sponson giving the prong real wedge thickness
    plate(alloy, gunmetal, strake(s, [
      [-4.50, 0.800, -0.020, 0.850, -0.050, 0.900, -0.080],
      [-3.60, 0.700, -0.030, 0.800, -0.100, 0.920, -0.140],
      [-2.40, 0.620, -0.030, 0.820, -0.140, 1.040, -0.200],
      [-1.20, 0.560, -0.030, 0.860, -0.160, 1.180, -0.220],
      [0.00, 0.560, -0.030, 0.900, -0.160, 1.240, -0.220],
      [1.15, 0.600, -0.020, 0.880, -0.140, 1.180, -0.180]
    ]));
    // 3. Outer flank bevel skirt
    plate(armor, cobaltMid, strake(s, [
      [-4.30, 0.900, 0.030, 0.960, 0.020, 1.020, -0.030],
      [-3.20, 0.980, 0.040, 1.060, 0.030, 1.140, -0.040],
      [-2.00, 1.100, 0.030, 1.200, 0.020, 1.300, -0.050],
      [-0.80, 1.200, 0.020, 1.300, 0.010, 1.400, -0.060],
      [0.60, 1.220, 0.020, 1.320, 0.010, 1.420, -0.060],
      [1.15, 1.120, 0.010, 1.200, 0.000, 1.280, -0.050]
    ]));
    // Sharp steel nose cap on the spear tip
    plate(alloy, steelBright, strake(s, [
      [-4.62, 0.805, -0.010, 0.855, 0.045, 0.905, -0.010],
      [-4.20, 0.770, 0.010, 0.830, 0.085, 0.890, 0.010]
    ]));

    // 4. Inner rail-slot accelerator trench facing the central channel
    plate(carbon, matteDark, new THREE.BoxGeometry(0.055, 0.235, 1.82).translate(s * 0.545, 0.055, -2.735));
    for (let i = 0; i < 6; i++) {
      plate(alloy, gunmetal, new THREE.BoxGeometry(0.075, 0.265, 0.055).translate(s * 0.548, 0.055, -3.50 + i * 0.335));
    }
    plate(alloy, steelBright, new THREE.BoxGeometry(0.040, 0.045, 1.80).translate(s * 0.520, 0.185, -2.735));
    plate(alloy, steelBright, new THREE.BoxGeometry(0.040, 0.045, 1.80).translate(s * 0.520, -0.075, -2.735));

    const ribbon = component(
      `${s < 0 ? 'Port' : 'Starboard'} inner rail-slot plasma ribbon`,
      new THREE.PlaneGeometry(1.80, 0.150).rotateY(Math.PI / 2).translate(s * 0.512, 0.055, -2.735),
      trenchArcMat
    );
    ribbon.renderOrder = 1;

    // 5. Twin heavy outer flank rail-cannons: armored breech + multi-stage barrel
    plate(armor, cobaltDeep, loft([
      [-1.95, s * 1.38, 0.16, -0.02, 0.16, 0.15, 0.80],
      [-1.55, s * 1.38, 0.23, -0.02, 0.22, 0.20, 0.85],
      [-1.22, s * 1.38, 0.21, -0.02, 0.20, 0.18, 0.88],
      [-0.95, s * 1.38, 0.14, -0.02, 0.14, 0.12, 0.90]
    ], 18));
    plate(alloy, gunmetal, new THREE.CylinderGeometry(0.115, 0.135, 2.52, 14).rotateX(Math.PI / 2).translate(s * 1.44, -0.02, -2.26));
    for (let i = 0; i < 5; i++) {
      plate(carbon, matteDark, new THREE.TorusGeometry(0.148, 0.026, 6, 18).translate(s * 1.44, -0.02, -1.62 - i * 0.435));
    }
    plate(carbon, obsidian, new THREE.BoxGeometry(0.048, 0.170, 1.86).translate(s * 1.44, 0.115, -2.40));
    plate(carbon, obsidian, new THREE.BoxGeometry(0.048, 0.150, 1.86).translate(s * 1.44, -0.150, -2.40));
    plate(lamps, cyanElectric, new THREE.BoxGeometry(0.026, 0.052, 1.80).translate(s * 1.312, -0.02, -2.40));
    plate(alloy, steelBright, new THREE.TorusGeometry(0.128, 0.022, 7, 20).translate(s * 1.44, -0.02, -3.47));
    plate(carbon, matteDark, ellipsoid(s * 1.44, -0.02, -3.50, 0.115, 0.115, 0.065, 12, 8));
    plate(lamps, iceWhite, ellipsoid(s * 1.44, -0.02, -3.53, 0.060, 0.060, 0.040, 10, 7));

    // 6. Swept cambered delta wing
    plate(armor, cobaltDeep, airfoilWing(s, [
      [1.15, -0.50, 1.36, 0.02, 0.160, 0.130, 0.030],
      [1.90, -0.10, 1.42, 0.02, 0.140, 0.110, 0.028],
      [2.80, 0.36, 1.46, 0.02, 0.110, 0.085, 0.024],
      [3.60, 0.66, 1.49, 0.03, 0.080, 0.060, 0.018],
      [4.24, 0.82, 1.50, 0.03, 0.055, 0.042, 0.012]
    ], 12));
    // Stepped cobalt armor strakes on top of the wing + gunmetal leading cuff
    plate(armor, cobaltBright, strake(s, [
      [-0.20, 1.20, 0.100, 1.90, 0.145, 2.70, 0.120],
      [0.30, 1.30, 0.110, 2.10, 0.145, 3.20, 0.105],
      [0.80, 1.45, 0.100, 2.40, 0.125, 3.60, 0.095],
      [1.16, 1.60, 0.090, 2.60, 0.110, 3.90, 0.085]
    ]));
    plate(alloy, gunmetal, piping([
      [s * 1.22, 0.055, -0.34],
      [s * 2.10, 0.050, 0.06],
      [s * 3.00, 0.055, 0.44],
      [s * 4.00, 0.060, 0.72]
    ], 0.032, 16));
    plate(lamps, cyanElectric, piping([
      [s * 1.30, 0.150, 1.24],
      [s * 2.30, 0.130, 1.32],
      [s * 3.40, 0.100, 1.40]
    ], 0.014, 12));

    // 7. Wingtip needle stabilizer lance with glowing tip beacons
    plate(armor, cobaltMid, loft([
      [0.08, s * 4.28, 0.012, 0.020, 0.012, 0.012, 0.90],
      [0.60, s * 4.28, 0.055, 0.020, 0.055, 0.050, 0.82],
      [1.20, s * 4.28, 0.065, 0.020, 0.060, 0.055, 0.82],
      [1.92, s * 4.28, 0.020, 0.020, 0.020, 0.018, 0.90]
    ], 12));
    plate(lamps, cyanCore, ellipsoid(s * 4.28, 0.02, 0.10, 0.026, 0.026, 0.030, 8, 6));
    plate(lamps, iceWhite, ellipsoid(s * 4.28, 0.02, 1.94, 0.024, 0.024, 0.026, 8, 6));

    // 8. Four underwing ordnance pods (2 per wing) with cyan seeker bands
    for (const px of [2.42, 3.10]) {
      plate(carbon, obsidian, new THREE.BoxGeometry(0.070, 0.150, 0.30).translate(s * px, -0.085, 0.62));
      plate(alloy, cobaltDeep, new THREE.CylinderGeometry(0.075, 0.092, 0.66, 10).rotateX(Math.PI / 2).translate(s * px, -0.22, 0.42));
      plate(alloy, gunmetal, new THREE.ConeGeometry(0.078, 0.22, 10).rotateX(-Math.PI / 2).translate(s * px, -0.22, -0.03));
      plate(lamps, cyanElectric, new THREE.TorusGeometry(0.080, 0.012, 6, 14).translate(s * px, -0.22, 0.16));
      plate(carbon, matteDark, new THREE.BoxGeometry(0.020, 0.230, 0.20).translate(s * px, -0.22, 0.66));
      plate(carbon, matteDark, new THREE.BoxGeometry(0.230, 0.020, 0.20).translate(s * px, -0.22, 0.66));
      plate(lamps, iceWhite, ellipsoid(s * px, -0.22, 0.72, 0.036, 0.036, 0.020, 8, 6));
    }

    // 9. Massive ribbed cylindrical engine nacelle with louvered intake & turbine
    plate(armor, cobaltMid, loft([
      [0.12, s * 0.96, 0.30, 0.22, 0.30, 0.28, 0.94],
      [0.70, s * 0.96, 0.38, 0.22, 0.38, 0.34, 0.96],
      [1.45, s * 0.96, 0.40, 0.22, 0.40, 0.36, 0.96],
      [2.05, s * 0.96, 0.36, 0.22, 0.36, 0.33, 0.96],
      [2.20, s * 0.96, 0.31, 0.22, 0.31, 0.29, 0.96]
    ], 24));
    plate(armor, cobaltBright, loft([
      [0.58, s * 0.96, 0.24, 0.47, 0.10, 0.04, 0.74],
      [1.20, s * 0.96, 0.26, 0.52, 0.11, 0.04, 0.76],
      [1.85, s * 0.96, 0.22, 0.46, 0.09, 0.04, 0.80]
    ], 16));
    plate(alloy, gunmetal, new THREE.TorusGeometry(0.395, 0.042, 8, 22).translate(s * 0.96, 0.22, 0.15));
    plate(carbon, matteDark, new THREE.CylinderGeometry(0.335, 0.335, 0.16, 16).rotateX(Math.PI / 2).translate(s * 0.96, 0.22, 0.22));
    plate(lamps, cyanCore, new THREE.TorusGeometry(0.320, 0.020, 6, 20).translate(s * 0.96, 0.22, 0.30));
    // 5 angled forward louver slats on the upper-front intake hood
    for (let i = 0; i < 5; i++) {
      plate(alloy, steelBright, new THREE.BoxGeometry(0.300, 0.026, 0.085)
        .rotateX(-0.34)
        .translate(s * 0.96, 0.575 - i * 0.014, 0.30 + i * 0.105));
    }
    for (let i = 0; i < 3; i++) {
      plate(alloy, gunmetal, new THREE.TorusGeometry(0.415, 0.032, 8, 22).translate(s * 0.96, 0.22, 0.85 + i * 0.50));
    }
    // Noctis-style machined NOS afterburner nozzle
    plate(carbon, matteDark, loft([
      [2.15, s * 0.96, 0.305, 0.22, 0.305, 0.290, 0.96],
      [2.36, s * 0.96, 0.275, 0.22, 0.275, 0.260, 0.96]
    ], 20));
    addNosNozzleParts(
      plate,
      { alloy, lamps },
      [s * 0.96, 0.22, 2.44],
      0.23,
      { gunmetal: matteDark, titanium: steelBright, ring: cyanCore, core: iceWhite }
    );
    plate(carbon, obsidian, new THREE.BoxGeometry(0.030, 0.055, 0.30).translate(s * 1.24, 0.22, 2.30));

    const rotor = new THREE.Mesh(rotorGeometry, alloy);
    rotor.name = `${s < 0 ? 'Port' : 'Starboard'} intake turbine`;
    rotor.position.set(s * 0.96, 0.22, 0.26);
    rotor.scale.set(0.92, 0.92, 0.92);
    ship.add(rotor);
    intakeRotors.push(rotor);

    // 10. Tall outward-canted twin vertical tail fin
    plate(armor, cobaltMid, cantedFin(s, [
      [0.42, 1.00, 1.05, 2.32, 0.055],
      [0.90, 1.18, 1.28, 2.48, 0.045],
      [1.40, 1.38, 1.52, 2.58, 0.032],
      [1.80, 1.58, 1.76, 2.64, 0.020],
      [2.08, 1.72, 1.96, 2.68, 0.010]
    ], 10));
    plate(alloy, steelBright, piping([
      [s * 1.00, 0.46, 1.24],
      [s * 1.20, 0.96, 1.40],
      [s * 1.44, 1.52, 1.62],
      [s * 1.66, 1.96, 1.92]
    ], 0.026, 16));
    // Cyan circuit trace riding the outer face of each fin
    plate(circuitMat, cyanElectric, miteredCircuit([
      [s * 1.05, 0.52, 1.60],
      [s * 1.05, 0.52, 2.16],
      [s * 1.26, 1.02, 2.16],
      [s * 1.26, 1.02, 2.44],
      [s * 1.48, 1.56, 2.44]
    ], 0.013, 0.026));

    // 11. Swept lower rear anhedral stabilizer winglet
    plate(armor, cobaltDeep, airfoilWing(s, [
      [1.18, 1.42, 2.30, 0.04, 0.070, 0.050, 0.010],
      [1.70, 1.62, 2.34, 0.00, 0.060, 0.045, 0.010],
      [2.48, 1.88, 2.36, -0.14, 0.040, 0.030, 0.008]
    ], 10));
    plate(lamps, cyanElectric, piping([
      [s * 1.90, -0.030, 2.10],
      [s * 2.20, -0.075, 2.16],
      [s * 2.46, -0.130, 2.22]
    ], 0.012, 10));

    // 12. Mitered glowing circuit-vein network: prong decks, wings, cheeks, cowlings
    plate(circuitMat, cyanElectric, miteredCircuit([
      [s * 0.860, 0.060, -4.20],
      [s * 0.805, 0.125, -3.85],
      [s * 0.805, 0.185, -3.05],
      [s * 0.845, 0.235, -2.25],
      [s * 0.905, 0.275, -1.45],
      [s * 0.945, 0.290, -0.55],
      [s * 0.955, 0.290, 0.45],
      [s * 0.945, 0.255, 1.10]
    ], 0.015, 0.028));
    plate(circuitMat, cyanElectric, miteredCircuit([
      [s * 0.860, 0.205, -2.60],
      [s * 1.040, 0.165, -2.60],
      [s * 1.040, 0.130, -2.34]
    ], 0.012, 0.024));
    plate(circuitMat, cyanCore, miteredCircuit([
      [s * 0.920, 0.285, -0.90],
      [s * 1.120, 0.245, -0.90],
      [s * 1.120, 0.205, -1.26]
    ], 0.012, 0.024));
    plate(circuitMat, cyanElectric, miteredCircuit([
      [s * 0.600, 0.100, -3.60],
      [s * 0.600, 0.120, -2.70],
      [s * 0.600, 0.140, -1.90]
    ], 0.012, 0.023));
    plate(circuitMat, cyanElectric, miteredCircuit([
      [s * 1.250, 0.118, 0.20],
      [s * 2.000, 0.140, 0.52],
      [s * 2.050, 0.140, 0.95],
      [s * 2.600, 0.135, 0.95],
      [s * 3.400, 0.125, 0.95]
    ], 0.014, 0.026));
    plate(circuitMat, cyanCore, miteredCircuit([
      [s * 0.460, 0.300, -1.05],
      [s * 0.560, 0.270, -0.70],
      [s * 0.560, 0.230, -0.18]
    ], 0.011, 0.022));
    plate(circuitMat, cyanElectric, miteredCircuit([
      [s * 0.960, 0.590, 0.38],
      [s * 0.960, 0.605, 1.10],
      [s * 1.180, 0.520, 1.10],
      [s * 1.180, 0.505, 1.62]
    ], 0.012, 0.024));

    // 13. Animated starburst muzzle flare plane pinned to the outer rail-cannon tip
    const flare = component(
      `${s < 0 ? 'Port' : 'Starboard'} rail-cannon muzzle flare`,
      new THREE.PlaneGeometry(1.15, 1.15),
      muzzleFlareMat
    );
    flare.position.set(s * 1.44, -0.02, -3.56);
    flare.renderOrder = 1;
    muzzleFlares.push(flare);

    // 14. Noctis-style 4-fin volumetric shock-diamond & vapor NOS plume
    const jet = createRadialPlumeMesh(0.235, 3.7, afterburnerMat, `${s < 0 ? 'Port' : 'Starboard'} shock-diamond plume`);
    jet.position.set(s * 0.96, 0.22, 2.49);
    ship.add(jet);
    jets.push(jet);
  }


  // Central reactor mouth forward glow wash spilling between the prongs
  const wash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.46, 0.70, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0.02, -2.13),
    trenchArcMat
  );
  wash.name = 'Reactor mouth forward glow wash';
  wash.renderOrder = 1;
  ship.add(wash);

  // 15. GPU exhaust sparks streaming rearward from both nozzles (z = 2.5 -> 7.2)
  const SPARK_COUNT = 56;
  const sparkPositions = new Float32Array(SPARK_COUNT * 3);
  const sparkEnergies = new Float32Array(SPARK_COUNT);
  const sparkHues = new Float32Array(SPARK_COUNT);
  const sparkSizes = new Float32Array(SPARK_COUNT);
  const sparkSeeds = [];
  for (let i = 0; i < SPARK_COUNT; i++) {
    const h1 = Math.abs(Math.sin((i + 1) * 91.7 + 13.3) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin((i + 1) * 173.1 + 41.9) * 29431.7123) % 1;
    const h3 = Math.abs(Math.sin((i + 1) * 257.9 + 7.1) * 19384.2391) % 1;
    sparkSizes[i] = 0.16 + h1 * 0.30;
    sparkHues[i] = h2;
    sparkSeeds.push({
      side: i % 2 === 0 ? -1 : 1,
      phase: h1,
      lane: (h2 - 0.5) * 2.0,
      lift: (h3 - 0.5) * 2.0,
      speed: 0.62 + h3 * 0.85,
      wobble: h1 * TAU
    });
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3).setUsage(THREE.DynamicDrawUsage));
  sparkGeo.setAttribute('energy', new THREE.BufferAttribute(sparkEnergies, 1).setUsage(THREE.DynamicDrawUsage));
  sparkGeo.setAttribute('hue', new THREE.BufferAttribute(sparkHues, 1));
  sparkGeo.setAttribute('size', new THREE.BufferAttribute(sparkSizes, 1));
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { viewportHeight: { value: 720 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      attribute float energy, hue, size;
      uniform float viewportHeight;
      varying float vEnergy, vHue;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * viewportHeight * 0.42 * projectionMatrix[1][1] / max(0.1, -mv.z), 1.2, 14.0);
        vEnergy = energy;
        vHue = hue;
      }
    `,
    fragmentShader: `
      varying float vEnergy, vHue;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = dot(p, p);
        float glow = exp(-r * 3.6) * (1.0 - smoothstep(0.62, 1.0, r));
        float core = exp(-r * 12.0);
        vec3 col = mix(vec3(0.16, 0.86, 1.0), vec3(0.92, 1.0, 1.0), clamp(core + vHue * 0.35, 0.0, 1.0));
        float a = (glow * 0.62 + core * 0.78) * vEnergy;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }
    `
  });
  const exhaustSparks = new THREE.Points(sparkGeo, sparkMat);
  exhaustSparks.name = 'Twin nozzle electric exhaust sparks';
  exhaustSparks.frustumCulled = false;
  exhaustSparks.renderOrder = 1;
  ship.add(exhaustSparks);
  const sparkViewport = new THREE.Vector4();
  exhaustSparks.onBeforeRender = (renderer) => {
    sparkMat.uniforms.viewportHeight.value = renderer.getCurrentViewport(sparkViewport).w;
  };

  // ---------------------------------------------------------------------------
  // D. STATIC PLATE BATCHES, DYNAMIC LIGHTS & LIGHTNING RIG
  // ---------------------------------------------------------------------------
  for (const [mat, pieces] of batches) {
    const label =
      mat === armor ? 'Aether cobalt armor'
      : mat === alloy ? 'Aether machined alloy'
      : mat === carbon ? 'Aether carbon structure'
      : mat === circuitMat ? 'Aether glowing circuit veins'
      : 'Aether reactor & running lights';
    component(label, mergeGeometries(pieces), mat);
  }

  const reactorLight = new THREE.PointLight(0x00f0ff, 2.6, 10);
  reactorLight.position.set(0, 0.25, -2.25);
  ship.add(reactorLight);

  const engineLight = new THREE.PointLight(0x00d8ff, 3.6, 14);
  engineLight.position.set(0, 0.55, 2.6);
  ship.add(engineLight);

  // 8 crackling cyan bolts: 2 per inner prong slot, 3 bridging the forward channel, 1 at the mouth
  const lightningAnchorPairs = [
    { a: vec(-0.52, 0.06, -3.40), b: vec(-0.52, 0.06, -2.10), jag: 0.16, color: 0x66f6ff },
    { a: vec(-0.52, 0.10, -2.06), b: vec(-0.52, 0.10, -2.86), jag: 0.15, color: 0xd6ffff },
    { a: vec(0.52, 0.06, -3.40), b: vec(0.52, 0.06, -2.10), jag: 0.16, color: 0x66f6ff },
    { a: vec(0.52, 0.10, -2.06), b: vec(0.52, 0.10, -2.86), jag: 0.15, color: 0xd6ffff },
    { a: vec(-0.62, 0.10, -2.25), b: vec(0.62, 0.10, -2.25), jag: 0.30, color: 0x38e8ff },
    { a: vec(-0.62, 0.08, -2.85), b: vec(0.62, 0.08, -2.85), jag: 0.32, color: 0x8cf8ff },
    { a: vec(-0.62, 0.06, -3.45), b: vec(0.62, 0.06, -3.45), jag: 0.34, color: 0xcffcff },
    { a: vec(0, 0.02, -1.78), b: vec(0, 0.06, -2.52), jag: 0.26, color: 0x24c6ff }
  ];
  const segments = 10;
  const lightningBolts = lightningAnchorPairs.map((pair) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segments + 1) * 3), 3));
    const outerMat = new THREE.LineBasicMaterial({
      color: pair.color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const coreMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const outerLine = new THREE.Line(geo, outerMat);
    const coreLine = new THREE.Line(geo, coreMat);
    coreLine.position.y += 0.012;
    ship.add(outerLine);
    ship.add(coreLine);
    return { a: pair.a, b: pair.b, jag: pair.jag, segments, geo, outerLine, coreLine, outerMat, coreMat, active: true };
  });
  ship.userData.lightningRig = { bolts: lightningBolts, stormLight: reactorLight, timer: 0 };

  // ---------------------------------------------------------------------------
  // E. FRAME-COHERENT SYSTEM UPDATES
  // ---------------------------------------------------------------------------
  let lastElapsed = 0;
  let turbinePhase = 0;
  let throttle = 0.35;
  ship.userData.updateSystems = (elapsed, ultActive = false, boost = 1.05) => {
    const dt = Math.max(0, elapsed - lastElapsed);
    lastElapsed = elapsed;
    const target = ultActive ? 1.0 : THREE.MathUtils.clamp((boost - 0.65) / 1.25, 0, 1);
    throttle = THREE.MathUtils.damp(throttle, target, 11, dt);
    const charge = ultActive ? 1.0 : 0.0;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.6);

    circuitMat.uniforms.time.value = elapsed;
    circuitMat.uniforms.throttle.value = throttle;
    circuitMat.uniforms.ult.value = charge;
    afterburnerMat.uniforms.time.value = elapsed;
    afterburnerMat.uniforms.throttle.value = throttle;
    afterburnerMat.uniforms.ult.value = charge;
    trenchArcMat.uniforms.time.value = elapsed;
    trenchArcMat.uniforms.throttle.value = throttle;
    trenchArcMat.uniforms.ult.value = charge;
    muzzleFlareMat.uniforms.time.value = elapsed;
    muzzleFlareMat.uniforms.throttle.value = throttle;
    muzzleFlareMat.uniforms.ult.value = charge;

    for (let i = 0; i < jets.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 31 + i * 2.1);
      const width = 0.88 + 0.28 * throttle + 0.14 * charge;
      jets[i].scale.set(width, width, (0.80 + 0.70 * throttle + 0.42 * charge) * flicker);
    }

    turbinePhase += dt * (2.6 + 9.5 * throttle);
    for (let i = 0; i < intakeRotors.length; i++) {
      intakeRotors[i].rotation.z = Math.sign(intakeRotors[i].position.x) * (1 + (i % 3) * 0.14) * turbinePhase;
    }

    for (let i = 0; i < sparkSeeds.length; i++) {
      const sd = sparkSeeds[i];
      const u = (sd.phase + elapsed * sd.speed * 0.42) % 1.0;
      const spread = 0.05 + u * 0.46;
      sparkPositions[i * 3] = sd.side * 0.96 + sd.lane * spread + Math.sin(elapsed * 17 + sd.wobble) * 0.018 * u;
      sparkPositions[i * 3 + 1] = 0.22 + sd.lift * spread * 0.62 + Math.sin(elapsed * 21 + sd.wobble) * 0.014 * u;
      sparkPositions[i * 3 + 2] = 2.50 + u * 4.70;
      sparkEnergies[i] = Math.sin(u * Math.PI) * (0.48 + 0.52 * throttle + 0.30 * charge);
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.energy.needsUpdate = true;

    for (const flare of muzzleFlares) {
      const s = 0.86 + 0.16 * Math.sin(elapsed * 23.0) + 0.36 * throttle + 0.42 * charge;
      flare.scale.setScalar(s);
    }

    lamps.color.setScalar(1.0 + 0.08 * pulse + charge * (0.26 + 0.14 * Math.sin(elapsed * 12.0)));
    armor.emissiveIntensity = charge * (0.075 + 0.05 * pulse) + throttle * 0.012;
    reactorLight.intensity = 2.2 + throttle * 0.9 + charge * 1.9 + 0.25 * Math.sin(elapsed * 9.0);
    engineLight.intensity = 2.8 + throttle * 1.9 + charge * 1.4;
  };
  ship.userData.updateSystems(0);

  return ship;
}

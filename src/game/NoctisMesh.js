import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft } from './ShipGeometry.js';
import { discTexture } from './InstancedBatch.js';

const TAU = 2 * Math.PI;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const curve = (points) => new THREE.CatmullRomCurve3(points.map(([x, y, z]) => vec(x, y, z)));

let cachedCarbonTexture = null;
function getCarbonTwillTexture() {
  if (cachedCarbonTexture) return cachedCarbonTexture;
  if (typeof document === 'undefined') return null;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4e5964';
  ctx.fillRect(0, 0, size, size);

  // Crisp 2x2 diagonal twill carbon-fiber weave
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const ix = (x / cell) | 0;
      const iy = (y / cell) | 0;
      const phase = (ix + iy) % 4;
      const shade = phase < 2 ? 102 : 64;
      ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 13})`;
      ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      ctx.fillStyle = phase < 2 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.24)';
      ctx.fillRect(x + 1, y + 1, cell - 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCarbonTexture = tex;
  return tex;
}

function surface(vertices, indices, uvs = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function applyHullUVs(geo) {
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    uvs[i * 2] = (x + y * 0.45) * 0.25;
    uvs[i * 2 + 1] = z * 0.23;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function tint(geometry, hex) {
  const count = geometry.attributes.position.count;
  const color = new THREE.Color(hex);
  const rgb = new Float32Array(count * 3);
  for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}

function mirrorGeo(geo, side) {
  if (side >= 0) return geo;
  geo.scale(-1, 1, 1);
  if (geo.index) {
    const arr = geo.index.array;
    for (let i = 0; i < arr.length; i += 3) [arr[i + 1], arr[i + 2]] = [arr[i + 2], arr[i + 1]];
  }
  geo.computeVertexNormals();
  return geo;
}

// Hard-creased 4-face beveled prism/blade: separate vertices per strip keep every
// ridge, chine, spear, and dagger tip razor-sharp instead of marshmallow-rounded.
// rows = [z, ix, iy, cx, cy, ox, oy, by?]
function sharpPrism(side, rows) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let edge = 0; edge < 4; edge++) {
    const strip = positions.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [z, ix, iy, cx, cy, ox, oy, by] = rows[i];
      const botY = by !== undefined ? by : Math.min(iy, oy) - Math.min(0.09, Math.max(0.015, Math.abs(ox - ix) * 0.24));
      const section = [
        [ix, iy],
        [cx, cy],
        [ox, oy],
        [cx, botY]
      ];
      const [ax, ay] = section[edge];
      const [bx, bY] = section[(edge + 1) % 4];
      positions.push(side * ax, ay, z, side * bx, bY, z);
      uvs.push((ax + ay * 0.4) * 0.25, z * 0.23, (bx + bY * 0.4) * 0.25, z * 0.23);
      if (i === 0) continue;
      const a = strip + (i - 1) * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  // Cap front and back stations so blades stay watertight
  for (const end of [0, rows.length - 1]) {
    const [z, ix, iy, cx, cy, ox, oy, by] = rows[end];
    const botY = by !== undefined ? by : Math.min(iy, oy) - Math.min(0.09, Math.max(0.015, Math.abs(ox - ix) * 0.24));
    const base = positions.length / 3;
    const pts = [
      [ix, iy],
      [cx, cy],
      [ox, oy],
      [cx, botY]
    ];
    for (const [px, py] of pts) {
      positions.push(side * px, py, z);
      uvs.push(px * 0.25, z * 0.23);
    }
    const flip = (end === 0) !== (side < 0);
    if (flip) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return surface(positions, indices, uvs);
}

// Hard-faceted diamond-cross-section swept wing (razor leading/trailing edges + crisp upper spar ridge).
// stations = [xAbs, zLead, zRidge, zTrail, yLead, yRidge, yTrail, yBot]
function facetedWing(side, stations) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let edge = 0; edge < 4; edge++) {
    const strip = positions.length / 3;
    for (let i = 0; i < stations.length; i++) {
      const [x, zL, zR, zT, yL, yR, yT, yB] = stations[i];
      const profile = [
        [zL, yL],
        [zR, yR],
        [zT, yT],
        [zR, yB]
      ];
      const [az, ay] = profile[edge];
      const [bz, by] = profile[(edge + 1) % 4];
      positions.push(side * x, ay, az, side * x, by, bz);
      uvs.push(x * 0.25, az * 0.23, x * 0.25, bz * 0.23);
      if (i === 0) continue;
      const a = strip + (i - 1) * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side > 0) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
    }
  }
  // Cap root and tip
  for (const end of [0, stations.length - 1]) {
    const [x, zL, zR, zT, yL, yR, yT, yB] = stations[end];
    const base = positions.length / 3;
    for (const [pz, py] of [
      [zL, yL],
      [zR, yR],
      [zT, yT],
      [zR, yB]
    ]) {
      positions.push(side * x, py, pz);
      uvs.push(x * 0.25, pz * 0.23);
    }
    const flip = (end === 0) !== (side < 0);
    if (flip) indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return surface(positions, indices, uvs);
}

// Sharp 3D faceted dagger/shark fin built from 3 perimeter vertices (rootFront, rootBack, sharpTip) + lateral ridge thickness.
function daggerFin(pA, pB, pTip, ridgeOffset) {
  const a = vec(...pA);
  const b = vec(...pB);
  const t = vec(...pTip);
  const mid = a.clone().add(b).multiplyScalar(0.46).add(t.clone().multiplyScalar(0.08));
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(t, a)).normalize();
  const top = mid.clone().addScaledVector(n, ridgeOffset);
  const bot = mid.clone().addScaledVector(n, -ridgeOffset);

  const tris = [
    [a, b, top],
    [b, t, top],
    [t, a, top],
    [b, a, bot],
    [t, b, bot],
    [a, t, bot]
  ];
  const positions = [];
  const uvs = [];
  const indices = [];
  tris.forEach((tri, idx) => {
    tri.forEach((p) => {
      positions.push(p.x, p.y, p.z);
      uvs.push((p.x + p.y * 0.4) * 0.25, p.z * 0.23);
    });
    indices.push(idx * 3, idx * 3 + 1, idx * 3 + 2);
  });
  return surface(positions, indices, uvs);
}

// Smooth contoured plate for curved arch transitions & waist bridges
function sculptedPlate(innerPts, outerPts, crown = 0.055, thickness = 0.045) {
  const left = curve(innerPts);
  const right = curve(outerPts);
  const profile = [
    [0.0, 0.0],
    [0.18, 0.65],
    [0.50, 1.0],
    [0.82, 0.62],
    [1.0, 0.0],
    [0.84, -0.58],
    [0.50, -1.0],
    [0.16, -0.60]
  ];
  const count = profile.length;
  const steps = Math.max(10, (innerPts.length - 1) * 4);
  const vertices = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = left.getPoint(t);
    const b = right.getPoint(t);
    const taper = Math.min(1, a.distanceTo(b) * 2.8);
    for (let j = 0; j < count; j++) {
      const [u, h] = profile[j];
      const p = a.clone().lerp(b, u);
      vertices.push(p.x, p.y + taper * h * (h > 0 ? crown : thickness), p.z);
      uvs.push((p.x + p.y * 0.4) * 0.25, p.z * 0.23);
      if (i === steps) continue;
      const k = i * count + j;
      const n = i * count + ((j + 1) % count);
      indices.push(k, k + count, n, n, k + count, n + count);
    }
  }
  for (let j = 1; j < count - 1; j++) {
    indices.push(0, j, j + 1, steps * count, steps * count + j + 1, steps * count + j);
  }
  const across = right.getPoint(0.5).sub(left.getPoint(0.5));
  if (left.getTangent(0.5).cross(across).y < 0) {
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return surface(vertices, indices, uvs);
}

function tube(points, radius, radialSegs = 6) {
  return new THREE.TubeGeometry(curve(points), Math.max(8, (points.length - 1) * 5), radius, radialSegs, false);
}

// Sharp angular trapezoid bat-jaw intake profile (NO soft oval corners!)
const SHARP_INTAKE_CORNERS = [
  [-0.92, -0.96], // 0: inner-bottom fang corner
  [0.54, -1.04],  // 1: outer-bottom projecting fang peak!
  [0.66, -0.70],  // 2: lower-outer cheek step
  [1.08, 0.78],   // 3: sharp upper-outer brow peak!
  [0.64, 0.96],   // 4: upper brow crest
  [-0.78, 0.56],  // 5: upper-inner brow
  [-1.02, 0.14]   // 6: inner wall mid
];

function sharpIntakeRing([x, y, z, w, h, rake]) {
  return SHARP_INTAKE_CORNERS.map(([u, v]) => vec(x + u * w, y + v * h, z + v * rake + u * 0.10));
}

function sharpIntakeSkin(rows, inward = false) {
  const rings = rows.map(sharpIntakeRing);
  const vertices = [];
  const uvs = [];
  const indices = [];
  const n = rings[0].length;
  // Separate vertices per quad facet so the intake jaw corners stay razor-sharp!
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const next = (j + 1) % n;
      const p0 = rings[i][j];
      const p1 = rings[i][next];
      const p2 = rings[i + 1][j];
      const p3 = rings[i + 1][next];
      const base = vertices.length / 3;
      for (const p of [p0, p1, p2, p3]) {
        vertices.push(p.x, p.y, p.z);
        uvs.push((p.x + p.y * 0.4) * 0.25, p.z * 0.23);
      }
      if (inward) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      else indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  return surface(vertices, indices, uvs);
}

function makeCarbonMaterial() {
  const tex = getCarbonTwillTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    vertexColors: true,
    metalness: 0.62,
    roughness: 0.30,
    clearcoat: 0.72,
    clearcoatRoughness: 0.20,
    emissive: 0x0f5c82,
    emissiveIntensity: 0
  });
  mat.customProgramCacheKey = () => 'noctis-carbon-v4';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sky = smoothstep(-0.2, 0.85, r.y);
      float warm = pow(max(0.0, dot(r, normalize(vec3(-0.60, 0.70, -0.34)))), 4.0);
      float specBand = exp(-9.0 * abs(r.y + 0.26 * r.x - 0.34)) * smoothstep(-0.4, 0.7, r.z);
      float fresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.8);
      outgoingLight += diffuseColor.rgb * (0.065 + 0.19 * sky)
        + vec3(0.13, 0.11, 0.085) * warm
        + vec3(0.05, 0.07, 0.095) * specBand
        + vec3(0.025, 0.045, 0.065) * fresnel;
      #include <opaque_fragment>
      `
    );
  };
  return mat;
}

function makeSmokedCanopyMaterial() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x151b23,
    metalness: 0.28,
    roughness: 0.10,
    clearcoat: 0.98,
    clearcoatRoughness: 0.07,
    transparent: true,
    opacity: 0.90,
    depthWrite: true
  });
  mat.customProgramCacheKey = () => 'noctis-canopy-v4';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sunGlint = pow(max(0.0, dot(r, normalize(vec3(-0.52, 0.80, -0.20)))), 16.0);
      float horizon = exp(-10.0 * abs(r.y - 0.35 + 0.22 * r.x));
      float fresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.4);
      outgoingLight += vec3(0.46, 0.38, 0.28) * sunGlint
        + vec3(0.08, 0.14, 0.21) * horizon
        + vec3(0.07, 0.15, 0.24) * fresnel;
      #include <opaque_fragment>
      `
    );
  };
  return mat;
}

function makeCryoPlumeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      throttle: { value: 0.35 },
      ult: { value: 0 }
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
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
        float d = vUv.y;
        float spread = 0.22 + 0.24 * pow(d, 0.72);
        float axis = (vUv.x - 0.5) / spread;
        axis += 0.045 * d * sin(d * 20.0 - time * 14.0);
        float core = exp(-11.0 * axis * axis) * pow(max(0.0, 1.0 - d), 1.95);
        float sheath = exp(-3.6 * axis * axis) * pow(max(0.0, 1.0 - d), 1.1);
        float vapor = exp(-1.55 * axis * axis) * pow(max(0.0, 1.0 - d), 0.78) * smoothstep(0.02, 0.28, d);
        float shock = 1.0 + (0.30 + 0.22 * ult) * cos(32.0 * d - time * 16.0) * (1.0 - d);
        vec3 cyanCol = mix(vec3(0.09, 0.70, 0.98), vec3(0.32, 0.92, 1.0), ult);
        vec3 vaporCol = vec3(0.38, 0.62, 0.80);
        vec3 rgb = vaporCol * vapor * 0.30 + cyanCol * sheath * (0.76 + 0.36 * throttle) + vec3(0.96, 0.99, 1.0) * core * shock;
        float alpha = clamp((0.58 + 0.38 * throttle + 0.22 * ult) * (core + sheath * 0.78 + vapor * 0.38), 0.0, 1.0);
        gl_FragColor = vec4(rgb, alpha);
      }
    `
  });
}

export function buildNoctisMesh() {
  const ship = new THREE.Group();
  ship.name = 'NOCTIS VEGA';
  ship.scale.setScalar(0.84);

  const carbonMat = makeCarbonMaterial();
  const alloyMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.74, roughness: 0.28 });
  const crimsonMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.52,
    roughness: 0.26,
    clearcoat: 0.76,
    clearcoatRoughness: 0.20
  });
  const glassMat = makeSmokedCanopyMaterial();
  const lampsMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  const batches = new Map();
  function part(mat, hex, geo, side = 1) {
    mirrorGeo(geo, side);
    if (mat !== carbonMat) geo.deleteAttribute('uv');
    else if (!geo.attributes.uv) applyHullUVs(geo);
    tint(geo, hex);
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geo);
  }

  // Palette matching front & rear concept art
  const carbonDark = 0x74818e;
  const carbonMid = 0xa2b0bc;
  const carbonLight = 0xcad7e2;
  const titanium = 0x8694a0;
  const gunmetal = 0x2a333b;
  const voidBlack = 0x090c10;
  const crimson = 0xae2030;
  const crimsonDark = 0x7e1824;
  const iceWhite = 0xf6feff;
  const cryoCyan = 0x6ef0ff;

  // ---------------------------------------------------------------------------
  // 1. CENTRAL FACETED STEALTH FUSELAGE, CHISELED PROW, SMOKED CANOPY & REAR TAIL SPEAR
  // ---------------------------------------------------------------------------
  // Central low-chine fuselage body (chined stealth cross-section, NOT a rounded tube!)
  const fuselageStations = [
    [-4.24, 0, 0.22, -0.15, 0.055, 0.045, 0.48],
    [-3.72, 0, 0.44, -0.07, 0.13, 0.09, 0.52],
    [-2.92, 0, 0.66, 0.02, 0.21, 0.16, 0.58],
    [-1.92, 0, 0.85, 0.10, 0.28, 0.23, 0.64],
    [-0.78, 0, 0.94, 0.14, 0.31, 0.27, 0.68],
    [0.45, 0, 0.93, 0.15, 0.32, 0.27, 0.68],
    [1.48, 0, 0.82, 0.13, 0.28, 0.24, 0.64],
    [2.36, 0, 0.52, 0.07, 0.19, 0.18, 0.56],
    [3.12, 0, 0.22, 0.01, 0.09, 0.09, 0.48],
    [3.68, 0, 0.025, -0.04, 0.025, 0.025, 0.44]
  ];
  part(carbonMat, carbonMid, applyHullUVs(loft(fuselageStations, 24)));

  // Sharp flat-beveled central nose hood deck & dark trapezoidal center chin mouth
  part(
    alloyMat,
    gunmetal,
    loft(
      fuselageStations.slice(0, 8).map(([z, x, w, y, top, btm, c]) => [z + 0.04, x, w * 0.90, y - 0.12, top * 0.35, btm * 0.9, c]),
      18
    )
  );
  // Central recessed nose trapezoidal chin vent
  part(
    lampsMat,
    voidBlack,
    sharpPrism(1, [
      [-4.24, -0.22, -0.19, 0, -0.16, 0.22, -0.19, -0.27],
      [-3.65, -0.28, -0.21, 0, -0.18, 0.28, -0.21, -0.29]
    ])
  );
  // Sharp central rear dorsal needle spear extending cleanly past the tail (Image 2!)
  part(
    carbonMat,
    carbonLight,
    sharpPrism(1, [
      [1.35, -0.16, 0.42, 0, 0.49, 0.16, 0.42, 0.30],
      [2.18, -0.14, 0.35, 0, 0.44, 0.14, 0.35, 0.22],
      [3.02, -0.09, 0.23, 0, 0.30, 0.09, 0.23, 0.12],
      [3.88, -0.01, 0.07, 0, 0.09, 0.01, 0.07, 0.05]
    ])
  );

  // Flush smoked teardrop canopy
  const canopyStations = [
    [-2.26, 0, 0.07, 0.25, 0.03, 0.02],
    [-1.96, 0, 0.36, 0.30, 0.16, 0.02],
    [-1.40, 0, 0.63, 0.34, 0.34, 0.02],
    [-0.64, 0, 0.77, 0.38, 0.49, 0.02],
    [0.18, 0, 0.75, 0.40, 0.47, 0.02],
    [0.95, 0, 0.62, 0.39, 0.35, 0.02],
    [1.54, 0, 0.38, 0.35, 0.17, 0.02],
    [1.92, 0, 0.12, 0.30, 0.05, 0.02]
  ];
  part(alloyMat, voidBlack, loft(canopyStations.map(([z, x, w, y, , b]) => [z, x, w * 0.94, y - 0.02, 0.02, b + 0.05]), 16));
  part(lampsMat, 0x2ea0c8, tube([[-0.22, 0.43, -1.04], [0, 0.48, -1.14], [0.22, 0.43, -1.04]], 0.015, 6));

  const canopyMesh = new THREE.Mesh(loft(canopyStations, 32, true), glassMat);
  canopyMesh.name = 'Smoked Canopy';
  canopyMesh.renderOrder = 2;
  ship.add(canopyMesh);

  // ---------------------------------------------------------------------------
  // 2. SPINNING TURBINE ROTORS (FRONT INTAKES + INNER & OUTER POD DUCTS)
  // ---------------------------------------------------------------------------
  const bladeParts = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0.08, 0, 0, 0.92, 0.04, 0.01, 0.88, 0.16, 0.06, 0.12, 0.09, 0.04],
        3
      )
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    bladeParts.push(tint(g.rotateZ((i * TAU) / 12), i % 3 === 0 ? titanium : 0x3b454e));
  }
  const rotorGeo = mergeGeometries(bladeParts);
  bladeParts.forEach((g) => g.dispose());
  const rotors = [];

  function addRotor(pos, dir, radius) {
    const pivot = new THREE.Group();
    pivot.position.set(...pos);
    pivot.quaternion.setFromUnitVectors(vec(0, 0, 1), vec(...dir).normalize());
    const fan = new THREE.Mesh(rotorGeo, alloyMat);
    fan.scale.setScalar(radius);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.25, 10, 8).scale(1, 1, 0.55), alloyMat);
    hub.geometry = tint(hub.geometry, titanium);
    pivot.add(fan, hub);
    ship.add(pivot);
    rotors.push(fan);
  }

  // ---------------------------------------------------------------------------
  // 3. SYMMETRIC PORT & STARBOARD RAZOR-SHARP AIRFRAME
  // ---------------------------------------------------------------------------
  const jetPlumes = [];
  const plumeMat = makeCryoPlumeMaterial();

  for (const side of [-1, 1]) {
    const add = (mat, hex, geo) => part(mat, hex, geo, side);

    // =========================================================================
    // A. FRONT NOSE CREASES, SLEEK FENDER ARCHES & SHARP BAT-JAW INTAKES (IMAGE 1)
    // =========================================================================
    // Razor-sharp V-hood crease blades flanking the flat center bonnet
    add(
      carbonMat,
      carbonLight,
      sharpPrism(1, [
        [-4.22, 0.12, -0.09, 0.20, -0.04, 0.30, -0.11],
        [-3.52, 0.20, 0.07, 0.32, 0.14, 0.46, 0.06],
        [-2.62, 0.34, 0.21, 0.48, 0.28, 0.64, 0.19],
        [-1.68, 0.48, 0.32, 0.62, 0.37, 0.78, 0.29],
        [-0.75, 0.66, 0.38, 0.76, 0.42, 0.90, 0.35]
      ])
    );

    // Sleek sculpted hypercar front fender shoulder (starts smoothly behind the hollow angular intake jaw!)
    const fenderStations = [
      [-3.12, 1.06, 0.56, 0.04, 0.28, 0.20, 0.50],
      [-2.62, 1.13, 0.62, 0.12, 0.36, 0.24, 0.56],
      [-1.92, 1.16, 0.60, 0.16, 0.34, 0.24, 0.60],
      [-1.15, 1.10, 0.46, 0.15, 0.24, 0.20, 0.62],
      [-0.38, 0.96, 0.26, 0.12, 0.14, 0.12, 0.64]
    ];
    add(carbonMat, carbonMid, applyHullUVs(loft(fenderStations, 22)));

    // Sharp outer fender character crease & canopy shoulder sill (flows seamlessly behind the intake brow)
    add(
      carbonMat,
      carbonLight,
      sharpPrism(1, [
        [-3.22, 0.72, 0.24, 1.10, 0.31, 1.48, 0.18],
        [-2.42, 0.76, 0.39, 1.22, 0.47, 1.64, 0.30],
        [-1.55, 0.76, 0.41, 1.16, 0.44, 1.52, 0.28],
        [-0.65, 0.72, 0.36, 1.00, 0.36, 1.24, 0.24],
        [0.45, 0.68, 0.34, 0.92, 0.34, 1.12, 0.22]
      ])
    );

    // Sunken dark shoulder louver pocket + 6 sharp parallel carbon gill slats (Image 1!)
    add(
      alloyMat,
      voidBlack,
      sharpPrism(1, [
        [-2.08, 0.60, 0.31, 0.74, 0.32, 0.86, 0.30, 0.26],
        [-1.12, 0.72, 0.35, 0.86, 0.36, 0.98, 0.34, 0.30]
      ])
    );
    for (let i = 0; i < 6; i++) {
      const z = -1.98 + i * 0.145;
      add(
        alloyMat,
        titanium,
        new THREE.BoxGeometry(0.24, 0.022, 0.036).rotateY(-0.35).translate(0.75 + i * 0.018, 0.345 + i * 0.006, z)
      );
    }

    // SEAMLESS HOLLOW SHARP ANGULAR BAT-JAW FRONT INTAKE COWL & CAVITY (Image 1!)
    const outerRim = [1.06, -0.06, -3.76, 0.56, 0.31, 0.38];
    const outerMid = [1.07, 0.00, -3.38, 0.59, 0.34, 0.24];
    const outerRear = [1.11, 0.08, -2.86, 0.60, 0.35, 0.08];
    const innerLip = [1.06, -0.05, -3.66, 0.50, 0.27, 0.35];
    const throatMid = [1.07, -0.03, -3.26, 0.43, 0.23, 0.20];
    const back = [1.08, -0.01, -2.88, 0.36, 0.19, 0.08];
    // Seamless faceted outer intake cowling flowing straight into the fender arch
    add(carbonMat, carbonMid, sharpIntakeSkin([outerRim, outerMid, outerRear], false));
    // Crisp dark beveled intake lip + deep hollow recessed inner throat
    add(alloyMat, gunmetal, sharpIntakeSkin([outerRim, innerLip, throatMid], true));
    add(lampsMat, voidBlack, sharpIntakeSkin([throatMid, back], true));

    const backRing = sharpIntakeRing(back);
    const capIdx = [];
    for (let i = 1; i < backRing.length - 1; i++) capIdx.push(0, i + 1, i);
    add(lampsMat, voidBlack, surface(backRing.flatMap((p) => p.toArray()), capIdx));

    // Vertical guide vanes + spinning compressor rotor visible deep inside hollow intake mouth
    for (let i = 0; i < 4; i++) {
      const vx = 0.84 + i * 0.145;
      add(
        alloyMat,
        0x364048,
        new THREE.BoxGeometry(0.024, 0.27, 0.15).rotateX(-0.30).rotateZ(-0.10).translate(vx, -0.04, -3.18)
      );
    }
    addRotor([side * 1.07, -0.02, -2.94], [side * 0.06, 0.02, -1], 0.23);

    // RAZOR-SHARP FORWARD-JUTTING LOWER INTAKE FANGS / CHIN SPLITTERS (THE SIGNATURE OF IMAGE 1!)
    // Outer-lower jaw fang projecting cleanly forward & slightly downward from intake floor
    add(
      carbonMat,
      carbonDark,
      daggerFin(
        [0.86, -0.35, -3.72],
        [1.46, -0.34, -3.68],
        [1.44, -0.44, -4.22],
        0.026
      )
    );
    // Inner-lower jaw fang framing the central nose chin
    add(
      carbonMat,
      carbonDark,
      daggerFin(
        [0.48, -0.33, -3.68],
        [0.92, -0.35, -3.72],
        [0.64, -0.39, -4.14],
        0.024
      )
    );

    // EXACT TWO-PIECE GLOWING ICE-WHITE LED LIGHT SIGNATURE (FLUSH ON SHARP INTAKE BEZEL, IMAGE 1!)
    const ledPts = sharpIntakeRing([outerRim[0], outerRim[1], outerRim[2] - 0.028, 0.555, 0.305, 0.38]);
    // 1) Sharp angular '>' boomerang LED blade: upper-inner brow -> sharp upper-outer peak -> outer cheek down to lower fang
    const upperOuterChevron = [
      ledPts[5].toArray(),
      ledPts[4].toArray(),
      ledPts[3].toArray(),
      ledPts[2].toArray(),
      ledPts[1].toArray()
    ];
    add(lampsMat, iceWhite, tube(upperOuterChevron, 0.024, 6));
    // 2) Crisp lower horizontal-angled LED light blade hugging the projecting chin splitter fang
    add(
      lampsMat,
      0xd8fbff,
      tube(
        [
          [0.65, -0.375, -4.11],
          [1.04, -0.395, -4.15],
          [1.41, -0.415, -4.18]
        ],
        0.017,
        5
      )
    );

    // PROMINENT FLARED CRIMSON-AND-CARBON SIDE CHEEK CANARD BLADE (Image 1!)
    // Deep crimson lower cheek skirt flaring outward
    add(
      crimsonMat,
      crimson,
      sharpPrism(1, [
        [-4.06, 1.32, -0.41, 1.44, -0.39, 1.50, -0.38, -0.43],
        [-3.42, 1.36, -0.32, 1.58, -0.26, 1.66, -0.20, -0.36],
        [-2.58, 1.34, -0.20, 1.66, -0.10, 1.82, -0.02, -0.24],
        [-1.85, 1.24, -0.08, 1.62, 0.02, 1.86, 0.08, -0.12],
        [-1.25, 1.08, 0.02, 1.32, 0.06, 1.44, 0.06, -0.02]
      ])
    );
    // Razor-sharp swept carbon shark-blade canard fin jutting out-aft from the front cheek!
    add(
      carbonMat,
      carbonDark,
      daggerFin(
        [1.48, -0.22, -3.18],
        [1.46, 0.04, -1.96],
        [2.02, 0.14, -1.32],
        0.036
      )
    );
    add(
      crimsonMat,
      crimson,
      daggerFin(
        [1.48, -0.26, -3.14],
        [1.46, -0.04, -2.02],
        [1.96, 0.08, -1.42],
        0.022
      )
    );

    // =========================================================================
    // B. PINCHED WAIST GULL-ARM + FORWARD BAT-TALON PROW + FACETED POD (IMAGES 1 & 2)
    // =========================================================================
    // Deep scalloped waist gull-arm bridge with crimson-lined lower arch cutout
    const gullInner = [
      [0.84, 0.15, -0.78],
      [0.86, 0.18, 0.18],
      [0.84, 0.16, 1.18],
      [0.82, 0.13, 1.98]
    ];
    const gullOuter = [
      [1.64, 0.12, -0.32],
      [1.76, 0.14, 0.58],
      [1.80, 0.15, 1.52],
      [1.74, 0.12, 2.24]
    ];
    add(carbonMat, carbonMid, sculptedPlate(gullInner, gullOuter, 0.09, 0.06));
    add(
      crimsonMat,
      crimson,
      sculptedPlate(
        gullInner.map(([x, y, z]) => [x, y - 0.10, z + 0.02]),
        gullOuter.map(([x, y, z]) => [x, y - 0.10, z + 0.02]),
        0.015,
        0.06
      )
    );

    // FACETED OUTBOARD TALON POD (Sharp stealth bevels — NOT a round sausage!)
    add(
      carbonMat,
      carbonMid,
      sharpPrism(1, [
        [-0.84, 1.84, 0.04, 1.88, 0.08, 1.92, 0.04, 0.01], // Sharp forward bat-talon prow!
        [-0.22, 1.56, 0.14, 1.82, 0.24, 2.08, 0.13, -0.02],
        [0.52, 1.48, 0.20, 1.82, 0.36, 2.18, 0.18, -0.08],
        [1.36, 1.46, 0.22, 1.82, 0.40, 2.20, 0.18, -0.10],
        [2.12, 1.50, 0.18, 1.80, 0.34, 2.14, 0.14, -0.08],
        [2.54, 1.56, 0.14, 1.76, 0.26, 1.98, 0.12, -0.04]
      ])
    );
    // Sharp forward bat-claw hook curving down-forward at pod nose (crimson under-lip, Image 1!)
    add(
      carbonMat,
      carbonLight,
      daggerFin(
        [1.62, 0.16, -0.18],
        [2.06, 0.14, -0.10],
        [1.86, 0.02, -0.94],
        0.04
      )
    );
    add(
      crimsonMat,
      crimson,
      daggerFin(
        [1.64, 0.06, -0.15],
        [2.04, 0.05, -0.08],
        [1.86, -0.03, -0.88],
        0.022
      )
    );

    // DUAL RECESSED CIRCULAR VECTORING TURBINE BAYS TUCKED FLUSH INSIDE POD CHEEKS (Image 1!)
    // 1) Inner waist notch vectoring turbine (tucked snugly inside waist recess)
    add(
      alloyMat,
      gunmetal,
      new THREE.TorusGeometry(0.16, 0.032, 8, 22).rotateY(0.55).rotateX(-0.14).translate(1.44, 0.13, 0.36)
    );
    add(
      lampsMat,
      voidBlack,
      new THREE.CircleGeometry(0.15, 18).rotateY(0.55).rotateX(-0.14).translate(1.45, 0.13, 0.39)
    );
    addRotor([side * 1.43, 0.13, 0.34], [side * -0.48, 0.12, -0.86], 0.14);

    // 2) Outer wing-cheek vectoring turbine (recessed cleanly under pod outer shoulder)
    add(
      alloyMat,
      gunmetal,
      new THREE.TorusGeometry(0.15, 0.03, 8, 20).rotateY(-0.62).rotateX(-0.12).translate(2.18, 0.12, 0.72)
    );
    add(
      lampsMat,
      voidBlack,
      new THREE.CircleGeometry(0.14, 16).rotateY(-0.62).rotateX(-0.12).translate(2.16, 0.12, 0.75)
    );
    addRotor([side * 2.19, 0.12, 0.70], [side * 0.55, 0.10, -0.82], 0.13);

    // UPPER POD RECESSED POCKET WITH FLUSH TWIN MACHINED CIRCULAR PORTS (Exact match to Image 2!)
    add(
      alloyMat,
      voidBlack,
      sharpPrism(1, [
        [0.92, 1.66, 0.34, 1.82, 0.36, 1.98, 0.33, 0.26],
        [1.92, 1.66, 0.31, 1.82, 0.33, 1.98, 0.30, 0.22]
      ])
    );
    for (const [px, py, pz, r] of [
      [1.75, 0.345, 1.38, 0.068],
      [1.90, 0.335, 1.52, 0.068],
      [1.81, 0.32, 1.78, 0.052]
    ]) {
      add(
        alloyMat,
        0x9aa8b4,
        new THREE.TorusGeometry(r, 0.017, 8, 18).rotateX(Math.PI / 2 - 0.16).translate(px, py + 0.012, pz)
      );
      add(
        lampsMat,
        voidBlack,
        new THREE.CircleGeometry(r * 0.85, 16).rotateX(-Math.PI / 2 - 0.16).translate(px, py + 0.008, pz)
      );
    }

    // DRAMATIC LONG RAZOR-SHARP REAR POD DAGGER SPEARS (Thin vertical-canted blades, Image 2!)
    // 1) Razor-thin canted upper-inner pod spear soaring sharply up-aft (Image 1 & Image 2!)
    add(
      carbonMat,
      carbonLight,
      daggerFin(
        [1.64, 0.34, 1.48],
        [1.68, 0.24, 2.52],
        [1.72, 0.62, 3.68],
        0.036
      )
    );
    // 2) SUPER-LONG OUTER-LOWER POD DAGGER BLADE projecting far past the rear blue jets (Bottom-left of Image 2!)
    add(
      carbonMat,
      carbonDark,
      sharpPrism(1, [
        [1.58, 1.98, 0.18, 2.12, 0.26, 2.26, 0.14, 0.04],
        [2.44, 2.02, 0.14, 2.12, 0.22, 2.22, 0.10, -0.02],
        [3.34, 2.06, 0.08, 2.11, 0.13, 2.16, 0.06, -0.04],
        [4.12, 2.10, 0.02, 2.105, 0.035, 2.11, 0.02, 0.00]
      ])
    );
    add(
      crimsonMat,
      crimson,
      daggerFin(
        [1.98, 0.02, 2.10],
        [2.26, 0.00, 2.25],
        [2.12, -0.03, 3.68],
        0.022
      )
    );

    // Outer Wing-Root Nacelle Shroud for the 3rd auxiliary jet
    add(
      carbonMat,
      carbonDark,
      sharpPrism(1, [
        [0.72, 2.14, 0.12, 2.34, 0.20, 2.52, 0.10, -0.02],
        [1.48, 2.12, 0.10, 2.34, 0.21, 2.54, 0.08, -0.08],
        [2.08, 2.14, 0.08, 2.32, 0.16, 2.48, 0.06, -0.08]
      ])
    );

    // =========================================================================
    // C. CONCAVE-SWEPT CRESCENT BLADE WINGS WITH RECESSED PANEL GROOVE (IMAGES 1 & 2)
    // =========================================================================
    add(
      carbonMat,
      carbonMid,
      facetedWing(1, [
        // [xAbs, zLead, zRidge, zTrail, yLead, yRidge, yTrail, yBot]
        [2.02, -0.18, 0.65, 1.84, 0.12, 0.22, 0.08, 0.02],
        [2.72, 0.34, 0.92, 1.66, 0.08, 0.16, 0.05, -0.01],
        [3.56, 0.88, 1.24, 1.58, 0.00, 0.07, -0.01, -0.05],
        [4.38, 1.42, 1.54, 1.64, -0.09, -0.07, -0.09, -0.11] // Razor-sharp swept needle tip!
      ])
    );
    // Crisp dark recessed angular panel channel running down the top face of the wing (Images 1 & 2!)
    add(
      alloyMat,
      gunmetal,
      daggerFin(
        [2.28, 0.21, 0.72],
        [2.32, 0.17, 1.38],
        [4.05, -0.03, 1.48],
        0.016
      )
    );
    // Raised titanium leading-edge bevel blade
    add(
      alloyMat,
      titanium,
      sharpPrism(1, [
        [-0.16, 2.02, 0.12, 2.10, 0.16, 2.18, 0.12, 0.08],
        [0.42, 2.82, 0.08, 2.88, 0.11, 2.94, 0.07, 0.04],
        [0.98, 3.68, -0.01, 3.74, 0.02, 3.78, -0.01, -0.04],
        [1.46, 4.34, -0.09, 4.37, -0.08, 4.38, -0.09, -0.10]
      ])
    );
    // Crimson-red under-wing bevel along trailing & outer arch edge
    add(
      crimsonMat,
      crimson,
      daggerFin(
        [2.06, 0.03, 1.66],
        [2.16, 0.02, 1.90],
        [4.22, -0.10, 1.64],
        0.02
      )
    );

    // =========================================================================
    // D. FEATHERED REAR DECK, TALL STEALTH DORSAL FINS & CRIMSON VENTRAL TAIL FINS
    // =========================================================================
    // Recessed dark diagonal dorsal louver exhaust vents beside the center spine (Image 2!)
    add(
      alloyMat,
      voidBlack,
      sharpPrism(1, [
        [1.48, 0.22, 0.34, 0.44, 0.35, 0.64, 0.28, 0.22],
        [2.58, 0.16, 0.24, 0.34, 0.26, 0.50, 0.20, 0.14]
      ])
    );
    for (let i = 0; i < 5; i++) {
      const z0 = 1.56 + i * 0.22;
      add(
        carbonMat,
        carbonLight,
        new THREE.BoxGeometry(0.32 - i * 0.02, 0.026, 0.065)
          .rotateY(0.32)
          .rotateX(-0.18)
          .translate(0.42 - i * 0.025, 0.34 - i * 0.028, z0)
      );
    }

    // TWIN TALL RAZOR-THIN SWEPT-BACK STEALTH DORSAL SHARK FINS (Canted vertical blades, Image 1 & Image 2!)
    add(
      carbonMat,
      carbonLight,
      daggerFin(
        [0.64, 0.35, 1.05],
        [0.54, 0.26, 2.48],
        [0.62, 0.78, 3.42],
        0.042
      )
    );
    // Inner low-profile twin tail feathers beside the central needle spear
    add(
      carbonMat,
      carbonMid,
      daggerFin(
        [0.24, 0.32, 1.95],
        [0.26, 0.16, 2.75],
        [0.28, 0.36, 3.55],
        0.028
      )
    );

    // TWIN DRAMATIC TRIANGULAR CRIMSON-RED VENTRAL TAIL FINS (Flanking center jets in Image 2!)
    add(
      crimsonMat,
      crimson,
      daggerFin(
        [0.42, 0.14, 1.98],
        [0.64, 0.04, 2.38],
        [0.52, -0.22, 3.62],
        0.042
      )
    );
    add(
      carbonMat,
      carbonDark,
      daggerFin(
        [0.44, 0.18, 2.02],
        [0.64, 0.08, 2.36],
        [0.52, -0.14, 3.56],
        0.026
      )
    );
    // Secondary outer-center sharp blade hugging the inner thruster cowl (Image 2!)
    add(
      carbonMat,
      carbonDark,
      daggerFin(
        [0.98, 0.26, 1.92],
        [1.24, 0.22, 2.28],
        [1.16, 0.08, 3.44],
        0.032
      )
    );
    add(
      crimsonMat,
      crimsonDark,
      daggerFin(
        [0.98, 0.16, 2.05],
        [1.22, 0.14, 2.34],
        [1.16, 0.02, 3.36],
        0.02
      )
    );

    // Inner Main Jet Hooded Carbon Cowl
    add(
      carbonMat,
      carbonDark,
      sharpPrism(1, [
        [1.10, 0.62, 0.16, 0.92, 0.30, 1.22, 0.14, -0.06],
        [1.82, 0.58, 0.18, 0.92, 0.36, 1.26, 0.14, -0.14],
        [2.36, 0.62, 0.14, 0.92, 0.30, 1.22, 0.12, -0.14]
      ])
    );

    // =========================================================================
    // E. 6 BLAZING CRYO-JET THRUSTERS (3 PER SIDE — EXACT MATCH TO IMAGE 2!)
    // =========================================================================
    const jets = [
      { x: 0.92, y: 0.08, z: 2.38, r: 0.295, len: 3.95 }, // Huge inner main thruster
      { x: 1.74, y: 0.11, z: 2.52, r: 0.225, len: 3.45 }, // Pod main thruster between spears
      { x: 2.30, y: 0.03, z: 2.06, r: 0.175, len: 2.85 }  // Outer wing-root auxiliary jet
    ];
    for (const j of jets) {
      add(
        alloyMat,
        gunmetal,
        new THREE.CylinderGeometry(j.r * 1.06, j.r * 1.20, 0.40, 20)
          .rotateX(Math.PI / 2)
          .translate(j.x, j.y, j.z - 0.16)
      );
      add(alloyMat, titanium, new THREE.TorusGeometry(j.r, 0.034, 8, 24).translate(j.x, j.y, j.z + 0.04));
      add(lampsMat, cryoCyan, new THREE.TorusGeometry(j.r * 0.78, 0.036, 8, 22).translate(j.x, j.y, j.z + 0.056));
      add(lampsMat, iceWhite, new THREE.CircleGeometry(j.r * 0.64, 22).translate(j.x, j.y, j.z + 0.06));

      // 4-fin volumetric radial cryo-plasma + vapor plume
      const fins = Array.from({ length: 4 }, (_, k) =>
        new THREE.PlaneGeometry(j.r * 4.1, j.len)
          .rotateX(Math.PI / 2)
          .translate(0, 0, j.len * 0.5)
          .rotateZ((Math.PI * k) / 4)
      );
      const plume = new THREE.Mesh(mergeGeometries(fins), plumeMat);
      fins.forEach((g) => g.dispose());
      plume.position.set(j.x * side, j.y, j.z + 0.062);
      plume.renderOrder = 1;
      ship.add(plume);
      jetPlumes.push({ mesh: plume });
    }
  }

  for (const [material, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.name =
      material === carbonMat
        ? 'Carbon Airframe'
        : material === crimsonMat
          ? 'Crimson Underbody Trim'
          : material === lampsMat
            ? 'Cryo Lighting Array'
            : 'Titanium Hardware';
    ship.add(mesh);
    geometries.forEach((g) => g.dispose());
  }

  // ---------------------------------------------------------------------------
  // 4. CRYO-VAPOR WINGTIP & SPEAR WAKE PARTICLES + REACTIVE ENGINE LIGHTING
  // ---------------------------------------------------------------------------
  const sparkCount = 24;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSeeds = Array.from({ length: sparkCount }, (_, i) => ({
    side: i % 2 === 0 ? 1 : -1,
    anchor: i % 3 === 0 ? 'wing' : 'spear',
    phase: Math.random(),
    speed: 1.5 + Math.random() * 1.1,
    driftX: (Math.random() - 0.5) * 0.24,
    driftY: (Math.random() - 0.4) * 0.16
  }));
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xa6f4ff,
    size: 0.14,
    map: discTexture,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const vaporPoints = new THREE.Points(sparkGeo, sparkMat);
  vaporPoints.renderOrder = 2;
  ship.add(vaporPoints);

  const engineLight = new THREE.PointLight(0x40dcff, 3.2, 13);
  engineLight.position.set(0, 0.45, 2.75);
  ship.add(engineLight);

  let lastElapsed = 0;
  let turbinePhase = 0;
  let throttle = 0.35;

  ship.userData.updateSystems = (elapsed, ultActive = false, boost = 1.05) => {
    const dt = Math.max(0, elapsed - lastElapsed);
    lastElapsed = elapsed;
    const target = ultActive ? 1.0 : THREE.MathUtils.clamp((boost - 0.65) / 1.25, 0, 1);
    throttle = THREE.MathUtils.damp(throttle, target, 10, dt);
    const charge = ultActive ? 1.0 : 0.0;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);

    plumeMat.uniforms.time.value = elapsed;
    plumeMat.uniforms.throttle.value = throttle;
    plumeMat.uniforms.ult.value = charge;

    for (let i = 0; i < jetPlumes.length; i++) {
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 30 + i * 1.7);
      const w = 0.88 + 0.28 * throttle + 0.14 * charge;
      const lenScale = (0.78 + 0.68 * throttle + 0.38 * charge) * flicker;
      jetPlumes[i].mesh.scale.set(w, w, lenScale);
    }

    turbinePhase += dt * (2.8 + 9.2 * throttle + 4.0 * charge);
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.z = (i % 2 === 0 ? 1 : -1) * (1 + (i % 3) * 0.15) * turbinePhase;
    }

    for (let i = 0; i < sparkCount; i++) {
      const s = sparkSeeds[i];
      const u = (s.phase + elapsed * s.speed * (0.42 + 0.25 * throttle)) % 1.0;
      const baseX = s.anchor === 'wing' ? 4.30 : 2.10;
      const baseY = s.anchor === 'wing' ? -0.08 : 0.04;
      const baseZ = s.anchor === 'wing' ? 1.56 : 3.95;
      sparkPos[i * 3] = s.side * baseX + s.driftX * u;
      sparkPos[i * 3 + 1] = baseY + s.driftY * u + Math.sin(elapsed * 8 + i) * 0.02;
      sparkPos[i * 3 + 2] = baseZ + u * (2.6 + 1.8 * throttle + 1.0 * charge);
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = 0.42 + 0.32 * throttle + 0.22 * charge;

    lampsMat.color.setScalar(1.0 + 0.06 * pulse + charge * (0.28 + 0.14 * Math.sin(elapsed * 12)));
    carbonMat.emissiveIntensity = charge * (0.09 + 0.05 * pulse);
    engineLight.intensity = 2.6 + throttle * 1.8 + charge * 1.6;
  };
  ship.userData.updateSystems(0);

  return ship;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { airfoilWing, loft } from './ShipGeometry.js';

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

  ctx.fillStyle = '#4f5b66';
  ctx.fillRect(0, 0, size, size);

  // 2x2 diagonal twill carbon-fiber weave (rich gunmetal-graphite contrast)
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const ix = (x / cell) | 0;
      const iy = (y / cell) | 0;
      const phase = (ix + iy) % 4;
      const shade = phase < 2 ? 98 : 66;
      ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 14})`;
      ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      ctx.fillStyle = phase < 2 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x + 1, y + 1, cell - 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCarbonTexture = tex;
  return tex;
}

function surface(vertices, indices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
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

// Smooth beveled blade/plate spanning between inner and outer spline rails.
function sculptedPlate(innerPts, outerPts, crown = 0.06, thickness = 0.05) {
  const left = curve(innerPts);
  const right = curve(outerPts);
  const profile = [
    [0.0, 0.0],
    [0.14, 0.48],
    [0.36, 0.88],
    [0.56, 1.0],
    [0.75, 0.8],
    [0.9, 0.42],
    [1.0, 0.0],
    [0.93, -0.45],
    [0.58, -1.0],
    [0.12, -0.65]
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
    const taper = Math.min(1, a.distanceTo(b) * 2.6);
    for (let j = 0; j < count; j++) {
      const [u, h] = profile[j];
      const p = a.clone().lerp(b, u);
      vertices.push(p.x, p.y + taper * h * (h > 0 ? crown : thickness), p.z);
      uvs.push(u * 0.6 + p.x * 0.15, p.z * 0.18);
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
  const g = surface(vertices, indices);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

// Four-strip hard-chined strake for crisp hypercar hood creases & tail blades.
// rows = [z, ix, iy, cx, cy, ox, oy]
function chinedStrake(side, rows) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let edge = 0; edge < 4; edge++) {
    const strip = positions.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [z, ix, iy, cx, cy, ox, oy] = rows[i];
      const lipY = Math.min(iy, oy) - Math.min(0.08, Math.max(0.015, (ox - ix) * 0.22));
      const section = [
        [ix, iy],
        [cx, cy],
        [ox, oy],
        [cx, lipY]
      ];
      const [ax, ay] = section[edge];
      const [bx, by] = section[(edge + 1) % 4];
      positions.push(side * ax, ay, z, side * bx, by, z);
      uvs.push(ax * 0.22, z * 0.2, bx * 0.22, z * 0.2);
      if (i === 0) continue;
      const a = strip + (i - 1) * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  const g = surface(positions, indices);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

// Assign clean planar/cylindrical UVs to lofted carbon parts so twill weave never stretches.
function applyHullUVs(geo) {
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    uvs[i * 2] = (x + y * 0.45) * 0.24;
    uvs[i * 2 + 1] = z * 0.22;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function tube(points, radius, radialSegs = 7) {
  return new THREE.TubeGeometry(curve(points), Math.max(8, (points.length - 1) * 6), radius, radialSegs, false);
}

// Angular beveled front intake ring (matches the swept chevron intakes of ship_noctis.jpg)
const INTAKE_OUTLINE = [
  [-0.95, -0.85],
  [-0.58, -0.98],
  [0.42, -0.96],
  [0.64, -0.74],
  [1.06, 0.72],
  [0.72, 1.0],
  [-0.64, 0.64],
  [-1.02, 0.24]
];

function intakeRing([x, y, z, w, h, rake]) {
  const corners = INTAKE_OUTLINE.map(([u, v]) => vec(x + u * w, y + v * h, z + v * rake + u * 0.08));
  return corners.flatMap((p, i) => {
    const prev = corners[(i + corners.length - 1) % corners.length];
    const next = corners[(i + 1) % corners.length];
    return new THREE.QuadraticBezierCurve3(p.clone().lerp(prev, 0.16), p, p.clone().lerp(next, 0.16)).getPoints(3);
  });
}

function intakeSkin(rows, inward = false) {
  const rings = rows.map(intakeRing);
  const vertices = [];
  const uvs = [];
  const indices = [];
  const n = rings[0].length;
  rings.forEach((ring, i) => {
    ring.forEach((p, j) => {
      vertices.push(p.x, p.y, p.z);
      uvs.push(j / n, p.z * 0.22);
      if (i + 1 === rings.length) return;
      const a = i * n + j;
      const b = i * n + ((j + 1) % n);
      if (inward) indices.push(a, a + n, b, b, a + n, b + n);
      else indices.push(a, b, a + n, b, b + n, a + n);
    });
  });
  const g = surface(vertices, indices);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

function makeCarbonMaterial() {
  const tex = getCarbonTwillTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    vertexColors: true,
    metalness: 0.58,
    roughness: 0.34,
    clearcoat: 0.68,
    clearcoatRoughness: 0.22,
    emissive: 0x0f5c82,
    emissiveIntensity: 0
  });
  mat.customProgramCacheKey = () => 'noctis-carbon-v3';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sky = smoothstep(-0.2, 0.85, r.y);
      float warm = pow(max(0.0, dot(r, normalize(vec3(-0.62, 0.68, -0.35)))), 4.0);
      float specBand = exp(-8.5 * abs(r.y + 0.28 * r.x - 0.34)) * smoothstep(-0.4, 0.7, r.z);
      float fresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
      outgoingLight += diffuseColor.rgb * (0.06 + 0.18 * sky)
        + vec3(0.11, 0.095, 0.075) * warm
        + vec3(0.045, 0.065, 0.085) * specBand
        + vec3(0.02, 0.04, 0.055) * fresnel;
      #include <opaque_fragment>
      `
    );
  };
  return mat;
}

function makeSmokedCanopyMaterial() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x161d26,
    metalness: 0.25,
    roughness: 0.11,
    clearcoat: 0.96,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.88,
    depthWrite: true
  });
  mat.customProgramCacheKey = () => 'noctis-canopy-v3';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sunGlint = pow(max(0.0, dot(r, normalize(vec3(-0.55, 0.78, -0.22)))), 14.0);
      float horizon = exp(-10.0 * abs(r.y - 0.35 + 0.22 * r.x));
      float fresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);
      outgoingLight += vec3(0.42, 0.36, 0.28) * sunGlint
        + vec3(0.08, 0.14, 0.20) * horizon
        + vec3(0.06, 0.14, 0.22) * fresnel;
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
        float spread = 0.24 + 0.22 * pow(d, 0.72);
        float axis = (vUv.x - 0.5) / spread;
        axis += 0.045 * d * sin(d * 20.0 - time * 14.0);
        float core = exp(-10.5 * axis * axis) * pow(max(0.0, 1.0 - d), 2.1);
        float sheath = exp(-3.8 * axis * axis) * pow(max(0.0, 1.0 - d), 1.15);
        float vapor = exp(-1.7 * axis * axis) * pow(max(0.0, 1.0 - d), 0.85) * smoothstep(0.02, 0.32, d);
        float shock = 1.0 + (0.28 + 0.22 * ult) * cos(32.0 * d - time * 16.0) * (1.0 - d);
        vec3 cyanCol = mix(vec3(0.08, 0.68, 0.96), vec3(0.28, 0.88, 1.0), ult);
        vec3 vaporCol = vec3(0.32, 0.56, 0.74);
        vec3 rgb = vaporCol * vapor * 0.26 + cyanCol * sheath * (0.72 + 0.35 * throttle) + vec3(0.95, 0.99, 1.0) * core * shock;
        float alpha = clamp((0.55 + 0.38 * throttle + 0.22 * ult) * (core + sheath * 0.75 + vapor * 0.35), 0.0, 1.0);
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
  const alloyMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.3 });
  const crimsonMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.52,
    roughness: 0.28,
    clearcoat: 0.72,
    clearcoatRoughness: 0.22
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

  // Palette tuned to ship_noctis.jpg + rear reference (luminous gunmetal-carbon)
  const carbonDark = 0x76838f;
  const carbonMid = 0xa2b0bc;
  const carbonLight = 0xc6d3de;
  const titanium = 0x82909c;
  const gunmetal = 0x2c353d;
  const voidBlack = 0x090c10;
  const crimson = 0xa42230;
  const crimsonDark = 0x7a1a25;
  const iceWhite = 0xf4fdff;
  const cryoCyan = 0x6beaff;

  // ---------------------------------------------------------------------------
  // 1. CENTRAL FUSELAGE SPINE, LOWER CHIN SLOT & SMOKED TEARDROP CANOPY
  // ---------------------------------------------------------------------------
  const fuselageStations = [
    [-4.24, 0, 0.20, -0.14, 0.06, 0.05, 0.65],
    [-3.88, 0, 0.42, -0.09, 0.12, 0.09, 0.62],
    [-3.20, 0, 0.64, -0.01, 0.20, 0.17, 0.70],
    [-2.25, 0, 0.84, 0.08, 0.27, 0.24, 0.78],
    [-1.10, 0, 0.96, 0.13, 0.30, 0.28, 0.84],
    [0.15, 0, 0.96, 0.14, 0.32, 0.29, 0.86],
    [1.35, 0, 0.84, 0.13, 0.30, 0.27, 0.82],
    [2.32, 0, 0.56, 0.09, 0.22, 0.22, 0.74],
    [3.05, 0, 0.28, 0.03, 0.12, 0.14, 0.68],
    [3.38, 0, 0.07, -0.02, 0.04, 0.05, 0.62]
  ];
  part(carbonMat, carbonMid, applyHullUVs(loft(fuselageStations, 32)));

  // Lower dark belly pan & central front splitter lip
  part(
    alloyMat,
    gunmetal,
    loft(
      fuselageStations.map(([z, x, w, y, top, btm, c]) => [z + 0.03, x, w * 0.92, y - 0.11, top * 0.42, btm * 0.95, c]),
      20
    )
  );
  // Central recessed nose chin aperture
  part(
    lampsMat,
    voidBlack,
    loft(
      [
        [-4.20, 0, 0.22, -0.21, 0.04, 0.04, 0.55],
        [-3.70, 0, 0.28, -0.22, 0.05, 0.05, 0.55]
      ],
      12
    )
  );

  // Smoked teardrop canopy (flush with fuselage shoulders)
  const canopyStations = [
    [-2.38, 0, 0.08, 0.24, 0.035, 0.02],
    [-2.10, 0, 0.36, 0.29, 0.16, 0.02],
    [-1.55, 0, 0.62, 0.33, 0.33, 0.02],
    [-0.78, 0, 0.76, 0.37, 0.48, 0.02],
    [0.05, 0, 0.75, 0.39, 0.47, 0.02],
    [0.85, 0, 0.64, 0.38, 0.36, 0.02],
    [1.52, 0, 0.44, 0.34, 0.20, 0.02],
    [1.96, 0, 0.16, 0.29, 0.06, 0.02]
  ];
  // Dark interior cockpit floor + faint cryo-cyan HUD arc visible through smoked glass
  part(alloyMat, voidBlack, loft(canopyStations.map(([z, x, w, y, , b]) => [z, x, w * 0.94, y - 0.02, 0.02, b + 0.05]), 16));
  part(lampsMat, 0x2692b8, tube([[-0.22, 0.42, -1.08], [0, 0.47, -1.18], [0.22, 0.42, -1.08]], 0.015, 6));

  const canopyMesh = new THREE.Mesh(loft(canopyStations, 32, true), glassMat);
  canopyMesh.name = 'Smoked Canopy';
  canopyMesh.renderOrder = 2;
  ship.add(canopyMesh);

  // ---------------------------------------------------------------------------
  // 2. ROTATING TURBINE ROTORS (FRONT INTAKES + SIDE POD VECTORING DUCTS)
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
    const hub = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.24, 12, 8).scale(1, 1, 0.55), alloyMat);
    hub.geometry = tint(hub.geometry, titanium);
    pivot.add(fan, hub);
    ship.add(pivot);
    rotors.push(fan);
  }

  // ---------------------------------------------------------------------------
  // 3. SYMMETRIC PORT & STARBOARD AIRFRAME
  // ---------------------------------------------------------------------------
  const jetPlumes = [];
  const plumeMat = makeCryoPlumeMaterial();

  for (const side of [-1, 1]) {
    const add = (mat, hex, geo) => part(mat, hex, geo, side);

    // A. Sculpted V-hood power creases running from nose to canopy corners
    add(
      carbonMat,
      carbonLight,
      chinedStrake(1, [
        [-4.18, 0.05, -0.05, 0.14, -0.02, 0.25, -0.08],
        [-3.55, 0.14, 0.08, 0.28, 0.13, 0.44, 0.06],
        [-2.75, 0.30, 0.21, 0.46, 0.26, 0.62, 0.19],
        [-1.85, 0.46, 0.31, 0.62, 0.35, 0.78, 0.28],
        [-0.95, 0.64, 0.37, 0.74, 0.40, 0.88, 0.34]
      ])
    );

    // B. Muscular Domed Front Fender Arch + Smooth Taper into Pinched Waist
    const fenderStations = [
      [-3.58, 1.04, 0.54, -0.04, 0.26, 0.24, 0.62],
      [-3.18, 1.09, 0.62, 0.06, 0.36, 0.28, 0.72],
      [-2.48, 1.15, 0.66, 0.14, 0.39, 0.30, 0.76],
      [-1.65, 1.16, 0.58, 0.16, 0.32, 0.26, 0.78],
      [-0.85, 1.08, 0.42, 0.13, 0.22, 0.20, 0.80],
      [-0.10, 0.94, 0.22, 0.10, 0.13, 0.12, 0.82]
    ];
    add(carbonMat, carbonMid, applyHullUVs(loft(fenderStations, 24)));

    // Sculpted upper fender crest blending into waist shoulder
    add(
      carbonMat,
      carbonLight,
      sculptedPlate(
        [
          [0.72, 0.18, -3.52],
          [0.74, 0.36, -2.75],
          [0.78, 0.42, -1.85],
          [0.74, 0.35, -0.95],
          [0.68, 0.30, 0.15],
          [0.54, 0.28, 1.35]
        ],
        [
          [1.42, 0.12, -3.55],
          [1.64, 0.27, -2.72],
          [1.56, 0.31, -1.78],
          [1.26, 0.26, -0.82],
          [1.14, 0.22, 0.22],
          [0.98, 0.22, 1.38]
        ],
        0.075,
        0.06
      )
    );

    // 6 crisp recessed louver vents along inner fender/canopy crease (ship_noctis.jpg)
    for (let i = 0; i < 6; i++) {
      const z = -1.96 + i * 0.145;
      add(
        alloyMat,
        gunmetal,
        tube(
          [
            [0.62 + i * 0.02, 0.35 + i * 0.006, z],
            [0.86 + i * 0.01, 0.34 + i * 0.005, z + 0.07]
          ],
          0.016,
          5
        )
      );
    }

    // C. Recessed Angular Front Intake Mouth + Splitters + Ice-White LED Signature
    const rim = [1.06, -0.05, -3.65, 0.56, 0.32, 0.34];
    const throatMid = [1.07, -0.03, -3.28, 0.48, 0.26, 0.22];
    const back = [1.08, -0.01, -2.84, 0.38, 0.20, 0.08];
    // Outer intake bezel lip (dark carbon bevel)
    add(carbonMat, carbonDark, intakeSkin([[1.05, -0.06, -3.72, 0.58, 0.34, 0.36], rim]));
    // Deep recessed dark inner throat
    add(alloyMat, gunmetal, intakeSkin([rim, throatMid], true));
    add(lampsMat, voidBlack, intakeSkin([throatMid, back], true));

    // Back cap & 4 vertical guide vanes inside intake mouth
    const backRing = intakeRing(back);
    const capIdx = [];
    for (let i = 1; i < backRing.length - 1; i++) capIdx.push(0, i + 1, i);
    add(lampsMat, voidBlack, surface(backRing.flatMap((p) => p.toArray()), capIdx));
    for (let i = 0; i < 4; i++) {
      const vx = 0.84 + i * 0.145;
      add(
        alloyMat,
        0x364048,
        new THREE.BoxGeometry(0.024, 0.27, 0.14).rotateX(-0.32).rotateZ(-0.12).translate(vx, -0.04, -3.18)
      );
    }
    // Spinning turbine inside front intake throat
    addRotor([side * 1.07, -0.02, -2.92], [side * 0.06, 0.02, -1], 0.24);

    // Iconic bright ice-white LED chevron light signature framing outer/upper/lower intake lip
    const ledRing = intakeRing([rim[0], rim[1], rim[2] - 0.042, 0.555, 0.315, 0.35]);
    const outerChevron = ledRing.slice(6, 26).map((p) => p.toArray());
    const innerLowerBar = ledRing.slice(0, 7).map((p) => p.toArray());
    add(lampsMat, iceWhite, tube(outerChevron, 0.025, 6));
    add(lampsMat, 0xbef5ff, tube(innerLowerBar, 0.015, 5));

    // Crimson flared lower side-skirt & aggressive swept front cheek blade
    add(
      crimsonMat,
      crimson,
      chinedStrake(1, [
        [-3.78, 0.88, -0.36, 1.38, -0.34, 1.48, -0.32],
        [-3.20, 1.10, -0.31, 1.56, -0.25, 1.66, -0.18],
        [-2.42, 1.16, -0.22, 1.58, -0.14, 1.72, -0.04],
        [-1.75, 1.12, -0.12, 1.48, -0.03, 1.64, 0.05],
        [-1.25, 1.02, -0.04, 1.24, 0.03, 1.34, 0.06]
      ])
    );
    // Carbon upper cap on the front side canard fin
    add(
      carbonMat,
      carbonDark,
      sculptedPlate(
        [
          [1.42, -0.24, -3.15],
          [1.58, -0.06, -2.42],
          [1.54, 0.06, -1.78]
        ],
        [
          [1.56, -0.26, -3.05],
          [1.76, -0.01, -2.30],
          [1.68, 0.09, -1.62]
        ],
        0.032,
        0.024
      )
    );

    // D. Pinched Waist Gull-Arm Bridge + Crimson Curved Under-Arch Lip
    const gullInner = [
      [0.86, 0.14, -0.82],
      [0.88, 0.16, 0.15],
      [0.86, 0.14, 1.15],
      [0.82, 0.12, 1.98]
    ];
    const gullOuter = [
      [1.58, 0.10, -0.22],
      [1.74, 0.12, 0.65],
      [1.78, 0.14, 1.55],
      [1.72, 0.12, 2.25]
    ];
    add(carbonMat, carbonMid, sculptedPlate(gullInner, gullOuter, 0.11, 0.08));
    add(
      crimsonMat,
      crimson,
      sculptedPlate(
        gullInner.map(([x, y, z]) => [x, y - 0.11, z + 0.02]),
        gullOuter.map(([x, y, z]) => [x, y - 0.11, z + 0.02]),
        0.02,
        0.065
      )
    );

    // E. Outboard Engine Pod (Teardrop Nacelle, Twin Dorsal Ports, Side Vector Rotor, Dagger Fins)
    const podStations = [
      [-0.45, 1.78, 0.05, 0.09, 0.05, 0.05, 0.72],
      [0.12, 1.80, 0.36, 0.11, 0.18, 0.16, 0.72],
      [0.85, 1.82, 0.50, 0.13, 0.25, 0.22, 0.75],
      [1.65, 1.80, 0.48, 0.14, 0.25, 0.21, 0.78],
      [2.28, 1.78, 0.38, 0.12, 0.20, 0.18, 0.80],
      [2.56, 1.78, 0.28, 0.11, 0.15, 0.15, 0.82]
    ];
    add(carbonMat, carbonMid, applyHullUVs(loft(podStations, 24)));

    // Sculpted dark pocket & twin machined circular port rings on top of outboard pod (rear ref!)
    add(
      alloyMat,
      voidBlack,
      sculptedPlate(
        [
          [1.66, 0.35, 1.10],
          [1.65, 0.36, 1.62],
          [1.68, 0.31, 2.04]
        ],
        [
          [1.96, 0.32, 1.12],
          [1.98, 0.33, 1.64],
          [1.92, 0.29, 2.02]
        ],
        0.015,
        0.03
      )
    );
    for (const [px, py, pz, r] of [
      [1.76, 0.365, 1.48, 0.065],
      [1.91, 0.35, 1.62, 0.065],
      [1.79, 0.34, 1.88, 0.052]
    ]) {
      add(
        alloyMat,
        titanium,
        new THREE.TorusGeometry(r, 0.018, 8, 20).rotateX(Math.PI / 2 - 0.22).translate(px, py, pz)
      );
      add(
        lampsMat,
        voidBlack,
        new THREE.CircleGeometry(r * 0.86, 16).rotateX(-Math.PI / 2 - 0.22).translate(px, py - 0.006, pz)
      );
    }

    // Recessed forward-side vectoring intake duct + spinning turbine on inner/outer pod shoulder
    add(
      alloyMat,
      gunmetal,
      new THREE.TorusGeometry(0.18, 0.035, 8, 22).rotateY(0.45).rotateX(-0.22).translate(1.52, 0.18, 0.58)
    );
    addRotor([side * 1.50, 0.18, 0.55], [side * -0.35, 0.18, -0.92], 0.16);

    // Outer Wing-Root Pod Collar & sculpted pod-to-wing fairing
    add(
      carbonMat,
      carbonDark,
      applyHullUVs(
        loft(
          [
            [0.45, 2.26, 0.14, 0.06, 0.07, 0.06, 0.76],
            [1.05, 2.34, 0.24, 0.04, 0.12, 0.10, 0.78],
            [1.58, 2.36, 0.25, 0.03, 0.14, 0.12, 0.80],
            [2.08, 2.36, 0.20, 0.02, 0.11, 0.11, 0.82]
          ],
          16
        )
      )
    );
    add(
      carbonMat,
      carbonMid,
      sculptedPlate(
        [
          [1.68, 0.24, -0.05],
          [1.82, 0.32, 0.65],
          [1.88, 0.28, 1.48]
        ],
        [
          [2.12, 0.14, 0.12],
          [2.42, 0.14, 0.78],
          [2.48, 0.12, 1.56]
        ],
        0.055,
        0.045
      )
    );

    // Rearward Twin Carbon Dagger Spear Blades on each outboard pod (rear ref!)
    add(
      carbonMat,
      carbonLight,
      chinedStrake(1, [
        [1.38, 1.56, 0.31, 1.78, 0.39, 1.98, 0.30],
        [2.12, 1.60, 0.34, 1.80, 0.44, 1.96, 0.32],
        [2.88, 1.70, 0.28, 1.82, 0.37, 1.90, 0.27],
        [3.54, 1.79, 0.16, 1.82, 0.21, 1.85, 0.16]
      ])
    );
    add(
      carbonMat,
      carbonDark,
      chinedStrake(1, [
        [1.62, 2.02, 0.14, 2.20, 0.24, 2.36, 0.13],
        [2.38, 2.08, 0.12, 2.26, 0.21, 2.40, 0.10],
        [3.12, 2.22, 0.03, 2.29, 0.08, 2.36, 0.01]
      ])
    );

    // F. Sleek Swept Delta Knife Wings (tight interceptor span matching concept art)
    add(
      carbonMat,
      carbonMid,
      applyHullUVs(
        airfoilWing(1, [
          [2.08, 0.12, 1.78, 0.12, 0.09, 0.06, 0.022],
          [2.78, 0.48, 1.72, 0.08, 0.075, 0.05, 0.018],
          [3.52, 0.88, 1.68, 0.01, 0.052, 0.036, 0.012],
          [4.24, 1.34, 1.68, -0.07, 0.024, 0.018, 0.005]
        ])
      )
    );
    // Crisp leading-edge titanium bevel & crimson under-wing edge trim
    add(
      alloyMat,
      titanium,
      chinedStrake(1, [
        [0.12, 2.06, 0.14, 2.16, 0.18, 2.24, 0.14],
        [0.62, 2.86, 0.09, 2.94, 0.13, 3.02, 0.09],
        [1.14, 3.68, 0.01, 3.74, 0.04, 3.80, 0.0],
        [1.52, 4.20, -0.07, 4.23, -0.05, 4.25, -0.07]
      ])
    );
    add(
      crimsonMat,
      crimsonDark,
      sculptedPlate(
        [
          [2.12, 0.04, 1.56],
          [2.98, 0.0, 1.58],
          [3.88, -0.06, 1.60]
        ],
        [
          [2.16, 0.04, 1.80],
          [3.02, 0.0, 1.75],
          [4.12, -0.08, 1.69]
        ],
        0.016,
        0.028
      )
    );

    // G. Layered Feathered Rear Spine Louvers + Twin Dorsal & Crimson Ventral Tail Fins
    for (let i = 0; i < 4; i++) {
      const z0 = 1.68 + i * 0.34;
      add(
        carbonMat,
        carbonLight,
        chinedStrake(1, [
          [z0, 0.12, 0.34 - i * 0.05, 0.32, 0.38 - i * 0.05, 0.52, 0.30 - i * 0.05],
          [z0 + 0.28, 0.06, 0.29 - i * 0.05, 0.22, 0.33 - i * 0.05, 0.36, 0.25 - i * 0.05]
        ])
      );
    }
    // Twin sleek dorsal tail spear blades flanking the center spine
    add(
      carbonMat,
      carbonLight,
      chinedStrake(1, [
        [1.52, 0.32, 0.33, 0.44, 0.45, 0.56, 0.30],
        [2.35, 0.26, 0.28, 0.36, 0.43, 0.46, 0.25],
        [3.18, 0.18, 0.18, 0.25, 0.31, 0.31, 0.15],
        [3.62, 0.15, 0.09, 0.18, 0.14, 0.20, 0.09]
      ])
    );
    // Twin crimson-underside inner ventral tail fins (clearly visible in rear ref!)
    add(
      crimsonMat,
      crimson,
      chinedStrake(1, [
        [1.98, 0.36, 0.03, 0.50, 0.09, 0.62, -0.05],
        [2.78, 0.34, -0.05, 0.45, 0.02, 0.55, -0.13],
        [3.48, 0.26, -0.14, 0.33, -0.09, 0.38, -0.18]
      ])
    );

    // H. Inner Main Jet Hood Cowl (wraps the inner thruster cleanly)
    add(
      carbonMat,
      carbonDark,
      applyHullUVs(
        loft(
          [
            [1.15, 0.88, 0.32, 0.10, 0.20, 0.18, 0.80],
            [1.92, 0.88, 0.38, 0.09, 0.24, 0.22, 0.82],
            [2.54, 0.88, 0.34, 0.08, 0.22, 0.22, 0.84]
          ],
          20
        )
      )
    );

    // I. 3 Glowing Cryo-Jet Thrusters Per Side (6 Total — Inner Main, Pod Main, Outer Wing-Root)
    const jets = [
      { x: 0.88, y: 0.08, z: 2.58, r: 0.265, len: 3.35 },
      { x: 1.78, y: 0.11, z: 2.48, r: 0.225, len: 3.05 },
      { x: 2.36, y: 0.02, z: 2.08, r: 0.145, len: 2.35 }
    ];
    for (const j of jets) {
      add(
        alloyMat,
        gunmetal,
        new THREE.CylinderGeometry(j.r * 1.05, j.r * 1.18, 0.36, 24)
          .rotateX(Math.PI / 2)
          .translate(j.x, j.y, j.z - 0.14)
      );
      add(alloyMat, titanium, new THREE.TorusGeometry(j.r, 0.032, 8, 28).translate(j.x, j.y, j.z + 0.04));
      add(lampsMat, cryoCyan, new THREE.TorusGeometry(j.r * 0.78, 0.034, 8, 24).translate(j.x, j.y, j.z + 0.055));
      add(lampsMat, iceWhite, new THREE.CircleGeometry(j.r * 0.62, 24).translate(j.x, j.y, j.z + 0.058));

      // 4-fin volumetric radial cryo-plasma plume
      const fins = Array.from({ length: 4 }, (_, k) =>
        new THREE.PlaneGeometry(j.r * 3.9, j.len)
          .rotateX(Math.PI / 2)
          .translate(0, 0, j.len * 0.5)
          .rotateZ((Math.PI * k) / 4)
      );
      const plume = new THREE.Mesh(mergeGeometries(fins), plumeMat);
      fins.forEach((g) => g.dispose());
      plume.position.set(j.x * side, j.y, j.z + 0.06);
      plume.renderOrder = 1;
      ship.add(plume);
      jetPlumes.push({ mesh: plume, baseLen: 1.0, radius: j.r });
    }
  }

  // Merge batched static hull/trim/lamp geometries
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
  // 4. CRYO-VAPOR WINGTIP & POD WAKE PARTICLES + DYNAMIC ENGINE LIGHTING
  // ---------------------------------------------------------------------------
  const sparkCount = 24;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSeeds = Array.from({ length: sparkCount }, (_, i) => ({
    side: i % 2 === 0 ? 1 : -1,
    anchor: i % 3 === 0 ? 'wing' : 'pod',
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
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const vaporPoints = new THREE.Points(sparkGeo, sparkMat);
  vaporPoints.renderOrder = 2;
  ship.add(vaporPoints);

  const engineLight = new THREE.PointLight(0x40dcff, 3.0, 13);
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
      const p = jetPlumes[i];
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 30 + i * 1.7);
      const w = 0.88 + 0.28 * throttle + 0.14 * charge;
      const lenScale = (0.76 + 0.68 * throttle + 0.38 * charge) * flicker;
      p.mesh.scale.set(w, w, lenScale);
    }

    turbinePhase += dt * (2.8 + 9.2 * throttle + 4.0 * charge);
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.z = (i % 2 === 0 ? 1 : -1) * (1 + (i % 3) * 0.15) * turbinePhase;
    }

    for (let i = 0; i < sparkCount; i++) {
      const s = sparkSeeds[i];
      const u = (s.phase + elapsed * s.speed * (0.42 + 0.25 * throttle)) % 1.0;
      const baseX = s.anchor === 'wing' ? 4.18 : 1.82;
      const baseY = s.anchor === 'wing' ? -0.06 : 0.20;
      const baseZ = s.anchor === 'wing' ? 1.66 : 3.25;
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

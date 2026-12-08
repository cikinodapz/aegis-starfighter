import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft } from './ShipGeometry.js';

const vec = ([x, y, z]) => new THREE.Vector3(x, y, z);
const spline = (points) => new THREE.CatmullRomCurve3(points.map(vec));
const TAU = 2 * Math.PI;

function surface(vertices, indices) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Crown, chine and folded underside share longitudinal rails. Pinching the rails
// together at their ends gives the plates sharp tips without cone-shaped caps.
function blade(inner, outer, crown, thickness) {
  const left = spline(inner),
    right = spline(outer);
  const vertices = [],
    indices = [];
  const profile = [
    [0, 0],
    [0.12, 0.4],
    [0.35, 0.87],
    [0.56, 1],
    [0.73, 0.81],
    [0.89, 0.43],
    [1, 0],
    [0.95, -0.43],
    [0.6, -1],
    [0.1, -0.68]
  ];
  const count = profile.length,
    steps = Math.max(9, (inner.length - 1) * 3);
  for (let i = 0; i <= steps; i++) {
    const a = left.getPoint(i / steps),
      b = right.getPoint(i / steps);
    const taper = Math.min(1, a.distanceTo(b) * 2.5);
    for (let j = 0; j < count; j++) {
      const [u, h] = profile[j];
      const p = a.clone().lerp(b, u);
      vertices.push(p.x, p.y + taper * h * (h > 0 ? crown : thickness), p.z);
      if (i === steps) continue;
      const k = i * count + j,
        n = i * count + ((j + 1) % count);
      indices.push(k, k + count, n, n, k + count, n + count);
    }
  }
  for (let j = 1; j < count - 1; j++) {
    indices.push(0, j, j + 1, steps * count, steps * count + j + 1, steps * count + j);
  }
  // Wing webs run spanwise; cowls run fore to aft. Keep both crowns facing up.
  const across = right.getPoint(0.5).sub(left.getPoint(0.5));
  if (left.getTangent(0.5).cross(across).y < 0) {
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return surface(vertices, indices);
}

function piping(points, radius) {
  return new THREE.TubeGeometry(spline(points), (points.length - 1) * 6, radius, 6, false);
}

// Sections follow the same rounded polygon. Its forward rim is raked back at
// the brow so the open duct and its vanes can be read from the tactical camera.
const ductOutline = [
  [-0.96, -0.86],
  [-0.68, -0.98],
  [0.34, -0.96],
  [0.5, -0.79],
  [1.08, 0.77],
  [0.82, 1.0],
  [-0.68, 0.6],
  [-1.05, 0.31]
];
function ductRing([x, y, z, w, h, rake]) {
  const corners = ductOutline.map(([u, v]) => vec([x + u * w, y + v * h, z + v * rake + u * 0.055]));
  return corners.flatMap((p, i) => {
    const prev = corners[(i + corners.length - 1) % corners.length],
      next = corners[(i + 1) % corners.length];
    return new THREE.QuadraticBezierCurve3(p.clone().lerp(prev, 0.13), p, p.clone().lerp(next, 0.13)).getPoints(4);
  });
}
function ductSkin(rows, inward = false) {
  const rings = rows.map(ductRing),
    vertices = [],
    indices = [];
  const n = rings[0].length;
  rings.forEach((ring, i) =>
    ring.forEach((p, j) => {
      vertices.push(p.x, p.y, p.z);
      if (i + 1 === rings.length) return;
      const a = i * n + j,
        b = i * n + ((j + 1) % n);
      if (inward) indices.push(a, a + n, b, b, a + n, b + n);
      else indices.push(a, b, a + n, b, b + n, a + n);
    })
  );
  return surface(vertices, indices);
}

// A folded cheek with a recessed side inlet. The lower-forward corner of the
// cheek is the chin splitter; the upper-aft corner lifts clear of the wing root.
function cheekVent() {
  const outline = [
    [1.72, -0.48, -4.46],
    [1.91, -0.25, -3.91],
    [2.1, 0.065, -3.18],
    [2.18, 0.18, -2.48],
    [2.23, 0.23, -1.85],
    [2.22, 0.3, -1.34],
    [2.15, -0.01, -1.82],
    [2.08, -0.22, -2.36],
    [1.93, -0.35, -3.23]
  ];
  const aperture = [
    [1.91, -0.28, -3.68],
    [2.01, -0.17, -3.47],
    [2.105, -0.03, -3.08],
    [2.16, 0.07, -2.53],
    [2.2, 0.13, -2.03],
    [2.2, 0.145, -1.95],
    [2.16, 0.008, -2.17],
    [2.085, -0.14, -2.61],
    [2.0, -0.235, -3.16]
  ];
  function strip(first, second) {
    const vertices = [...first, ...second].flat(),
      indices = [];
    const n = first.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      indices.push(i, j, n + i, j, n + j, n + i);
    }
    return surface(vertices, indices);
  }
  const well = aperture.map(([x, y, z]) => [x - 0.082, y, z + 0.035]);
  const innerEdge = outline.map(([x, y, z]) => [x - 0.13, y + 0.008, z + 0.018]);
  const cap = [];
  for (let i = 1; i < well.length - 1; i++) cap.push(0, i, i + 1);
  return [strip(outline, aperture), strip(aperture, well), surface(well.flat(), cap), strip(innerEdge, outline)];
}

function coachwork(glass = false) {
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: glass ? 0.25 : 0.61,
    roughness: glass ? 0.17 : 0.36,
    clearcoat: glass ? 0.84 : 0.5,
    clearcoatRoughness: glass ? 0.16 : 0.34
  });
  material.customProgramCacheKey = () => (glass ? 'noctis-glass-v2' : 'noctis-twill-v2');
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPanel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPanel=position;');
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vPanel;'
    );
    if (!glass)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 thread = vec2(vPanel.x + vPanel.z, vPanel.x - vPanel.z + .5*vPanel.y)*72.;
      vec2 pixel = fwidth(thread);
      float visible = 1. - smoothstep(.55, 3.1, max(pixel.x, pixel.y));
      diffuseColor.rgb *= 1. + visible * .065 * sin(thread.x) * cos(thread.y*.5);
    `
      );
    // Broad world-space reflection cards keep the different sheet angles visible in dark sectors.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sky = smoothstep(-.25,.85,r.y);
      float warm = pow(max(0.,dot(r,normalize(vec3(-.68,.65,-.36)))), 4.);
      float strip = exp(-9.*abs(r.y + .29*r.x - .31)) * smoothstep(-.4,.65,r.z);
      float fresnel = pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.), 3.);
      ${
        glass
          ? `outgoingLight = .34*diffuseColor.rgb + vec3(.004,.006,.010) + vec3(.015,.022,.030)*sky + vec3(.092,.073,.060)*warm +
                         vec3(.014,.022,.030)*strip + .040*fresnel;`
          : `outgoingLight += diffuseColor.rgb*(.045 + .16*sky) + vec3(.10,.085,.068)*warm +
                         vec3(.034,.045,.052)*strip + vec3(.014,.021,.025)*fresnel;`
      }
      #include <opaque_fragment>
    `
    );
  };
  return material;
}

const fuselage = [
  [-4.55, 0, 0.36, -0.09, 0.075, 0.1, 0.52],
  [-4.38, 0, 0.57, -0.068, 0.135, 0.15, 0.56],
  [-3.83, 0, 0.81, -0.012, 0.22, 0.24, 0.64],
  [-3.1, 0, 1.1, 0.045, 0.31, 0.3, 0.73],
  [-2.05, 0, 1.34, 0.1, 0.38, 0.37, 0.78],
  [-0.8, 0, 1.51, 0.13, 0.4, 0.405, 0.84],
  [0.4, 0, 1.44, 0.15, 0.43, 0.42, 0.87],
  [1.51, 0, 1.18, 0.15, 0.43, 0.37, 0.86],
  [2.48, 0, 0.87, 0.11, 0.32, 0.32, 0.76],
  [3.25, 0, 0.57, 0.05, 0.23, 0.26, 0.7],
  [3.63, 0, 0.29, 0.014, 0.135, 0.14, 0.61]
];
const windshield = [
  [-2.75, 0, 0.18, 0.334, 0.055, 0.02],
  [-2.57, 0, 0.5, 0.353, 0.17, 0.02],
  [-2.11, 0, 0.8, 0.378, 0.34, 0.02],
  [-1.35, 0, 0.965, 0.4, 0.49, 0.02],
  [-0.38, 0, 1.015, 0.44, 0.582, 0.02],
  [0.53, 0, 0.9, 0.47, 0.54, 0.02],
  [1.28, 0, 0.7, 0.475, 0.41, 0.02],
  [1.92, 0, 0.45, 0.45, 0.24, 0.02],
  [2.31, 0, 0.13, 0.395, 0.07, 0.02]
];

// Cut a swept seam across the loft, keeping its section normals continuous into the rear roof.
function cockpitPanels() {
  const sides = 42;
  const shell = loft(
    windshield.map(([z, x, w, y, h]) => [z, x, w, y, h * 0.88, 0.02]),
    sides,
    true
  );
  const steps = (windshield.length - 1) * 3;
  const pos = shell.attributes.position,
    norm = shell.attributes.normal;
  const panels = [[], []],
    normals = [[], []],
    indices = [],
    glassUV = [];
  // Near sill, crown and far sill on the smoked glass in the supplied concept.
  const near = spline([
    [391, 600, 0],
    [422, 593, 0],
    [481, 570, 0],
    [549, 541, 0],
    [610, 512, 0],
    [626, 477, 0]
  ]);
  const center = spline([
    [384, 594, 0],
    [398, 551, 0],
    [448, 513, 0],
    [500, 488, 0],
    [554, 472, 0],
    [605, 462, 0]
  ]);
  const far = spline([
    [383, 587, 0],
    [399, 529, 0],
    [432, 490, 0],
    [474, 467, 0],
    [523, 454, 0],
    [563, 454, 0]
  ]);
  for (let j = 0; j <= sides; j++) {
    const shoulder = Math.abs(Math.cos((Math.PI * j) / sides));
    const cut = 0.686 - 0.115 * Math.pow(shoulder, 3);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const widthFraction = Math.cos((Math.PI * j) / sides);
      const pixel = center.getPoint(t).lerp((widthFraction < 0 ? near : far).getPoint(t), Math.abs(widthFraction));
      glassUV.push(pixel.x / 1100, 1 - pixel.y / 1140);
      for (let panel = 0; panel < 2; panel++) {
        const u = (panel === 0 ? t * cut : cut + t * (1 - cut)) * steps;
        const i = j * (steps + 1) + Math.min(steps - 1, Math.floor(u));
        const f = u - Math.min(steps - 1, Math.floor(u));
        const p = new THREE.Vector3()
          .fromBufferAttribute(pos, i)
          .lerp(new THREE.Vector3().fromBufferAttribute(pos, i + 1), f);
        const n = new THREE.Vector3()
          .fromBufferAttribute(norm, i)
          .lerp(new THREE.Vector3().fromBufferAttribute(norm, i + 1), f)
          .normalize();
        if (panel === 1) p.addScaledVector(n, 0.013);
        panels[panel].push(...p.toArray());
        normals[panel].push(...n.toArray());
      }
      if (j < sides && k < steps) {
        const a = j * (steps + 1) + k,
          b = a + steps + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  shell.dispose();
  return panels.map((coordinates, i) => {
    const g = surface(coordinates, indices);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals[i], 3));
    if (i === 0) g.setAttribute('uv', new THREE.Float32BufferAttribute(glassUV, 2));
    return g;
  });
}

// UV rails follow the carbon panels on the supplied 1100 x 1140 concept sheet.
// Only panel interiors are sampled. Both sides of the physical mesh use the same layup.
const bonnetUV = [
  [-4.55, 0.4, 223, 780, 275, 770],
  [-3.7, 0.84, 261, 744, 315, 714],
  [-2.4, 1.22, 340, 644, 402, 609],
  [-1.25, 1.48, 399, 608, 484, 579],
  [0.55, 1.43, 535, 540, 616, 512],
  [1.65, 1.17, 600, 455, 666, 447],
  [3.63, 0.29, 647, 432, 688, 415]
];
const cowlUV = [
  [-4.35, 0.68, 333, 755, 459, 719],
  [-3.78, 0.68, 352, 737, 482, 708],
  [-3.12, 0.71, 391, 708, 522, 688],
  [-2.43, 0.73, 444, 664, 566, 655],
  [-1.84, 0.65, 486, 642, 588, 632],
  [-0.55, 0.31, 556, 606, 602, 602],
  [0.2, 0.12, 588, 603, 603, 600]
];
let panelTexture = null;
function getPanelTexture() {
  if (!panelTexture && typeof document !== 'undefined') {
    panelTexture = new THREE.TextureLoader().load('./assets/ship_noctis.jpg');
    panelTexture.colorSpace = THREE.SRGBColorSpace;
  }
  return panelTexture;
}
function layup(geometry, rails, center, paired) {
  const position = geometry.attributes.position,
    uv = [];
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    let j = 0;
    while (j < rails.length - 2 && z > rails[j + 1][0]) j++;
    const a = rails[j],
      b = rails[j + 1],
      t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    const value = (k) => THREE.MathUtils.lerp(a[k], b[k], t);
    const x = (position.getX(i) - center) / value(1);
    const u = THREE.MathUtils.clamp(paired ? (x + 1) * 0.5 : Math.abs(x), 0, 1);
    uv.push(THREE.MathUtils.lerp(value(2), value(4), u) / 1100, 1 - THREE.MathUtils.lerp(value(3), value(5), u) / 1140);
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

function exhaustMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, drive: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv; uniform float time,drive;
      void main(){
        float d=vUv.y;
        float axis=(vUv.x-.5)/(.30+.12*sin(d*3.14));
        axis += .05*d*sin(d*23.-time*8.);
        float core=exp(-9.*axis*axis)*pow(1.-d,2.65);
        float wake=exp(-3.7*axis*axis)*pow(1.-d,1.15);
        float cells=1.+.14*cos(33.*d-time*4.)*(1.-d);
        vec3 rgb=vec3(.09,.61,.81)*wake + vec3(.95,.99,1.)*core*cells;
        gl_FragColor=vec4(rgb, .82*drive);
      }`
  });
}

export function buildNoctisMesh() {
  const ship = new THREE.Group();
  ship.name = 'NOCTIS VEGA';
  ship.scale.setScalar(0.86);
  const alloy = coachwork(),
    glass = coachwork(true);
  glass.map = getPanelTexture();
  const laminate = new THREE.MeshStandardMaterial({
    map: glass.map,
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.35
  });
  const mechanical = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.43, roughness: 0.52 });
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const batches = new Map();
  const jet = exhaustMaterial(),
    streams = [];
  const graphite = 0x343c41,
    titanium = 0x727c80,
    shadow = 0x161b20,
    rubber = 0x090d11;
  const red = 0x71252c,
    ice = 0xe6ffff;

  function part(mat, hex, geo, side = 1) {
    if (side < 0) {
      geo.scale(-1, 1, 1);
      const index = geo.index.array;
      for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    }
    if (mat !== laminate && mat !== glass) geo.deleteAttribute('uv');
    const color = new THREE.Color(hex),
      rgb = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geo);
  }

  part(laminate, 0xd0d4d8, layup(loft(fuselage, 32), bonnetUV, 0, false));
  part(
    mechanical,
    shadow,
    loft(
      fuselage.map(([z, x, w, y, top, btm, c]) => [z + 0.025, x, w * 0.97, y - 0.1, top * 0.59, btm * 1.13, c]),
      28
    )
  );
  part(
    alloy,
    0x3b444a,
    loft(
      windshield.map(([z, x, w, y, h]) => [z - 0.016, x, w + 0.045, y - 0.052, h * 0.84 - 0.028, 0.04]),
      30,
      true
    )
  );
  const [windscreen, roof] = cockpitPanels();
  part(glass, 0xdce5e8, windscreen);
  part(laminate, 0x99a3a9, layup(roof, bonnetUV, 0, false));

  // Each cowl starts at an actual aperture. The outside flows into the rear shoulder;
  // its inner wall converges on a dark compressor face inside the mouth.
  const rim = [1.35, -0.03, -3.91, 0.655, 0.4, 0.39];
  const back = [1.35, -0.03, -3.15, 0.465, 0.25, 0.19];
  const jacket = [
    rim,
    [1.36, 0.015, -3.66, 0.67, 0.448, 0.33],
    [1.38, 0.1, -3.16, 0.7, 0.52, 0.22],
    [1.4, 0.17, -2.48, 0.72, 0.53, 0.1],
    [1.44, 0.21, -1.84, 0.65, 0.43, 0.06],
    [1.47, 0.22, -1.14, 0.48, 0.28, 0.04],
    [1.51, 0.24, -0.45, 0.26, 0.15, 0.03],
    [1.51, 0.24, 0.05, 0.075, 0.055, 0.02]
  ];
  for (const side of [-1, 1]) {
    const add = (mat, tint, geometry) => part(mat, tint, geometry, side);
    const sheet = (tint, inner, outer, crown = 0.06, depth = 0.05) =>
      add(alloy, tint, blade(inner, outer, crown, depth));
    const seam = (mat, tint, radius, points) => add(mat, tint, piping(points, radius));

    // The broad chisel nose rolls into two long shoulder creases alongside the glass.
    sheet(
      0x384349,
      [
        [0.025, -0.012, -4.55],
        [0.13, 0.115, -4.0],
        [0.39, 0.27, -3.32],
        [0.66, 0.39, -2.48],
        [0.88, 0.43, -1.85]
      ],
      [
        [0.4, -0.04, -4.5],
        [0.59, 0.1, -4.0],
        [0.82, 0.25, -3.38],
        [1.1, 0.39, -2.58],
        [1.29, 0.44, -1.94]
      ],
      0.074,
      0.041
    );
    // Broad cockpit sill flows from the fender into the wing root. Its underside closes
    // the volume at oblique angles, where a narrow trim strip would float above the hull.
    sheet(
      0x444f56,
      [
        [0.91, 0.34, -2.43],
        [1.025, 0.445, -1.42],
        [1.055, 0.495, -0.22],
        [0.91, 0.49, 1.03],
        [0.59, 0.46, 2.08],
        [0.29, 0.31, 3.28]
      ],
      [
        [1.43, 0.34, -2.23],
        [1.67, 0.385, -1.49],
        [1.79, 0.3, -0.19],
        [1.71, 0.25, 0.86],
        [1.35, 0.25, 2.02],
        [0.48, 0.29, 3.32]
      ],
      0.066,
      0.235
    );
    seam(mechanical, shadow, 0.016, [
      [1.27, 0.442, -2.23],
      [1.42, 0.465, -1.43],
      [1.46, 0.457, -0.45],
      [1.41, 0.437, 0.35],
      [1.28, 0.435, 1.04]
    ]);
    add(laminate, 0xebeff0, layup(ductSkin(jacket), cowlUV, 1.37, true));
    const innerLip = [rim[0], rim[1], rim[2] + 0.023, 0.586, 0.335, 0.345];
    add(mechanical, 0x4a565a, ductSkin([rim, innerLip], true));
    const throat = ductSkin([innerLip, back], true);
    add(light, 0xffffff, throat);
    const throatColors = throat.attributes.color,
      ringSize = throatColors.count / 2;
    for (let i = 0; i < throatColors.count; i++) {
      const floor = Math.max(0, -(throat.attributes.position.getY(i) + 0.03) * 3.2);
      const tint = i < ringSize ? 0.009 + 0.051 * floor : 0.0018 + 0.004 * floor;
      throatColors.setXYZ(i, tint * 0.84, tint * 0.97, tint * 1.1);
    }
    // Recessed transverse grooves follow the sloping duct floor.
    for (let i = 1; i <= 6; i++) {
      const t = i / 8;
      const section = innerLip.map((value, k) => THREE.MathUtils.lerp(value, back[k], t));
      const ring = ductRing(section);
      const a = ring[8].clone(),
        b = ring[11].clone();
      a.y += 0.009;
      b.y += 0.009;
      seam(mechanical, 0x28343a, 0.009, [a.toArray(), b.toArray()]);
    }
    const backRing = ductRing(back);
    const fanIndices = [];
    for (let i = 1; i < backRing.length - 1; i++) fanIndices.push(0, i + 1, i);
    add(
      light,
      rubber,
      surface(
        backRing.flatMap((p) => p.toArray()),
        fanIndices
      )
    );
    for (let i = 0; i < 5; i++) {
      const x = 1.08 + i * 0.136;
      add(
        mechanical,
        0x364148,
        new THREE.BoxGeometry(0.026, 0.324, 0.14).rotateX(-0.35).rotateZ(-0.13).translate(x, -0.035, -3.235)
      );
    }

    // Inset running lights trace the outer and upper facets of the intake lip.
    const lip = ductRing([rim[0], rim[1], rim[2] - 0.032, 0.628, 0.369, 0.365]);
    const lightPath = (start, end) => lip.slice(start, end).map((p) => p.toArray());
    seam(light, ice, 0.027, lightPath(16, 32));
    seam(light, 0xb9eaf0, 0.014, lightPath(5, 11));
    // A lower splitter projects past the intake floor and folds up into the red side skirt.
    sheet(
      0x2b343a,
      [
        [0.71, -0.38, -4.32],
        [1.01, -0.403, -4.38],
        [1.4, -0.405, -4.38],
        [1.68, -0.34, -4.22]
      ],
      [
        [0.74, -0.35, -4.18],
        [1.05, -0.35, -4.13],
        [1.43, -0.35, -4.1],
        [1.7, -0.29, -4.12]
      ],
      0.021,
      0.042
    );
    const [cheek, recess, backing, foldedEdge] = cheekVent();
    add(light, 0x64232d, cheek);
    add(mechanical, 0x55232c, recess);
    add(light, 0x16171d, backing);
    add(mechanical, 0x343b40, foldedEdge);

    // Four scalloped wing spars. Their curved leading edges meet at the
    // forward hooks; the open bays between them expose the engine hardware.
    const rootFront = [
      [0.91, 0.18, -2.03],
      [1.5, 0.18, -1.5],
      [1.95, 0.17, -0.71],
      [2.33, 0.18, -0.26],
      [2.67, 0.23, -0.18],
      [2.96, 0.28, -0.51],
      [3.13, 0.29, -0.94]
    ];
    const rootBack = [
      [0.83, 0.09, 2.72],
      [1.24, 0.085, 2.69],
      [1.71, 0.1, 2.39],
      [2.08, 0.1, 1.66],
      [2.44, 0.14, 0.99],
      [2.83, 0.2, 0.32],
      [3.13, 0.29, -0.94]
    ];
    sheet(
      red,
      rootFront.map(([x, y, z]) => [x, y - 0.115, z - 0.018]),
      rootBack.map(([x, y, z]) => [x, y - 0.11, z]),
      0.04,
      0.1
    );
    sheet(graphite, rootFront, rootBack, 0.13, 0.085);

    const knifeLead = [
      [3.13, 0.29, -0.94],
      [3.31, 0.27, -0.43],
      [3.73, 0.2, -0.07],
      [4.25, 0.12, 0.27],
      [4.91, 0.04, 0.65],
      [5.58, -0.07, 1.05]
    ];
    const knifeTrail = [
      [3.17, 0.28, -0.89],
      [3.23, 0.24, 0.43],
      [3.61, 0.18, 0.91],
      [4.2, 0.1, 1.06],
      [4.93, 0.0, 1.1],
      [5.6, -0.07, 1.07]
    ];
    sheet(
      red,
      knifeLead.map(([x, y, z]) => [x, y - 0.067, z]),
      knifeTrail.map(([x, y, z]) => [x, y - 0.06, z]),
      0.035,
      0.036
    );
    sheet(0x626b71, knifeLead, knifeTrail, 0.1, 0.052);
    sheet(
      shadow,
      [
        [3.39, 0.345, -0.26],
        [3.75, 0.28, 0.11],
        [4.25, 0.2, 0.45],
        [4.97, 0.08, 0.83],
        [5.49, -0.035, 1.036]
      ],
      [
        [3.45, 0.346, -0.19],
        [3.82, 0.28, 0.29],
        [4.37, 0.2, 0.64],
        [5.03, 0.078, 0.93],
        [5.5, -0.035, 1.04]
      ],
      0.018,
      0.012
    );
    // Rear tie bar and raised spines leave real triangular openings through the wing.
    sheet(
      0x3e484e,
      [
        [1.14, 0.15, 2.37],
        [1.63, 0.16, 2.48],
        [2.24, 0.19, 2.16],
        [2.88, 0.19, 1.6],
        [3.53, 0.19, 1.03],
        [4.22, 0.12, 0.84]
      ],
      [
        [1.22, 0.12, 2.94],
        [1.72, 0.14, 2.95],
        [2.42, 0.16, 2.6],
        [3.0, 0.17, 2.0],
        [3.75, 0.17, 1.38],
        [4.36, 0.1, 0.88]
      ],
      0.085,
      0.09
    );
    sheet(
      0x536069,
      [
        [1.08, 0.35, -0.43],
        [1.23, 0.47, 0.37],
        [1.41, 0.56, 1.28],
        [1.57, 0.69, 2.26],
        [1.68, 0.79, 3.15],
        [1.74, 0.87, 3.81]
      ],
      [
        [1.13, 0.35, -0.42],
        [1.62, 0.43, 0.4],
        [1.9, 0.49, 1.39],
        [1.97, 0.59, 2.31],
        [1.85, 0.73, 3.2],
        [1.75, 0.87, 3.83]
      ],
      0.14,
      0.12
    );
    sheet(
      0x404c54,
      [
        [3.12, 0.3, -0.92],
        [2.9, 0.36, -0.08],
        [2.78, 0.46, 0.79],
        [2.78, 0.53, 1.63],
        [2.84, 0.62, 2.45],
        [2.86, 0.69, 3.14]
      ],
      [
        [3.14, 0.3, -0.92],
        [3.22, 0.36, -0.04],
        [3.2, 0.43, 0.82],
        [3.12, 0.5, 1.75],
        [2.98, 0.59, 2.5],
        [2.87, 0.69, 3.16]
      ],
      0.145,
      0.095
    );
    seam(mechanical, shadow, 0.019, [
      [3.116, 0.32, -0.81],
      [3.02, 0.45, -0.04],
      [2.97, 0.565, 0.84],
      [2.96, 0.645, 1.62],
      [2.91, 0.694, 2.28]
    ]);
    // A swept, slotted fairing houses each compressor. A low bridge and an elevated
    // outer shoulder wrap the inlet, leaving a tapered opening above the rotor.
    for (const [cx, cz] of [
      [1.2, 1.43],
      [2.54, 0.83]
    ]) {
      const path = (points) => points.map(([x, y, z]) => [cx + x, y, cz + z]);
      sheet(
        0x424d54,
        path([
          [-0.36, 0.34, -0.89],
          [-0.49, 0.46, -0.34],
          [-0.5, 0.54, 0.31],
          [-0.43, 0.53, 0.92],
          [-0.28, 0.43, 1.46],
          [0.06, 0.35, 1.8]
        ]),
        path([
          [-0.33, 0.34, -0.86],
          [-0.19, 0.42, -0.32],
          [-0.19, 0.49, 0.22],
          [0.11, 0.54, 0.77],
          [0.21, 0.45, 1.37],
          [0.07, 0.35, 1.81]
        ]),
        0.068,
        0.08
      );
      sheet(
        0x5d676c,
        path([
          [0.34, 0.34, -0.92],
          [0.28, 0.42, -0.46],
          [0.23, 0.46, -0.04],
          [0.15, 0.52, 0.44],
          [0.1, 0.54, 0.8],
          [0.19, 0.42, 1.41]
        ]),
        path([
          [0.38, 0.34, -0.93],
          [0.53, 0.45, -0.45],
          [0.56, 0.49, 0.03],
          [0.49, 0.55, 0.5],
          [0.38, 0.55, 0.96],
          [0.21, 0.42, 1.45]
        ]),
        0.075,
        0.075
      );
    }
    // Raised fan of overlapping tail panels follows the canopy into the central spine.
    sheet(
      0x535e64,
      [
        [0.24, 0.58, 1.94],
        [0.36, 0.55, 2.24],
        [0.31, 0.46, 2.73],
        [0.15, 0.35, 3.16]
      ],
      [
        [0.61, 0.55, 1.93],
        [0.81, 0.5, 2.27],
        [0.68, 0.42, 2.79],
        [0.4, 0.36, 3.35]
      ],
      0.043,
      0.037
    );
    sheet(
      0x131b1f,
      [
        [1.35, 0.475, -1.88],
        [1.43, 0.477, -1.56],
        [1.46, 0.475, -1.24]
      ],
      [
        [1.54, 0.475, -1.8],
        [1.62, 0.467, -1.56],
        [1.48, 0.475, -1.24]
      ],
      0.008,
      0.014
    );
    for (let i = 0; i < 5; i++) {
      const z = -1.78 + i * 0.089;
      seam(mechanical, 0x737c7c, 0.016, [
        [1.4 + i * 0.014, 0.495, z],
        [1.56 - i * 0.012, 0.491, z + 0.043]
      ]);
    }
    // Inboard dorsal gills provide scale beside the continuous smoked canopy.
    for (let i = 0; i < 6; i++) {
      const z = 1.58 + i * 0.17;
      seam(mechanical, shadow, 0.027, [
        [0.67 - i * 0.047, 0.59 - i * 0.031, z],
        [0.85 - i * 0.045, 0.594 - i * 0.032, z - 0.1]
      ]);
    }

    for (const [x, y, z, radius] of [
      [1.19, 0.075, 3.15, 0.3],
      [2.54, 0.14, 2.56, 0.32]
    ]) {
      const axis = new THREE.Vector3(0.02, 0.74, -0.68).normalize();
      const ringPose = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
      const origin = vec([x, y + 0.045, z - 1.7]);
      const atFace = (geo, offset) =>
        geo.applyQuaternion(ringPose).translate(...origin.clone().addScaledVector(axis, offset).toArray());
      // Compressor and exhaust are opposite ends of the same nacelle.
      add(
        mechanical,
        0x23282a,
        loft(
          [
            [z - 2.23, x, radius * 0.52, y + 0.12, 0.13, 0.12],
            [z - 1.72, x, radius * 1.2, y + 0.09, 0.29, 0.24],
            [z - 0.87, x, radius * 1.4, y, 0.35, 0.31],
            [z - 0.24, x, radius * 1.21, y, 0.32, 0.28],
            [z, x, radius, y, 0.265, 0.265]
          ],
          24
        )
      );
      add(mechanical, rubber, atFace(new THREE.CircleGeometry(radius * 1.02, 32), 0.34));
      add(mechanical, 0x42484b, atFace(new THREE.TorusGeometry(radius, 0.029, 8, 32), 0.35));
      for (let i = 0; i < 12; i++) {
        const vane = surface(
          [0.045, 0, 0, radius * 0.89, 0.019, 0.005, radius * 0.84, 0.071, 0.023, 0.08, 0.05, 0.034],
          [0, 1, 2, 0, 2, 3]
        );
        add(mechanical, 0x303a3e, atFace(vane.rotateZ((i * TAU) / 12), 0.354));
      }
      add(alloy, 0x4d555a, atFace(new THREE.SphereGeometry(radius * 0.33, 16, 10).scale(1, 1, 0.49), 0.38));
      add(
        mechanical,
        shadow,
        new THREE.CylinderGeometry(radius * 1.02, radius * 1.15, 0.35, 28)
          .rotateX(Math.PI / 2)
          .translate(x, y, z - 0.11)
      );
      add(alloy, titanium, new THREE.TorusGeometry(radius, 0.035, 8, 30).translate(x, y, z + 0.062));
      add(light, 0x8ce9f4, new THREE.TorusGeometry(radius * 0.8, 0.032, 6, 28).translate(x, y, z + 0.071));
      add(light, ice, new THREE.CircleGeometry(radius * 0.64, 28).translate(x, y, z + 0.072));
      const length = x > 2 ? 4.35 : 3.65;
      const fins = Array.from({ length: 3 }, (_, i) =>
        new THREE.PlaneGeometry(radius * 3.8, length)
          .rotateX(Math.PI / 2)
          .translate(0, 0, length * 0.5)
          .rotateZ((Math.PI * i) / 3)
      );
      const plume = new THREE.Mesh(mergeGeometries(fins), jet);
      fins.forEach((g) => g.dispose());
      plume.position.set(x * side, y, z + 0.073);
      ship.add(plume);
      streams.push(plume);
    }
  }
  for (const [material, geometries] of batches) {
    ship.add(new THREE.Mesh(mergeGeometries(geometries), material));
    geometries.forEach((g) => g.dispose());
  }
  ship.userData.updateSystems = (elapsed, active, boost = 1) => {
    jet.uniforms.time.value = elapsed;
    jet.uniforms.drive.value = active ? 1.24 : Math.min(1.18, 0.7 + boost * 0.23);
    for (const plume of streams) plume.scale.z = boost * (1 + 0.035 * Math.sin(elapsed * 16 + plume.position.x));
  };
  return ship;
}

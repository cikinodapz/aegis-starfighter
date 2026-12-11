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

// Each station describes [z, center X, half beam, beltline Y, crown, belly].
// Splining the longitudinal rails keeps the reflections flowing across the coachwork.
function loft(stations, sides = 16, canopy = false) {
  const positions = [], indices = [];
  const steps = (stations.length - 1) * 2;
  const count = canopy ? sides + 1 : sides;
  for (let j = 0; j < count; j++) {
    const a = (canopy ? Math.PI : TAU) * j / sides;
    const rail = curve(stations.map(([z, x, w, y, top, bottom]) =>
      vec(x + w * Math.cos(a), y + (Math.sin(a) >= 0 ? top : bottom) * Math.sin(a), z)));
    for (const p of rail.getPoints(steps)) positions.push(p.x, p.y, p.z);
  }
  for (let j = 0; j < sides; j++) {
    const next = (j + 1) % count;
    for (let i = 0; i < steps; i++) {
      const a = j * (steps + 1) + i, b = next * (steps + 1) + i;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  if (!canopy) {
    for (const i of [0, steps]) {
      const [z, x, , y] = stations[i === 0 ? 0 : stations.length - 1];
      const center = positions.length / 3;
      positions.push(x, y, z);
      for (let j = 0; j < sides; j++) {
        const a = j * (steps + 1) + i, b = ((j + 1) % sides) * (steps + 1) + i;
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

// Four separate strips keep the ridge and rolled-under lip hard along each armor panel.
function strake(side, rows) {
  const positions = [], indices = [];
  for (let edge = 0; edge < 4; edge++) {
    const strip = positions.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [z, ix, iy, cx, cy, ox, oy] = rows[i];
      const section = [[ix,iy], [cx,cy], [ox,oy], [cx,Math.min(iy,oy) - Math.min(.10,(ox-ix)*.2)]];
      const [ax, ay] = section[edge], [bx, by] = section[(edge + 1) % 4];
      positions.push(side*ax,ay,z,side*bx,by,z);
      if (i === 0) continue;
      const a = strip + (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
      if (side > 0) indices.push(a,c,b,b,c,d);
      else indices.push(a,b,c,b,d,c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function ellipsoid(x, y, z, w, h, d) {
  return new THREE.SphereGeometry(1, 12, 7).scale(w, h, d).translate(x, y, z);
}

function piping(points, radius, segments = (points.length - 1) * 3) {
  return new THREE.TubeGeometry(curve(points.map(p => vec(...p))), segments, radius, 5, false);
}

function tint(geometry, hex) {
  geometry.deleteAttribute('uv');
  const color = new THREE.Color(hex);
  const rgb = new Float32Array(3 * geometry.attributes.position.count);
  for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}

export function buildLuminaMesh() {
  const ship = new THREE.Group();
  ship.name = 'LUMINA VEIL GT';
  ship.scale.setScalar(0.85);

  const lacquer = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.60, roughness: 0.24, clearcoat: 0.88, clearcoatRoughness: 0.17, emissive: 0x634dff, emissiveIntensity: 0 });
  // Bright reflection bands define the polished facets without a sector-wide environment map.
  lacquer.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 reflected = reflect(-normalize(vViewPosition), normal);
      float card = 1.0 - smoothstep(0.025, 0.22, abs(reflected.y + 0.32 * reflected.x - 0.45));
      float edge = 1.0 - smoothstep(0.012, 0.084, abs(reflected.y - 0.28 * reflected.x + 0.10));
      vec3 clearcoatTint = mix(vec3(0.30, 0.42, 0.71), diffuseColor.rgb, 0.62);
      outgoingLight += card * clearcoatTint * vec3(0.82, 0.88, 1.15) + edge * vec3(0.18, 0.34, 0.78);
      #include <opaque_fragment>
    `);
  };
  const alloy = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.37 });
  const satin = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.08, roughness: 0.62 });
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const pearl = 0xdfe7ff, frost = 0xa2b4db, graphite = 0x202a44, carbon = 0x090e1e;
  const blue = 0x2375ff, ice = 0x9cefff;
  const batches = new Map();
  function plate(mat, color, geo, target = batches) {
    if (!target.has(mat)) target.set(mat, []);
    target.get(mat).push(tint(geo, color));
  }
  function component(name, geo, mat, parent = ship) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  // The narrow, pointed carbon keel leaves cutouts between the body and rear pods.
  plate(alloy, carbon, loft([
    [-4.29,0,.018,-.24,.025,.025], [-3.73,0,.38,-.20,.17,.12], [-2.96,0,.66,-.16,.31,.22],
    [-2.02,0,.82,-.125,.37,.31], [-.99,0,.86,-.10,.36,.36], [.10,0,.80,-.08,.39,.40],
    [1.32,0,.78,-.065,.44,.45], [2.26,0,.64,-.08,.55,.48], [3.01,0,.38,-.12,.46,.42],
    [3.45,0,.20,-.12,.30,.27], [3.54,0,.046,-.12,.078,.094]
  ], 20));
  plate(alloy, graphite, loft([
    [-4.20,0,.012,-.24,.018,.02], [-3.37,0,.36,-.26,.055,.077], [-2.14,0,.54,-.41,.12,.12],
    [-.30,0,.57,-.45,.18,.12], [1.34,0,.53,-.52,.16,.13], [2.64,0,.36,-.57,.14,.08],
    [3.41,0,.22,-.29,.20,.14], [3.53,0,.025,-.18,.031,.041]
  ], 12));

  const glazing = [
    [-3.51,0,.025,.023,.021,.025], [-2.94,0,.21,.12,.20,.095], [-2.21,0,.45,.23,.43,.15],
    [-1.39,0,.65,.30,.65,.20], [-.54,0,.75,.34,.93,.22], [.24,0,.81,.37,1.25,.23],
    [.86,0,.80,.42,1.34,.23], [1.43,0,.70,.49,1.18,.22], [1.91,0,.54,.53,.87,.19],
    [2.33,0,.32,.56,.50,.17], [2.67,0,.036,.55,.043,.16]
  ];
  // The opaque cockpit floor stops at the sill, never at the glass crown.
  plate(satin, carbon, loft(glazing.map(([z,x,w,y,,bottom]) => [z,x,w,y,.016,bottom]), 16));
  // The arena has no reflection map. A grazing-angle coating and a soft studio
  // reflection describe the glass without a transmission pass or hiding the pilot.
  const glass = component('Teardrop windscreen', loft(glazing, 20, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vEye, vSurface;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vEye = -mv.xyz; vSurface = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vEye, vSurface;
      void main() {
        vec3 n = normalize(vSurface), eye = normalize(vEye);
        float rim = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 2.25);
        vec3 r = reflect(-eye, n);
        float band = 1.0 - smoothstep(0.012, 0.095, abs(r.y - 0.45 + 0.26*r.x));
        float glint = 1.0 - smoothstep(0.007, 0.040, abs(r.y - 0.64 + 0.25*r.x));
        vec3 glass = mix(vec3(0.035, 0.065, 0.19), vec3(0.08, 0.33, 0.95), max(rim, band));
        glass = mix(glass, vec3(0.70, 0.86, 1.0), max(glint, rim*rim));
        gl_FragColor = vec4(glass, min(0.79, 0.10 + 0.47*rim + 0.26*band + 0.36*glint));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  glass.renderOrder = 2;

  for (const s of [-1, 1]) {
    const flank = rows => rows.map(([z,x,w,y,h,b]) => [z,s*x,w,y,h,b]);
    const seam = (points, radius, mat, color) => plate(mat, color, piping(points.map(([x,y,z]) => [s*x,y,z]), radius));
    const shell = (color, rows) => plate(lacquer, color, strake(s, rows));

    // Silver blades form the V-shaped prow, arch cleanly over the front intake, and flow into the waist.
    shell(pearl, [
      [-4.29,.012,-.231,.020,-.155,.042,-.215], [-3.85,.085,-.065,.210,.065,.420,-.085],
      [-3.40,.150,.075,.360,.205,.710,.025], [-2.85,.280,.175,.580,.370,1.02,.190],
      [-2.20,.440,.340,.820,.550,1.29,.370], [-1.60,.560,.345,.885,.540,1.31,.345],
      [-1.12,.650,.335,.855,.465,1.18,.290], [-.68,.710,.305,.825,.385,1.00,.240],
      [-.28,.730,.240,.790,.270,.850,.210]
    ]);
    shell(frost, [
      [-4.25,.016,-.236,.032,-.224,.050,-.242], [-3.55,.240,-.275,.440,-.235,.620,-.305],
      [-2.85,.410,-.350,.770,-.315,1.02,-.385], [-2.16,.580,-.390,.960,-.360,1.26,-.410],
      [-1.50,.680,-.365,1.04,-.330,1.29,-.380], [-1.05,.720,-.325,.940,-.285,1.06,-.330],
      [-.62,.730,-.295,.820,-.265,.860,-.298], [-.20,.720,-.275,.740,-.265,.760,-.280]
    ]);
    // Recessed dark inner housing seals only behind the tilted prow intake plane so the rotor stays fully visible.
    plate(alloy, graphite, loft(flank([
      [-2.10,.58,.14,-.12,.18,.16], [-1.62,.68,.24,-.11,.24,.22],
      [-1.18,.68,.18,-.15,.18,.16], [-.82,.64,.06,-.19,.08,.08]
    ]), 16));
    seam([[.028,-.158,-4.19],[.110,.008,-3.90],[.225,.128,-3.60],[.335,.220,-3.29]], .025, lamps, 0xffb6c3);
    seam([[.46,.285,-3.12],[.64,.410,-2.72],[.83,.528,-2.20],[.90,.555,-1.68]], .022, lamps, ice);
    seam([[.14,-.275,-4.02],[.50,-.335,-3.42],[.92,-.392,-2.78],[1.24,-.420,-2.12],[1.26,-.390,-1.50],[1.05,-.338,-1.05],[.82,-.292,-.68]], .032, lamps, blue);
    seam([[.15,-.296,-4.01],[.52,-.356,-3.42],[.94,-.412,-2.78],[1.26,-.438,-2.12],[1.28,-.408,-1.50],[1.07,-.352,-1.07]], .018, lamps, ice);

    // The rear wheel wells are part of the fuselage, under a kicked-up, split tail.
    plate(alloy, graphite, loft(flank([
      [-.04,.74,.08,-.20,.10,.09], [.59,.81,.25,-.22,.32,.27], [1.30,.95,.43,-.20,.47,.42],
      [2.13,1.03,.53,-.17,.60,.54], [2.78,1.06,.55,-.13,.53,.49], [3.11,1.06,.48,-.13,.44,.44]
    ]), 20));
    shell(pearl, [
      [-.75,.69,.18,.75,.21,.82,.18], [-.13,.74,.285,.98,.40,1.20,.26],
      [.73,.63,.41,1.04,.59,1.36,.32], [1.47,.53,.59,.91,.83,1.47,.54],
      [2.10,.60,.58,1.08,.95,1.57,.49], [2.78,.78,.47,1.14,.73,1.60,.31],
      [3.30,.84,.32,1.13,.58,1.49,.22], [3.58,1.16,.36,1.20,.39,1.29,.33]
    ]);
    shell(frost, [
      [-.75,.72,-.29,.78,-.26,.84,-.29], [.08,.65,-.34,.92,-.16,1.18,-.23],
      [.98,.65,-.40,1.16,-.27,1.46,-.34], [1.74,.73,-.52,1.26,-.51,1.58,-.42],
      [2.54,.69,-.54,1.17,-.59,1.63,-.49], [3.05,.75,-.50,1.17,-.55,1.57,-.41],
      [3.40,1.03,-.34,1.18,-.36,1.37,-.31]
    ]);
    seam([[.86,.36,.14],[1.04,.595,.76],[1.18,.733,1.50],[1.25,.808,2.10],[1.40,.644,2.58]], .021, lamps, ice);
    seam([[.74,.56,1.38],[.78,.743,1.67],[.91,.823,2.04],[1.02,.801,2.42],[1.10,.719,2.71]], .014, alloy, graphite);
    seam([[.92,.469,3.20],[1.11,.51,3.40],[1.26,.375,3.57]], .028, lamps, 0xff345f);
    seam([[.99,-.49,1.19],[1.39,-.61,1.67],[1.59,-.72,2.37],[1.49,-.66,2.99],[1.24,-.50,3.39]], .054, lamps, blue);
    seam([[1.17,-.55,1.42],[1.43,-.626,1.77],[1.615,-.731,2.37],[1.51,-.67,2.97],[1.28,-.53,3.31]], .022, lamps, ice);

    // Panel breaks and the exposed carbon undertray read from the top and bottom views.
    shell(0x65769d, [
      [-1.08,.74,-.12,.79,-.08,.85,-.14], [-.46,.72,-.15,.91,-.08,1.05,-.16],
      [.26,.74,-.19,1.00,-.09,1.18,-.20], [.80,.785,-.18,.95,-.13,1.06,-.18], [1.07,.85,-.20,.88,-.19,.92,-.22]
    ]);
    for (let i = 0; i < 5; i++) {
      const z = -0.88 + .255*i, x = .63 + .044*i;
      plate(alloy, 0x344763, new THREE.BoxGeometry(.33,.08,.12).rotateY(-s*.46).translate(s*x,-.451,z));
      seam([[x+.02,-.50,z-.035],[x+.16,-.48,z+.031]], .011, lamps, i % 2 ? 0x6248ff : blue);
    }
    plate(alloy, 0x303e58, strake(-s, [
      [-3.47,.045,.300,.08,.348,.11,.30], [-2.60,.15,.421,.30,.51,.53,.41],
      [-1.90,.17,.483,.35,.548,.59,.45], [-1.04,.22,.51,.43,.566,.60,.48],
      [.14,.23,.52,.46,.605,.66,.51], [1.23,.31,.54,.49,.650,.67,.52],
      [1.98,.28,.55,.43,.649,.56,.51], [2.59,.20,.515,.27,.55,.32,.49]
    ]).rotateZ(Math.PI));
    seam([[.17,-.50,-2.30],[.204,-.588,-1.57],[.26,-.614,-.79],[.31,-.654,.67],[.348,-.694,1.42]], .015, lamps, 0x1857c8);
    const gasket = glazing.map(([z,,w,y], idx) => idx === 0 ? [w * .6, y - .015, z + .04] : [w, y, z]);
    seam(gasket, .032, alloy, graphite);
    seam(gasket.map(([x,y,z]) => [x+.010,y+.014,z]), .012, lamps, 0x74adf5);
  }

  plate(alloy, 0x414f72, loft([
    [1.75,0,.12,.56,.04,.08], [2.26,0,.39,.47,.17,.16], [2.75,0,.38,.35,.21,.16],
    [3.25,0,.30,.24,.17,.13], [3.55,0,.095,.17,.055,.035]
  ]));
  plate(lamps, 0xff436c, piping([[-.20,.36,3.30],[0,.31,3.45],[.20,.36,3.30]], .021, 9));
  plate(alloy, graphite, ellipsoid(0,-.12,3.395,.171,.232,.181));
  plate(lamps, blue, new THREE.TorusGeometry(.110,.024,7,24).scale(.85,1.08,1).translate(0,-.123,3.575));
  plate(lamps, ice, ellipsoid(0,-.123,3.561,.055,.068,.044));
  plate(lamps, blue, piping([[0,-.24,3.544],[0,-.292,3.519],[0,-.338,3.456]], .013, 8));
  plate(alloy, carbon, piping([[0,-.504,-2.8],[0,-.582,-2.1],[0,-.603,-1.36],[0,-.596,-.64]], .071));
  plate(lamps, blue, piping([[0,-.581,-2.77],[0,-.647,-2.1],[0,-.679,-1.36],[0,-.67,-.65]], .034));
  plate(lamps, ice, piping([[0,-.658,-2.14],[0,-.691,-1.38],[0,-.681,-.86]], .015, 9));

  const rotorParts = [];
  for (let i = 0; i < 13; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      .22,-.033,-.070, .68,.095,-.064, .80,.257,-.016, .65,.260,-.043, .33,.083,-.090
    ], 3));
    g.setIndex([0,1,4, 1,2,3, 1,3,4]);
    g.computeVertexNormals();
    rotorParts.push(tint(g.rotateZ(i*TAU/13), i % 4 === 0 ? 0x546e97 : 0x2b3c61));
  }
  const rotorGeometry = mergeGeometries(rotorParts);
  const rotors = [];
  function inductionUnit(name, at, normal, scale, upright = false) {
    const pivot = new THREE.Group();
    pivot.position.set(...at);
    const zAxis = vec(...normal).normalize();
    if (upright) {
      const xAxis = vec(0, 1, 0).cross(zAxis).normalize();
      const yAxis = zAxis.clone().cross(xAxis).normalize();
      pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    } else {
      pivot.quaternion.setFromUnitVectors(vec(0,0,1), zAxis);
    }
    pivot.scale.set(...scale);
    pivot.updateMatrix();
    const fit = g => g.applyMatrix4(pivot.matrix);
    const rim = (r, gauge, z, arc = TAU, angle = 0) =>
      fit(new THREE.TorusGeometry(r,gauge,6,Math.max(6,Math.ceil(40*arc/TAU)),arc).rotateZ(angle).translate(0,0,z));
    const profile = [[0,-.28],[.63,-.28],[.92,-.22],[1.01,-.052],[1.0,.041],
      [.91,.12],[.82,.11],[.76,.044],[.63,-.10],[.27,-.165],[0,-.16]];
    plate(alloy, carbon, fit(new THREE.LatheGeometry(profile.map(([r,z]) => new THREE.Vector2(r,z)), 36).rotateX(Math.PI/2)));
    plate(alloy, 0x485b82, rim(.966,.047,.036));
    plate(lamps, 0x1749bc, rim(.841,.032,.075));
    for (let i = 0; i < 3; i++) {
      const phase = .37 + i*TAU/3;
      plate(lacquer, frost, rim(.979,.052,.034,1.16,phase+.23));
      plate(lamps, i === 1 ? 0x7c60ff : ice, rim(.843,.024,.107,1.05,phase));
      plate(lamps, blue, rim(.697,.016,-.023,.42,phase+.96));
    }
    plate(alloy, 0x556985, fit(ellipsoid(0,0,-.003,.246,.246,.155)));
    plate(lamps, blue, rim(.211,.027,.138));
    plate(lamps, ice, rim(.136,.021,.145,2.25,.35));
    plate(alloy, carbon, fit(new THREE.BoxGeometry(1.47,.063,.045).translate(0,0,.105)));
    for (const x of [-.51,.51]) {
      plate(lamps, blue, fit(new THREE.BoxGeometry(.46,.042,.030).translate(x,0,.132)));
      plate(lamps, ice, fit(new THREE.BoxGeometry(.29,.016,.021).translate(x,0,.150)));
    }
    const rotor = new THREE.Mesh(rotorGeometry, alloy);
    rotor.name = name;
    pivot.add(rotor);
    ship.add(pivot);
    rotors.push(rotor);
  }

  // Noctis-style 4-fin volumetric prism nitro plumes + machined aft chamber collars + vapor wake
  const nitro = createVolumetricNosPlumeMaterial({
    outer: [0.34, 0.08, 1.0],
    mid: [0.08, 0.58, 1.0],
    core: [0.88, 0.99, 1.0],
    vapor: [0.42, 0.34, 0.92]
  });
  const jets = [];
  for (const s of [-1, 1]) {
    const label = s < 0 ? 'Port' : 'Starboard';
    inductionUnit(`${label} / prow intake`, [s*.98,-.05,-2.14], [s*.92,.08,-.38], [.68,.28,.42], true);
    inductionUnit(`${label} / side induction well`, [s*1.52,-.153,2.06], [s*.99,.07,.04], [.94,.52,.48]);
    inductionUnit(`${label} / aft nitro chamber`, [s*1.06,-.13,3.14], [0,0,1], [.54,.51,.68]);
    addNosNozzleParts(
      plate,
      { alloy, lamps },
      [s * 1.06, -0.13, 3.24],
      0.26,
      { gunmetal: graphite, titanium: frost, ring: 0x58a8ff, core: ice }
    );
    const jet = createRadialPlumeMesh(0.26, 3.65, nitro, `${label} nitro plume`);
    jet.position.set(s*1.06, -.13, 3.29);
    jet.rotation.y = s*.022;
    jet.rotation.x = .032;
    ship.add(jet);
    jets.push(jet);
  }
  const nosWake = createNosParticleWake(
    [
      { x: -1.06, y: -0.13, z: 3.4, travel: 3.3 },
      { x: 1.06, y: -0.13, z: 3.4, travel: 3.3 }
    ],
    0x9ee0ff,
    18,
    0.14
  );
  ship.add(nosWake.points);

  // Reclined bucket seat, Lyra's suit and hands on a compact open yoke.
  const ball = (mat, color, x,y,z,w,h,d) => plate(mat, color, ellipsoid(x,y,z,w,h,d));
  const limb = (mat,color,a,b,width,depth = width) => {
    const v = vec(...b).sub(vec(...a));
    const g = ellipsoid(0,0,0,width,v.length()*.61,depth);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0,1,0),v.normalize()));
    plate(mat,color,g.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2));
  };
  const figure = (rows, sides = 18) => loft(rows.map(([y,w,z,front,back]) => [y,0,w,-z,front,back]), sides).rotateX(-Math.PI/2);
  plate(satin,graphite,loft([[-1.39,0,.19,.306,.04,.045],[-1.13,0,.39,.335,.11,.06],
    [-.85,0,.47,.365,.18,.074],[-.60,0,.45,.39,.16,.085],[-.49,0,.34,.406,.075,.075]], 14));
  for (const s of [-1,1]) {
    plate(lamps,blue,piping([[s*.12,.513,-.588],[s*.23,.492,-.59],[s*.33,.46,-.58]], .014, 5));
  }
  ball(satin,0x27364b,0,.39,.32,.43,.12,.67);
  plate(satin,0x263145,ellipsoid(0,0,0,.36,.53,.15).rotateX(.32).translate(0,.76,.93));
  ball(satin,carbon,0,1.12,1.07,.23,.20,.11);

  const pilot = new THREE.Group();
  pilot.name = 'Lyra / upper torso and helmet';
  pilot.position.set(0,.49,.49);
  ship.add(pilot);
  const pilotBatches = new Map();
  const rig = (mat, color, geo) => plate(mat, color, geo, pilotBatches);
  rig(alloy,0xe1e3e5,figure([[.38,.19,.42,.16,.14],[.50,.18,.48,.15,.13],[.66,.218,.56,.17,.14],
    [.81,.27,.62,.178,.15],[.89,.284,.65,.13,.11],[.94,.16,.67,.09,.10]]));
  rig(alloy,carbon,figure([[.91,.122,.66,.105,.10],[.949,.152,.669,.126,.11],
    [.973,.147,.679,.117,.105],[1.011,.122,.684,.108,.096]]));

  // The shell sweeps into a raised aft ridge; the tapered chin and opaque lens enclose the face.
  const helmet = [[.972,.082,.689,.101,.087],[1.000,.126,.686,.149,.118],
    [1.038,.170,.684,.209,.158],[1.092,.193,.687,.225,.186],[1.157,.204,.694,.225,.203],
    [1.221,.208,.705,.211,.214],[1.282,.191,.723,.182,.212],[1.342,.161,.746,.151,.185],
    [1.390,.107,.749,.107,.132],[1.425,.044,.736,.047,.060],[1.435,.010,.729,.013,.017]];
  rig(lacquer,pearl,figure(helmet,28));
  const helmetRail = angle => {
    const x = Math.sin(angle), z = -Math.cos(angle);
    const rail = curve(helmet.map(([y,w,c,front,back]) => vec(w*x,y,c+z*(z < 0 ? front : back))));
    return (t, offset) => {
      const p = rail.getPoint(t);
      return [p.x+x*offset,p.y,p.z+z*offset];
    };
  };
  const helmetTrim = (mat, color, points, radius, offset) => rig(mat,color,
    piping(points.map(([angle,t]) => helmetRail(angle)(t,offset)),radius));

  function visorSurface(lens) {
    const positions = [], indices = [];
    const columns = 28, rows = 7;
    for (let i = 0; i <= columns; i++) {
      const u = 2*i/columns-1, sweep = Math.abs(u);
      const rail = helmetRail(u * (lens ? 1.82 : 1.91));
      const bottom = .315 + .156*sweep**1.7 + (lens ? .028 : 0);
      const top = .626 - .044*sweep*sweep - (lens ? .023 : 0);
      for (let j = 0; j <= rows; j++) {
        positions.push(...rail(THREE.MathUtils.lerp(bottom,top,j/rows), lens ? .017 : .010));
        if (i === columns || j === rows) continue;
        const a = i*(rows+1)+j, b = a+rows+1;
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  rig(alloy,carbon,visorSurface(false));
  const visor = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .48, roughness: .17 });
  visor.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      vec3 r = reflect(-eye, normal);
      float blueBand = 1.0 - smoothstep(0.02, 0.13, abs(r.y + 0.28 * r.x - 0.48));
      float violetBand = 1.0 - smoothstep(0.015, 0.11, abs(r.y - 0.34 * r.x + 0.10));
      float graze = 1.0 - clamp(dot(normal, eye), 0.0, 1.0);
      outgoingLight += blueBand * vec3(0.024, 0.071, 0.19) + (violetBand + 0.6 * graze * graze) * vec3(0.065, 0.013, 0.14);
      #include <opaque_fragment>
    `);
  };
  rig(visor,0x11172f,visorSurface(true));

  for (const s of [-1,1]) {
    helmetTrim(alloy,graphite,[[s*.32,.216],[s*.78,.229],[s*1.27,.302],[s*1.86,.396]],.012,.003);
    helmetTrim(alloy,graphite,[[s*1.91,.514],[s*2.23,.647],[s*2.57,.746],[s*2.99,.716]],.017,.006);
    helmetTrim(lamps,0x7c64ff,[[s*2.08,.579],[s*2.22,.641],[s*2.37,.695]],.008,.019);
    helmetTrim(lamps,ice,[[s*2.56,.742],[s*2.72,.740],[s*2.88,.723]],.009,.021);
    rig(alloy,graphite,piping([[s*.19,.892,.55],[s*.158,.79,.486],[s*.115,.655,.423],[s*.09,.525,.393]], .023, 10));
    // Moving shoulder pads overlap the sleeves; the elbows, gloves and yoke remain planted.
    rig(alloy,frost,ellipsoid(s*.249,.84,.593,.111,.094,.121));
    limb(alloy,frost,[s*.16,.43,.41],[s*.224,.52,-.25],.108);
    limb(satin,graphite,[s*.224,.52,-.25],[s*.21,.31,-.72],.081);
    ball(satin,carbon,s*.21,.30,-.75,.088,.071,.16);
    limb(alloy,frost,[s*.25,.85,.62],[s*.339,.64,.36],.086);
    limb(alloy,0xd6e0e6,[s*.339,.64,.36],[s*.268,.705,-.014],.068);
    ball(satin,graphite,s*.34,.648,.33,.073,.064,.077);
    ball(alloy,0xe3e6ea,s*.26,.702,-.025,.060,.050,.085);
    ball(satin,graphite,s*.284,.703,.062,.065,.047,.039);
    ball(alloy,frost,s*.222,.718,-.048,.034,.03,.058);
  }
  rig(alloy,0x607a90,piping([[0,.872,.514],[0,.791,.428],[0,.65,.381],[0,.55,.354]], .012));
  rig(lamps,ice,piping([[-.119,.823,.478],[-.085,.817,.461],[-.059,.823,.453]], .009, 5));
  plate(alloy,graphite,piping([[-.27,.764,-.086],[-.265,.656,-.072],[-.165,.61,-.063],[0,.61,-.058],
    [.165,.61,-.063],[.265,.656,-.072],[.27,.764,-.086]], .030));
  ball(alloy,0x758ba6,0,.56,-.12,.15,.105,.21);
  ball(lamps,ice,0,.648,-.151,.082,.021,.063);

  // Sparse projected flight director. Open arcs keep the sightline clear.
  const glyphs = [];
  for (const [r,start,end] of [[.209,.12,1.36],[.209,1.78,3.03],[.164,.44,1.34],[.164,1.80,2.72]]) {
    glyphs.push(new THREE.TorusGeometry(r,.008,4,15,end-start).rotateZ(start));
  }
  for (let i = -2; i <= 2; i++) {
    glyphs.push(new THREE.BoxGeometry(.036,.008,.008).translate(i*.066,-.020,0));
  }
  glyphs.push(new THREE.BoxGeometry(.07,.011,.009), new THREE.BoxGeometry(.011,.063,.009));
  const hudCyan = new THREE.Color(0x76f6ff), hudViolet = new THREE.Color(0xb290ff);
  const hudLight = new THREE.MeshBasicMaterial({color: hudCyan, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false});
  const hud = component('Lyra / projected flight director',mergeGeometries(glyphs),hudLight);
  hud.position.set(0,.68,-.69);
  hud.rotation.x = -.75;
  hud.renderOrder = 1;

  const wash = new THREE.BufferGeometry();
  const pos = [], colors = [], faces = [];
  // Give the fore splitter and each aft pod its own pool of reflected blue light.
  for (const [x,y,z,w,d] of [[0,-.47,-2.47,1.26,1.43], [-1.06,-.76,2.26,.56,1.02], [1.06,-.76,2.26,.56,1.02]]) {
    const offset = pos.length / 3;
    for (let i = 0; i < 28; i++) {
      const a = TAU * i / 28, j = offset + i*2, k = offset + ((i+1)%28)*2;
      const dx = Math.cos(a)*w, dz = Math.sin(a)*d;
      pos.push(x+.72*dx,y,z+.77*dz,x+1.37*dx,y-.045,z+1.28*dz);
      colors.push(.004,.11,.70,0,0,0);
      faces.push(j,j+1,k,k,j+1,k+1);
    }
  }
  wash.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  wash.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  wash.setIndex(faces);
  const underglow = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true});
  component('Induction ground effect',wash,underglow);

  for (const [mat, pieces] of pilotBatches) {
    const name = mat === lacquer ? 'Helmet / pearl shell' : mat === visor ? 'Helmet / ion visor' : mat === lamps ? 'Lyra / suit and helmet indicators' : 'Lyra / flight suit and helmet trim';
    const geometry = mergeGeometries(pieces).translate(0,-pilot.position.y,-pilot.position.z);
    component(name, geometry, mat, pilot);
  }
  for (const [mat, pieces] of batches) {
    const mesh = component(mat === lacquer ? 'Pearl bodywork' : mat === alloy ? 'Machined trim' : mat === satin ? 'Cockpit / Lyra Vale' : 'Induction lighting', mergeGeometries(pieces), mat);
    if (mat === lacquer) ship.userData.phantomHull = mesh.geometry; // Borrowed by the phantom; the visible hull owns it.
  }

  let lastElapsed = 0, turbinePhase = 0, throttle = .32;
  ship.userData.updateSystems = (elapsed, ultActive = false, boost = 1.05, phantomPower = 0) => {
    const dt = Math.max(0, elapsed-lastElapsed);
    const phase = ultActive && Number.isFinite(phantomPower) ? THREE.MathUtils.clamp(phantomPower,0,1) : 0;
    const charge = ultActive ? .20+.80*phase : 0;
    const target = ultActive ? 1 : THREE.MathUtils.clamp((boost-.65)/1.25, 0, 1);
    throttle = THREE.MathUtils.damp(throttle, target, 11, dt);
    nitro.uniforms.time.value = elapsed;
    nitro.uniforms.throttle.value = throttle;
    nitro.uniforms.ult.value = charge;
    for (let i = 0; i < jets.length; i++) {
      const flicker = .95+.05*Math.sin(elapsed*29+i*1.9);
      const width = .88+.28*throttle+.14*charge;
      jets[i].scale.set(width, width, (.78+.68*throttle+.38*charge)*flicker);
    }
    nosWake.update(elapsed, throttle, charge);
    const scan = Math.sin(elapsed*2.1), idlePulse = .5+.5*scan;
    const pulse = .5+.5*Math.sin(elapsed*5.2);
    turbinePhase += dt*(1.2+5.6*throttle);
    lastElapsed = elapsed;
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.z = Math.sign(rotors[i].parent.position.x)*(1+(i%3)*.17)*turbinePhase;
    }
    // Negative pitch at the waist brings the helmet and torso toward the -Z nose.
    pilot.rotation.x = THREE.MathUtils.damp(pilot.rotation.x,.012*scan-.32*charge,10,dt);
    hud.position.y = .68+.018*scan+.063*charge;
    hud.rotation.z = .075*scan;
    hud.scale.setScalar(1.28+.28*charge);
    hudLight.color.copy(hudCyan).lerp(hudViolet,phase);
    hudLight.opacity = .62+.18*idlePulse+charge*(.14+.04*pulse);
    underglow.opacity = .26+.10*idlePulse+charge*(.34+.05*pulse);
    lamps.color.setScalar(1+charge*(.19+.15*pulse));
    lacquer.emissiveIntensity = charge*(.062+.042*pulse);
  };
  ship.userData.updateSystems(0);
  return ship;
}

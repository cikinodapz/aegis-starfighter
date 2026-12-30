import * as THREE from 'three';
import { buildAetherMesh } from './AetherMesh.js';
import { buildLuminaMesh } from './LuminaMesh.js';
import { buildNoctisMesh } from './NoctisMesh.js';
import { buildSovereignMesh } from './SovereignMesh.js';
import { buildValkyrieMesh } from './ValkyrieMesh.js';
import { buildViperMesh } from './ViperMesh.js';
export { buildAetherMesh, buildSovereignMesh, buildValkyrieMesh, buildViperMesh };

// Procedural sci-fi armor plating texture cache so every ship & boss has crisp panel lines, rivets, and metallic sheen
const textureCache = new Map();

function createArmorTexture(baseHex, seamHex, accentHex = null) {
  const key = `${baseHex}_${seamHex}_${accentHex || 'none'}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const baseCol = new THREE.Color(baseHex);
  const seamCol = new THREE.Color(seamHex);

  ctx.fillStyle = `#${baseCol.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed metal noise & tonal armor blocks
  for (let i = 0; i < 18; i++) {
    const x = ((i * 53) % size);
    const y = ((i * 97) % size);
    const w = 36 + (i % 4) * 28;
    const h = 24 + (i % 3) * 32;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, w, h);
  }

  // Crisp metallic panel seam lines
  ctx.strokeStyle = `#${seamCol.getHexString()}`;
  ctx.lineWidth = 2;
  for (let p = 32; p < size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
  }

  // Diagonal tech armor chamfers
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(64, 0);
  ctx.moveTo(128, 256);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Micro rivets along seams
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  for (let y = 38; y < size; y += 64) {
    for (let x = 12; x < size; x += 24) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Optional glowing conduit hairline
  if (accentHex !== null) {
    const accCol = new THREE.Color(accentHex);
    ctx.strokeStyle = `#${accCol.getHexString()}`;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(size, 128);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

function matArmor(color, seamColor = 0x11161f, metalness = 0.72, roughness = 0.34, accent = null) {
  const map = createArmorTexture(color, seamColor, accent);
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    bumpMap: map,
    bumpScale: 0.035,
    metalness,
    roughness
  });
}

function matMetal(color, metalness = 0.78, roughness = 0.28) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness
  });
}

function matEmissive(color, intensity = 2.4) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.18,
    metalness: 0.15
  });
}

function matGlass(color = 0x0b2645, emissive = 0x1096ff, emissiveIntensity = 0.65) {
  return new THREE.MeshPhysicalMaterial({
    color,
    emissive,
    emissiveIntensity,
    metalness: 0.22,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04
  });
}

function createExtrudedWing(points, depth, material, bevel = 0.04) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2
  });
  // Rotate +90deg around X so 2D [x, z] points map directly 1-to-1 to world (x, z)
  // without flipping the Z axis!
  geo.rotateX(Math.PI / 2);
  geo.translate(0, depth / 2, 0);
  return new THREE.Mesh(geo, material);
}

function createVerticalFin(pointsYZ, thickness, material, bevel = 0.015) {
  // pointsYZ: array of [z, y] where -z is forward, +y is up
  const shape = new THREE.Shape();
  shape.moveTo(pointsYZ[0][0], pointsYZ[0][1]);
  for (let i = 1; i < pointsYZ.length; i++) {
    shape.lineTo(pointsYZ[i][0], pointsYZ[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1
  });
  geo.translate(0, 0, -thickness / 2);
  // Rotate -90deg around Y so shape X (+z) maps to +Z and thickness maps to X
  geo.rotateY(-Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

function createThrusterPlume(outerColor, radius = 0.22, length = 1.65) {
  const grp = new THREE.Group();
  const outerGeo = new THREE.ConeGeometry(radius, length, 12);
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, length * 0.48);
  const outer = new THREE.Mesh(
    outerGeo,
    new THREE.MeshBasicMaterial({
      color: outerColor,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );

  const innerGeo = new THREE.ConeGeometry(radius * 0.52, length * 0.72, 10);
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, length * 0.32);
  const inner = new THREE.Mesh(
    innerGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );

  grp.add(outer);
  grp.add(inner);
  return grp;
}

export function buildPlayerShipMesh(shipId) {
  if (shipId === 'viper') return buildViperMesh();
  if (shipId === 'sovereign') return buildSovereignMesh();
  if (shipId === 'lumina') return buildLuminaMesh();
  if (shipId === 'aether') return buildAetherMesh();
  if (shipId === 'noctis') return buildNoctisMesh();
  return buildValkyrieMesh();
}

export function buildWingDroneMesh(color = 0x00f0ff) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), matMetal(0x495a70, 0.82, 0.25));
  group.add(body);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 8, 18), matEmissive(color, 2.6));
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), matEmissive(0xffffff, 2.0));
  core.position.z = -0.22;
  group.add(core);
  return group;
}

function createGlowingCircuitArmor(baseHex, seamHex, glowHex, metalness = 0.5, roughness = 0.32) {
  const key = `circuit_${baseHex}_${seamHex}_${glowHex}_${metalness}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dctx = diffCanvas.getContext('2d');

  const baseCol = new THREE.Color(baseHex);
  const seamCol = new THREE.Color(seamHex);
  dctx.fillStyle = `#${baseCol.getHexString()}`;
  dctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 20; i++) {
    const x = (i * 53) % size;
    const y = (i * 89) % size;
    dctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.16)';
    dctx.fillRect(x, y, 44, 28);
  }
  dctx.strokeStyle = `#${seamCol.getHexString()}`;
  dctx.lineWidth = 2;
  for (let p = 32; p < size; p += 64) {
    dctx.beginPath();
    dctx.moveTo(0, p);
    dctx.lineTo(size, p);
    dctx.moveTo(p, 0);
    dctx.lineTo(p, size);
    dctx.stroke();
  }

  // Emissive glowing power conduit map
  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const glowCol = new THREE.Color(glowHex);
  ectx.strokeStyle = `#${glowCol.getHexString()}`;
  ectx.lineWidth = 3;
  ectx.lineCap = 'round';
  const lines = [
    [[0, 64], [84, 64], [118, 98], [256, 98]],
    [[0, 192], [110, 192], [148, 152], [256, 152]],
    [[128, 0], [128, 64]],
    [[192, 152], [192, 256]]
  ];
  lines.forEach((pts) => {
    ectx.beginPath();
    ectx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ectx.lineTo(pts[i][0], pts[i][1]);
    ectx.stroke();
  });

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.65, 0.65);
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(0.65, 0.65);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    bumpMap: map,
    bumpScale: 0.03,
    emissive: glowHex,
    emissiveMap,
    emissiveIntensity: 1.45,
    metalness,
    roughness
  });
  textureCache.set(key, mat);
  return mat;
}

/**
 * Enemy ships face +Z (towards the player).
 * Upgraded high-contrast alien/armada 3D warcraft models — sharp silhouettes, glowing conduits, and rear thrusters!
 */
export function buildEnemyMesh(type) {
  const group = new THREE.Group();

  const configs = {
    scout:    { primary: 0x6f85a6, trim: 0x9db4d4, accent: 0xff4757, scale: 0.78 },
    weaver:   { primary: 0x824ca8, trim: 0xb784e0, accent: 0xff45d9, scale: 0.84 },
    striker:  { primary: 0xa65942, trim: 0xd98664, accent: 0xff942b, scale: 0.94 },
    kamikaze: { primary: 0x702437, trim: 0xab3c54, accent: 0xff1e3d, scale: 0.84 },
    bomber:   { primary: 0x87744f, trim: 0xbda779, accent: 0xffc838, scale: 1.2 },
    gunship:  { primary: 0x4b6d8f, trim: 0x7aa3cc, accent: 0xff5a36, scale: 1.16 },
    shielder: { primary: 0x357b96, trim: 0x6bbcd9, accent: 0x00f0ff, scale: 1.1 },
    sniper:   { primary: 0x365c6b, trim: 0x6296ab, accent: 0x3dff95, scale: 1.02 },
    elite:    { primary: 0x5c2c6e, trim: 0x9958b3, accent: 0xff2975, scale: 1.22 }
  };

  const cfg = configs[type] || configs.scout;
  const hullMat = createGlowingCircuitArmor(cfg.primary, 0x161b26, cfg.accent, 0.48, 0.34).clone();
  const trimMat = matArmor(cfg.trim, 0x202736, 0.52, 0.32);
  const darkMat = matMetal(0x1f2634, 0.72, 0.32);
  const glowMat = matEmissive(cfg.accent, 2.7);

  if (type === 'scout' || type === 'weaver') {
    // Sleek forward-swept twin-fang interceptor!
    const body = createExtrudedWing(
      [
        [0, 1.35],
        [0.48, 0.15],
        [0.52, -1.05],
        [-0.52, -1.05],
        [-0.48, 0.15]
      ],
      0.34,
      hullMat,
      0.03
    );
    group.add(body);

    [-1, 1].forEach((side) => {
      const wing = createExtrudedWing(
        [
          [side * 0.42, -0.65],
          [side * 1.55, 0.35],
          [side * 1.28, 1.15],
          [side * 0.42, 0.25]
        ],
        0.16,
        trimMat,
        0.02
      );
      group.add(wing);

      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.55), glowMat);
      muzzle.position.set(side * 1.32, 0.04, 0.92);
      group.add(muzzle);
    });

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.65), glowMat);
    eye.position.set(0, 0.22, 0.35);
    group.add(eye);
  } else if (type === 'kamikaze') {
    // Razor spinning plasma-ram starfighter!
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.5, 4), hullMat);
    core.rotation.x = Math.PI / 2;
    core.rotation.z = Math.PI / 4;
    group.add(core);

    [-1, 1].forEach((side) => {
      const blade = createExtrudedWing(
        [
          [side * 0.35, -0.55],
          [side * 1.45, -0.15],
          [side * 1.1, 1.15],
          [side * 0.35, 0.45]
        ],
        0.14,
        trimMat,
        0.02
      );
      group.add(blade);
    });

    const plasmaRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 6, 16), glowMat);
    plasmaRing.position.set(0, 0.1, 0.15);
    group.add(plasmaRing);
  } else if (type === 'bomber' || type === 'gunship') {
    // Heavy multi-deck armored gunship cruiser with twin cannon turrets!
    const hull = createExtrudedWing(
      [
        [-0.85, -1.25],
        [0.85, -1.25],
        [0.95, 0.95],
        [0.45, 1.45],
        [-0.45, 1.45],
        [-0.95, 0.95]
      ],
      0.56,
      hullMat,
      0.04
    );
    group.add(hull);

    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 1.55), trimMat);
    upperDeck.position.set(0, 0.38, -0.1);
    group.add(upperDeck);

    [-1, 1].forEach((side) => {
      const wing = createExtrudedWing(
        [
          [side * 0.78, -0.75],
          [side * 2.05, -0.15],
          [side * 1.85, 0.85],
          [side * 0.78, 0.65]
        ],
        0.22,
        trimMat,
        0.03
      );
      group.add(wing);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.55, 10), darkMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * 1.42, -0.05, 0.65);
      group.add(pod);

      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), glowMat);
      tip.position.set(side * 1.42, -0.05, 1.45);
      group.add(tip);
    });

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.24, 0.45), glowMat);
    bridge.position.set(0, 0.45, 0.68);
    group.add(bridge);
  } else if (type === 'shielder') {
    // Crystalline hex orbital projector!
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), hullMat);
    body.scale.set(1.25, 0.58, 1.35);
    group.add(body);

    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 4;
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.38, 0.26), trimMat);
      pylon.position.set(Math.cos(ang) * 1.15, 0.08, Math.sin(ang) * 1.15);
      group.add(pylon);
    }

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.09, 8, 22), glowMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    const shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.55, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.22,
        wireframe: true
      })
    );
    group.add(shieldBubble);
    group.userData.shieldBubble = shieldBubble;
  } else if (type === 'sniper') {
    // Sleek twin-railgun assassin frigate
    const spine = createExtrudedWing(
      [
        [-0.45, -1.55],
        [0.45, -1.55],
        [0.58, 0.55],
        [0.24, 1.65],
        [-0.24, 1.65],
        [-0.58, 0.55]
      ],
      0.38,
      hullMat,
      0.03
    );
    group.add(spine);

    [-1, 1].forEach((side) => {
      const wing = createExtrudedWing(
        [
          [side * 0.45, -1.1],
          [side * 1.55, -0.6],
          [side * 1.32, 0.25],
          [side * 0.45, 0.0]
        ],
        0.16,
        trimMat,
        0.02
      );
      group.add(wing);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 2.55), darkMat);
      rail.position.set(side * 0.48, 0.04, 0.85);
      group.add(rail);
    });

    const railCore = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 2.5), glowMat);
    railCore.position.set(0, 0.06, 0.92);
    group.add(railCore);
  } else {
    // striker / elite — Predatory horned assault warship
    const body = createExtrudedWing(
      [
        [0, 1.65],
        [0.72, 0.35],
        [0.85, -1.25],
        [-0.85, -1.25],
        [-0.72, 0.35]
      ],
      0.44,
      hullMat,
      0.04
    );
    group.add(body);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 1.6), trimMat);
    ridge.position.set(0, 0.3, -0.15);
    group.add(ridge);

    [-1, 1].forEach((side) => {
      const wing = createExtrudedWing(
        [
          [side * 0.65, -0.85],
          [side * 2.15, -0.15],
          [side * 1.85, 1.15],
          [side * 0.65, 0.55]
        ],
        0.18,
        trimMat,
        0.03
      );
      group.add(wing);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.55), glowMat);
      blade.position.set(side * 1.48, 0.08, 0.45);
      group.add(blade);
    });

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), glowMat);
    core.position.set(0, 0.28, 0.22);
    group.add(core);
  }

  group.scale.setScalar(cfg.scale);
  return group;
}

function buildBossWingTurretPod(trimMat, darkMat, glowMat) {
  const pod = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.46, 10), trimMat);
  pod.add(base);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.075, 6, 16), glowMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  pod.add(ring);

  const head = new THREE.Group();
  head.position.y = 0.24;
  [-0.2, 0.2].forEach((bx) => {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.35, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(bx, 0, 0.55);
    head.add(barrel);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), glowMat);
    tip.position.set(bx, 0, 1.24);
    head.add(tip);
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glowMat);
  head.add(orb);

  pod.add(head);
  pod.userData.turretHead = head;
  return pod;
}

/**
 * MASSIVE BOSS VISUAL UPGRADE:
 * - High-contrast glowing circuit-vein armor + bright brushed titanium trim (NEVER pitch-black!)
 * - 5 distinct flagship architectures + volumetric thruster plumes + rotating reactor rings
 * - 2 Targetable Wing Turret Pods on high-sector & Endless Bosses!
 */
export function buildBossMesh(bossDef) {
  const group = new THREE.Group();
  const arch = bossDef.archetype || 'sentinel';
  const gCol = bossDef.glowColor || 0xff2955;

  // Lift dark primary colors cleanly so every boss flagship gleams menacingly against deep space!
  const baseColor = new THREE.Color(bossDef.primaryColor || 0x455269);
  const hsl = {};
  baseColor.getHSL(hsl);
  baseColor.setHSL(hsl.h, Math.min(0.85, hsl.s + 0.12), Math.max(0.32, hsl.l + 0.12));

  const trimColor = baseColor.clone().offsetHSL(0, -0.08, 0.2);

  const primary = createGlowingCircuitArmor(baseColor.getHex(), 0x10141f, gCol, 0.45, 0.32).clone();
  const secondary = matArmor(trimColor.getHex(), 0x161c28, 0.52, 0.28);
  const dark = matMetal(0x1f2636, 0.78, 0.28);
  const glow = matEmissive(gCol, 3.0);
  const coreWhite = matEmissive(0xffffff, 2.4);

  const rotatingParts = [];
  let turretPosX = 3.1;
  let turretPosZ = 0.85;
  let turretPosY = 0.45;

  if (arch === 'wraith' || arch === 'archon') {
    // SLEEK CRESCENT PHANTOM CARRIER — sweeping curved scythe wings & orbital plasma ring
    const center = createExtrudedWing(
      [
        [0, 3.1],
        [1.45, 0.6],
        [1.35, -2.2],
        [-1.35, -2.2],
        [-1.45, 0.6]
      ],
      0.85,
      primary,
      0.06
    );
    group.add(center);

    const upperDeck = createExtrudedWing(
      [
        [0, 2.25],
        [0.95, 0.3],
        [0.85, -1.6],
        [-0.85, -1.6],
        [-0.95, 0.3]
      ],
      0.42,
      secondary,
      0.04
    );
    upperDeck.position.y = 0.55;
    group.add(upperDeck);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.16, 10, 32), glow);
    halo.rotation.x = Math.PI / 2;
    group.add(halo);
    rotatingParts.push({ mesh: halo, axis: 'z', speed: 1.8 });

    [-1, 1].forEach((side) => {
      const crescent = createExtrudedWing(
        [
          [side * 1.1, -1.6],
          [side * 5.0, -0.35],
          [side * 5.35, 2.65],
          [side * 3.85, 3.35],
          [side * 3.1, 1.35],
          [side * 1.1, 0.8]
        ],
        0.38,
        primary,
        0.05
      );
      group.add(crescent);

      const wingTrim = createExtrudedWing(
        [
          [side * 1.4, -0.9],
          [side * 4.3, 0.1],
          [side * 4.4, 1.85],
          [side * 3.3, 0.95],
          [side * 1.4, 0.45]
        ],
        0.2,
        secondary,
        0.03
      );
      wingTrim.position.y = 0.28;
      group.add(wingTrim);

      const bladeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 3.15), glow);
      bladeGlow.position.set(side * 4.55, 0.18, 1.48);
      bladeGlow.rotation.y = side * -0.18;
      group.add(bladeGlow);
    });
    turretPosX = 3.25;
    turretPosZ = 1.1;
  } else if (arch === 'leviathan' || arch === 'hydra') {
    // COLOSSAL MULTI-TIERED ARMADA FLAGSHIP (Sectors 9-10 & High Endless!)
    const mainDeck = createExtrudedWing(
      [
        [-1.9, -2.5],
        [1.9, -2.5],
        [2.1, 2.2],
        [0, 3.6],
        [-2.1, 2.2]
      ],
      1.15,
      primary,
      0.07
    );
    group.add(mainDeck);

    const upperCitadel = createExtrudedWing(
      [
        [-1.15, -1.8],
        [1.15, -1.8],
        [1.25, 1.2],
        [0, 2.1],
        [-1.25, 1.2]
      ],
      0.65,
      secondary,
      0.05
    );
    upperCitadel.position.y = 0.85;
    group.add(upperCitadel);

    [-1, 1].forEach((side) => {
      const jaw = createExtrudedWing(
        [
          [side * 0.95, 1.0],
          [side * 2.15, 1.4],
          [side * 1.55, 4.45],
          [side * 0.72, 3.95]
        ],
        0.55,
        secondary,
        0.05
      );
      group.add(jaw);

      const jawGlow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 2.45), glow);
      jawGlow.position.set(side * 0.92, 0.08, 2.8);
      group.add(jawGlow);

      const megaWing = createExtrudedWing(
        [
          [side * 1.6, -2.2],
          [side * 5.9, -0.9],
          [side * 5.5, 1.65],
          [side * 3.45, 2.45],
          [side * 1.6, 1.9]
        ],
        0.46,
        primary,
        0.05
      );
      group.add(megaWing);

      const armorRib = createExtrudedWing(
        [
          [side * 1.9, -1.3],
          [side * 4.9, -0.2],
          [side * 4.5, 0.98],
          [side * 1.9, 0.85]
        ],
        0.24,
        secondary,
        0.03
      );
      armorRib.position.y = 0.34;
      group.add(armorRib);

      [3.3, 4.95].forEach((wx) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.6, 10), dark);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(side * wx, 0.1, 1.6);
        group.add(rail);

        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.45, 10), glow);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(side * wx, 0.1, 2.95);
        group.add(tip);
      });
    });

    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.12, 8, 28), glow);
    ringOuter.position.set(0, 0.22, 2.8);
    group.add(ringOuter);
    rotatingParts.push({ mesh: ringOuter, axis: 'z', speed: 2.4 });

    turretPosX = 3.7;
    turretPosZ = 0.75;
    turretPosY = 0.55;
  } else if (arch === 'carrier' || arch === 'reaper') {
    // SCYTHE-WINGED EXECUTIONER / HEAVY CRYO CARRIER
    const spine = createExtrudedWing(
      [
        [-1.3, -2.4],
        [1.3, -2.4],
        [1.4, 2.2],
        [0, 3.9],
        [-1.4, 2.2]
      ],
      1.05,
      primary,
      0.06
    );
    group.add(spine);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 3.2), secondary);
    deck.position.set(0, 0.65, -0.2);
    group.add(deck);

    [-1, 1].forEach((side) => {
      const wing = createExtrudedWing(
        [
          [side * 1.15, -1.8],
          [side * 4.6, -1.2],
          [side * 4.95, 2.85],
          [side * 3.6, 1.95],
          [side * 1.15, 1.2]
        ],
        0.38,
        primary,
        0.05
      );
      group.add(wing);

      const wingPlate = createExtrudedWing(
        [
          [side * 1.4, -1.2],
          [side * 4.0, -0.6],
          [side * 4.2, 1.85],
          [side * 1.4, 0.85]
        ],
        0.2,
        secondary,
        0.03
      );
      wingPlate.position.y = 0.28;
      group.add(wingPlate);

      const energyStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 3.6), glow);
      energyStrip.position.set(side * 4.35, 0.2, 0.9);
      group.add(energyStrip);

      const bayGlow = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.3), glow);
      bayGlow.position.set(side * 2.25, 0.32, 1.45);
      group.add(bayGlow);
    });
    turretPosX = 3.1;
    turretPosZ = 0.7;
  } else {
    // SENTINEL / CRUSHER / HELIOS / BEHEMOTH — Heavy Armored Siege Dreadnought
    const mainHull = createExtrudedWing(
      [
        [-1.5, -2.0],
        [1.5, -2.0],
        [1.6, 2.0],
        [0, 3.65],
        [-1.6, 2.0]
      ],
      1.05,
      primary,
      0.06
    );
    group.add(mainHull);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.72, 1.95), secondary);
    bridge.position.set(0, 0.82, -0.35);
    group.add(bridge);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.26, 0.3), glow);
    visor.position.set(0, 0.92, 0.65);
    group.add(visor);

    [-1, 1].forEach((side) => {
      const wing = createExtrudedWing(
        [
          [side * 1.3, -1.6],
          [side * 4.75, -0.65],
          [side * 4.4, 1.5],
          [side * 2.7, 2.15],
          [side * 1.3, 1.55]
        ],
        0.42,
        primary,
        0.05
      );
      group.add(wing);

      const wingCap = createExtrudedWing(
        [
          [side * 1.5, -1.0],
          [side * 4.1, -0.3],
          [side * 3.85, 1.2],
          [side * 1.5, 1.1]
        ],
        0.2,
        secondary,
        0.03
      );
      wingCap.position.y = 0.28;
      group.add(wingCap);

      const outerArmor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.56, 3.45), dark);
      outerArmor.position.set(side * 3.9, 0.08, 0.78);
      group.add(outerArmor);

      const cannonTip = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.95, 10), glow);
      cannonTip.rotation.x = Math.PI / 2;
      cannonTip.position.set(side * 3.9, 0.08, 2.68);
      group.add(cannonTip);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.24), glow);
      strip.position.set(side * 2.5, 0.42, -0.35);
      group.add(strip);
    });
    turretPosX = 2.6;
    turretPosZ = 0.95;
  }

  // Central rotating glowing reactor core
  const reactor = new THREE.Mesh(new THREE.OctahedronGeometry(0.86, 1), glow);
  reactor.position.set(0, 0.85, 1.3);
  group.add(reactor);

  const reactorInner = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), coreWhite);
  reactorInner.position.set(0, 0.85, 1.3);
  group.add(reactorInner);

  const reactorRing = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.12, 8, 24), glow);
  reactorRing.rotation.x = Math.PI / 2;
  reactorRing.position.set(0, 0.82, 1.3);
  group.add(reactorRing);

  // Rear boss thruster bells & flames
  [-1.15, 0, 1.15].forEach((tx) => {
    const tGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.48, 10), glow);
    tGlow.rotation.x = Math.PI / 2;
    tGlow.position.set(tx, 0.08, -2.35);
    group.add(tGlow);
  });

  // 2 Targetable Wing Turret Pods (for Sector 5-10 & Endless Bosses!)
  const turretMounts = [];
  if (bossDef.hasWingTurrets) {
    const turretGlow = matEmissive(0xff422e, 3.0);
    [-1, 1].forEach((side) => {
      const pod = buildBossWingTurretPod(secondary, dark, turretGlow);
      pod.position.set(side * turretPosX, turretPosY, turretPosZ);
      group.add(pod);
      turretMounts.push({
        side,
        mesh: pod,
        localPos: new THREE.Vector3(side * turretPosX, turretPosY, turretPosZ)
      });
    });
  }

  group.userData.reactor = reactor;
  group.userData.reactorRing = reactorRing;
  group.userData.rotatingParts = rotatingParts;
  group.userData.turretMounts = turretMounts;
  group.scale.setScalar((bossDef.scale || 2.6) * 0.56);
  return group;
}

export function buildAsteroidMesh(color = 0x555b66, radius = 1.2) {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const jitter = 0.78 + ((Math.sin(vx * 7.3 + vy * 11.1 + vz * 5.7) + 1) * 0.22);
    pos.setXYZ(i, vx * jitter, vy * jitter, vz * jitter);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.9,
    metalness: 0.18,
    flatShading: true
  });
  return new THREE.Mesh(geo, mat);
}

export function buildPickupMesh(type) {
  const palette = {
    weapon: 0x00f0ff,
    missile_pod: 0xff8c1a,
    nova_rocket: 0xff4518,
    tesla_coil: 0xc85cff,
    nova_bomb: 0xff3864,
    shield: 0x3b82ff,
    heal: 0x22ff88,
    ult: 0xffd233,
    overdrive: 0xff42c8
  };
  const col = palette[type] || 0x00f0ff;
  const group = new THREE.Group();

  let coreGeo;
  if (type === 'missile_pod') {
    coreGeo = new THREE.ConeGeometry(0.42, 0.95, 6);
  } else if (type === 'nova_rocket') {
    coreGeo = new THREE.ConeGeometry(0.48, 1.18, 8);
  } else if (type === 'nova_bomb') {
    coreGeo = new THREE.IcosahedronGeometry(0.48, 0);
  } else if (type === 'tesla_coil') {
    coreGeo = new THREE.TetrahedronGeometry(0.55, 0);
  } else {
    coreGeo = new THREE.OctahedronGeometry(0.46, 0);
  }

  const core = new THREE.Mesh(coreGeo, matEmissive(col, 2.8));
  group.add(core);
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.72, 0.06, 8, 18),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9 })
  );
  group.add(halo);
  group.userData.halo = halo;
  return group;
}

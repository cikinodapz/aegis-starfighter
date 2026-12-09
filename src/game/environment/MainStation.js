import {
  BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial
} from 'three';

const TAU = Math.PI * 2;
const HULL = {
  recess: 0x171f2c,
  frame: 0x222e3e,
  dark: 0x2b3646,
  plate: 0x354354,
  trim: 0x405064,
  marking: 0x595347
};
const WINDOW = 0x446b7f;
const CYAN = 0x5696ad;

function batch() {
  return { positions: [], colors: [], indices: [] };
}

function face(out, color, points, reverse = false) {
  const base = out.positions.length / 3;
  for (const point of points) {
    out.positions.push(...point);
    out.colors.push(color.r, color.g, color.b);
  }
  for (let i = 1; i < points.length - 1; i++) {
    out.indices.push(base, base + (reverse ? i + 1 : i), base + (reverse ? i : i + 1));
  }
}

function polar(angle, r, y) {
  return [Math.sin(angle) * r, y, Math.cos(angle) * r];
}

function loft(out, tint, layers) {
  const color = new Color(tint);
  face(out, color, layers[0], true);
  for (let row = 1; row < layers.length; row++) {
    const low = layers[row - 1];
    const high = layers[row];
    for (let i = 0; i < low.length; i++) {
      const n = (i + 1) % low.length;
      face(out, color, [low[i], low[n], high[n], high[i]]);
    }
  }
  face(out, color, layers.at(-1));
}

function drum(out, tint, profile, sides = 12, x = 0, z = 0) {
  loft(out, tint, profile.map(([y, r]) => Array.from({ length: sides }, (_, i) => {
    const [px, , pz] = polar(i * TAU / sides, r, y);
    return [px + x, y, pz + z];
  })));
}

function band(out, tint, angle, span, inner, outer, low, high, steps, bevel = 0) {
  const color = new Color(tint);
  const section = bevel > 0 ? [
    [inner, low + bevel], [inner + bevel, low], [outer - bevel, low], [outer, low + bevel],
    [outer, high - bevel], [outer - bevel, high], [inner + bevel, high], [inner, high - bevel]
  ] : [[inner, low], [outer, low], [outer, high], [inner, high]];
  const slice = (theta) => section.map(([r, y]) => polar(theta, r, y));
  let prev = slice(angle);
  if (span !== TAU) face(out, color, prev);
  for (let i = 1; i <= steps; i++) {
    const next = slice(angle + span * i / steps);
    for (let j = 0; j < section.length; j++) {
      const k = (j + 1) % section.length;
      face(out, color, [prev[j], next[j], next[k], prev[k]]);
    }
    prev = next;
  }
  if (span !== TAU) face(out, color, prev, true);
}

function radial(angle, x, y, r) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [r * s + x * c, y, r * c - x * s];
}

function plate(out, tint, angle, x, y, from, to, base, tip, height, bevel = 0.18) {
  const edge = Math.min(bevel, height * 0.27, Math.min(base, tip) * 0.28, (to - from) * 0.1);
  const cut = Math.min(Math.min(base, tip) * 0.55, (to - from) * 0.22, bevel * 2.4);
  function outline(level, inset) {
    const a = base - inset;
    const b = tip - inset;
    const near = from + inset;
    const far = to - inset;
    return [
      [-a, near + cut], [-b, far - cut], [-b + cut, far], [b - cut, far],
      [b, far - cut], [a, near + cut], [a - cut, near], [-a + cut, near]
    ].map(([offset, r]) => radial(angle, x + offset, level, r));
  }
  loft(out, tint, [outline(y, edge), outline(y + edge, 0),
    outline(y + height - edge, 0), outline(y + height, edge)]);
}

function deckStrip(out, tint, angle, x, y, r, width, length, skew = 0) {
  const w = width * 0.5;
  face(out, new Color(tint), [
    radial(angle, x - w, y, r - skew), radial(angle, x - w, y, r + length - skew),
    radial(angle, x + w, y, r + length + skew), radial(angle, x + w, y, r + skew)
  ]);
}

function windowRow(hull, lights, angle, step, radius, y, height, count) {
  // Match the chord of the hull facet so the glass band sits flush instead of floating on the arc.
  const a = polar(angle, radius + 0.012, y);
  const b = polar(angle + step, radius + 0.012, y);
  function strip(out, tint, start, end, bottom, top, lift = 0) {
    const point = (t, level) => [MathUtils.lerp(a[0], b[0], t) + lift * Math.sin(angle + step / 2),
      level, MathUtils.lerp(a[2], b[2], t) + lift * Math.cos(angle + step / 2)];
    face(out, new Color(tint), [point(start, bottom), point(end, bottom), point(end, top), point(start, top)]);
  }
  strip(hull, HULL.recess, 0.07, 0.93, y - 0.07, y + height + 0.07);
  for (let i = 0; i < count; i++) {
    const t = 0.1 + 0.8 * i / count;
    strip(lights, i % 3 === 0 ? CYAN : WINDOW, t + 0.09 / count, t + 0.65 / count, y, y + height, 0.012);
  }
}

function buildCitadel(hull, lights, detail) {
  drum(hull, HULL.frame, [[-15.2, 1.2], [-14.4, 2.2], [-12.4, 3.1], [-8.9, 3.7], [-6, 4.9]]);
  drum(hull, HULL.dark, [[-11, 3.6], [-9.3, 4.9], [-6.9, 6.8], [-5.4, 7.25], [-4.4, 6.45]]);
  drum(hull, HULL.frame, [[-4.5, 6.2], [-3.6, 5.45], [-0.7, 5.45], [0.8, 4.7],
    [2.8, 4.5], [5.4, 4.5], [7.35, 5.4]]);
  drum(hull, HULL.dark, [[5.95, 4.85], [6.75, 6.45], [7.25, 7.65], [8.35, 7.65],
    [9.45, 6.25], [9.75, 4.75]]);
  drum(hull, HULL.frame, [[9.6, 3.8], [10.45, 3.62], [11.65, 3.62], [11.9, 3.8]]);
  drum(hull, HULL.plate, [[11.65, 3.75], [12.0, 4.1], [12.55, 3.9], [13.1, 2.75]]);
  drum(hull, HULL.trim, [[13.02, 1.5], [13.42, 1.1], [13.48, 0.75]], 8, -0.55, -0.2);
  drum(hull, HULL.dark, [[13.39, 0.43], [14.05, 0.29], [15.2, 0.09]], 6, -0.55, -0.2);
  drum(hull, HULL.trim, [[14.77, 0.16], [14.98, 0.15], [15.16, 0.105]], 6, -0.55, -0.2);
  for (const [x, z] of [[1.52, 0.87], [0.73, -1.55]]) {
    drum(hull, HULL.dark, [[12.86, 0.52], [13.6, 0.39], [14.1, 0.18]], 6, x, z);
  }

  for (let i = 0; i < 12; i++) {
    const theta = i * TAU / 12;
    const step = TAU / 12;
    const mid = theta + step / 2;
    windowRow(hull, lights, theta, step, 3.62, 10.83, 0.28, 2 + detail);
    band(hull, i % 3 === 0 ? HULL.trim : HULL.plate, theta + 0.035, step - 0.07,
      4.9, 7.6, 8.34, 8.91 + (i % 2) * 0.12, 2 + (detail === 2 ? 1 : 0), 0.21);
    band(hull, HULL.frame, theta + 0.07, step - 0.14, 4.88, 7.42, -6.07, -4.92, 2, 0.22);
    if (i % 2 === 0) {
      windowRow(hull, lights, theta, step, 7.65, 7.55, 0.21, 3 + detail);
      deckStrip(lights, WINDOW, mid, 0, 8.925, 5.78, 0.92, 0.18);
    }
    if (detail > 0 && i % 3 !== 0) {
      for (let n = 0; n < 3 + detail; n++) {
        deckStrip(hull, HULL.recess, mid, 0, 8.925 + (i % 2) * 0.12, 6.3 + n * 0.17, 0.97, 0.065);
      }
    }
  }

  // Fixed, elevated docks. Their open throats and buttresses clear both rotating decks.
  for (const [theta, end, size] of [[0.67, 23.25, 1], [3.65, 21.6, 0.82]]) {
    plate(hull, HULL.frame, theta, 0, 7.75, 4.3, end - 4.15, 2 * size, 1.72 * size, 1.46, 0.35);
    plate(hull, HULL.plate, theta, 0, 9.02, 5.4, end - 6.1, 2.22 * size, 1.67 * size, 0.66, 0.24);
    plate(hull, HULL.recess, theta, 0, 9.61, 8.45, end - 5.1, 1.13 * size, 0.92 * size, 0.22, 0.09);
    for (const side of [-1, 1]) {
      const x = side * 1.85 * size;
      const tip = end - (side === 1 ? 0.75 : 0);
      plate(hull, HULL.dark, theta, x, 8.48, end - 10.6, tip, 0.93 * size, 0.57 * size, 1.22, 0.34);
      plate(hull, HULL.trim, theta, x, 9.44, end - 6.9, tip - 0.14, 0.76 * size, 0.5 * size, 0.76, 0.2);
      plate(hull, HULL.frame, theta, x, 7.7, end - 6.05, tip - 1.2, 0.63 * size, 0.41 * size, 1.13, 0.22);
      deckStrip(lights, CYAN, theta, x, 10.215, tip - 1.1, 0.46 * size, 0.24);
      deckStrip(lights, WINDOW, theta, x, 10.215, tip - 2.95, 0.28 * size, 1.26);
      deckStrip(hull, HULL.marking, theta, x, 10.215, end - 5.76, 0.9 * size, 0.26, side * 0.16);
      if (detail > 0) {
        for (let i = 0; i < detail + 2; i++) {
          deckStrip(hull, HULL.recess, theta, x, 10.215, end - 5.43 + i * 0.24, 0.7 * size, 0.088);
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      deckStrip(hull, HULL.marking, theta, 0, 9.845, end - 5.72 - i * 0.83, 0.15, 0.37);
    }
  }
}

function buildRotor(hull, lights, detail, outer) {
  const inner = outer ? 18.95 : 12.2;
  const rim = outer ? 23.76 : 16.4;
  const bearing = outer ? 5.95 : 5.03;
  const steps = 4 + detail;
  const count = outer ? 8 : 6;
  const pitch = TAU / count;

  band(hull, HULL.frame, 0, TAU, bearing - 0.34, bearing + 0.64, -0.82, 0.59, 24 + detail * 8);
  // Underslung drive rails remain visible in the larger gaps between armor sectors.
  band(hull, HULL.frame, 0, TAU, inner + 0.25, inner + 0.88, -0.75, -0.02, count * (steps - 1));
  band(hull, HULL.dark, 0, TAU, rim - 1.2, rim - 0.68, -0.85, -0.25, count * (steps - 1));

  const spokes = outer ? 4 : 3;
  for (let i = 0; i < spokes; i++) {
    const theta = i * TAU / spokes + pitch * 0.56;
    plate(hull, HULL.frame, theta, 0, -0.81, bearing + 0.13, inner + 2.3, 1.64, 1.07, 1.31, 0.32);
    plate(hull, HULL.plate, theta, 0, 0.35, bearing + 0.36, bearing + 4.1, 1.22, 0.57, 0.49);
    for (const side of [-1, 1]) {
      plate(hull, HULL.dark, theta, side * 1.15, -0.37, bearing + 1.73, inner + 0.88, 0.37, 0.53, 0.65);
      deckStrip(lights, WINDOW, theta, side * 1.15, 0.297, inner - 1.9, 0.23, 1.25);
    }
  }

  for (let i = 0; i < count; i++) {
    const raised = i % 2 === 0;
    const start = pitch * i + (raised ? 0.065 : 0.09);
    const span = pitch - (raised ? 0.124 : 0.25);
    const radius = rim - (raised ? 0 : 0.38);
    const top = raised ? 1.17 : 0.77;
    band(hull, raised ? HULL.plate : HULL.dark, start, span, inner, radius,
      outer ? -1.45 : -1.15, top, steps, 0.35);
    band(hull, HULL.frame, start + span * 0.08, span * 0.84, inner + 0.37, radius - 0.45,
      top - 0.02, top + 0.43, steps - 1);

    const panels = raised ? 2 + detail : 2;
    for (let p = 0; p < panels; p++) {
      const cell = span * 0.76 / panels;
      const angle = start + span * 0.12 + cell * p;
      const from = inner + (p % 2 ? 0.92 : 0.76);
      const to = radius - (p % 2 ? 1.54 : 0.91);
      band(hull, p % 2 === 0 ? HULL.trim : HULL.plate, angle + cell * 0.06, cell * 0.87,
        from, to, top + 0.39, top + 0.7, 2);
      const middle = angle + cell * 0.49;
      if (raised || p === 0) {
        deckStrip(lights, p === 0 ? CYAN : WINDOW, middle, 0, top + 0.713,
          from + 0.32, 0.18, 0.91);
      }
      if (detail > 0) {
        for (let n = 0; n <= detail; n++) {
          deckStrip(hull, HULL.recess, middle, 0, top + 0.713, to - 0.5 - n * 0.2,
            Math.min(0.88, (inner + 1) * cell * 0.39), 0.083);
        }
      }
    }

    const step = span / steps;
    for (let n = 0; n < steps; n++) {
      if ((n + i) % 2 === 0 || detail === 2) {
        windowRow(hull, lights, start + step * n, step, radius, -0.53, 0.18, 1 + detail);
      }
    }
  }
}

export class MainStation {
  constructor(profile = {}) {
    const detail = Math.min(profile.detail === 0 ? 0 : profile.detail === 2 ? 2 : 1, profile.mobile ? 1 : 2);
    this.root = new Group();
    this.root.name = 'Sector 01 / Main Station';
    this._outerRing = new Group();
    this._outerRing.name = 'Perimeter drive';
    this._outerRing.position.y = -2.35;
    this._outerRing.rotation.y = 0.14;
    this._innerRing = new Group();
    this._innerRing.name = 'Habitat drive';
    this._innerRing.position.y = 4.35;
    this._innerRing.rotation.y = -0.24;
    this._radar = new Group();
    this._radar.name = 'Citadel phased array';
    this._radar.position.set(2.05, 13.12, 0.5);
    this.root.add(this._outerRing, this._innerRing, this._radar);

    this._materials = [
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.69, metalness: 0.31 }),
      new MeshBasicMaterial({ vertexColors: true })
    ];

    // Each moving frame needs only one solid batch and one opaque lamp/window batch.
    this._meshes = [];
    const addBatches = (parent, build) => {
      const hull = batch();
      const lights = batch();
      build(hull, lights);
      for (const [i, data] of [hull, lights].entries()) {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(data.positions, 3));
        geometry.setAttribute('color', new Float32BufferAttribute(data.colors, 3));
        geometry.setIndex(data.indices);
        if (i === 0) geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new Mesh(geometry, this._materials[i]);
        parent.add(mesh);
        this._meshes.push(mesh);
      }
    };
    addBatches(this.root, (hull, lights) => buildCitadel(hull, lights, detail));
    addBatches(this._outerRing, (hull, lights) => buildRotor(hull, lights, detail, true));
    addBatches(this._innerRing, (hull, lights) => buildRotor(hull, lights, detail, false));
    addBatches(this._radar, (hull, lights) => {
      drum(hull, HULL.trim, [[-0.3, 0.38], [0.22, 0.35], [0.71, 0.22]], 8);
      plate(hull, HULL.frame, 0, 0, 0.55, -0.22, 0.28, 1.46, 1.32, 0.39);
      plate(hull, HULL.plate, 0, 0, 0.79, -0.16, 0.19, 1.16, 1.02, 0.42);
      for (const side of [-1, 1]) {
        deckStrip(lights, CYAN, 0, side * 0.78, 1.217, -0.1, 0.28, 0.17);
      }
    });
  }

  update(dt, age = 0, approach = 0) {
    const drive = MathUtils.clamp(approach, 0, 1);
    this._outerRing.rotation.y = (this._outerRing.rotation.y + dt * (0.043 + drive * 0.017)) % TAU;
    this._innerRing.rotation.y = (this._innerRing.rotation.y - dt * (0.073 + drive * 0.022 + Math.sin(age * 0.21) * 0.007)) % TAU;
    this._radar.rotation.y = 0.62 * Math.sin(age * 0.44) + 0.19 * Math.sin(age * 0.17);
  }

  copyMotion(previous) {
    this._outerRing.rotation.copy(previous._outerRing.rotation);
    this._innerRing.rotation.copy(previous._innerRing.rotation);
  }

  dispose() {
    for (const mesh of this._meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    for (const material of this._materials) material.dispose();
    this._meshes.length = 0;
    this._materials.length = 0;
  }
}

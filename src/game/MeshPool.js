import { buildEnemyMesh, buildPickupMesh } from './ShipBuilder.js';

/**
 * Recycles procedural meshes per type. Every copy shares the prototype's geometry, so GPU memory is bounded by
 * the busiest moment of a run instead of growing with every spawn.
 */
class MeshPool {
  constructor(build, reference) {
    this.build = build;
    this.reference = reference;
    this.prototypes = new Map();
    this.animated = new Map();
    this.free = new Map();
  }

  prototype(type) {
    if (!this.prototypes.has(type)) {
      const mesh = this.build(type);
      // Kept outside userData, which Object3D.clone() would try to serialise.
      this.animated.set(type, mesh.userData[this.reference]);
      delete mesh.userData[this.reference];
      this.prototypes.set(type, mesh);
    }
    return this.prototypes.get(type);
  }

  acquire(type) {
    const mesh = this.free.get(type)?.pop();
    if (mesh) return mesh;
    const source = this.prototype(type);
    const animated = this.animated.get(type);
    const copy = source.clone(true);
    const materials = new Map();
    const originals = [];
    source.traverse((part) => originals.push(part));
    let index = 0;
    copy.traverse((part) => {
      // clone() keeps traversal order, so animated parts can be re-pointed at the copy.
      if (originals[index++] === animated) copy.userData[this.reference] = part;
      if (!part.material) return;
      // Own materials per copy: a hit flash must not light up the whole squadron.
      if (!materials.has(part.material)) materials.set(part.material, part.material.clone());
      part.material = materials.get(part.material);
    });
    copy.userData.poolType = type;
    return copy;
  }

  release(mesh) {
    const type = mesh?.userData?.poolType;
    if (!type) return;
    mesh.rotation.set(0, 0, 0);
    mesh.scale.copy(this.prototype(type).scale);
    mesh.visible = true;
    if (!this.free.has(type)) this.free.set(type, []);
    this.free.get(type).push(mesh);
  }
}

export const enemyMeshes = new MeshPool(buildEnemyMesh, 'shieldBubble');
export const pickupMeshes = new MeshPool(buildPickupMesh, 'halo');

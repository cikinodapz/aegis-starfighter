import * as THREE from 'three';
import { BALANCE } from '../data/balance.js';
import { InstancedBatch, glowMaterial, softGlowTexture } from './InstancedBatch.js';
import { buildAsteroidMesh } from './ShipBuilder.js';

const CAPACITY = 24;
const FLAT = { x: 0, y: 0, z: 0 };

/**
 * Rocks on the combat plane: they block everyone's fire, hurt to fly into, and break apart when shot.
 * The scenery asteroids in VFXManager stay well below the plane and never collide.
 */
export class AsteroidField {
  constructor(scene, vfx) {
    this.vfx = vfx;
    this.rocks = [];
    this.interval = 0;
    this.timer = 0;
    const source = buildAsteroidMesh(0xffffff, 1);
    source.material.dispose();
    const stone = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.15, flatShading: true, emissive: 0x3a1604 });
    this.rockBatch = new InstancedBatch(scene, source.geometry, stone, CAPACITY);
    // The ember rim is what separates a real rock from the scenery behind it.
    const rim = new THREE.PlaneGeometry(1, 1);
    rim.rotateX(-Math.PI / 2);
    this.rimBatch = new InstancedBatch(scene, rim, glowMaterial({ map: softGlowTexture }), CAPACITY, 1);
  }

  /** `interval` is the average gap between rocks in seconds; 0 keeps the lane clear. */
  reset(interval = 0) {
    this.rocks = [];
    this.interval = interval;
    this.timer = interval * 0.6;
  }

  spawn(difficulty, size = 1.3 + Math.random() * 1.2, x = (Math.random() - 0.5) * 34, z = -46, vx = (Math.random() - 0.5) * 4) {
    if (this.rocks.length >= CAPACITY) return null;
    const maxHp = BALANCE.asteroids.hp * size * (1 + (difficulty - 1) * BALANCE.enemyHpPerLevel);
    const rock = {
      position: new THREE.Vector3(x, 0, z),
      rotation: { x: Math.random() * 6, y: Math.random() * 6, z: 0 },
      spin: 0.4 + Math.random() * 1.1,
      size,
      radius: size * 0.92,
      vx,
      vz: 7 + Math.random() * 5,
      hp: maxHp,
      maxHp,
      flash: 0,
      dead: false
    };
    this.rocks.push(rock);
    return rock;
  }

  update(dt, difficulty, quiet = false) {
    if (this.interval > 0) {
      this.timer -= dt * (quiet ? 0.5 : 1);
      if (this.timer <= 0) {
        this.timer = this.interval * (0.7 + Math.random() * 0.6);
        this.spawn(difficulty);
      }
    }
    for (const rock of this.rocks) {
      rock.position.x += rock.vx * dt;
      rock.position.z += rock.vz * dt;
      rock.rotation.x += rock.spin * dt;
      rock.rotation.y += rock.spin * 0.6 * dt;
      rock.flash = Math.max(0, rock.flash - dt);
    }
    this.rocks = this.rocks.filter(({ dead, position }) => !dead && position.z < 24 && Math.abs(position.x) < 34);
  }

  /** The first rock overlapping a circle, if any. */
  at(position, radius) {
    return this.rocks.find((rock) => !rock.dead && rock.position.distanceToSquared(position) <= (rock.radius + radius) ** 2);
  }

  /** Returns true when this hit broke the rock. Big ones leave two smaller ones behind. */
  damage(rock, amount, difficulty) {
    if (rock.dead) return false;
    rock.hp -= amount;
    rock.flash = 0.07;
    if (rock.hp > 0) return false;
    rock.dead = true;
    this.vfx.spawnExplosion(rock.position, 0xffa45c, 0.5 + rock.size * 0.35);
    if (rock.size > 1.7) {
      for (const side of [-1, 1]) {
        this.spawn(difficulty, rock.size * 0.5, rock.position.x + side * 0.8, rock.position.z, rock.vx + side * 5);
      }
    }
    return true;
  }

  syncVisuals() {
    this.rockBatch.begin();
    this.rimBatch.begin();
    for (const { position, rotation, size, flash, dead } of this.rocks) {
      if (dead) continue;
      this.rimBatch.add({ x: position.x, y: -1, z: position.z }, FLAT, size * 4.6, 1, size * 4.6, 0xff7a2e, 0.55);
      this.rockBatch.add(position, rotation, size, size, size, flash > 0 ? 0xffffff : 0xb79a86);
    }
    this.rockBatch.end();
    this.rimBatch.end();
  }
}

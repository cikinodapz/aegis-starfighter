import * as THREE from 'three';
import { buildBossMesh } from './ShipBuilder.js';
import { BALANCE, BOSS_PHASES } from '../data/balance.js';
import { InstancedBatch, glowMaterial, softGlowTexture } from './InstancedBatch.js';
import { enemyMeshes } from './MeshPool.js';
import { BRACED_DAMAGE, EXPOSED_DAMAGE, EXPOSED_SECONDS, SIGNATURES } from './BossSignatures.js';
import { threatStats } from '../data/threat.js';

const ENEMY_STATS = {
  scout:    { hp: 32,  speed: 11.5, fireRate: 2.1, score: 100, xp: 15, radius: 1.2, color: 0xff5a5a },
  weaver:   { hp: 46,  speed: 10.5, fireRate: 1.8, score: 140, xp: 19, radius: 1.25, color: 0xff47d1 },
  striker:  { hp: 72,  speed: 9.2,  fireRate: 1.5, score: 200, xp: 25, radius: 1.4, color: 0xff9436 },
  kamikaze: { hp: 36,  speed: 19.5, fireRate: 99,  score: 160, xp: 19, radius: 1.15, color: 0xff2442 },
  bomber:   { hp: 145, speed: 6.5,  fireRate: 1.9, score: 320, xp: 35, radius: 1.85, color: 0xffc838 },
  gunship:  { hp: 130, speed: 7.4,  fireRate: 1.35, score: 300, xp: 34, radius: 1.75, color: 0xff6b3d },
  shielder: { hp: 160, speed: 6.8,  fireRate: 1.75, score: 340, xp: 38, radius: 1.7, color: 0x00e5ff },
  sniper:   { hp: 95,  speed: 7.8,  fireRate: 2.2, score: 280, xp: 32, radius: 1.45, color: 0x3dff95 },
  elite:    { hp: 185, speed: 9.5,  fireRate: 1.2, score: 420, xp: 48, radius: 1.7, color: 0xff2975 }
};

// How hard a boss pushes in each of its three phases.
const PHASE_PACE = [
  { cadence: 1.0, strafe: 0.85, spin: 1.0 },
  { cadence: 1.18, strafe: 1.05, spin: 1.7 },
  { cadence: 1.4, strafe: 1.28, spin: 2.4 }
];
const PHASE_IMMUNITY = 0.9;
const STRAFE_WIDTH = 11.5;

export const ENEMY_TYPES = Object.keys(ENEMY_STATS);

let nextEnemyId = 1;

const _hsl = {};
const _threat = new THREE.Color();
const _white = new THREE.Color(0xffffff);

/** Hostile fire is always red-orange-amber, whatever the shooter's accent, so it never reads as the player's own. */
export function threatColor(hex) {
  const { h, s } = _threat.setHex(hex).getHSL(_hsl);
  return s > 0.3 && (h <= 0.125 || h >= 0.92) ? hex : 0xff5a3c;
}

function restoreEmissive(materials) {
  for (const m of materials) {
    m.emissive.setHex(m.userData._origEmissiveHex);
    m.emissiveIntensity = m.userData._origEmissiveIntensity;
  }
}

/** Boss hulls are one-offs: free their geometry and materials, but not the armor textures they share. */
function disposeBossMesh(mesh) {
  const resources = new Set();
  mesh.traverse((part) => {
    if (part.geometry) resources.add(part.geometry);
    if (part.material) resources.add(part.material);
  });
  for (const resource of resources) resource.dispose();
}

/**
 * Collect unique materials on an enemy/boss mesh ONCE and cache each material's true original
 * emissive color & intensity — completely fixing the shared-material permanent white-boss bug!
 */
function collectUniqueMaterials(mesh, excludedRoots = null) {
  const matSet = new Set();
  const isExcluded = (obj) => {
    if (!excludedRoots || excludedRoots.length === 0) return false;
    let cur = obj;
    while (cur) {
      if (excludedRoots.includes(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };
  mesh.traverse((child) => {
    if (child.isMesh && child.material && child.material.emissive && !isExcluded(child)) {
      const m = child.material;
      if (!m.userData._cachedHitState) {
        m.userData._cachedHitState = true;
        m.userData._origEmissiveHex = m.emissive.getHex();
        m.userData._origEmissiveIntensity = m.emissiveIntensity ?? 1.0;
      }
      matSet.add(m);
    }
  });
  return Array.from(matSet);
}

export class EnemyManager {
  constructor(scene, sound, vfx) {
    this.scene = scene;
    this.sound = sound;
    this.vfx = vfx;

    this.enemies = [];
    this.enemyBullets = [];
    this.telegraphs = [];
    this.boss = null;
    this.rules = threatStats();
    this.damageScale = 1;
    this.onSignature = null; // (stage: 'start' | 'exposed', boss)

    this.bulletGeo = new THREE.SphereGeometry(0.32, 8, 8);
    this.sniperGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.0, 8);
    this.sniperGeo.rotateX(Math.PI / 2);
    this.telegraphGeo = new THREE.PlaneGeometry(1, 1);
    this.telegraphGeo.rotateX(-Math.PI / 2);

    const core = () => new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.orbBatch = new InstancedBatch(scene, this.bulletGeo, core(), 500, 6);
    this.lanceBatch = new InstancedBatch(scene, this.sniperGeo, core(), 200, 6);
    const halo = new THREE.PlaneGeometry(1, 1);
    halo.rotateX(-Math.PI / 2);
    this.haloBatch = new InstancedBatch(scene, halo, glowMaterial({ map: softGlowTexture }), 700, 5);
  }

  /** Writes this frame's hostile fire to the GPU. Call once, right before rendering. */
  syncVisuals() {
    this.orbBatch.begin();
    this.lanceBatch.begin();
    this.haloBatch.begin();
    for (const b of this.enemyBullets) {
      const { position, rotation } = b.mesh;
      (b.isLance ? this.lanceBatch : this.orbBatch).add(position, rotation, 1.3, 1.3, 1.3, b.coreColor);
      this.haloBatch.add(position, rotation, b.isLance ? 1.9 : 2.9, 1, b.isLance ? 5.2 : 2.9, b.color, 1);
    }
    this.orbBatch.end();
    this.lanceBatch.end();
    this.haloBatch.end();
  }

  _retireMesh(enemy) {
    this.scene.remove(enemy.mesh);
    if (enemy.isBoss) {
      disposeBossMesh(enemy.mesh);
    } else {
      restoreEmissive(enemy.materials);
      enemyMeshes.release(enemy.mesh);
    }
  }

  clearAll() {
    for (const e of this.enemies) this._retireMesh(e);
    this.enemies = [];
    this.boss = null;

    this.enemyBullets = [];
    this.clearTelegraphs();
  }

  clearTelegraphs() {
    for (const t of this.telegraphs) {
      this.scene.remove(t.group);
      t.outerMat.dispose();
      t.coreMat.dispose();
    }
    this.telegraphs = [];
  }

  clearEnemyBullets() {
    for (const b of this.enemyBullets) {
      this.vfx.spawnHitSparks(b.mesh.position, 0x45f8ff);
    }
    this.enemyBullets = [];
  }

  spawnWave(wave, sectorDifficulty) {
    const hpScale = (1 + (sectorDifficulty - 1) * BALANCE.enemyHpPerLevel) * this.rules.hull;
    const count = wave.count + this.rules.extraShips;
    const formation = wave.formation;

    for (let i = 0; i < count; i++) {
      let type = wave.enemy;
      if (formation === 'escort' && i > 1 && wave.escort) {
        type = wave.escort;
      }

      let x = 0;
      let z = -42 - i * 3.2;

      if (formation === 'line') {
        const span = Math.min(26, count * 4.2);
        x = count === 1 ? 0 : -span / 2 + (i / (count - 1)) * span;
        z = -42 - (i % 2) * 2.5;
      } else if (formation === 'v_formation') {
        const center = (count - 1) / 2;
        const offset = i - center;
        x = offset * 3.8;
        z = -40 - Math.abs(offset) * 3.2;
      } else if (formation === 'pincer') {
        const side = i % 2 === 0 ? -1 : 1;
        x = side * (11 + (i % 3) * 2.5);
        z = -40 - Math.floor(i / 2) * 4.5;
      } else if (formation === 'sine_stream') {
        x = (Math.random() - 0.5) * 18;
        z = -40 - i * 4.2;
      } else if (formation === 'swarm') {
        x = (Math.random() - 0.5) * 26;
        z = -42 - i * 2.4;
      } else if (formation === 'sniper_wall') {
        const span = Math.min(26, count * 4.8);
        x = count === 1 ? 0 : -span / 2 + (i / (count - 1)) * span;
        z = -44;
      } else if (formation === 'escort') {
        const span = Math.min(24, count * 4.4);
        x = count === 1 ? 0 : -span / 2 + (i / (count - 1)) * span;
        z = i <= 1 ? -41 : -46;
      }

      this._createEnemy(type, x, z, hpScale, sectorDifficulty, i);
    }
  }

  _createEnemy(type, x, z, hpScale, difficulty, index = 0) {
    const base = ENEMY_STATS[type] || ENEMY_STATS.scout;
    const mesh = enemyMeshes.acquire(type);
    mesh.position.set(x, 0, z);
    this.scene.add(mesh);

    const maxHp = Math.round(base.hp * hpScale * BALANCE.enemyHp);
    const enemy = {
      id: nextEnemyId++,
      type,
      isBoss: false,
      mesh,
      materials: collectUniqueMaterials(mesh),
      hp: maxHp,
      maxHp,
      radius: base.radius,
      speed: base.speed * (1 + (difficulty - 1) * 0.03),
      fireTimer: 0.65 + Math.random() * base.fireRate,
      fireRate: Math.max(0.38, base.fireRate * (1 - Math.min(12, difficulty - 1) * 0.042)),
      score: Math.round(base.score * (1 + (difficulty - 1) * 0.12)),
      xp: base.xp,
      color: base.color,
      age: index * 0.45,
      homeX: x,
      stopZ: type === 'sniper' ? -24 - Math.random() * 5 : type === 'bomber' || type === 'gunship' ? -18 - Math.random() * 6 : 99,
      hitFlash: 0,
      dead: false
    };
    this.enemies.push(enemy);
    return enemy;
  }

  spawnBoss(bossDef, sectorDifficulty, hpMultiplier = 1) {
    const mesh = buildBossMesh(bossDef);
    mesh.position.set(0, 0, -52);
    this.scene.add(mesh);

    const maxHp = Math.round(bossDef.hp * hpMultiplier * this.rules.hull);
    const mounts = mesh.userData.turretMounts || [];
    const mountMeshes = mounts.map((m) => m.mesh);
    const turretMaxHp = Math.max(180, Math.round(maxHp * BALANCE.turretHpShare));

    const boss = {
      id: nextEnemyId++,
      type: 'boss',
      isBoss: true,
      bossDef,
      mesh,
      materials: collectUniqueMaterials(mesh, mountMeshes),
      hp: maxHp,
      maxHp,
      hpLayers: bossDef.hpLayers || 1,
      hasWingTurrets: !!bossDef.hasWingTurrets && mounts.length > 0,
      turrets: [],
      radius: 4.5,
      speed: 7.5,
      fireTimer: 1.8,
      patternIndex: 0,
      spiralAngle: 0,
      score: 2500 + sectorDifficulty * 600,
      xp: 120,
      color: bossDef.glowColor || 0xff2955,
      age: 0,
      targetZ: -21,
      hitFlash: 0,
      // Untouchable while flying in, so nobody deletes it before the fight starts.
      arriving: true,
      immuneTimer: 0,
      phase: 0,
      strafeAngle: 0,
      // Signature move state, see BossSignatures.js. `anchored` hands the hull's movement to the move.
      signature: null,
      signatureTimer: BALANCE.signature.first / this.rules.signatureRate,
      exposedTimer: 0,
      exposedPulse: 0,
      anchored: false,
      drift: null,
      damageSparkTimer: 0,
      dead: false
    };

    for (const m of mounts) {
      boss.turrets.push({
        id: nextEnemyId++,
        side: m.side,
        boss,
        mesh: m.mesh,
        turretHead: m.mesh.userData.turretHead,
        materials: collectUniqueMaterials(m.mesh),
        hp: turretMaxHp,
        maxHp: turretMaxHp,
        radius: 2.05,
        hitFlash: 0,
        fireTimer: 1.5 + (m.side > 0 ? 0.65 : 0),
        worldPos: new THREE.Vector3(),
        dead: false
      });
    }

    this.boss = boss;
    this.enemies.push(boss);
    return boss;
  }

  isImmune(enemy) {
    return !!enemy && (enemy.arriving === true || enemy.immuneTimer > 0);
  }

  /** Damage factor: a boss is braced during its signature move and wide open right after. */
  exposure(enemy) {
    return enemy.exposedTimer > 0 ? EXPOSED_DAMAGE : enemy.signature ? BRACED_DAMAGE : 1;
  }

  /** Threat IV: a destroyed ship still gets one slow, aimed shot off. Point-blank kills are spared. */
  partingShot(enemy, playerPos) {
    const { position } = enemy.mesh;
    if (position.z > playerPos.z - 7 || position.z < -34) return;
    const angle = Math.atan2(playerPos.x - position.x, playerPos.z - position.z);
    this._spawnEnemyBullet(position, Math.sin(angle) * 15, Math.cos(angle) * 15, enemy.color, 10 * this.damageScale);
  }

  damageTurret(turret, amount) {
    if (!turret || turret.dead || this.isImmune(turret.boss)) return false;
    turret.hp -= amount;
    turret.hitFlash = 0.075;

    for (const m of turret.materials) {
      if (m.userData._origEmissiveHex === 0x000000) {
        m.emissive.setHex(0x883a14);
        m.emissiveIntensity = 0.9;
      } else {
        m.emissiveIntensity = m.userData._origEmissiveIntensity * 1.75;
      }
    }

    if (turret.hp <= 0) {
      turret.dead = true;
      turret.mesh.visible = false;
      turret.boss.mesh.updateMatrixWorld();
      turret.mesh.getWorldPosition(turret.worldPos);
      turret.worldPos.y = 0;

      this.vfx.spawnExplosion(turret.worldPos, 0xff7b24, 2.1);
      this.vfx.spawnShockwave(turret.worldPos, 0xffd028, 6.8);
      this.vfx.addShake(0.65);
      this.sound.playExplosion(true);
      return true;
    }
    return false;
  }

  _spawnTelegraph({ originFn, targetPos = null, straightZ = true, duration = 0.7, width = 0.42, color = 0xff1e44, cancelIf = null, onFire }) {
    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffd6dc,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const outer = new THREE.Mesh(this.telegraphGeo, outerMat);
    const core = new THREE.Mesh(this.telegraphGeo, coreMat);
    core.position.y = 0.02;
    group.add(outer);
    group.add(core);
    this.scene.add(group);

    const t = {
      group,
      outer,
      core,
      outerMat,
      coreMat,
      originFn,
      targetPos: targetPos ? targetPos.clone() : null,
      straightZ,
      width,
      timer: duration,
      duration,
      cancelIf,
      onFire
    };
    this._positionTelegraph(t, 0);
    this.telegraphs.push(t);
  }

  _positionTelegraph(t, progress) {
    const orig = t.originFn();
    const tx = t.straightZ ? orig.x : t.targetPos.x;
    const tz = t.straightZ ? 26 : t.targetPos.z;
    const dx = tx - orig.x;
    const dz = tz - orig.z;
    const len = Math.max(2, Math.hypot(dx, dz));
    const endX = orig.x + (dx / len) * Math.max(len, 46);
    const endZ = orig.z + (dz / len) * Math.max(len, 46);
    const fullLen = Math.hypot(endX - orig.x, endZ - orig.z);

    t.group.position.set((orig.x + endX) * 0.5, 0.12, (orig.z + endZ) * 0.5);
    t.group.rotation.y = Math.atan2(endX - orig.x, endZ - orig.z);

    const pulse = 0.72 + Math.sin(progress * 44) * 0.28;
    const narrow = t.width * (1.2 - progress * 0.45);
    t.outer.scale.set(narrow * (0.9 + pulse * 0.2), 1, fullLen);
    t.core.scale.set(THREE.MathUtils.clamp(narrow * 0.24, 0.08, 0.7), 1, fullLen);
    t.outerMat.opacity = (0.28 + progress * 0.48) * pulse;
    t.coreMat.opacity = 0.45 + progress * 0.52;
  }

  _spawnEnemyBullet(pos, vx, vz, color = 0xff4b5c, damage = 14, isSniper = false) {
    const hostile = threatColor(color);
    this.enemyBullets.push({
      // Drawn by syncVisuals(); `mesh` only carries the transform the rest of the game steers by.
      mesh: {
        position: new THREE.Vector3().copy(pos),
        rotation: { x: 0, y: isSniper ? Math.atan2(vx, vz) : 0, z: 0 }
      },
      isLance: isSniper,
      color: hostile,
      coreColor: new THREE.Color(hostile).lerp(_white, 0.4),
      vx,
      vz,
      damage,
      radius: isSniper ? 0.42 : 0.38,
      life: 5.5
    });
  }

  damageEnemy(enemy, amount, onBossPhase = null) {
    if (enemy.dead || this.isImmune(enemy)) return false;
    enemy.hp -= amount;
    enemy.hitFlash = enemy.isBoss ? 0.055 : 0.075;

    // Clean, controlled hit-flash that preserves original armor textures and NEVER turns boss permanently white!
    for (const m of enemy.materials) {
      if (m.userData._origEmissiveHex === 0x000000) {
        m.emissive.setHex(enemy.isBoss ? 0x661a1a : 0x773322);
        m.emissiveIntensity = enemy.isBoss ? 0.55 : 0.75;
      } else {
        m.emissiveIntensity = m.userData._origEmissiveIntensity * 1.6;
      }
    }

    // Each phase line holds: the boss stops there for a beat, so no single hit can skip a phase.
    if (enemy.isBoss && enemy.phase < BOSS_PHASES.length) {
      const line = enemy.maxHp * BOSS_PHASES[enemy.phase];
      if (enemy.hp <= line) {
        enemy.hp = line;
        enemy.phase++;
        enemy.immuneTimer = PHASE_IMMUNITY;
        enemy.fireTimer = Math.max(enemy.fireTimer, PHASE_IMMUNITY + 0.35);
        // A move already under way keeps going, warnings included; otherwise the new phase opens with one.
        if (!enemy.signature) {
          enemy.signatureTimer = Math.min(enemy.signatureTimer, BALANCE.signature.afterPhase);
          this.clearTelegraphs();
        }
        this.clearEnemyBullets();
        this.vfx.spawnShockwave(enemy.mesh.position, enemy.color, 11);
        this.vfx.addShake(0.8);
        this.sound.playBossWarning();
        onBossPhase?.(enemy);
        return false;
      }
    }

    if (enemy.hp <= 0) {
      enemy.dead = true;
      if (enemy.isBoss) {
        this.clearTelegraphs();
        // The hull breaks up over half a second of game time, which the kill slow-mo stretches further.
        const bp = enemy.mesh.position.clone();
        const burst = (x, z, color, size) => this.vfx.spawnExplosion(new THREE.Vector3(bp.x + x, 0.5, bp.z + z), color, size);
        burst(0, 0, enemy.color, 2.4);
        this.vfx.queue(0.07, () => burst(-3, 1, 0xffaa2b, 2.0));
        this.vfx.queue(0.15, () => burst(3.2, -1, 0xffffff, 2.0));
        this.vfx.queue(0.28, () => {
          burst(0, 0, enemy.color, 3.8);
          this.vfx.spawnShockwave(bp, 0xffffff, 16);
        });
        this.sound.playBossExplosion();
      } else {
        this.vfx.spawnExplosion(enemy.mesh.position, enemy.color, 1.1);
        this.sound.playExplosion(false);
      }
      this.vfx.addShake(enemy.isBoss ? 1.8 : 0.24);

      this._retireMesh(enemy);
      if (enemy.isBoss && this.boss === enemy) {
        this.boss = null;
      }
      const idx = this.enemies.indexOf(enemy);
      if (idx !== -1) this.enemies.splice(idx, 1);
      return true;
    }
    return false;
  }

  update(dt, playerPos, sectorDifficulty) {
    const bulletSpeedScale = Math.min(2.15, 1 + (sectorDifficulty - 1) * 0.065);
    const damageScale = BALANCE.enemyDamage * (1 + (sectorDifficulty - 1) * BALANCE.enemyDamagePerLevel) * this.rules.damage;
    this.damageScale = damageScale;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const slowDt = Math.min(dt, e.phantomSlow || 0);
      if (slowDt > 0) e.phantomSlow = Math.max(0, e.phantomSlow - dt);
      const moveDt = dt - slowDt * 0.45;
      e.age += moveDt;

      // Smoothly restore exact original emissive state after brief hit-flash
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        if (e.hitFlash <= 0) restoreEmissive(e.materials);
      }

      if (e.isBoss) {
        this._updateBoss(e, dt, playerPos, bulletSpeedScale, damageScale, sectorDifficulty, moveDt);
        continue;
      }

      if (e.type === 'weaver') {
        e.mesh.position.z += e.speed * moveDt;
        e.mesh.position.x = THREE.MathUtils.clamp(
          e.homeX + Math.sin(e.age * 3.1) * 6.5,
          -19,
          19
        );
        e.mesh.rotation.z = -Math.cos(e.age * 3.1) * 0.45;
      } else if (e.type === 'kamikaze') {
        const dx = playerPos.x - e.mesh.position.x;
        const dz = playerPos.z - e.mesh.position.z;
        const len = Math.hypot(dx, dz) || 1;
        e.mesh.position.x += (dx / len) * e.speed * 0.62 * moveDt;
        e.mesh.position.z += Math.max(e.speed * 0.72, (dz / len) * e.speed) * moveDt;
        e.mesh.rotation.y = Math.atan2(dx, Math.max(1, dz));
        e.mesh.rotation.z += moveDt * 4.2;
      } else if (e.type === 'sniper' || e.type === 'bomber' || e.type === 'gunship') {
        if (e.mesh.position.z < e.stopZ) {
          e.mesh.position.z += e.speed * 1.45 * moveDt;
        } else {
          e.mesh.position.x = THREE.MathUtils.clamp(
            e.homeX + Math.sin(e.age * 1.35) * 4.5,
            -18,
            18
          );
          if (e.age > 16) e.mesh.position.z += e.speed * 0.6 * moveDt;
        }
      } else if (e.type === 'shielder') {
        e.mesh.position.z += e.speed * moveDt;
        e.mesh.position.x = THREE.MathUtils.clamp(
          e.homeX + Math.sin(e.age * 1.6) * 3.5,
          -18,
          18
        );
        if (e.mesh.userData.shieldBubble) {
          e.mesh.userData.shieldBubble.rotation.y += dt * 1.8;
        }
      } else {
        e.mesh.position.z += e.speed * moveDt;
        e.mesh.position.x = THREE.MathUtils.clamp(
          e.homeX + Math.sin(e.age * 2.0) * (e.type === 'elite' ? 5.2 : 2.4),
          -19,
          19
        );
      }

      if (e.mesh.position.z > -36 && e.mesh.position.z < playerPos.z - 2) {
        e.fireTimer -= dt * this.rules.cadence;
        if (e.fireTimer <= 0) {
          e.fireTimer = e.fireRate;
          const pos = e.mesh.position.clone();
          pos.z += 1.2;

          const dx = playerPos.x - pos.x;
          const dz = playerPos.z - pos.z;
          const len = Math.hypot(dx, dz) || 1;

          if (e.type === 'sniper') {
            const spd = 34 * bulletSpeedScale;
            this._spawnEnemyBullet(pos, (dx / len) * spd, (dz / len) * spd, 0x3dff95, 18 * damageScale, true);
          } else if (e.type === 'bomber') {
            const spd = 17 * bulletSpeedScale;
            [-0.4, -0.2, 0, 0.2, 0.4].forEach((ang) => {
              this._spawnEnemyBullet(pos, Math.sin(ang) * spd, Math.cos(ang) * spd, 0xffc838, 14 * damageScale);
            });
          } else if (e.type === 'gunship' || e.type === 'elite') {
            const spd = 22 * bulletSpeedScale;
            const baseAng = Math.atan2(dx, dz);
            [-0.22, 0, 0.22].forEach((off) => {
              this._spawnEnemyBullet(pos, Math.sin(baseAng + off) * spd, Math.cos(baseAng + off) * spd, e.color, 15 * damageScale);
            });
          } else if (e.type === 'striker' || e.type === 'shielder') {
            const spd = 21 * bulletSpeedScale;
            this._spawnEnemyBullet(
              new THREE.Vector3(pos.x - 0.65, 0, pos.z),
              (dx / len) * spd * 0.4,
              spd,
              e.color,
              13 * damageScale
            );
            this._spawnEnemyBullet(
              new THREE.Vector3(pos.x + 0.65, 0, pos.z),
              (dx / len) * spd * 0.4,
              spd,
              e.color,
              13 * damageScale
            );
          } else if (e.type !== 'kamikaze') {
            const spd = 19 * bulletSpeedScale;
            this._spawnEnemyBullet(pos, (dx / len) * spd * 0.55, Math.max(12, (dz / len) * spd), e.color, 11 * damageScale);
          }
        }
      }

      if (e.mesh.position.z > 25) {
        this._retireMesh(e);
        this.enemies.splice(i, 1);
      }
    }

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.life -= dt;
      if (b.hold > 0) {
        b.hold -= dt;
        continue;
      }
      if (b.turn) {
        const cos = Math.cos(b.turn * dt), sin = Math.sin(b.turn * dt);
        [b.vx, b.vz] = [b.vx * cos + b.vz * sin, b.vz * cos - b.vx * sin];
      }
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
      if (b.life <= 0 || b.mesh.position.z > 26 || b.mesh.position.z < -60 || Math.abs(b.mesh.position.x) > 36) {
        this.enemyBullets.splice(i, 1);
      }
    }

    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      if (t.cancelIf && t.cancelIf()) {
        this.scene.remove(t.group);
        t.outerMat.dispose();
        t.coreMat.dispose();
        this.telegraphs.splice(i, 1);
        continue;
      }
      t.timer -= dt;
      const progress = Math.min(1, Math.max(0, 1 - t.timer / t.duration));
      if (t.timer <= 0) {
        this.scene.remove(t.group);
        t.outerMat.dispose();
        t.coreMat.dispose();
        this.telegraphs.splice(i, 1);
        t.onFire();
      } else {
        this._positionTelegraph(t, progress);
      }
    }
  }

  /** Advances the boss's signature move. Returns true while it owns the fight and regular fire should hold. */
  _updateSignature(boss, dt, shot) {
    if (boss.exposedTimer > 0) {
      boss.exposedTimer -= dt;
      boss.exposedPulse -= dt;
      if (boss.exposedPulse <= 0) {
        boss.exposedPulse = 0.28;
        this.vfx.spawnFlash(boss.mesh.position, 0xffc43d, 15, 0.34);
      }
      return true;
    }
    if (!boss.signature) {
      boss.signatureTimer -= dt;
      if (boss.signatureTimer > 0) return false;
      const move = SIGNATURES[boss.bossDef.archetype] ?? SIGNATURES.sentinel;
      const ctx = { ...shot, m: this, boss, dt };
      boss.signature = { name: move.name, ctx, script: move.script(ctx), wait: 0.7 };
      this.clearTelegraphs();
      this.sound.playBossWarning();
      this.vfx.spawnShockwave(boss.mesh.position, boss.color, 9);
      this.onSignature?.('start', boss);
    }

    const { signature } = boss;
    signature.ctx.dt = dt;
    signature.wait -= dt;
    while (signature.wait <= 0) {
      const { value, done } = signature.script.next();
      if (done) {
        this._endSignature(boss);
        boss.exposedTimer = EXPOSED_SECONDS;
        boss.exposedPulse = 0;
        this.onSignature?.('exposed', boss);
        break;
      }
      if (!value) {
        signature.wait = 0;
        break;
      }
      signature.wait += value;
    }
    return true;
  }

  _endSignature(boss) {
    boss.signature = null;
    boss.signatureTimer = BALANCE.signature.every / this.rules.signatureRate;
    boss.mesh.visible = true;
    if (!boss.anchored) return;
    boss.anchored = false;
    // Pick the patrol up from wherever the move left the hull, and ease out what is left of the difference.
    boss.strafeAngle = Math.asin(THREE.MathUtils.clamp(boss.mesh.position.x / STRAFE_WIDTH, -1, 1));
    const patrol = this._patrolPoint(boss);
    boss.drift = { x: boss.mesh.position.x - patrol.x, z: boss.mesh.position.z - patrol.z, left: 1 };
  }

  _patrolPoint(boss) {
    return { x: Math.sin(boss.strafeAngle) * STRAFE_WIDTH, z: boss.targetZ + Math.cos(boss.age * 0.9) * 2.2 };
  }

  _updateBoss(boss, dt, playerPos, bulletSpeedScale, damageScale, difficulty, moveDt) {
    const phase = boss.phase || 0;
    const pace = PHASE_PACE[phase];
    const enraged = phase > 0;
    const rotMult = pace.spin;
    if (boss.immuneTimer > 0) boss.immuneTimer -= dt;

    if (boss.mesh.userData.reactor) {
      boss.mesh.userData.reactor.rotation.y += dt * 2.5 * rotMult;
      boss.mesh.userData.reactor.rotation.x += dt * 1.4 * rotMult;
    }
    if (boss.mesh.userData.reactorRing) {
      boss.mesh.userData.reactorRing.rotation.z += dt * 3.0 * rotMult;
    }
    if (boss.mesh.userData.rotatingParts) {
      for (const rp of boss.mesh.userData.rotatingParts) {
        rp.mesh.rotation[rp.axis] += dt * rp.speed * rotMult;
      }
    }

    // Update boss wing turrets (flash restore, worldPos tracking, aiming & flanking shots)
    let aliveTurrets = 0;
    if (boss.turrets && boss.turrets.length > 0) {
      boss.mesh.updateMatrixWorld();
      for (const t of boss.turrets) {
        if (t.dead) continue;
        aliveTurrets++;
        if (t.hitFlash > 0) {
          t.hitFlash -= dt;
          if (t.hitFlash <= 0) restoreEmissive(t.materials);
        }
        t.mesh.getWorldPosition(t.worldPos);
        t.worldPos.y = 0;
        if (t.turretHead) {
          t.turretHead.rotation.y = Math.atan2(playerPos.x - t.worldPos.x, playerPos.z - t.worldPos.z) * 0.45;
        }
      }
    }

    // Emit fiery damage sparks once the first phase is broken
    if (enraged) {
      boss.damageSparkTimer -= dt;
      if (boss.damageSparkTimer <= 0) {
        boss.damageSparkTimer = 0.24;
        const offset = new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          0.5 + Math.random() * 1.0,
          (Math.random() - 0.5) * 3.0
        );
        this.vfx.spawnHitSparks(boss.mesh.position.clone().add(offset), 0xff8c2b);
      }
    }

    // Only on the way in: the patrol itself dips behind targetZ, and must not count as arriving again.
    if (boss.arriving) {
      boss.mesh.position.z += 12 * moveDt;
      if (boss.mesh.position.z < boss.targetZ) return;
      boss.arriving = false;
      boss.drift = { x: 0, z: boss.mesh.position.z - this._patrolPoint(boss).z, left: 1 };
    }

    const spd = 21 * bulletSpeedScale;
    const dmg = 16 * damageScale * BALANCE.bossDamage;
    const performing = this._updateSignature(boss, dt, { player: playerPos, speed: spd, damage: dmg, difficulty });

    if (!boss.anchored) {
      // Integrated rather than derived from age, so a phase change alters speed without teleporting the hull.
      boss.strafeAngle += pace.strafe * (boss.exposedTimer > 0 ? 0.35 : 1) * moveDt;
      const patrol = this._patrolPoint(boss);
      if (boss.drift) {
        boss.drift.left -= moveDt;
        const share = THREE.MathUtils.smoothstep(boss.drift.left, 0, 1);
        patrol.x += boss.drift.x * share;
        patrol.z += boss.drift.z * share;
        if (boss.drift.left <= 0) boss.drift = null;
      }
      boss.mesh.position.x = patrol.x;
      boss.mesh.position.z = patrol.z;
      boss.mesh.rotation.z = -Math.cos(boss.strafeAngle) * 0.16;
    }
    if (performing) return;

    // Surviving wing turrets fire independent flanking plasma bolts
    if (boss.turrets && boss.turrets.length > 0) {
      const flankSpeed = 19 * bulletSpeedScale;
      const flankDamage = 12 * damageScale * BALANCE.bossDamage;
      for (const t of boss.turrets) {
        if (t.dead) continue;
        t.fireTimer -= dt * pace.cadence * this.rules.cadence;
        if (t.fireTimer <= 0) {
          t.fireTimer = 2.35;
          const adx = playerPos.x - t.worldPos.x;
          const adz = playerPos.z - t.worldPos.z;
          const l = Math.hypot(adx, adz) || 1;
          this._spawnEnemyBullet(t.worldPos.clone(), (adx / l) * flankSpeed, (adz / l) * flankSpeed, 0xff8a29, flankDamage);
        }
      }
    }

    const turretCadence = boss.hasWingTurrets
      ? (aliveTurrets >= 2 ? 1.0 : aliveTurrets === 1 ? 0.84 : 0.68)
      : 1.0;

    boss.fireTimer -= dt * (boss.bossDef.attackSpeed || 1.0) * pace.cadence * turretCadence * this.rules.cadence;
    if (boss.fireTimer > 0) return;

    const patterns = boss.bossDef.patterns || ['spread5', 'aimed_burst'];
    const pat = patterns[boss.patternIndex % patterns.length];
    boss.patternIndex++;

    const origin = boss.mesh.position.clone();
    origin.z += 2.8;
    const dx = playerPos.x - origin.x;
    const dz = playerPos.z - origin.z;
    const baseAng = Math.atan2(dx, dz);
    const col = boss.color;

    // Final phase: every third attack is wrapped in an extra ring.
    if (phase === 2 && boss.patternIndex % 3 === 0 && pat !== 'radial_ring') {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + boss.age;
        this._spawnEnemyBullet(origin, Math.sin(ang) * spd * 0.7, Math.cos(ang) * spd * 0.7, col, dmg);
      }
    }

    if (pat === 'spread3' || pat === 'spread5' || pat === 'spread7') {
      const count = pat === 'spread7' ? 7 : pat === 'spread5' ? 5 : 3;
      const spread = pat === 'spread7' ? 0.95 : pat === 'spread5' ? 0.72 : 0.46;
      for (let i = 0; i < count; i++) {
        const norm = (i / (count - 1)) * 2 - 1;
        const ang = baseAng + norm * spread;
        this._spawnEnemyBullet(origin, Math.sin(ang) * spd, Math.cos(ang) * spd, col, dmg);
      }
      boss.fireTimer = 1.25;
    } else if (pat === 'aimed_burst') {
      const useTelegraph = difficulty >= 4 || enraged;
      if (useTelegraph) {
        const lockedTarget = playerPos.clone();
        this.sound.playLaser(true, -0.35);
        [-2.8, 0, 2.8].forEach((offX) => {
          this._spawnTelegraph({
            originFn: () => new THREE.Vector3(boss.mesh.position.x + offX, 0, boss.mesh.position.z + 2.8),
            targetPos: lockedTarget,
            straightZ: false,
            duration: 0.7,
            width: 0.34,
            color: 0xff2244,
            cancelIf: () => boss.dead,
            onFire: () => {
              const p = new THREE.Vector3(boss.mesh.position.x + offX, 0, boss.mesh.position.z + 2.8);
              const adx = lockedTarget.x - p.x;
              const adz = lockedTarget.z - p.z;
              const l = Math.hypot(adx, adz) || 1;
              for (let k = 0; k < 2; k++) {
                this._spawnEnemyBullet(
                  new THREE.Vector3(p.x, 0, p.z + k * 0.9),
                  (adx / l) * spd * 1.4,
                  (adz / l) * spd * 1.4,
                  0xfff066,
                  dmg * 1.1,
                  true
                );
              }
            }
          });
        });
        boss.fireTimer = 1.55;
      } else {
        [-2.8, 0, 2.8].forEach((offX) => {
          const p = new THREE.Vector3(origin.x + offX, 0, origin.z);
          const adx = playerPos.x - p.x;
          const adz = playerPos.z - p.z;
          const l = Math.hypot(adx, adz) || 1;
          this._spawnEnemyBullet(p, (adx / l) * spd * 1.25, (adz / l) * spd * 1.25, 0xfff066, dmg, true);
        });
        boss.fireTimer = 1.05;
      }
    } else if (pat === 'radial_ring') {
      const count = enraged ? 16 : 12;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + boss.age;
        this._spawnEnemyBullet(origin, Math.sin(ang) * spd * 0.88, Math.cos(ang) * spd * 0.88, col, dmg);
      }
      boss.fireTimer = 1.45;
    } else if (pat === 'spiral') {
      boss.spiralAngle += 0.42;
      for (let k = 0; k < 5; k++) {
        const ang = boss.spiralAngle + (k * Math.PI * 2) / 5;
        this._spawnEnemyBullet(origin, Math.sin(ang) * spd * 0.95, Math.cos(ang) * spd * 0.95, 0xff5ef7, dmg);
      }
      boss.fireTimer = 0.55;
    } else if (pat === 'twin_beam') {
      // 0.7s Red Telegraph Laser sightline before heavy beam burst!
      // If boss has wing turrets, only surviving wing turrets fire their beam lane (0 alive -> weak single center beam)
      this.sound.playBossWarning();
      if (boss.hasWingTurrets) {
        const activeTurrets = boss.turrets.filter((t) => !t.dead);
        if (activeTurrets.length > 0) {
          for (const t of activeTurrets) {
            this._spawnTelegraph({
              originFn: () => t.worldPos.clone(),
              straightZ: true,
              duration: 0.7,
              width: 0.56,
              color: 0xff1e3d,
              cancelIf: () => boss.dead || t.dead,
              onFire: () => {
                this.sound.playLaser(true, -0.25);
                for (let k = 0; k < 4; k++) {
                  this._spawnEnemyBullet(
                    new THREE.Vector3(t.worldPos.x, 0, t.worldPos.z + k * 1.15),
                    0,
                    spd * 1.6,
                    0x38f6ff,
                    dmg * 1.25,
                    true
                  );
                }
              }
            });
          }
        } else {
          this._spawnTelegraph({
            originFn: () => new THREE.Vector3(boss.mesh.position.x, 0, boss.mesh.position.z + 2.8),
            straightZ: true,
            duration: 0.7,
            width: 0.4,
            color: 0xff1e3d,
            cancelIf: () => boss.dead,
            onFire: () => {
              this.sound.playLaser(true, -0.15);
              for (let k = 0; k < 3; k++) {
                this._spawnEnemyBullet(
                  new THREE.Vector3(boss.mesh.position.x, 0, boss.mesh.position.z + 2.8 + k * 1.1),
                  0,
                  spd * 1.45,
                  0x38f6ff,
                  dmg * 1.1,
                  true
                );
              }
            }
          });
        }
      } else {
        [-3.5, 3.5].forEach((ox) => {
          this._spawnTelegraph({
            originFn: () => new THREE.Vector3(boss.mesh.position.x + ox, 0, boss.mesh.position.z + 2.8),
            straightZ: true,
            duration: 0.7,
            width: 0.52,
            color: 0xff1e3d,
            cancelIf: () => boss.dead,
            onFire: () => {
              this.sound.playLaser(true, -0.2);
              for (let k = 0; k < 3; k++) {
                this._spawnEnemyBullet(
                  new THREE.Vector3(boss.mesh.position.x + ox, 0, boss.mesh.position.z + 2.8 + k * 1.1),
                  0,
                  spd * 1.5,
                  0x38f6ff,
                  dmg * 1.18,
                  true
                );
              }
            }
          });
        });
      }
      boss.fireTimer = 1.65;
    } else if (pat === 'summon_drones') {
      if (this.enemies.length < 7) {
        this._createEnemy('scout', origin.x - 5.5, origin.z, 1 + difficulty * 0.12, difficulty, 0);
        this._createEnemy('scout', origin.x + 5.5, origin.z, 1 + difficulty * 0.12, difficulty, 1);
      }
      boss.fireTimer = 1.5;
    } else {
      boss.fireTimer = 1.1;
    }
  }

  removeBulletAt(index) {
    this.enemyBullets.splice(index, 1);
  }
}

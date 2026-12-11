import * as THREE from 'three';
import { getWeaponTierForXp, WEAPON_TIERS } from '../data/upgrades.js';
import { buildWingDroneMesh } from './ShipBuilder.js';
import { PhantomOverdrive } from './PhantomOverdrive.js';
import { PhantomVFX } from './PhantomVFX.js';
import { ShipUltVFX } from './ShipUltVFX.js';
import { RETURN_COLOR, VECTOR_REVERSAL, VectorReversal, vectorInterceptTime } from './VectorReversal.js';

export class WeaponSystem {
  constructor(scene, sound, vfx) {
    this.scene = scene;
    this.sound = sound;
    this.vfx = vfx;

    this.bullets = [];
    this.drones = [];
    this.ultBeams = [];
    this.shipUltVfx = null;
    this.phantomOverdrive = null;
    this.phantomEffect = null;

    this.fireTimer = 0;
    this.missileTimer = 0;
    this.railTimer = 0;
    this.teslaTimer = 0;
    this.bombTimer = 0;
    this.droneFireTimer = 0;
    this.rocketTimer = 0;
    this.overdriveTimer = 0;
    this.bonusMissiles = 0; // Permanent in-run bonus missiles from Orange Missile Pod drops!
    this.bonusRockets = 0;  // Permanent in-run Heavy Nova Rocket launcher / reload boost from Rocket Pod drops!

    this.weaponXp = 0;
    this.currentTier = WEAPON_TIERS[0];

    this.ultActive = false;
    this.ultTimer = 0;
    this.ultTickTimer = 0;
    this.ultType = 'nova_barrage';
    this.vectorReversal = null;

    this.reversalGeo = new THREE.OctahedronGeometry(1).scale(.31, .24, 1.1);

    // Shared projectile geometries
    this.boltGeo = new THREE.CapsuleGeometry(0.11, 0.85, 4, 8);
    this.boltGeo.rotateX(Math.PI / 2);

    this.lanceGeo = new THREE.CylinderGeometry(0.08, 0.15, 1.5, 8);
    this.lanceGeo.rotateX(Math.PI / 2);

    this.missileGeo = new THREE.ConeGeometry(0.2, 1.15, 6);
    this.missileGeo.rotateX(-Math.PI / 2);

    this.railGeo = new THREE.CylinderGeometry(0.18, 0.18, 4.8, 8);
    this.railGeo.rotateX(Math.PI / 2);

    this.bombGeo = new THREE.IcosahedronGeometry(0.46, 0);

    // Heavy Thermobaric Rocket shared geometries
    this.rocketBodyGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.35, 8);
    this.rocketBodyGeo.rotateX(Math.PI / 2);
    this.rocketConeGeo = new THREE.ConeGeometry(0.28, 0.85, 8);
    this.rocketConeGeo.rotateX(-Math.PI / 2);
    this.rocketFinGeo = new THREE.BoxGeometry(0.92, 0.06, 0.42);
    this.rocketCoreGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.24, 8);
    this.rocketCoreGeo.rotateX(Math.PI / 2);
    this.rocketPlumeGeo = new THREE.ConeGeometry(0.25, 1.35, 8);
    this.rocketPlumeGeo.rotateX(Math.PI / 2);
  }

  reset(shipDef, startingXp = 0) {
    this.clearProjectiles();
    this.clearDrones();
    this.clearUltBeams();

    this.shipDef = shipDef;
    this.weaponXp = startingXp;
    this.currentTier = getWeaponTierForXp(this.weaponXp);
    this.fireTimer = 0;
    this.missileTimer = 0.5;
    this.railTimer = 0.6;
    this.teslaTimer = 0.7;
    this.bombTimer = 0.9;
    this.droneFireTimer = 0.3;
    this.rocketTimer = 1.4;
    this.overdriveTimer = 0;
    this.bonusMissiles = 0;
    this.bonusRockets = 0;
    this.ultActive = false;
    this.ultTimer = 0;
    this.ultType = shipDef.ultimate.type;
  }

  addXp(amount) {
    const prevLevel = this.currentTier.level;
    this.weaponXp += amount;
    this.currentTier = getWeaponTierForXp(this.weaponXp);
    return this.currentTier.level > prevLevel ? this.currentTier : null;
  }

  getNextTierProgress() {
    const idx = WEAPON_TIERS.findIndex((t) => t.level === this.currentTier.level);
    if (idx >= WEAPON_TIERS.length - 1) return 1;
    const currReq = WEAPON_TIERS[idx].xpRequired;
    const nextReq = WEAPON_TIERS[idx + 1].xpRequired;
    return Math.min(1, Math.max(0, (this.weaponXp - currReq) / (nextReq - currReq)));
  }

  activateOverdrive(duration = 8.0) {
    this.overdriveTimer = Math.max(this.overdriveTimer, duration);
  }

  /**
   * Instant lethal special drop: Launches a massive 10-missile swarm + adds +1 bonus missile to future salvos!
   */
  triggerMissileSwarm(playerPos, enemies, permanentDamageMult = 1.0) {
    this.bonusMissiles = Math.min(4, this.bonusMissiles + 1);
    const dmg = 38 * this.shipDef.stats.damage * this.currentTier.damageMult * permanentDamageMult;
    for (let i = 0; i < 10; i++) {
      const spread = ((i / 9) - 0.5) * 4.2;
      this._spawnMissile(
        new THREE.Vector3(playerPos.x + spread, 0, playerPos.z - 0.4),
        spread * 6.5,
        dmg,
        enemies
      );
    }
    this.sound.playMissile();
    this.vfx.spawnShockwave(playerPos, 0xff8c1a, 6.5);
  }

  /**
   * Instant lethal special drop: Fires 3 heavy Nova Cluster Plasma Bombs!
   */
  triggerNovaBombSalvo(playerPos, permanentDamageMult = 1.0) {
    const dmg = 65 * this.shipDef.stats.damage * this.currentTier.damageMult * permanentDamageMult;
    [-6, 0, 6].forEach((vx) => {
      this._spawnClusterBomb(
        new THREE.Vector3(playerPos.x + vx * 0.2, 0, playerPos.z - 1.6),
        vx,
        -30,
        dmg
      );
    });
    this.sound.playPlasmaBomb();
    this.vfx.spawnShockwave(playerPos, 0xff3864, 7.0);
  }

  /**
   * Instant lethal special drop: Chain-Lightning EMP Storm zapping up to 6 targets on screen!
   */
  triggerTeslaStorm(playerPos, enemies, permanentDamageMult = 1.0) {
    const dmg = 58 * this.shipDef.stats.damage * this.currentTier.damageMult * permanentDamageMult;
    return this._fireChainTesla(playerPos, enemies, 6, dmg);
  }

  /**
   * Instant lethal special drop: Unlocks/upgrades automatic Heavy Nova Rocket + fires an immediate rocket salvo!
   */
  triggerNovaRocketSalvo(playerPos, permanentDamageMult = 1.0) {
    this.bonusRockets = Math.min(3, this.bonusRockets + 1);
    this._spawnHeavyRocket(playerPos, 0, permanentDamageMult);
    if (this.bonusRockets >= 2) {
      this._spawnHeavyRocket(new THREE.Vector3(playerPos.x - 1.5, 0, playerPos.z + 0.4), -3.5, permanentDamageMult);
      this._spawnHeavyRocket(new THREE.Vector3(playerPos.x + 1.5, 0, playerPos.z + 0.4), 3.5, permanentDamageMult);
    }
    this.rocketTimer = Math.max(this.rocketTimer, 3.5);
  }

  /**
   * Spawns a slow-reloading thermobaric Heavy Nova Rocket that triggers a massive AoE explosion!
   */
  _spawnHeavyRocket(playerPos, vx = 0, permanentDamageMult = 1.0) {
    if (!this.shipDef) return;

    const grp = new THREE.Group();
    const hull = new THREE.Mesh(this.rocketBodyGeo, new THREE.MeshBasicMaterial({ color: 0x3b485e }));
    const nose = new THREE.Mesh(this.rocketConeGeo, new THREE.MeshBasicMaterial({ color: 0xff3b1f }));
    nose.position.z = -1.05;
    const band = new THREE.Mesh(this.rocketCoreGeo, new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
    band.position.z = -0.32;

    const finMat = new THREE.MeshBasicMaterial({ color: 0xff7b24 });
    const finH = new THREE.Mesh(this.rocketFinGeo, finMat);
    finH.position.z = 0.45;
    const finV = new THREE.Mesh(this.rocketFinGeo, finMat);
    finV.rotation.z = Math.PI / 2;
    finV.position.z = 0.45;

    const plume = new THREE.Mesh(
      this.rocketPlumeGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff922b,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending
      })
    );
    plume.position.z = 1.3;

    grp.add(hull, nose, band, finH, finV, plume);
    grp.position.set(playerPos.x, 0.1, playerPos.z - 2.0);
    grp.userData.plume = plume;
    this.scene.add(grp);

    const dmg = 285 * this.shipDef.stats.damage * this.currentTier.damageMult * permanentDamageMult;

    this.bullets.push({
      mesh: grp,
      vx,
      vz: -34,
      damage: dmg,
      radius: 1.35,
      piercing: false,
      hitIds: new Set(),
      kind: 'heavy_rocket',
      splashRadius: 13.5,
      autoDetonateZ: -34,
      trailTimer: 0,
      life: 2.2
    });

    this.sound.playRocketLaunch();
    this.vfx.spawnShockwave(playerPos, 0xff7b24, 5.2);
    this.vfx.spawnHitSparks(new THREE.Vector3(playerPos.x, 0, playerPos.z - 1.5), 0xffb347);
    this.vfx.addShake(0.28);
  }

  spawnRocketShrapnel(origin, baseDamage) {
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.15;
      const spd = 44;
      this._spawnBullet(
        new THREE.Vector3(origin.x, 0, origin.z),
        Math.sin(ang) * spd,
        Math.cos(ang) * spd,
        baseDamage * 0.24,
        0xffa73b,
        'bolt',
        false
      );
    }
  }

  get beamUltimateActive() {
    return this.ultActive && !this.phantomOverdrive && !this.vectorReversal;
  }

  activateUltimate(playerPos, enemies, playerMesh, quality = 'high', reducedMotion = false) {
    if (this.ultActive) return;
    this.clearUltBeams();
    this.ultActive = true;
    this.ultTimer = this.shipDef.ultimate.duration;
    this.ultTickTimer = 0;
    if (this.ultType === 'phantom_overdrive') {
      const mobile = PhantomVFX.isMobile();
      if (this.phantomEffect?.quality !== quality || this.phantomEffect?.mobile !== mobile) {
        this.releasePhantom();
        this.phantomEffect = new PhantomVFX(playerMesh, quality, mobile);
      }
      this.phantomOverdrive = new PhantomOverdrive(this.phantomEffect, this.scene, this.sound, this.vfx, playerPos);
      return;
    }
    if (this.ultType === VECTOR_REVERSAL.type) {
      this.vectorReversal = new VectorReversal(this.scene, playerPos, quality, reducedMotion);
      this.sound.playVectorReversal?.();
      if (!reducedMotion) this.vfx.addShake(.26);
      return;
    }
    if (this.ultType === 'arc_convergence') this.sound.playArcConvergence?.();
    else if (this.ultType === 'cryo_scissor') this.sound.playCryoScissor?.();
    else if (this.ultType === 'prism_refraction') this.sound.playPrismRefraction?.();
    else this.sound.playUltimate();
    this.vfx.addShake(1.3);
    this.vfx.spawnShockwave(playerPos, this.shipDef.colors.ultColor, 15);
    this.shipUltVfx = new ShipUltVFX(
      this.scene,
      this.ultType,
      this.shipDef.ultimate.duration,
      playerPos,
      quality
    );

    if (this.ultType === 'arc_convergence') {
      // 8 Cryo-Arc Homing Missiles fan out on the convergence ignition
      for (let i = 0; i < 8; i++) {
        const spread = ((i / 7) - 0.5) * 4.6;
        this._spawnMissile(
          new THREE.Vector3(playerPos.x + spread, 0, playerPos.z - 0.5),
          spread * 6.2,
          68,
          enemies
        );
      }
    } else if (this.ultType === 'nova_barrage') {
      for (let i = 0; i < 14; i++) {
        const spread = ((i / 13) - 0.5) * 4.0;
        this._spawnMissile(
          new THREE.Vector3(playerPos.x + spread, 0, playerPos.z - 0.5),
          spread * 5.8,
          62,
          enemies
        );
      }
    } else if (this.ultType === 'crimson_storm') {
      for (let i = 0; i < 10; i++) {
        const spread = ((i / 9) - 0.5) * 4.4;
        this._spawnMissile(
          new THREE.Vector3(playerPos.x + spread, 0, playerPos.z - 0.5),
          spread * 6.0,
          66,
          enemies
        );
      }
    } else if (this.ultType === 'cryo_scissor') {
      for (let i = 0; i < 6; i++) {
        const spread = ((i / 5) - 0.5) * 5.2;
        this._spawnMissile(
          new THREE.Vector3(playerPos.x + spread, 0, playerPos.z - 0.4),
          spread * 6.8,
          64,
          enemies
        );
      }
    } else if (this.ultType === 'prism_refraction') {
      const prismColors = [0xff52b8, 0xb874ff, 0x58e4ff, 0xffffff, 0x58e4ff, 0xb874ff, 0xff52b8];
      [-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36].forEach((ang, idx) => {
        const spd = 92;
        this._spawnBullet(
          new THREE.Vector3(playerPos.x, 0, playerPos.z - 6.8),
          -Math.sin(ang) * spd,
          -Math.cos(ang) * spd,
          82,
          prismColors[idx],
          'rail',
          true
        );
      });
    }
  }

  reflectEnemyFire(dt, playerPos, enemies, damageMult, reducedMotion) {
    const field = this.vectorReversal;
    if (!field) return 0;

    let shield = 0;
    for (let i = enemies.enemyBullets.length - 1; i >= 0; i--) {
      const incoming = enemies.enemyBullets[i];
      const hitTime = vectorInterceptTime(incoming, playerPos, dt);
      if (hitTime === null) continue;

      const capture = incoming.mesh.position.clone();
      capture.x -= incoming.vx * dt * (1 - hitTime);
      capture.y = .04;
      capture.z -= incoming.vz * dt * (1 - hitTime);
      const speed = 56;
      const scale = speed / (Math.hypot(incoming.vx, incoming.vz) || 1);
      const damage = Math.min(145, incoming.damage * 4.4) * damageMult;
      const reflected = this._spawnBullet(capture, -incoming.vx * scale, -incoming.vz * scale, damage, RETURN_COLOR, 'reversal');
      reflected.speed = speed;
      enemies.removeBulletAt(i);
      shield += field.capture(capture.x, capture.z, playerPos, this.sound, this.vfx, !reducedMotion);
    }

    if (field.update(dt, playerPos)) this.ultTimer = VECTOR_REVERSAL.duration - field.age;
    else this.clearVectorReversal();
    return shield;
  }

  _syncDrones(playerPos, elapsed) {
    const needed = this.currentTier.droneCount || 0;
    while (this.drones.length < needed) {
      const mesh = buildWingDroneMesh(this.shipDef.colors.accentGlow);
      this.scene.add(mesh);
      this.drones.push(mesh);
    }
    while (this.drones.length > needed) {
      const m = this.drones.pop();
      this.scene.remove(m);
    }

    for (let i = 0; i < this.drones.length; i++) {
      const side = i === 0 ? -1 : 1;
      const targetX = playerPos.x + side * 3.15 + Math.sin(elapsed * 4 + i * Math.PI) * 0.25;
      const targetZ = playerPos.z + 0.4 + Math.cos(elapsed * 4 + i * Math.PI) * 0.35;
      this.drones[i].position.lerp(new THREE.Vector3(targetX, 0.3, targetZ), 0.18);
      this.drones[i].rotation.y += 0.08;
    }
  }

  _spawnBullet(pos, vx, vz, damage, color, style = 'bolt', piercing = false) {
    const geo = style === 'reversal' ? this.reversalGeo : style === 'rail' ? this.railGeo
      : style === 'lance' ? this.lanceGeo : this.boltGeo;
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.rotation.y = Math.atan2(-vx, -vz);
    this.scene.add(mesh);

    const bullet = {
      mesh,
      vx,
      vz,
      damage,
      radius: style === 'rail' || style === 'reversal' ? 0.82 : 0.5,
      piercing,
      hitIds: new Set(),
      kind: style === 'rail' || style === 'reversal' ? style : 'bolt',
      splashRadius: 0,
      life: 2.2
    };
    this.bullets.push(bullet);
    return bullet;
  }

  _spawnMissile(pos, vx, damage, enemies) {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(
      this.missileGeo,
      new THREE.MeshBasicMaterial({ color: 0xffaa2b })
    );
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.75, 6),
      new THREE.MeshBasicMaterial({
        color: 0xff4518,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending
      })
    );
    tail.rotation.x = Math.PI / 2;
    tail.position.z = 0.72;
    grp.add(body);
    grp.add(tail);
    grp.position.copy(pos);
    this.scene.add(grp);

    let target = null;
    if (enemies && enemies.length > 0) {
      target = enemies[Math.floor(Math.random() * enemies.length)];
    }

    this.bullets.push({
      mesh: grp,
      vx,
      vz: -24,
      damage,
      radius: 0.8,
      piercing: false,
      hitIds: new Set(),
      kind: 'missile',
      splashRadius: 4.2,
      target,
      speed: 47,
      life: 3.4
    });
  }

  _spawnClusterBomb(pos, vx, vz, damage) {
    const grp = new THREE.Group();
    const core = new THREE.Mesh(
      this.bombGeo,
      new THREE.MeshBasicMaterial({ color: 0xff3b6e })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.07, 6, 14),
      new THREE.MeshBasicMaterial({ color: 0xffd24c })
    );
    ring.rotation.x = Math.PI / 2;
    grp.add(core);
    grp.add(ring);
    grp.position.copy(pos);
    this.scene.add(grp);

    this.bullets.push({
      mesh: grp,
      vx,
      vz,
      damage,
      radius: 0.95,
      piercing: false,
      hitIds: new Set(),
      kind: 'cluster_bomb',
      splashRadius: 6.4,
      life: 2.5
    });
  }

  /**
   * Called on Cluster Bomb detonation to burst into 6 radial shrapnel plasma bolts!
   */
  spawnClusterShrapnel(origin, baseDamage) {
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.25;
      const spd = 38;
      this._spawnBullet(
        new THREE.Vector3(origin.x, 0, origin.z),
        Math.sin(ang) * spd,
        Math.cos(ang) * spd,
        baseDamage * 0.55,
        0xffc842,
        'bolt',
        false
      );
    }
    this.vfx.spawnExplosion(origin, 0xff4778, 1.5);
    this.sound.playExplosion(false);
  }

  _fireChainTesla(playerPos, enemies, maxChains, damage, color = 0xc76bff) {
    const living = enemies.filter((e) => !e.dead && e.mesh.position.z > -40);
    if (living.length === 0) return [];

    // Sort by distance from player
    const sorted = [...living].sort(
      (a, b) => a.mesh.position.distanceToSquared(playerPos) - b.mesh.position.distanceToSquared(playerPos)
    );

    const hits = [];
    const visited = new Set();
    let fromPos = new THREE.Vector3(playerPos.x, 0.2, playerPos.z - 1.5);
    let current = sorted[0];

    for (let step = 0; step < maxChains && current; step++) {
      visited.add(current.id);
      this.vfx.spawnLightningArc(fromPos, current.mesh.position, color);
      this.vfx.spawnHitSparks(current.mesh.position, color === 0x00f4ff ? 0xa8ffff : 0xd99bff);
      hits.push({ enemy: current, damage: damage * (step === 0 ? 1.0 : 0.8), kind: 'tesla' });

      fromPos = current.mesh.position.clone();
      // Find closest unvisited enemy within 18 units for chain jump!
      let nextBest = null;
      let nextDist = 18 * 18;
      for (const cand of living) {
        if (visited.has(cand.id)) continue;
        const d2 = cand.mesh.position.distanceToSquared(fromPos);
        if (d2 < nextDist) {
          nextDist = d2;
          nextBest = cand;
        }
      }
      current = nextBest;
    }

    if (hits.length > 0) {
      this.sound.playTesla();
    }
    return hits;
  }

  update(dt, elapsed, playerPos, isFiring, enemies, permanentDamageMult = 1.0) {
    if (!this.shipDef) return [];
    const tier = this.currentTier;
    const overdriveMult = this.overdriveTimer > 0 ? 1.55 : 1.0;
    if (this.overdriveTimer > 0) this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);

    this._syncDrones(playerPos, elapsed);

    const baseDmg = 18 * this.shipDef.stats.damage * tier.damageMult * permanentDamageMult;
    const fireRateMult = this.shipDef.stats.fireRate * overdriveMult;

    this.fireTimer -= dt;
    this.missileTimer -= dt;
    this.railTimer -= dt;
    this.teslaTimer -= dt;
    this.bombTimer -= dt;
    this.droneFireTimer -= dt;
    this.rocketTimer -= dt;

    const instantDamageEvents = [];

    if (isFiring || this.beamUltimateActive) {
      // 1. Primary Plasma / Ion Blasters
      if (this.fireTimer <= 0) {
        this.fireTimer = tier.fireInterval / fireRateMult;
        const streams = tier.streams;
        const speed = this.shipDef.id === 'viper' || this.shipDef.id === 'aether' ? 70 : 60;
        const style = this.shipDef.weaponStyle.projectileShape;
        const mainColor = this.overdriveTimer > 0 ? 0xff62e8 : this.shipDef.colors.bulletColor;

        if (streams === 2) {
          const muzzle = this.shipDef.weaponStyle.muzzle;
          const offset = muzzle?.x ?? (this.shipDef.id === 'aether' ? 1.14 : this.shipDef.id === 'viper' ? 1.48 : 0.76);
          const muzzleZ = playerPos.z + (muzzle?.z ?? -1.6);
          this._spawnBullet(new THREE.Vector3(playerPos.x - offset, muzzle?.y ?? 0, muzzleZ), -tier.spreadAngle * 14, -speed, baseDmg, mainColor, style);
          this._spawnBullet(new THREE.Vector3(playerPos.x + offset, muzzle?.y ?? 0, muzzleZ), tier.spreadAngle * 14, -speed, baseDmg, mainColor, style);
        } else {
          for (let i = 0; i < streams; i++) {
            const norm = streams === 1 ? 0 : (i / (streams - 1)) * 2 - 1;
            const angle = norm * tier.spreadAngle * 1.45;
            const offsetX = norm * 1.45;
            const vx = Math.sin(angle) * speed;
            const vz = -Math.cos(angle) * speed;
            this._spawnBullet(
              new THREE.Vector3(playerPos.x + offsetX, 0, playerPos.z - 1.6),
              vx,
              vz,
              baseDmg * (streams >= 5 ? 0.88 : 0.96),
              mainColor,
              style
            );
          }
        }

        if (tier.hasSideCannons) {
          this._spawnBullet(
            new THREE.Vector3(playerPos.x - 1.9, 0, playerPos.z - 0.6),
            -4.5,
            -speed * 0.95,
            baseDmg * 0.72,
            this.shipDef.colors.heavyColor,
            'bolt'
          );
          this._spawnBullet(
            new THREE.Vector3(playerPos.x + 1.9, 0, playerPos.z - 0.6),
            4.5,
            -speed * 0.95,
            baseDmg * 0.72,
            this.shipDef.colors.heavyColor,
            'bolt'
          );
        }

        this.sound.playLaser(this.shipDef.id === 'valkyrie', (tier.level - 1) * 32);
      }

      // 2. AoE Homing Seeker Missiles (MK-II+ or Missile Pod Crate!)
      const totalMissiles = (tier.missileCount || 0) + this.bonusMissiles;
      const missileCooldown = tier.missileInterval > 0 ? tier.missileInterval : this.bonusMissiles > 0 ? 1.85 : 0;
      if (missileCooldown > 0 && totalMissiles > 0 && this.missileTimer <= 0 && enemies.length > 0) {
        this.missileTimer = missileCooldown / overdriveMult;
        for (let i = 0; i < totalMissiles; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this._spawnMissile(
            new THREE.Vector3(playerPos.x + side * (1.2 + Math.floor(i / 2) * 0.5), 0, playerPos.z - 0.4),
            side * (9 + i * 2.2),
            baseDmg * 1.85,
            enemies
          );
        }
        this.sound.playMissile();
      }

      // 3. Piercing Hyper-Railgun Lance (MK-IV+)
      if (tier.railInterval > 0 && this.railTimer <= 0) {
        this.railTimer = tier.railInterval / overdriveMult;
        if (tier.level >= 8) {
          [-0.7, 0.7].forEach((ox) => {
            this._spawnBullet(
              new THREE.Vector3(playerPos.x + ox, 0, playerPos.z - 2.4),
              0,
              -94,
              baseDmg * 2.65,
              0xfff275,
              'rail',
              true
            );
          });
        } else {
          this._spawnBullet(
            new THREE.Vector3(playerPos.x, 0, playerPos.z - 2.4),
            0,
            -92,
            baseDmg * 2.75,
            0xfff275,
            'rail',
            true
          );
        }
        this.sound.playRailgun();
      }

      // 4. Chain-Lightning Tesla Arcs (MK-V+)
      if (tier.teslaInterval > 0 && this.teslaTimer <= 0 && enemies.length > 0) {
        this.teslaTimer = tier.teslaInterval / overdriveMult;
        const teslaHits = this._fireChainTesla(playerPos, enemies, tier.teslaChains, baseDmg * 2.25);
        instantDamageEvents.push(...teslaHits);
      }

      // 5. Explosive Nova Cluster Plasma Bombs (MK-VI+)
      if (tier.bombInterval > 0 && this.bombTimer <= 0) {
        this.bombTimer = tier.bombInterval / overdriveMult;
        this._spawnClusterBomb(
          new THREE.Vector3(playerPos.x, 0, playerPos.z - 1.8),
          0,
          -31,
          baseDmg * 3.1
        );
        this.sound.playPlasmaBomb();
      }

      // 6. Autonomous Wing Drones (MK-VII+)
      if (this.drones.length > 0 && this.droneFireTimer <= 0) {
        this.droneFireTimer = 0.26 / overdriveMult;
        for (const d of this.drones) {
          this._spawnBullet(
            new THREE.Vector3(d.position.x, 0, d.position.z - 0.8),
            0,
            -66,
            baseDmg * 0.78,
            0x48ffba,
            'lance'
          );
        }
      }

      // 7. Heavy Thermobaric Nova Rocket (Slow heavy reload! Unlocked at MK-III+ or via Rocket Pod pickup)
      const baseRocketInterval =
        tier.rocketInterval > 0 ? tier.rocketInterval : this.bonusRockets > 0 ? 6.8 : 0;
      if (baseRocketInterval > 0 && this.rocketTimer <= 0) {
        const cdBonus = Math.max(0.68, 1 - Math.max(0, this.bonusRockets - 1) * 0.14);
        this.rocketTimer = (baseRocketInterval * cdBonus) / overdriveMult;
        this._spawnHeavyRocket(playerPos, 0, permanentDamageMult);
        if (this.bonusRockets >= 2) {
          this._spawnHeavyRocket(new THREE.Vector3(playerPos.x - 1.5, 0, playerPos.z + 0.4), -3.2, permanentDamageMult);
          this._spawnHeavyRocket(new THREE.Vector3(playerPos.x + 1.5, 0, playerPos.z + 0.4), 3.2, permanentDamageMult);
        }
      }
    }

    // Update Active Ultimate Beams & Damage Ticks
    if (this.phantomOverdrive) {
      this.ultTimer = Math.max(0, this.ultTimer - dt);
      this.phantomOverdrive.update(dt, playerPos, enemies, baseDmg, instantDamageEvents);
      if (this.ultTimer < 1e-8) this.clearPhantom();
    } else if (this.beamUltimateActive) {
      this.ultTimer -= dt;
      this.ultTickTimer -= dt;

      this.shipUltVfx?.update(dt, elapsed, playerPos);

      if (this.ultTickTimer <= 0) {
        this.ultTickTimer = 0.1;
        this.vfx.addShake(0.2);

        if (this.ultType === 'nova_barrage' && Math.random() < 0.4 && enemies.length > 0) {
          const side = Math.random() < 0.5 ? -1 : 1;
          this._spawnMissile(
            new THREE.Vector3(playerPos.x + side * 1.8, 0, playerPos.z),
            side * 12,
            baseDmg * 2.1,
            enemies
          );
        } else if (this.ultType === 'crimson_storm' && enemies.length > 0) {
          if (Math.random() < 0.55) {
            const zaps = this._fireChainTesla(playerPos, enemies, 5, baseDmg * 1.85);
            instantDamageEvents.push(...zaps);
          }
          if (Math.random() < 0.3) {
            const side = Math.random() < 0.5 ? -1 : 1;
            this._spawnMissile(
              new THREE.Vector3(playerPos.x + side * 2.0, 0, playerPos.z),
              side * 10,
              baseDmg * 1.9,
              enemies
            );
          }
        } else if (this.ultType === 'ion_tempest' && Math.random() < 0.35 && enemies.length > 0) {
          const zaps = this._fireChainTesla(playerPos, enemies, 3, baseDmg * 1.6);
          instantDamageEvents.push(...zaps);
        } else if (this.ultType === 'arc_convergence') {
          if (enemies.length > 0 && Math.random() < 0.65) {
            const zaps = this._fireChainTesla(playerPos, enemies, 6, baseDmg * 1.9, 0x00f4ff);
            instantDamageEvents.push(...zaps);
          }
          if (Math.random() < 0.38) {
            for (const ox of [-1.14, 1.14]) {
              this._spawnBullet(
                new THREE.Vector3(playerPos.x + ox, 0, playerPos.z - 2.7),
                ox * 4.2,
                -98,
                baseDmg * 2.2,
                0x4df8ff,
                'rail',
                true
              );
            }
          }
        } else if (this.ultType === 'cryo_scissor') {
          if (enemies.length > 0 && Math.random() < 0.45) {
            const zaps = this._fireChainTesla(playerPos, enemies, 4, baseDmg * 1.65, 0x66e8ff);
            instantDamageEvents.push(...zaps);
          }
          if (Math.random() < 0.52) {
            const sweep = Math.sin((this.shipUltVfx?.age || 0) * 4.2);
            for (const side of [-1, 1]) {
              this._spawnBullet(
                new THREE.Vector3(playerPos.x + side * 0.9, 0, playerPos.z - 3.0),
                side * (sweep * 18.0),
                -94,
                baseDmg * 1.95,
                sweep > 0 ? 0x76f4ff : 0xff4c78,
                'rail',
                true
              );
            }
          }
        } else if (this.ultType === 'prism_refraction') {
          if (enemies.length > 0 && Math.random() < 0.42) {
            const zaps = this._fireChainTesla(playerPos, enemies, 3, baseDmg * 1.55, 0x82ebff);
            instantDamageEvents.push(...zaps);
          }
          if (Math.random() < 0.48) {
            const sweep = Math.sin((this.shipUltVfx?.age || 0) * 3.8);
            for (const side of [-1, 1]) {
              this._spawnBullet(
                new THREE.Vector3(playerPos.x + side * 0.85, 0, playerPos.z - 3.1),
                side * (10.0 + sweep * 14.0),
                -96,
                baseDmg * 1.9,
                sweep >= 0 ? 0x78efff : 0xc688ff,
                'rail',
                true
              );
            }
          }
        }

        const beamHalfWidth =
          this.ultType === 'cryo_scissor'
            ? 7.4
            : this.ultType === 'arc_convergence'
              ? 6.8
              : this.ultType === 'ion_tempest'
                ? 8.5
                : this.ultType === 'crimson_storm'
                  ? 6.2
                  : 4.4;
        const isPrism = this.ultType === 'prism_refraction';
        const getUltDamage = (tx, tz, rad) => {
          const dz = playerPos.z - tz;
          if (dz <= 0) return null;
          const dx = Math.abs(tx - playerPos.x);
          if (!isPrism) {
            return dx < beamHalfWidth + rad ? baseDmg * 1.75 : null;
          }
          const fanHalf = dz > 5.5 ? Math.min(18.0, 2.3 + (dz - 5.5) * 0.39) : 2.3;
          if (dx >= fanHalf + rad) return null;
          return dx < 2.4 + rad ? baseDmg * 2.1 : baseDmg * 1.65;
        };

        for (const e of enemies) {
          if (e.dead) continue;
          const hitDmg = getUltDamage(e.mesh.position.x, e.mesh.position.z, e.radius);
          if (hitDmg !== null) {
            instantDamageEvents.push({ enemy: e, damage: hitDmg, kind: 'ult' });
          }
          // Boss wing turrets burn too when they sit inside the beam corridor
          if (!e.turrets?.length) continue;
          for (const t of e.turrets) {
            if (t.dead) continue;
            const tx = t.worldPos ? t.worldPos.x : t.mesh.position.x;
            const tz = t.worldPos ? t.worldPos.z : t.mesh.position.z;
            const turretDmg = getUltDamage(tx, tz, t.radius);
            if (turretDmg !== null) {
              instantDamageEvents.push({ turret: t, damage: turretDmg, kind: 'ult' });
            }
          }
        }
      }

      if (this.ultTimer <= 0) {
        this.ultActive = false;
        this.clearUltBeams();
      }
    }

    // Update all projectiles
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      if (b.life <= 0 || b.mesh.position.z < -68 || b.mesh.position.z > 28 || Math.abs(b.mesh.position.x) > 42) {
        this._disposeProjectileMesh(b.mesh);
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.kind === 'missile' || b.kind === 'reversal') {
        if (!b.target || b.target.dead) {
          let best = null;
          let bestDist = Infinity;
          for (const e of enemies) {
            if (e.dead) continue;
            const d = e.mesh.position.distanceToSquared(b.mesh.position);
            if (d < bestDist) {
              bestDist = d;
              best = e;
            }
          }
          b.target = best;
        }
        if (b.target && !b.target.dead) {
          const dx = b.target.mesh.position.x - b.mesh.position.x;
          const dz = b.target.mesh.position.z - b.mesh.position.z;
          const len = Math.hypot(dx, dz) || 1;
          const desiredVx = (dx / len) * b.speed;
          const desiredVz = (dz / len) * b.speed;
          const steer = Math.min(1, dt * (b.kind === 'reversal' ? 13 : 7.2));
          b.vx += (desiredVx - b.vx) * steer;
          b.vz += (desiredVz - b.vz) * steer;
          b.mesh.rotation.y = Math.atan2(-b.vx, -b.vz);
        }
      } else if (b.kind === 'cluster_bomb') {
        b.mesh.rotation.y += dt * 4.5;
        b.mesh.rotation.x += dt * 3.0;
      } else if (b.kind === 'heavy_rocket') {
        b.vz = Math.max(-48, b.vz - dt * 26);
        b.mesh.rotation.z += dt * 7.5;
        if (b.mesh.userData.plume) {
          const pScale = 0.85 + Math.sin(elapsed * 45) * 0.25;
          b.mesh.userData.plume.scale.set(pScale, pScale, 1 + Math.random() * 0.35);
        }
        b.trailTimer -= dt;
        if (b.trailTimer <= 0) {
          b.trailTimer = 0.032;
          this.vfx.spawnHitSparks(
            new THREE.Vector3(b.mesh.position.x, 0, b.mesh.position.z + 1.3),
            Math.random() < 0.5 ? 0xff7b24 : 0xffd04d
          );
        }
      }

      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
    }

    return instantDamageEvents;
  }

  _disposeProjectileMesh(mesh) {
    this.scene.remove(mesh);
    mesh.traverse((c) => {
      if (c.isMesh && c.material) {
        c.material.dispose();
      }
    });
  }

  removeBulletAt(index) {
    const b = this.bullets[index];
    if (!b) return;
    this._disposeProjectileMesh(b.mesh);
    this.bullets.splice(index, 1);
  }

  clearProjectiles() {
    for (const b of this.bullets) {
      this._disposeProjectileMesh(b.mesh);
    }
    this.bullets = [];
  }

  clearDrones() {
    for (const d of this.drones) {
      this.scene.remove(d);
    }
    this.drones = [];
  }

  clearPhantom() {
    if (!this.phantomOverdrive) return;
    this.phantomOverdrive.stop();
    this.phantomOverdrive = null;
    this.ultTimer = 0;
    this.ultActive = false;
  }

  releasePhantom() {
    this.clearPhantom();
    this.phantomEffect?.dispose();
    this.phantomEffect = null;
  }

  clearVectorReversal() {
    if (!this.vectorReversal) return;
    this.vectorReversal.dispose();
    this.vectorReversal = null;
    this.ultTimer = 0;
    this.ultActive = false;
  }

  clearUltBeams() {
    this.clearPhantom();
    this.clearVectorReversal();
    this.shipUltVfx?.dispose();
    this.shipUltVfx = null;
    for (const b of this.ultBeams) {
      this.scene.remove(b);
    }
    this.ultBeams = [];
  }
}

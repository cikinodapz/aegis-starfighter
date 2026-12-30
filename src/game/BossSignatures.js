import * as THREE from 'three';

/**
 * One signature move per boss archetype, written as a script: `yield seconds` waits, `yield 0` resumes next frame.
 * Every move is telegraphed the same way each time, and leaves the boss exposed once it is over.
 *
 * ctx: { m: EnemyManager, boss, player: Vector3 (live), speed, damage, difficulty, dt (this frame) }
 */
export const EXPOSED_SECONDS = 2.4;
export const EXPOSED_DAMAGE = 1.5;
// Braced while performing, so a strong build cannot skip the move it is supposed to answer.
export const BRACED_DAMAGE = 0.5;

const { clamp, lerp } = THREE.MathUtils;
const noseOf = (boss, offsetX = 0) => new THREE.Vector3(boss.mesh.position.x + offsetX, 0, boss.mesh.position.z + 2.8);

/** Fires at `angle`, where 0 is straight down the screen toward the player's side. */
function shoot({ m, boss, speed, damage }, from, angle, { scale = 1, lance = false, ...extra } = {}) {
  m._spawnEnemyBullet(from, Math.sin(angle) * speed * scale, Math.cos(angle) * speed * scale, boss.color, damage, lance);
  return Object.assign(m.enemyBullets[m.enemyBullets.length - 1], extra);
}

const angleTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

function* glide(ctx, target, seconds) {
  const { position } = ctx.boss.mesh;
  const { x, z } = position;
  for (let t = 0; t < seconds; ) {
    yield 0;
    t += ctx.dt;
    const k = Math.min(1, t / seconds);
    const eased = k * k * (3 - 2 * k);
    position.x = lerp(x, target.x ?? x, eased);
    position.z = lerp(z, target.z ?? z, eased);
  }
}

/** Sentinel: locks on, one line at a time. Keep moving and each line lands where you were. */
function* targetLock(ctx) {
  const { m, boss, player } = ctx;
  for (let i = 0; i < 3 + boss.phase; i++) {
    const locked = player.clone();
    m._spawnTelegraph({
      originFn: () => noseOf(boss), targetPos: locked, straightZ: false, duration: 0.55, width: 0.5, cancelIf: () => boss.dead,
      onFire: () => {
        const from = noseOf(boss);
        for (let k = 0; k < 4; k++) shoot(ctx, from, angleTo(from, locked), { scale: 1.5 + k * 0.08, lance: true });
        m.sound.playLaser(true, -0.3);
      }
    });
    yield 0.48;
  }
  yield 0.4;
}

/** Crusher: lines up with you, then rams the whole lane. Leave the lane. */
function* jawSlam(ctx) {
  const { m, boss, player } = ctx;
  boss.anchored = true;
  yield* glide(ctx, { x: clamp(player.x, -14, 14) }, 0.6);
  m._spawnTelegraph({ originFn: () => noseOf(boss), duration: 0.9, width: 12, cancelIf: () => boss.dead, onFire() {} });
  yield 0.93;
  yield* glide(ctx, { z: 7 }, 0.3);
  m.vfx.addShake(1.1);
  m.vfx.spawnShockwave(boss.mesh.position, boss.color, 12);
  m.sound.playExplosion(true);
  const { x, z } = boss.mesh.position;
  for (let i = 0; i < 10; i++) shoot(ctx, new THREE.Vector3(x, 0, z), (i / 10) * Math.PI * 2 + 0.3, { scale: 0.6 });
  yield 0.3;
  yield* glide(ctx, { z: boss.targetZ }, 0.9);
}

/** Wraith: blinks between three spots and rings each one. Untouchable while it is gone. */
function* phaseBlink(ctx) {
  const { m, boss } = ctx;
  boss.anchored = true;
  let spot = Math.floor(Math.random() * 3);
  for (let i = 0; i < 3; i++) {
    m.vfx.spawnFlash(boss.mesh.position, boss.color, 12, 0.25);
    boss.mesh.visible = false;
    boss.immuneTimer = 0.45;
    spot = (spot + 1 + Math.floor(Math.random() * 2)) % 3;
    boss.mesh.position.x = [-10, 0, 10][spot];
    m.vfx.queue(0.1, () => m.vfx.spawnShockwave(boss.mesh.position, boss.color, 7));
    yield 0.45;
    boss.mesh.visible = true;
    m.vfx.spawnFlash(boss.mesh.position, boss.color, 12, 0.25);
    const count = 14 + boss.phase * 2;
    const from = noseOf(boss);
    for (let k = 0; k < count; k++) shoot(ctx, from, (k / count) * Math.PI * 2 + i * 0.22, { scale: 0.85 });
    m.sound.playLaser(true, -0.2);
    yield 0.5;
  }
}

/** Helios: a sweeping fan. Read the first line, then cross it early or outrun it. */
function* solarSweep(ctx) {
  const { m, boss, player } = ctx;
  boss.anchored = true;
  const side = player.x >= boss.mesh.position.x ? 1 : -1;
  for (let pass = 0; pass < (boss.phase > 0 ? 2 : 1); pass++) {
    const dir = pass === 0 ? side : -side;
    const start = noseOf(boss);
    m._spawnTelegraph({
      originFn: () => noseOf(boss), targetPos: new THREE.Vector3(start.x + dir * 24, 0, start.z + 20), straightZ: false,
      duration: 0.7, width: 0.8, cancelIf: () => boss.dead, onFire() {}
    });
    yield 0.7;
    const shots = 30;
    for (let i = 0; i <= shots; i++) {
      shoot(ctx, noseOf(boss), dir * lerp(0.9, -0.9, i / shots), { scale: 1.05 });
      if (i % 4 === 0) m.sound.playLaser(true, -0.25);
      yield 0.05;
    }
    yield 0.3;
  }
}

/** Carrier: empties its hangars, kamikazes from alternating wings. Shoot them before they arrive. */
function* scramble(ctx) {
  const { m, boss, difficulty } = ctx;
  for (let i = 0; i < 5 + boss.phase; i++) {
    if (m.enemies.length < 14) {
      const side = i % 2 === 0 ? -1 : 1;
      m._createEnemy('kamikaze', boss.mesh.position.x + side * 7, boss.mesh.position.z + 1, 1 + difficulty * 0.08, difficulty, i);
      m.vfx.spawnFlash({ x: boss.mesh.position.x + side * 7, y: 0, z: boss.mesh.position.z + 1 }, boss.color, 4, 0.15);
    }
    yield 0.24;
  }
  yield 0.9;
}

/** Behemoth: walls with one gap that shifts every time. Find the gap. */
function* fortressWall(ctx) {
  const { m, boss, player } = ctx;
  let gap = clamp(player.x + (Math.random() < 0.5 ? -6 : 6), -14, 14);
  for (let wall = 0; wall < 3 + (boss.phase > 1 ? 1 : 0); wall++) {
    const z = boss.mesh.position.z + 3.5;
    for (let x = -20.8; x <= 20.8; x += 2.6) {
      if (Math.abs(x - gap) > 3.6) shoot(ctx, new THREE.Vector3(x, 0, z), 0, { scale: 0.68 });
    }
    m.sound.playPlasmaBomb();
    gap = clamp(gap + (gap > 6 ? -1 : gap < -6 ? 1 : Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 3), -15, 15);
    yield 1.1;
  }
}

/** Archon: every other lane is struck, then the rest. Stand in a cold lane, then swap. */
function* stormGrid(ctx) {
  const { m, boss } = ctx;
  for (let round = 0; round < 2 + (boss.phase > 1 ? 1 : 0); round++) {
    for (let lane = round % 2; lane < 9; lane += 2) {
      const x = -18 + lane * 4.5;
      m._spawnTelegraph({
        originFn: () => new THREE.Vector3(x, 0, -26), duration: 0.85, width: 2.6, cancelIf: () => boss.dead,
        onFire: () => {
          for (let k = 0; k < 4; k++) shoot(ctx, new THREE.Vector3(x, 0, -26 + k * 1.6), 0, { scale: 2, lance: true });
        }
      });
    }
    yield 0.88;
    m.sound.playTesla();
    yield 0.45;
  }
}

/** Reaper: two arcs that start wide and curl back in. The safe spot is close to the boss's own line. */
function* crossScythe(ctx) {
  const { m, boss } = ctx;
  for (let cut = 0; cut < 2 + (boss.phase > 1 ? 1 : 0); cut++) {
    for (let i = 0; i < 9; i++) {
      for (const side of [-1, 1]) {
        shoot(ctx, noseOf(boss, side * 4), side * (1.25 - i * 0.05), { scale: 1.05, turn: -side * 0.85 });
      }
      yield 0.055;
    }
    m.sound.playLaser(true, -0.4);
    yield 0.75;
  }
}

/** Hydra: three heads take turns aiming. Watch which head is up next, always left to right. */
function* hydraChorus(ctx) {
  const { m, boss, player } = ctx;
  for (let verse = 0; verse < 2 + (boss.phase > 1 ? 1 : 0); verse++) {
    for (const offset of [-6, 0, 6]) {
      m.vfx.spawnFlash(noseOf(boss, offset), boss.color, 6, 0.3);
      yield 0.26;
      const from = noseOf(boss, offset);
      const aim = angleTo(from, player);
      for (const spread of [-0.24, 0, 0.24]) shoot(ctx, from, aim + spread, { scale: 1.1 });
      m.sound.playLaser(true, -0.2);
    }
    yield 0.35;
  }
}

/** Leviathan: a cage closes around you with one door. Take the door. */
function* omegaCollapse(ctx) {
  const { m, boss, player } = ctx;
  for (let cage = 0; cage < 2 + (boss.phase > 1 ? 1 : 0); cage++) {
    const centre = player.clone();
    const door = Math.random() * Math.PI * 2;
    const count = 22;
    for (let i = 0; i < count; i++) {
      const angle = door + (i / count) * Math.PI * 2;
      if (i < 4 || i > count - 4) continue;
      const from = new THREE.Vector3(centre.x + Math.sin(angle) * 12.5, 0, centre.z + Math.cos(angle) * 12.5);
      shoot(ctx, from, angle + Math.PI, { scale: 0.5, hold: 0.8 });
    }
    m.vfx.spawnShockwave(centre, boss.color, 12.5);
    m.sound.playBossWarning();
    yield 1.75;
  }
}

export const SIGNATURES = {
  sentinel: { name: 'TARGET LOCK', script: targetLock },
  crusher: { name: 'JAW SLAM', script: jawSlam },
  wraith: { name: 'PHASE BLINK', script: phaseBlink },
  helios: { name: 'SOLAR SWEEP', script: solarSweep },
  carrier: { name: 'SCRAMBLE', script: scramble },
  behemoth: { name: 'FORTRESS WALL', script: fortressWall },
  archon: { name: 'STORM GRID', script: stormGrid },
  reaper: { name: 'CROSS SCYTHE', script: crossScythe },
  hydra: { name: 'HYDRA CHORUS', script: hydraChorus },
  leviathan: { name: 'OMEGA COLLAPSE', script: omegaCollapse }
};

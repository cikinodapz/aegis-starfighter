import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { getShipById } from '../src/data/ships.js';
import { CinematicCamera } from '../src/game/CinematicCamera.js';
import { EnemyManager } from '../src/game/EnemyManager.js';
import { buildLuminaMesh } from '../src/game/LuminaMesh.js';
import { PHANTOM_COOLDOWN, PHANTOM_DURATION, PHANTOM_RADIUS, PhantomOverdrive } from '../src/game/PhantomOverdrive.js';
import { PhantomVFX } from '../src/game/PhantomVFX.js';
import { WeaponSystem } from '../src/game/WeaponSystem.js';

const noop = () => {};

function enemy(x, z, extra = {}) {
  const mesh = new Group();
  mesh.position.set(x, 0, z);
  return { mesh, homeX: x, radius: 1, type: 'weaver', speed: 5, age: 0, fireTimer: 100, ...extra };
}

test('all six phases run in order and the cast returns to a stopped state', () => {
  const cues = [], samples = [], center = new Vector3();
  let stopped = false;
  const effect = { start: noop, stop: () => { stopped = true; }, update: age => samples.push(age) };
  const cast = new PhantomOverdrive(effect, new Scene(), { playPhantomCue: s => cues.push(s) }, { addShake: noop }, center);
  for (const dt of [1, 1.5, 1, 1, 1, 2.5]) cast.update(dt, center, [], 1, []);
  cast.stop();
  assert.deepEqual(cues, ['activation', 'charging', 'clones', 'singularity', 'detonation', 'afterglow']);
  assert.deepEqual(samples, [0, 1, 2.5, 3.5, 4.5, 5.5, PHANTOM_DURATION]);
  assert.equal(cast.power, 0);
  assert(stopped);
});

test('the singularity locks in place, pulls ordinary targets, and a skipped frame detonates only once', () => {
  let shakes = 0;
  const turret = { worldPos: new Vector3(8, 0, 5) };
  const boss = enemy(-PHANTOM_RADIUS, 0, { isBoss: true, turrets: [turret] });
  const drone = enemy(0, -15);
  const outside = enemy(0, PHANTOM_RADIUS + 0.1);
  const dead = enemy(3, 0, { dead: true });
  const player = new Vector3();
  const targets = [boss, drone, outside, dead, drone, boss];
  const cast = new PhantomOverdrive({ start: noop, stop: noop, update: noop }, new Scene(), {},
    { addShake: () => { shakes++; } }, player);
  const hits = [];
  cast.update(3.5, player, targets, 20, hits);
  cast.update(0.5, player.set(5, 0, 7), [boss, drone, outside, dead], 20, hits);
  assert.equal(cast.center.length(), 0);
  assert(drone.mesh.position.z > -15);
  assert.deepEqual(boss.mesh.position.toArray(), [-PHANTOM_RADIUS, 0, 0]);
  assert.equal(hits.length, 0);
  cast.update(1.9, player, targets, 20, hits);
  cast.update(2.1, player, [...targets, enemy(0, 0)], 20, hits);
  assert.deepEqual(hits, [
    { turret, damage: 90, kind: 'ult' },
    { enemy: drone, damage: 90, kind: 'ult' },
    { enemy: boss, damage: 90, kind: 'ult' }
  ]);
  assert.equal(shakes, 1);
  assert.equal(boss.phantomSlow, 2);
  assert.equal(drone.phantomSlow, 2);
  assert.equal(outside.phantomSlow, undefined);
  assert.equal(dead.phantomSlow, undefined);
});

test('the two-second slow scales movement without slowing ordinary enemy firing', () => {
  const enemies = new EnemyManager(new Scene(), {}, {});
  const slowed = enemy(0, -15, { phantomSlow: 2 });
  const normal = enemy(0, -15);
  const boss = enemy(3, -39, { isBoss: true, arriving: true, phantomSlow: 2, hp: 100, maxHp: 100, targetZ: 20 });
  enemies.enemies.push(slowed, normal, boss);
  const player = new Vector3(0, 0, 25);
  enemies.update(1, player, 1);
  assert.equal(slowed.phantomSlow, 1);
  assert.equal(slowed.mesh.position.z, -12.25);
  assert.equal(normal.mesh.position.z, -10);
  assert.equal(slowed.fireTimer, normal.fireTimer);
  assert.equal(boss.mesh.position.x, 3);
  assert.equal(boss.mesh.position.z, -32.4);
  enemies.update(1, player, 1);
  assert.equal(slowed.phantomSlow, 0);
  const start = slowed.mesh.position.z;
  enemies.update(0.5, player, 1);
  assert.equal(slowed.mesh.position.z - start, 2.5);
});

test('the cinematic returns to the current gameplay pose and FOV without changing the combat rig', () => {
  const cinematic = new CinematicCamera();
  const combat = new PerspectiveCamera(52, 16 / 9, 0.1, 300);
  combat.position.set(1, 15, 28);
  combat.lookAt(0, 0, 0);
  const camera = combat.clone(), player = new Vector3();
  const cast = { age: 0.9, center: player, effect: {} };
  cinematic.apply(camera, combat, cast, player, false, false);
  assert(camera.position.distanceTo(combat.position) > 15);
  assert(camera.position.z < 0, 'cockpit shot must face the forward visor');
  assert(camera.fov < combat.fov);
  assert.equal(cinematic.weight(cast.age), 1);
  assert(cinematic.skip(cast.age));
  assert(!cinematic.skip(cast.age));
  combat.position.x = 3;
  cast.age = 1.2;
  cinematic.apply(camera, combat, cast, player, false, false);
  assert(camera.position.equals(combat.position));
  assert(camera.quaternion.equals(combat.quaternion));
  assert.equal(camera.fov, 52);
  cinematic.reset();
  assert(cinematic.weight(7) > 0 && cinematic.weight(7) < 1);
  assert.equal(cinematic.weight(PHANTOM_DURATION), 0);
  cast.age = 4.8;
  cinematic.apply(camera, combat, cast, player, false, true);
  assert(camera.position.equals(combat.position));
  cinematic.apply(camera, combat, cast, player, false, false);
  assert(camera.position.y > 23);
  cinematic.apply(camera, combat, null, player, false, false);
  assert(camera.position.equals(combat.position));
  assert.equal(camera.fov, 52);
});

test('effects pool by preset, release borrowed hull safely, and Phantom does not force autofire', () => {
  const scene = new Scene(), ship = buildLuminaMesh();
  const weapons = new WeaponSystem(scene, {}, { addShake: noop });
  const lumina = getShipById('lumina');
  // No ship flies with Phantom Overdrive any more, so the test equips it explicitly.
  const def = {
    ...lumina,
    ultimate: { ...lumina.ultimate, type: 'phantom_overdrive', duration: PHANTOM_DURATION, cooldown: PHANTOM_COOLDOWN }
  };
  weapons.reset(def);
  const origin = new Vector3();
  weapons.activateUltimate(origin, [], ship, 'high');
  const pool = weapons.phantomEffect;
  const clones = pool.root.getObjectByName('PhantomClones');
  assert.equal(clones.children.length, 7); // Six clones and a shared trail.
  const mobile = new PhantomVFX(ship, 'low', true);
  assert.equal(mobile.root.getObjectByName('PhantomClones').children.length, 5);
  let hullDisposals = 0;
  ship.userData.phantomHull.addEventListener('dispose', () => { hullDisposals++; });
  mobile.dispose();
  weapons.update(PHANTOM_DURATION, PHANTOM_DURATION, origin, false, []);
  assert.equal(weapons.bullets.length, 0);
  assert.equal(weapons.phantomOverdrive, null);
  assert.equal(pool.root.parent, null);
  weapons.activateUltimate(origin, [], ship, 'high');
  assert.equal(weapons.phantomEffect, pool);
  weapons.releasePhantom();
  assert.equal(hullDisposals, 0);
  assert(pool.disposed);
  assert.equal(weapons.phantomEffect, null);
});

test('existing Ultimates still activate through their original beam paths', () => {
  const scene = new Scene();
  let cues = 0;
  const weapons = new WeaponSystem(scene, { playUltimate: () => { cues++; } }, { addShake: noop, spawnShockwave: noop });
  for (const id of ['valkyrie', 'viper', 'sovereign']) {
    const def = getShipById(id);
    weapons.reset(def);
    weapons.activateUltimate(new Vector3(), []);
    assert(weapons.ultActive);
    assert.equal(weapons.ultTimer, def.ultimate.duration);
    assert(weapons.beamUltimateActive);
    assert(weapons.shipUltVfx.root.children.length > 0);
    assert.equal(weapons.phantomOverdrive, null);
  }
  assert.equal(cues, 3);
});

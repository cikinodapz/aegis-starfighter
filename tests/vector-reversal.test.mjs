import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { getShipById } from '../src/data/ships.js';
import { EnemyManager } from '../src/game/EnemyManager.js';
import { VECTOR_REVERSAL, vectorInterceptTime } from '../src/game/VectorReversal.js';
import { WeaponSystem } from '../src/game/WeaponSystem.js';

function shot(x, z, vx = 0, vz = 0) {
  return { mesh: { position: new Vector3(x, 0, z) }, vx, vz };
}

test('the frontal gate clips swept projectiles to its half ellipse', () => {
  const player = new Vector3(3, 0, 8);
  assert.equal(vectorInterceptTime(shot(3, 6), player, 0), 0);
  assert.equal(vectorInterceptTime(shot(3, 10), player, 0), null);
  assert.equal(vectorInterceptTime(shot(11, 6), player, 0), null);
  assert.equal(vectorInterceptTime(shot(8, 2), player, 0), null);

  // Both sample positions miss, but the bolt travels through the field.
  const crossing = vectorInterceptTime(shot(19, 7, 32, 0), player, 1);
  assert(crossing > 0 && crossing < .5);
  // A hit exactly on the rear plane also works with a stationary or grazing shot.
  assert.equal(vectorInterceptTime(shot(3, player.z + VECTOR_REVERSAL.rear), player, 0), 0);
});

test('counterfire converts each catch once and caps shield gain without forcing primary fire', () => {
  const scene = new Scene();
  const sound = {};
  const vfx = { addShake() {} };
  const weapons = new WeaponSystem(scene, sound, vfx);
  const enemies = new EnemyManager(scene, sound, vfx);
  const player = new Vector3(0, 0, 8);
  const noctisReversal = {
    ...getShipById('noctis'),
    ultimate: { ...getShipById('noctis').ultimate, duration: VECTOR_REVERSAL.duration, type: VECTOR_REVERSAL.type }
  };
  weapons.reset(noctisReversal);
  weapons.activateUltimate(player, [], null, 'low', true);

  weapons.update(.1, .1, player, false, []);
  assert.equal(weapons.beamUltimateActive, false);
  assert.equal(weapons.bullets.length, 0);
  for (let i = 0; i < 20; i++) enemies._spawnEnemyBullet(new Vector3(0, 0, 4), 0, 20);
  enemies._spawnEnemyBullet(new Vector3(0, 0, 10), 0, -20);

  assert.equal(weapons.reflectEnemyFire(.05, player, enemies, 1, true), VECTOR_REVERSAL.shieldBudget);
  assert.equal(enemies.enemyBullets.length, 1);
  assert.equal(weapons.bullets.length, 20);
  for (const bolt of weapons.bullets) {
    assert.equal(bolt.kind, 'reversal');
    assert.equal(bolt.vz, -56);
    assert.equal(bolt.damage, 14 * 4.4);
  }
  assert.equal(weapons.reflectEnemyFire(.05, player, enemies, 1, true), 0);
  assert.equal(weapons.bullets.length, 20);

  const field = weapons.vectorReversal;
  weapons.reflectEnemyFire(VECTOR_REVERSAL.duration, player, enemies, 1, true);
  assert.equal(weapons.ultActive, false);
  assert.equal(field.root.parent, null);

  weapons.activateUltimate(player, [], null, 'low', true);
  const secondField = weapons.vectorReversal;
  weapons.reset(getShipById('valkyrie'));
  assert.equal(secondField.root.parent, null);
  assert.equal(weapons.bullets.length, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { getShipById } from '../src/data/ships.js';
import { WeaponSystem } from '../src/game/WeaponSystem.js';

test('noctis uses the cryo_scissor quad-beam ultimate with counter-sweeping scissor motion', () => {
  const ship = getShipById('noctis');
  assert.equal(ship.ultimate.type, 'cryo_scissor');

  const scene = new Scene();
  const sound = { playCryoScissor() {}, playLaser() {}, playMissile() {}, playRailgun() {} };
  const vfx = { addShake() {}, spawnShockwave() {}, spawnHitSparks() {}, spawnFlash() {}, spawnLightningArc() {} };
  const weapons = new WeaponSystem(scene, sound, vfx);
  const player = new Vector3(0, 0, 8);

  weapons.reset(ship);
  weapons.activateUltimate(player, [], null, 'high', false);

  assert.equal(weapons.ultActive, true);
  assert.equal(weapons.beamUltimateActive, true);
  assert.ok(weapons.shipUltVfx, 'ShipUltVFX should be created for cryo_scissor');
  assert.equal(weapons.shipUltVfx.beams.length, 4);
  assert.equal(weapons.shipUltVfx.travelRings.length, 4);
  assert.equal(weapons.bullets.length, 6, 'Activation launches 6 homing cryo warheads');

  weapons.update(0.35, 0.35, player, false, []);
  const innerLeft = weapons.shipUltVfx.beams[0].mesh.rotation.y;
  const innerRight = weapons.shipUltVfx.beams[1].mesh.rotation.y;
  const outerLeft = weapons.shipUltVfx.beams[2].mesh.rotation.y;
  assert.notEqual(innerLeft, 0);
  assert.ok(Math.sign(innerLeft) !== Math.sign(innerRight), 'Inner scissor beams sweep symmetrically opposite');
  assert.ok(Math.sign(outerLeft) !== Math.sign(innerLeft), 'Outer pincer beams counter-sweep opposite to inner beams');

  weapons.clearUltBeams();
  assert.equal(weapons.shipUltVfx, null);
});

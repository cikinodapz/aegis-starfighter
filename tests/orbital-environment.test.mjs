import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Mesh, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { getSectorById } from '../src/data/levels.js';
import { orbitalPhase, orbitalProfile } from '../src/game/environment/EnvironmentConfig.js';
import { seededRandom, wrap } from '../src/game/environment/EnvironmentMotion.js';
import { SectorEnvironmentManager } from '../src/game/environment/SectorEnvironmentManager.js';
import { VFXManager } from '../src/game/VFXManager.js';

test('the visual stages spread over every wave of the sector and switch on boss warning', () => {
  const { length } = getSectorById(1).waves;
  const stages = Array.from({ length: length + 1 }, (_, wave) => orbitalPhase(wave * 5 / length, false));
  assert.deepEqual([...new Set(stages)], [0, 1, 2]);
  assert.deepEqual(stages, stages.toSorted());
  assert.equal(stages[length - 1], 2);
  assert.equal(orbitalPhase(5, true), 3);
});

test('ambient simulation is deterministic and recycles the same meshes through all phases', () => {
  assert.equal(wrap(69.1, -142, 69).toFixed(1), '-141.9');
  assert.equal(wrap(-142.1, -142, 69).toFixed(1), '68.9');
  assert.equal(seededRandom(20)(), seededRandom(20)());

  const fine = new SectorEnvironmentManager(new Scene());
  const coarse = new SectorEnvironmentManager(new Scene());
  for (const manager of [fine, coarse]) manager.load(1, true, 'high', false);
  const { active } = fine;
  fine.update(0, 0, false, false, false);
  const startStation = active.station.root.position.clone();
  const startPlanet = active.planet.position.clone();
  const originalNodes = [];
  active.root.traverse(object => originalNodes.push(object));

  for (let phase = 0; phase < 4; phase++) {
    const wave = Math.min(phase * 2, 5), boss = phase === 3;
    for (let i = 0; i < 240; i++) fine.update(1 / 60, wave, boss, false, false);
    for (let i = 0; i < 80; i++) coarse.update(1 / 20, wave, boss, false, false);
    assert.equal(active.phase, phase);
    assert(Math.abs(active.phaseBlend - coarse.active.phaseBlend) < 1e-10);
    assert(active.station.root.position.distanceTo(coarse.active.station.root.position) < 1e-10);
    const instances = active.accents.fragments.instanceMatrix.array;
    assert(instances.every(Number.isFinite));
  }
  assert(active.activity < 0.15);
  assert(active.station.root.position.z - startStation.z > 12);
  assert(active.planet.position.z - startPlanet.z > 1);
  const finalNodes = [];
  active.root.traverse(object => finalNodes.push(object));
  assert.equal(finalNodes.length, originalNodes.length);
  assert(finalNodes.every((object, i) => object === originalNodes[i]));
  fine.dispose();
  coarse.dispose();
});

test('only opted-in Sector 01 owns an environment; resize and restart do not leak it', () => {
  const scene = new Scene();
  const ordinaryMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  let ordinaryDisposals = 0;
  ordinaryMesh.geometry.addEventListener('dispose', () => { ordinaryDisposals++; });
  scene.add(ordinaryMesh);
  const manager = new SectorEnvironmentManager(scene);
  assert.equal(manager.load(1, false, 'high', false), false);
  assert.equal(manager.load(2, true, 'high', false), false);
  assert.equal(manager.load(0, true, 'high', false), false);
  assert.equal(manager.load(1, true, 'high', false), true);
  manager.update(2.5, 4, false, false, false);
  const initial = manager.active;
  const geometryDisposals = new Map();
  initial.root.traverse(object => {
    if (!object.geometry || geometryDisposals.has(object.geometry)) return;
    const geometry = object.geometry;
    geometryDisposals.set(geometry, 0);
    geometry.addEventListener('dispose', () => geometryDisposals.set(geometry, geometryDisposals.get(geometry) + 1));
  });
  manager.setQuality('high', true);
  assert.equal(manager.active.profile, orbitalProfile('high', true));
  assert.equal(manager.active.age, initial.age);
  assert.equal(manager.active.phaseBlend, initial.phaseBlend);
  assert.equal(initial.root.parent, null);
  assert([...geometryDisposals.values()].every(count => count === 1));
  assert.equal(scene.children.length, 2);
  manager.load(1, true, 'low', true);
  assert.equal(manager.active.age, 0);
  assert.equal(manager.active.phase, 0);
  assert.equal(manager.active.accents.streaks, undefined);
  manager.dispose();
  manager.dispose();
  assert.deepEqual(scene.children, [ordinaryMesh]);
  assert.equal(ordinaryDisposals, 0);
  ordinaryMesh.geometry.dispose();
  ordinaryMesh.material.dispose();
});

test('classic ambient warp is unchanged; cinematic gives stars and asteroids different rates', () => {
  const vfx = new VFXManager(new Scene());
  const stars = vfx.starPoints.geometry.attributes.position;
  const asteroid = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  asteroid.position.set(28, -19, -33);
  vfx.asteroids.push({ mesh: asteroid, speed: 13, rotX: 0.3, rotY: 0.4 });
  stars.setZ(0, -35);
  vfx.update(0.25, 1.85);
  assert(Math.abs(stars.getZ(0) - (-35 + 34 * 1.85 * 0.25)) < 1e-6);
  assert(Math.abs(asteroid.position.z - (-33 + 13 * 1.85 * 0.25)) < 1e-10);
  vfx.setCinematicAmbient(true);
  const start = new Vector3(stars.getZ(0), 0, asteroid.position.z);
  vfx.update(0.25, 1.85);
  const starSpeed = (stars.getZ(0) - start.x) * 4;
  assert(starSpeed > 0 && starSpeed < 6);
  assert.equal((asteroid.position.z - start.z) * 4, 13);
  asteroid.position.z = 68.8;
  vfx.update(0.10, 1);
  assert(asteroid.position.z < -142);
  assert(asteroid.scale.x < 0.1);
  vfx.setCinematicAmbient(false);
  assert.equal(asteroid.scale.x, 1);
  assert.equal(vfx.starPoints.material.opacity, 0.9);
  for (const item of [vfx.starPoints, asteroid]) {
    item.geometry.dispose();
    item.material.dispose();
  }
  vfx.sharedSparkGeo.dispose();
  vfx.sharedRingGeo.dispose();
});

test('the Vanguard backlight is cosmetic, transient, and respects reduced motion', () => {
  const manager = new SectorEnvironmentManager(new Scene());
  manager.load(1, true, 'medium', false);
  const { active } = manager;
  const boss = new Vector3(1, 0, -51);
  manager.update(2.4, 5, true, false, false);
  assert.equal(active.accents.bossRim.visible, false);
  manager.update(0.54, 5, true, false, false, boss);
  assert.equal(active.accents.bossRim.visible, true);
  assert.equal(active.accents.bossRim.position.x, boss.x);
  assert.deepEqual(boss.toArray(), [1, 0, -51]);
  manager.update(0, 5, true, false, true, boss);
  assert.equal(active.accents.bossRim.visible, false);
  manager.update(2.3, 5, true, false, false, boss);
  assert.equal(active.accents.bossRim.visible, false);
  manager.dispose();
});

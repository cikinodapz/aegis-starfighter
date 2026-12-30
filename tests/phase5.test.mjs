import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { ALL_CONTRACTS_BONUS, advanceContracts, contractsFor, dailyRun, dailyState, randomFrom, standingText } from '../src/data/daily.js';
import { SECTORS, generateEndlessWave } from '../src/data/levels.js';
import { MAX_THREAT, THREAT_NAMES, THREAT_RULES, nextFlight, threatStats, unlockedThreat } from '../src/data/threat.js';
import { AsteroidField } from '../src/game/AsteroidField.js';
import { SIGNATURES } from '../src/game/BossSignatures.js';
import { EnemyManager } from '../src/game/EnemyManager.js';
import { VFXManager } from '../src/game/VFXManager.js';

const silent = new Proxy({}, { get: () => () => {} });
// Boss hulls paint their armor on canvases; the drawing itself does not matter here.
const paint = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => paint }) };
const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));

test('threat levels open one at a time, only after a clear, and stay neutral at zero', () => {
  const save = { completedSectors: [], sectorThreat: {} };
  assert.equal(unlockedThreat(save, 3), 0);
  save.completedSectors.push(3);
  assert.equal(unlockedThreat(save, 3), 1);
  save.sectorThreat[3] = MAX_THREAT;
  assert.equal(unlockedThreat(save, 3), MAX_THREAT);
  assert.equal(THREAT_NAMES.length, MAX_THREAT + 1);
  assert.equal(THREAT_RULES.length, MAX_THREAT + 1);
  const { level, extraShips, partingShot, ...factors } = threatStats(0);
  assert.deepEqual([level, extraShips, partingShot], [0, 0, false]);
  assert(Object.values(factors).every((value) => value === 1));
  for (let n = 1; n <= MAX_THREAT; n++) assert(threatStats(n).damage > threatStats(n - 1).damage && threatStats(n).bounty > threatStats(n - 1).bounty);
});

test('the main button after a clear moves on, or climbs for pilots already on threat levels', () => {
  assert.deepEqual(nextFlight({ sectorId: 4, threat: 0 }, 10), { sectorId: 5, threat: 0 });
  assert.deepEqual(nextFlight({ sectorId: 4, threat: 2 }, 10), { sectorId: 4, threat: 3 });
  assert.deepEqual(nextFlight({ sectorId: 10, threat: 0 }, 10), { sectorId: 10, threat: 1 });
  assert.deepEqual(nextFlight({ sectorId: 4, threat: MAX_THREAT }, 10), { sectorId: 5, threat: 0 });
  assert.equal(nextFlight({ sectorId: 10, threat: MAX_THREAT }, 10), null);
});

test('a day always deals the same run, and different days vary', () => {
  assert.deepEqual(dailyRun(days[0]), dailyRun(days[0]));
  assert(new Set(days.map((day) => dailyRun(day).shipId)).size === 6);
  assert(days.every((day) => new Set(dailyRun(day).modules).size === 2));
  assert.deepEqual(generateEndlessWave(7, randomFrom('x')), generateEndlessWave(7, randomFrom('x')));
});

test('every contract can be finished, pays once, and the last one pays the bonus', () => {
  for (const day of days) {
    const contracts = contractsFor(day);
    const state = dailyState({}, day);
    const run = {
      won: true, rank: 'S', isEndless: true, waveReached: 99, maxCombo: 999, kills: 999,
      tally: { grazes: 99, flows: 99, drafts: 99, asteroids: 99, turrets: 99, bosses: 99, signatures: 99 }
    };
    let paid = 0;
    // Two rounds, because "clear 2 sectors" needs two runs; one flight per ship covers the ship contract.
    for (let round = 0; round < 2; round++) {
      for (const shipId of ['valkyrie', 'viper', 'sovereign', 'lumina', 'aether', 'noctis']) paid += advanceContracts(state, { ...run, shipId }).credits;
    }
    assert.equal(paid, contracts.reduce((sum, { reward }) => sum + reward, ALL_CONTRACTS_BONUS), day);
    assert.equal(advanceContracts(state, { ...run, shipId: 'viper' }).moved.length, 0);
  }
});

test('a run parked by an older version, without a tally, still settles', () => {
  for (const day of days) assert.doesNotThrow(() => advanceContracts(dailyState({}, day), { shipId: 'viper', kills: 3, maxCombo: 2 }));
});

test('yesterday\'s contracts expire and today\'s survive a reload', () => {
  const save = { daily: null };
  dailyState(save, days[0]).progress[0] = 5;
  assert.equal(dailyState(save, days[0]).progress[0], 5);
  assert.deepEqual(dailyState(save, days[1]).progress, [0, 0, 0]);
});

test('standings never claim a percentage from a handful of pilots', () => {
  assert.equal(standingText({ pilots: 1, beaten: 0 }), 'FIRST PILOT ON THE BOARD TODAY');
  assert.equal(standingText({ pilots: 4, beaten: 2 }), 'AHEAD OF 2 OF 3 OTHER PILOTS TODAY');
  assert.equal(standingText({ pilots: 101, beaten: 82 }), 'BETTER THAN 82% OF PILOTS TODAY');
});

function bossFight(boss) {
  const manager = new EnemyManager(new Scene(), silent, new VFXManager(new Scene()));
  const enemy = manager.spawnBoss(boss, 5, 100);
  const player = new Vector3(3, 0, 10);
  const stages = [];
  manager.onSignature = (stage) => stages.push(stage);
  return { manager, enemy, player, stages };
}

for (const { boss } of SECTORS) {
  test(`${boss.name}: ${SIGNATURES[boss.archetype]?.name} runs, exposes the boss and hands the hull back smoothly`, () => {
    assert(SIGNATURES[boss.archetype], `${boss.archetype} has a signature move`);
    const { manager, enemy, player, stages } = bossFight(boss);
    const last = enemy.mesh.position.clone();
    let fired = false;
    let jump = 0;
    for (let i = 0; i < 60 * 40 && stages.length < 4; i++) {
      manager.update(1 / 60, player, 5);
      if (enemy.signature && (manager.enemyBullets.length > 0 || manager.enemies.length > 1)) fired = true;
      if (enemy.bossDef.archetype !== 'wraith') jump = Math.max(jump, enemy.mesh.position.distanceTo(last));
      last.copy(enemy.mesh.position);
      assert(Number.isFinite(enemy.mesh.position.x) && Number.isFinite(enemy.mesh.position.z));
    }
    assert.deepEqual(stages, ['start', 'exposed', 'start', 'exposed']);
    assert(fired);
    // The fastest legitimate move is the Crusher's ram; anything above this is a teleport.
    assert(jump < 2.6, `largest step ${jump.toFixed(2)}`);
    assert.equal(manager.exposure(enemy), 1.5);
    assert.equal(enemy.mesh.visible, true);
    manager.clearAll();
  });
}

test('a phase break during a signature move does not cut the move short', () => {
  const { manager, enemy, player, stages } = bossFight(SECTORS[5].boss);
  while (!enemy.signature) manager.update(1 / 60, player, 5);
  manager.damageEnemy(enemy, enemy.maxHp);
  assert.equal(enemy.phase, 1);
  assert(enemy.signature);
  for (let i = 0; i < 60 * 10 && stages.length < 2; i++) manager.update(1 / 60, player, 5);
  assert.deepEqual(stages, ['start', 'exposed']);
  manager.clearAll();
});

test('a patrolling boss never counts as arriving again', () => {
  const { manager, enemy, player } = bossFight(SECTORS[0].boss);
  while (enemy.arriving) manager.update(1 / 60, player, 1);
  for (let i = 0; i < 600; i++) {
    manager.update(1 / 60, player, 1);
    assert.equal(enemy.arriving, false);
  }
  manager.clearAll();
});

test('rocks break apart, big ones split once, and a clear lane stays clear', () => {
  const field = new AsteroidField(new Scene(), new VFXManager(new Scene()));
  field.reset(0);
  for (let i = 0; i < 600; i++) field.update(1 / 60, 3);
  assert.equal(field.rocks.length, 0);

  const big = field.spawn(1, 2.4, 0, 0, 0);
  assert.equal(field.at(new Vector3(1, 0, 0), 0.3), big);
  assert.equal(field.damage(big, 1, 1), false);
  assert.equal(field.damage(big, Infinity, 1), true);
  assert.equal(field.damage(big, Infinity, 1), false);
  field.update(1 / 60, 1);
  assert.equal(field.rocks.length, 2);
  for (const rock of [...field.rocks]) field.damage(rock, Infinity, 1);
  field.update(1 / 60, 1);
  assert.equal(field.rocks.length, 0);

  field.reset(0.1);
  for (let i = 0; i < 6000; i++) field.update(1 / 60, 1);
  assert(field.rocks.length > 0 && field.rocks.length <= 24);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Scene, Vector3 } from 'three';
import { BALANCE, rankRun } from '../src/data/balance.js';
import { SECTORS } from '../src/data/levels.js';
import { EnemyManager, threatColor } from '../src/game/EnemyManager.js';
import { VFXManager } from '../src/game/VFXManager.js';

const noop = () => {};

function bossFixture() {
  const sound = { playBossWarning: noop, playBossExplosion: noop, playLaser: noop };
  const enemies = new EnemyManager(new Scene(), sound, new VFXManager(new Scene()));
  const mesh = new Group();
  mesh.position.z = -52;
  const boss = {
    id: 1, isBoss: true, type: 'boss', bossDef: { patterns: ['spread3'] }, mesh, materials: [], turrets: [],
    hp: 900, maxHp: 900, radius: 4.5, color: 0xff5a36, age: 0, targetZ: -21, fireTimer: 1.8, patternIndex: 0,
    hitFlash: 0, damageSparkTimer: 0, arriving: true, immuneTimer: 0, phase: 0, dead: false
  };
  enemies.enemies.push(boss);
  enemies.boss = boss;
  return { enemies, boss };
}

const run = { damageTaken: 0, vitality: 215, maxCombo: 40, kills: 45, time: 70, parTime: 75 };

test('rank rewards clean, fast, chained flying and ignores the hull left at the end', () => {
  assert.deepEqual(rankRun(run), { rank: 'S', points: 100 });
  assert.equal(rankRun({ ...run, damageTaken: 200 }).rank, 'A');
  assert.equal(rankRun({ ...run, damageTaken: 400, maxCombo: 8, time: 120 }).rank, 'C');
  const slow = rankRun({ ...run, time: 500 });
  assert.equal(slow.points, 75);
});

test('every sector has a boss multiplier and a par time', () => {
  for (const { id } of SECTORS) {
    assert(BALANCE.bossHp[id] > 0);
    assert(BALANCE.parTime[id] > 0);
  }
});

test('a boss cannot be hurt while arriving, and one huge hit cannot skip a phase', () => {
  const { enemies, boss } = bossFixture();
  const player = new Vector3(0, 0, 10);
  assert.equal(enemies.damageEnemy(boss, 5000), false);
  assert.equal(boss.hp, 900);
  for (let i = 0; i < 180; i++) enemies.update(1 / 60, player, 1);
  assert.equal(boss.arriving, false);

  const phases = [];
  const hit = () => enemies.damageEnemy(boss, 5000, (b) => phases.push([b.phase, b.hp]));
  assert.equal(hit(), false);
  assert.equal(hit(), false); // Still immune: the phase line holds for a beat.
  for (let i = 0; i < 60; i++) enemies.update(1 / 60, player, 1);
  assert.equal(hit(), false);
  for (let i = 0; i < 60; i++) enemies.update(1 / 60, player, 1);
  assert.deepEqual(phases, [[1, 600], [2, 300]]);
  assert.equal(hit(), true);
  assert.equal(enemies.boss, null);
});

test('hostile fire keeps to warm colours', () => {
  assert.equal(threatColor(0xff9436), 0xff9436);
  assert.equal(threatColor(0xff2442), 0xff2442);
  for (const cold of [0x38f6ff, 0x3dff95, 0x00e5ff, 0xd946ff, 0xffffff]) assert.equal(threatColor(cold), 0xff5a3c);
});

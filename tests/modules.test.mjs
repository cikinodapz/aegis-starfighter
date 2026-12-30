import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { BALANCE } from '../src/data/balance.js';
import { SECTORS } from '../src/data/levels.js';
import { DRAFT, MODULES, MODULE_KINDS, describeModule, draftModules, getModule, loadoutStats } from '../src/data/modules.js';
import { SHIPS } from '../src/data/ships.js';
import { GameEngine } from '../src/game/GameEngine.js';
import { VFXManager } from '../src/game/VFXManager.js';
import { WeaponSystem } from '../src/game/WeaponSystem.js';
import { moduleIcon } from '../src/ui/moduleIcons.js';

const silent = new Proxy({}, { get: () => () => {} });
const target = (id, x, z) => ({ id, dead: false, radius: 1, mesh: { position: new Vector3(x, 0, z) } });

function weaponFixture(owned) {
  const scene = new Scene();
  const weapons = new WeaponSystem(scene, silent, new VFXManager(scene));
  weapons.reset(SHIPS[0]);
  weapons.loadout = loadoutStats(owned);
  return weapons;
}

/** The engine's rules without a renderer: only the state the method under test touches. */
function engineFixture(shipId, owned = {}) {
  const engine = Object.create(GameEngine.prototype);
  Object.assign(engine, {
    callbacks: {}, sound: silent, vfx: silent, input: {}, playerPos: new Vector3(), shipDef: SHIPS.find(({ id }) => id === shipId),
    weapons: { ultActive: false, currentTier: { damageMult: 1 }, clearUltBeams() {} }, enemies: { enemies: [], enemyBullets: [], clearEnemyBullets() {} },
    playerShieldDome: { material: { opacity: 0 } }, permanentDamageMult: 1, baseHull: 100, baseShield: 80,
    maxHp: 100, hp: 100, maxShield: 80, shield: 80, combo: 0, comboTimer: 0, kills: 0, damageTaken: 0,
    invulnTimer: 0, victoryDelayTimer: 0, deathTimer: 0, hitstopCooldown: 0
  });
  engine._emitHud = () => {};
  engine._getPlayerScreenPercent = () => ({});
  engine._resetLoadout();
  for (const [id, count] of Object.entries(owned)) for (let i = 0; i < count; i++) engine.installModule(id);
  return engine;
}

test('every module has a known kind, an icon and a description without broken numbers at every level', () => {
  assert(MODULES.length >= 15);
  assert.equal(new Set(MODULES.map(({ id }) => id)).size, MODULES.length);
  for (const module of MODULES) {
    assert(MODULE_KINDS[module.kind], module.id);
    assert.doesNotMatch(moduleIcon(module.id), /undefined/);
    for (let owned = 0; owned < module.max; owned++) {
      assert.doesNotMatch(describeModule(module, { [module.id]: owned }), /undefined|NaN|Infinity|\d\.\d{3}/, module.id);
      assert.notDeepEqual(loadoutStats({ [module.id]: owned + 1 }), loadoutStats({ [module.id]: owned }), `${module.id} LV.${owned + 1}`);
    }
  }
});

test('a draft offers three different kinds, never a maxed module, and runs dry gracefully', () => {
  for (let i = 0; i < 200; i++) {
    const options = draftModules();
    assert.equal(new Set(options.map(({ kind }) => kind)).size, 3);
  }
  const maxed = Object.fromEntries(MODULES.map(({ id, max }) => [id, max]));
  assert.deepEqual(draftModules(maxed), []);
  assert.deepEqual(draftModules({ ...maxed, kill_chain: 1 }), [getModule('kill_chain')]);
});

test('every sector opens two separate drafts before its boss', () => {
  for (const { id, waves } of SECTORS) {
    const [first, second] = DRAFT.campaign.map((share) => Math.ceil(waves.length * share));
    assert(first >= 2 && second > first + 1 && second < waves.length, `sector ${id}`);
  }
});

test('a ricochet picks a new hull, loses power, and stops when nothing is in reach', () => {
  const weapons = weaponFixture({ ricochet_rounds: 1 });
  const bolt = weapons._spawnBullet(new Vector3(0, 0, -10), 0, -60, 100, 0xffffff);
  const hulls = [target(1, 0, -10), target(2, 6, -10), target(3, 30, -10)];
  bolt.hitIds.add(1);
  assert.equal(weapons.ricochet(bolt, hulls), true);
  assert(bolt.vx > 59 && Math.abs(bolt.vz) < 1e-9);
  assert.equal(bolt.damage, 60);
  assert.equal(weapons.ricochet(bolt, hulls), false);
  assert.equal(weaponFixture({})._spawnBullet(new Vector3(), 0, -60, 1, 0).bounces, 0);
});

test('missile fragments never split again', () => {
  const weapons = weaponFixture({ split_warheads: 1, ricochet_rounds: 2 });
  weapons.spawnFragments(new Vector3(), 100);
  assert.equal(weapons.bullets.length, 3);
  assert(weapons.bullets.every(({ fragment, kind, bounces, damage }) => fragment && kind === 'missile' && bounces === 0 && damage === 30));
});

test('grazes and kills open Flow, a hit ends it, and a charging meter only loses part', () => {
  const engine = engineFixture('aether');
  engine._gainFlow(60);
  engine._damagePlayer(10);
  assert.equal(engine.flow, 60 * (1 - BALANCE.flow.hitLoss));
  engine._gainFlow(100);
  assert.equal(engine._scoreMult, 2);
  assert.equal(engine.flowTimer, BALANCE.flow.duration);
  engine.invulnTimer = 0;
  engine._damagePlayer(10);
  assert.equal(engine.flowTimer, 0);
  assert.equal(engine._scoreMult, 1);
});

test('risky modules trade limits for damage, and Second Wind works once', () => {
  const engine = engineFixture('aether', { glass_cannon: 1, second_wind: 1, kill_chain: 1 });
  assert.equal(engine.maxHp, 70);
  engine.combo = 20;
  assert(Math.abs(engine._damageMult() - 1.45 * 1.2) < 1e-9);
  engine._damagePlayer(9999);
  assert.equal(engine.hp, 25);
  assert.equal(engine.deathTimer, 0);
  let died = false;
  engine._beginDeath = () => { died = true; };
  engine.invulnTimer = 0;
  engine.shield = 0;
  engine._damagePlayer(9999);
  assert.equal(died, true);
});

test('Valkyrie keeps its combo when ramming; everyone else loses it to a hit', () => {
  for (const [ram, combo] of [[true, 12], [false, 0]]) {
    const engine = engineFixture('valkyrie');
    engine.combo = 12;
    engine._damagePlayer(10, ram);
    assert.equal(engine.combo, combo);
  }
});

test('Noctis returns one shot, then waits for the gate to reload', () => {
  const engine = engineFixture('noctis');
  const fired = [];
  engine.weapons._spawnBullet = (...args) => { fired.push(args); return {}; };
  const shot = { mesh: { position: new Vector3() }, vx: 0, vz: 20, damage: 10 };
  assert.equal(engine._returnShot(shot), true);
  assert(fired[0][2] < 0);
  assert.equal(engine._returnShot(shot), false);
  engine._updatePassives(BALANCE.passives.noctis.reload);
  assert.equal(engine._returnShot(shot), true);
  assert.equal(engineFixture('viper')._returnShot(shot), false);
});

test('every ship names its passive, and the wording matches the tuning', () => {
  for (const { id, passive } of SHIPS) assert(passive.name && passive.description && BALANCE.passives[id], id);
  const words = (id) => SHIPS.find((ship) => ship.id === id).passive.description;
  assert.match(words('valkyrie'), new RegExp(`${Math.round((1 - BALANCE.passives.valkyrie.ramDamage) * 100)}% less`));
  assert.match(words('lumina'), new RegExp(`\\+${BALANCE.passives.lumina.fireRate * 100}%`));
  assert.match(words('aether'), new RegExp(`${BALANCE.passives.aether.killsPerArc}th.*${BALANCE.passives.aether.arcTargets} targets`));
  assert.match(words('noctis'), new RegExp(`${BALANCE.passives.noctis.reload} seconds`));
  assert.equal(BALANCE.passives.viper.grazeGain, 2);
});

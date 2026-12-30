import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../src/worker.js';
import { dayKey } from '../src/data/daily.js';

const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const migrations = ['001_events_duration', '002_modules_threat_daily', '003_camera']
  .map((name) => fs.readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));

/** The slice of the D1 API the worker uses, on top of an in-memory SQLite database. */
function fakeD1(db) {
  const statement = (sql, values = []) => ({
    bind: (...next) => statement(sql, next),
    run: async () => db.prepare(sql).run(...values),
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values) })
  });
  return { prepare: (sql) => statement(sql) };
}

const track = (env, body) => worker.fetch(new Request('https://game.test/api/track', {
  method: 'POST', body: JSON.stringify({ visitorId: 'p_test', shipId: 'viper', sectorId: 3, ...body })
}), env);

const fileDaily = async (env, visitorId, score, day = dayKey()) => (await worker.fetch(new Request('https://game.test/api/daily', {
  method: 'POST', body: JSON.stringify({ visitorId, day, score, wave: 7, kills: 40 })
}), env)).json();

for (const [name, prepare] of [
  ['a fresh database', (db) => db.exec(schema)],
  ['a migrated live database', (db) => {
    const old = schema.replace(/,\s*duration INTEGER DEFAULT 0,\s*modules TEXT DEFAULT '',\s*threat INTEGER DEFAULT 0,\s*camera TEXT DEFAULT ''/, '')
      .replace(/-- One row per pilot[\s\S]*$/, '');
    assert.notEqual(old, schema);
    db.exec(old);
    for (const migration of migrations) db.exec(migration);
  }]
]) {
  test(`abandoned runs and durations are recorded on ${name}`, async () => {
    const db = new DatabaseSync(':memory:');
    prepare(db);
    const env = { DB: fakeD1(db) };
    assert.equal((await track(env, { eventType: 'run_abandon', duration: 40.7 })).status, 200);
    assert.equal((await track(env, { eventType: 'run_abandon', duration: -5 })).status, 200);
    assert.equal((await track(env, { eventType: 'endless_abandon', duration: 120, sectorId: 9 })).status, 200);
    assert.equal((await track(env, { eventType: 'made_up' })).status, 400);

    const res = await worker.fetch(new Request('https://game.test/api/analytics'), env);
    const { ok, outcomes } = await res.json();
    assert.equal(ok, true);
    assert.equal((await fileDaily(env, 'p_one', 500)).pilots, 1);
    assert.deepEqual(outcomes, [
      { event_type: 'run_abandon', count: 2, avgDuration: 40 },
      { event_type: 'endless_abandon', count: 1, avgDuration: 120 }
    ]);
    db.close();
  });
}

test('the module card counts each installed module once per run and ignores unknown names', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const env = { DB: fakeD1(db) };
  await track(env, { eventType: 'sector_clear', modules: 'glass_cannon arc_grazer' });
  await track(env, { eventType: 'sector_clear', modules: 'glass_cannon' });
  await track(env, { eventType: 'game_over', modules: 'glass_cannon made_up' });
  await track(env, { eventType: 'game_over' });
  const res = await worker.fetch(new Request('https://game.test/api/analytics'), env);
  assert.deepEqual((await res.json()).modules, [
    { id: 'glass_cannon', runs: 3, clears: 2 },
    { id: 'arc_grazer', runs: 1, clears: 1 }
  ]);
  db.close();
});

test('a Daily Run keeps each pilot\'s best score and reports who it beats', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const env = { DB: fakeD1(db) };
  assert.deepEqual(await fileDaily(env, 'p_a', 1000), { ok: true, pilots: 1, beaten: 0 });
  assert.deepEqual(await fileDaily(env, 'p_b', 3000), { ok: true, pilots: 2, beaten: 1 });
  assert.deepEqual(await fileDaily(env, 'p_a', 200), { ok: true, pilots: 2, beaten: 0 });
  assert.deepEqual(await fileDaily(env, 'p_a', 5000), { ok: true, pilots: 2, beaten: 1 });
  assert.equal(db.prepare('SELECT score FROM daily_runs WHERE visitor_id = ?').get('p_a').score, 5000);
  // Yesterday is still open for runs that crossed midnight; anything older or made up is not.
  assert.equal((await fileDaily(env, 'p_a', 10, dayKey(Date.now() - 86_400_000))).pilots, 1);
  assert.equal((await fileDaily(env, 'p_a', 10, '2020-01-01')).ok, false);
  assert.equal((await fileDaily(env, '', 10)).ok, false);

  await track(env, { eventType: 'game_start', threat: 2 });
  await track(env, { eventType: 'sector_clear', threat: 2 });
  await track(env, { eventType: 'game_start', threat: 99 });
  const stats = await (await worker.fetch(new Request('https://game.test/api/analytics'), env)).json();
  assert.deepEqual(stats.threat, [{ threat: 2, starts: 1, clears: 1 }, { threat: 5, starts: 1, clears: 0 }]);
  await track(env, { eventType: 'sector_clear', duration: 60, camera: 'chase' });
  await track(env, { eventType: 'game_over', duration: 30, camera: '<script>' });
  const { camera } = await (await worker.fetch(new Request('https://game.test/api/analytics'), env)).json();
  assert.deepEqual(camera.map(({ camera: view, runs, avgDuration }) => ({ view, runs, avgDuration })), [{ view: 'chase', runs: 1, avgDuration: 60 }]);
  assert.deepEqual(stats.daily[0], { day: dayKey(), pilots: 2, topScore: 5000 });
  db.close();
});

test('the dashboard script parses', async () => {
  const html = await (await worker.fetch(new Request('https://game.test/stats'), {})).text();
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
});

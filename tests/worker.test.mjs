import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../src/worker.js';

const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const migration = fs.readFileSync(new URL('../migrations/001_events_duration.sql', import.meta.url), 'utf8');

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

for (const [name, prepare] of [
  ['a fresh database', (db) => db.exec(schema)],
  ['a migrated live database', (db) => {
    const old = schema.replace(/,\s*duration INTEGER DEFAULT 0/, '');
    assert.notEqual(old, schema);
    db.exec(old);
    db.exec(migration);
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
    assert.deepEqual(outcomes, [
      { event_type: 'run_abandon', count: 2, avgDuration: 40 },
      { event_type: 'endless_abandon', count: 1, avgDuration: 120 }
    ]);
    db.close();
  });
}

test('the dashboard script parses', async () => {
  const html = await (await worker.fetch(new Request('https://game.test/stats'), {})).text();
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
});

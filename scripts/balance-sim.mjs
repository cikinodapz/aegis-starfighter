/**
 * Plays the real game with bots at high speed and prints how each sector turned out.
 *
 *   npm run sim                          all sectors, average + good bot
 *   npm run sim -- --sectors 1,5 --runs 12 --bots good --endless
 *   npm run sim -- --install glass_cannon,kill_chain    start every run with these modules
 *   npm run sim -- --threat 3            fly every sector at Threat Level III
 *   node scripts/balance-sim.mjs --tune '{"enemyDamage":2}'   try values without editing balance.js
 *
 * Bots are a yardstick, not players: use them to compare one tuning against another. `average` reacts late and
 * misjudges bullets, `good` dodges well. Needs Chrome (set CHROME_PATH if it is not in the usual place).
 */
import esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1]?.startsWith('--') || !process.argv[i + 1] ? true : process.argv[i + 1];
};
const sectors = String(arg('sectors', '1,2,3,4,5,6,7,8,9,10')).split(',').map(Number).filter(Boolean); // "none" skips the campaign
const bots = String(arg('bots', 'average,good')).split(',');
const runs = Number(arg('runs', 8));
const ships = String(arg('ship', 'valkyrie')).split(',');
const tune = JSON.parse(arg('tune', '{}'));
const install = String(arg('install', '')).split(',').filter(Boolean);
const threat = Number(arg('threat', 0));
const PAGES = Number(arg('pages', 4));

const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome'
].find((p) => p && fs.existsSync(p));
if (!chrome) throw new Error('Chrome not found. Set CHROME_PATH.');

const root = process.cwd();
const main = path.join(root, 'src', 'main.js');
const { outputFiles } = await esbuild.build({
  entryPoints: [main],
  bundle: true,
  format: 'esm',
  write: false,
  outdir: path.join(os.tmpdir(), 'aegis-sim'),
  plugins: [{
    name: 'expose-engine',
    setup(build) {
      build.onLoad({ filter: /src[\\/]main\.js$/ }, () => ({
        contents: `${fs.readFileSync(main, 'utf8')}\nimport { BALANCE } from './data/balance.js';\nwindow.__sim = { engine, sound, save: () => saveData, BALANCE };`,
        loader: 'js',
        resolveDir: path.dirname(main)
      }));
    }
  }]
});
const bundle = outputFiles.find((f) => f.path.endsWith('.js')).text;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('/src/main.js', '/bundle.js');

// Telemetry posts land here and stop here, so simulated runs never reach production analytics.
const server = http.createServer((req, res) => {
  if (req.url === '/bundle.js') res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(bundle);
  else if (req.url === '/') res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
  else res.writeHead(204).end();
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

/** Runs inside the page: one full flight on a fake clock, without drawing or audio. */
function fly({ sector, bot, ship, upgrades, maxSeconds, install, threat }) {
  const { engine, sound, save } = window.__sim;
  const skill = {
    average: { think: 0.24, sight: 1.55, error: 1.5, margin: 1 },
    good: { think: 0.1, sight: 2.2, error: 0.2, margin: 1 }
  }[bot];
  if (!window.__clock) {
    window.__clock = performance.now() + 1e6;
    window.requestAnimationFrame = () => 0;
    engine.renderer.render = () => {};
    engine._syncVisuals = () => {};
    sound.init = () => {};
    sound.ctx = null;
  }
  const state = structuredClone(save());
  state.selectedShipId = ship;
  for (const id of Object.keys(state.upgrades)) state.upgrades[id] = upgrades;

  let result = null;
  engine.callbacks.onVictory = (r) => { result = { ...r, win: 1 }; };
  engine.callbacks.onGameOver = (r) => { result = { ...r, win: 0 }; };
  engine.lastFrameTime = window.__clock;
  if (sector === 0) engine.startEndless(state);
  else engine.startSector(sector, state, { threat });
  engine.input.mouseFire = true;
  for (const id of install) engine.installModule(id);

  let time = 0, think = 0, goalX = 0, goalZ = 10, bossAt = null, bossEnd = null, ultFrames = 0, flowFrames = 0, frames = 0;
  while (!result && time < maxSeconds) {
    window.__clock += 1000 / 60;
    if (engine.mode === 'draft') {
      engine.pickModule(engine.draftOptions[Math.floor(Math.random() * engine.draftOptions.length)].id);
      engine.lastFrameTime = window.__clock;
      continue;
    }
    time += 1 / 60;
    think -= 1 / 60;
    const me = engine.playerPos;
    if (think <= 0) {
      // Red warning lanes, as lines from their origin toward the target.
      const lanes = engine.enemies.telegraphs.map((t) => {
        const from = t.originFn();
        const angle = t.straightZ ? 0 : Math.atan2(t.targetPos.x - from.x, t.targetPos.z - from.z);
        return { from, nx: Math.cos(angle), nz: -Math.sin(angle), half: t.width * 0.4 + 1.2 };
      });
      think = skill.think;
      let target = 0, nearest = -45;
      for (const enemy of engine.enemies.enemies) {
        const { x, z } = enemy.mesh.position;
        if (z < me.z - 3 && z > nearest) { nearest = z; target = x; }
      }
      let best = Infinity;
      // Signature moves are slow, announced and always the same, so anyone reads them further ahead than stray fire.
      const { boss } = engine.enemies;
      const reading = boss && (boss.signature || boss.exposedTimer > 0);
      for (const dx of reading ? [-14, -10, -7, -4, -2, 0, 2, 4, 7, 10, 14] : [-7, -4, -2, 0, 2, 4, 7]) {
        for (const dz of [-3, 0, 3]) {
          const x = Math.max(-19, Math.min(19, me.x + dx));
          const z = Math.max(2, Math.min(15, me.z + dz));
          let cost = Math.abs(x - target) * 0.12 + Math.abs(z - 10) * 0.1 + Math.random() * skill.error;
          for (const b of engine.enemies.enemyBullets) {
            for (const t of [0.12, 0.25, 0.4]) {
              const k = t / 0.4;
              const gap = Math.hypot(b.mesh.position.x + b.vx * t - (me.x + (x - me.x) * k),
                b.mesh.position.z + b.vz * t - (me.z + (z - me.z) * k));
              if (gap < skill.sight) cost += (skill.sight - gap) * 6;
            }
            const arrival = reading && b.vz > 0 ? (z - b.mesh.position.z) / b.vz : 0;
            if (arrival > 0.25 && arrival < 1.3 && Math.abs(b.mesh.position.x + b.vx * arrival - x) < 1.6) cost += 3;
          }
          for (const enemy of engine.enemies.enemies) {
            const gap = Math.hypot(enemy.mesh.position.x - x, enemy.mesh.position.z - z);
            if (gap < 4) cost += (4 - gap) * 4;
          }
          for (const { from, nx, nz, half } of lanes) {
            const gap = Math.abs((x - from.x) * nx + (z - from.z) * nz);
            if (gap < half) cost += (half - gap) * 3;
          }
          for (const rock of engine.asteroids.rocks) {
            const gap = Math.hypot(rock.position.x + rock.vx * 0.3 - x, rock.position.z + rock.vz * 0.3 - z) - rock.radius;
            if (gap < 2) cost += (2 - gap) * 5;
          }
          if (cost < best) { best = cost; goalX = x; goalZ = z; }
        }
      }
    }
    const { keys } = engine.input;
    keys.clear();
    if (goalX - me.x > 0.6) keys.add('KeyD');
    else if (goalX - me.x < -0.6) keys.add('KeyA');
    if (goalZ - me.z > 0.8) keys.add('KeyS');
    else if (goalZ - me.z < -0.8) keys.add('KeyW');
    const { boss } = engine.enemies;
    if (engine.ultCharge >= 100 && !boss?.arriving) engine.input.ultimateRequested = true;

    engine._loop(window.__clock);
    frames++;
    if (engine.weapons.ultActive) ultFrames++;
    if (engine.flowTimer > 0) flowFrames++;
    if (boss && bossAt === null) bossAt = time;
    if (bossAt !== null && bossEnd === null && !engine.enemies.boss) bossEnd = time;
  }
  return {
    win: result?.win ?? 0, timeout: !result, time, boss: bossAt === null ? null : (bossEnd ?? time) - bossAt,
    diedToBoss: result?.win === 0 && bossAt !== null, rank: result?.rank ?? '-',
    credits: result?.credits ?? engine.creditsEarned, wave: engine.endlessWave, ult: ultFrames / frames,
    flows: engine.tally.flows, moves: engine.tally.signatures, flow: flowFrames / frames,
    damage: engine.damageTaken / (engine.maxHp + engine.maxShield), tier: engine.weapons.currentTier.level
  };
}

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--ignore-gpu-blocklist']
});
const errors = [];
const pages = await Promise.all(Array.from({ length: PAGES }, async () => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction('window.__sim');
  await page.evaluate((values) => {
    const { BALANCE } = window.__sim;
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === 'object') Object.assign(BALANCE[key], value);
      else BALANCE[key] = value;
    }
  }, tune);
  return page;
}));

// Upgrades a player would plausibly own by the time they reach the sector.
const upgradesFor = (sector) => (sector === 0 ? Number(arg('upgrades', 2)) : Math.min(5, Math.floor(sector / 2.5)));
const jobs = [];
for (const ship of ships) for (const bot of bots) {
  for (const sector of arg('endless', false) ? [...sectors, 0] : sectors) jobs.push({ ship, bot, sector, out: [] });
}
const queue = jobs.flatMap((job) => Array.from({ length: runs }, () => job));
await Promise.all(pages.map(async (page) => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    job.out.push(await page.evaluate(fly, {
      sector: job.sector, bot: job.bot, ship: job.ship, upgrades: upgradesFor(job.sector), install, threat, maxSeconds: job.sector ? 300 : 600
    }));
  }
}));

const mean = (list, key, digits = 0) => {
  const values = list.map((r) => r[key]).filter((v) => v !== null);
  return values.length ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(digits) : '-';
};
console.table(jobs.map(({ ship, bot, sector, out }) => ({
  ship, bot,
  sector: sector || 'endless',
  up: upgradesFor(sector),
  won: sector ? `${out.filter((r) => r.win).length}/${out.length}` : `wave ${mean(out, 'wave')}`,
  secs: mean(out, 'time'),
  boss: mean(out, 'boss'),
  moves: mean(out, 'moves', 1),
  bossLosses: out.filter((r) => r.diedToBoss).length,
  damage: mean(out, 'damage', 2),
  ranks: sector ? out.map((r) => r.rank).sort().join('') : '',
  tier: mean(out, 'tier', 1),
  ult: mean(out, 'ult', 2),
  flows: mean(out, 'flows', 1),
  flow: mean(out, 'flow', 2),
  credits: mean(out, 'credits')
})));
const campaign = jobs.filter((j) => j.sector);
for (const bot of bots) {
  const all = campaign.filter((j) => j.bot === bot).flatMap((j) => j.out);
  const lost = all.filter((r) => !r.win).length;
  if (all.length) console.log(`${bot}: ${Math.round((lost / all.length) * 100)}% of ${all.length} sector runs lost`);
}
if (jobs.some((j) => j.out.some((r) => r.timeout))) console.log('Some runs hit the time limit.');
if (errors.length) {
  console.error('Page errors:', [...new Set(errors)]);
  process.exitCode = 1;
}
await browser.close();
server.close();

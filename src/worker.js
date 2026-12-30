import { MODULES } from './data/modules.js';
import { SHIPS, getShipById } from './data/ships.js';
import { dayKey } from './data/daily.js';
import { MAX_THREAT, THREAT_NAMES } from './data/threat.js';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function detectDevice(userAgent = '') {
  return /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry/i.test(userAgent) ? 'Mobile' : 'Desktop';
}

function sanitizeText(str, maxLen = 24) {
  return String(str || '')
    .replace(/[^\w\s\-_.#]/g, '')
    .trim()
    .slice(0, maxLen);
}

const ALLOWED_EVENTS = new Set([
  'page_view',
  'game_start',
  'ship_select',
  'weapon_upgrade',
  'boss_reached',
  'sector_clear',
  'game_over',
  'run_abandon',
  'endless_start',
  'endless_boss',
  'endless_over',
  'endless_abandon',
  'daily_start',
  'daily_over',
  'daily_abandon'
]);

/** Per-module runs and clears, from rows holding a whole build ("glass_cannon arc_grazer"). */
function tallyModules(rows) {
  const tally = new Map(MODULES.map(({ id }) => [id, { id, runs: 0, clears: 0 }]));
  for (const { modules, runs, clears } of rows) {
    for (const id of modules.split(' ')) {
      const entry = tally.get(id);
      if (!entry) continue;
      entry.runs += runs;
      entry.clears += clears;
    }
  }
  return [...tally.values()].filter((entry) => entry.runs > 0).sort((a, b) => b.runs - a.runs);
}

const STATS_DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AEGIS STARFIGHTER 3D — Live Telemetry & Analytics</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@600;800&family=Rajdhani:wght@500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #050a16;
      --card: rgba(11, 22, 44, 0.85);
      --border: rgba(0, 229, 255, 0.28);
      --cyan: #00e5ff;
      --gold: #ffc43d;
      --green: #22f295;
      --red: #ff3b5c;
      --purple: #be6bff;
      --text: #eef6ff;
      --muted: #8ea7c7;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: radial-gradient(circle at top right, #0e1e40, #050a16 62%);
      color: var(--text);
      font-family: 'Rajdhani', system-ui, sans-serif;
      min-height: 100vh;
      padding: 24px clamp(14px, 4vw, 44px);
    }
    .topbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 24px;
    }
    .kicker { font-family: 'Orbitron', sans-serif; font-size: 0.72rem; letter-spacing: 0.2em; color: var(--cyan); }
    h1 { font-family: 'Orbitron', sans-serif; font-size: clamp(1.3rem, 2.8vw, 2rem); margin-top: 4px; }
    .actions { display: flex; gap: 10px; align-items: center; }
    .btn {
      font-family: 'Orbitron', sans-serif;
      font-size: 0.75rem;
      padding: 10px 16px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: rgba(0, 175, 255, 0.2);
      color: var(--text);
      text-decoration: none;
      cursor: pointer;
    }
    .btn:hover { border-color: var(--cyan); box-shadow: 0 0 18px rgba(0,229,255,0.3); }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 14px;
      margin-bottom: 22px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px 18px;
      backdrop-filter: blur(10px);
    }
    .kpi-label { font-family: 'Orbitron', sans-serif; font-size: 0.66rem; letter-spacing: 0.14em; color: var(--muted); }
    .kpi-val { font-family: 'Orbitron', sans-serif; font-size: 1.9rem; font-weight: 800; color: var(--cyan); margin-top: 6px; }
    .kpi-val.gold { color: var(--gold); }
    .kpi-val.green { color: var(--green); }
    .kpi-val.purple { color: var(--purple); }
    .main-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
      gap: 16px;
      margin-bottom: 18px;
    }
    .card h2 {
      font-family: 'Orbitron', sans-serif;
      font-size: 0.88rem;
      letter-spacing: 0.12em;
      color: var(--cyan);
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
    }
    .bar-row { margin-bottom: 10px; }
    .bar-head { display: flex; justify-content: space-between; font-size: 0.92rem; margin-bottom: 4px; }
    .track { height: 9px; border-radius: 99px; background: rgba(255,255,255,0.08); overflow: hidden; }
    .fill { height: 100%; background: linear-gradient(90deg, #2d8cff, #00e5ff); border-radius: 99px; }
    .fill.gold { background: linear-gradient(90deg, #ff8c1a, #ffc43d); }
    .fill.green { background: linear-gradient(90deg, #00c896, #22f295); }
    table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
    th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid rgba(255,255,255,0.08); }
    th { font-family: 'Orbitron', sans-serif; font-size: 0.68rem; color: var(--muted); letter-spacing: 0.1em; }
    .tag {
      display: inline-block;
      font-family: 'Orbitron', sans-serif;
      font-size: 0.64rem;
      padding: 2px 7px;
      border-radius: 4px;
      background: rgba(0,229,255,0.16);
      border: 1px solid rgba(0,229,255,0.4);
      color: var(--cyan);
    }
    .tag.clear { background: rgba(34,242,149,0.16); border-color: var(--green); color: var(--green); }
    .tag.over { background: rgba(255,59,92,0.18); border-color: var(--red); color: #ff9cb0; }
    .live-status { font-size: 0.84rem; color: var(--green); }
    .empty { color: var(--muted); font-style: italic; padding: 12px 0; }
  </style>
</head>
<body>
  <div class="topbar">
    <div>
      <div class="kicker">CLOUDFLARE WORKERS + D1 LIVE TELEMETRY</div>
      <h1>AEGIS STARFIGHTER — ANALYTICS</h1>
    </div>
    <div class="actions">
      <span id="updated-at" class="live-status">Loading...</span>
      <button class="btn" onclick="loadStats()">↻ REFRESH</button>
      <a class="btn" href="/">▶ PLAY GAME</a>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="card"><div class="kpi-label">UNIQUE PILOTS</div><div id="kpi-visitors" class="kpi-val">—</div></div>
    <div class="card"><div class="kpi-label">TOTAL PAGE VIEWS</div><div id="kpi-views" class="kpi-val">—</div></div>
    <div class="card"><div class="kpi-label">MISSIONS LAUNCHED</div><div id="kpi-starts" class="kpi-val purple">—</div></div>
    <div class="card"><div class="kpi-label">SECTORS CLEARED</div><div id="kpi-clears" class="kpi-val green">—</div></div>
    <div class="card"><div class="kpi-label">HOSTILES DESTROYED</div><div id="kpi-kills" class="kpi-val gold">—</div></div>
    <div class="card"><div class="kpi-label">TOP GLOBAL SCORE</div><div id="kpi-topscore" class="kpi-val gold">—</div></div>
  </div>

  <div class="main-grid">
    <div class="card">
      <h2>STARFIGHTER POPULARITY</h2>
      <div id="ship-bars" class="empty">Loading...</div>
    </div>
    <div class="card">
      <h2>TOP COUNTRIES &amp; DEVICES</h2>
      <div id="country-bars" class="empty">Loading...</div>
      <div id="device-bars" style="margin-top: 16px;"></div>
    </div>
    <div class="card">
      <h2>SECTOR FUNNEL (1–10)</h2>
      <div id="sector-bars" class="empty">Loading...</div>
    </div>
    <div class="card">
      <h2>HOW RUNS END</h2>
      <div id="outcome-bars" class="empty">Loading...</div>
    </div>
    <div class="card">
      <h2>OVERCLOCK MODULES</h2>
      <div id="module-bars" class="empty">Loading...</div>
    </div>
    <div class="card">
      <h2>THREAT LEVELS</h2>
      <div id="threat-bars" class="empty">Loading...</div>
    </div>
    <div class="card">
      <h2>COMBAT CAMERA</h2>
      <div id="camera-bars" class="empty">Loading...</div>
    </div>
    <div class="card">
      <h2>DAILY RUN (LAST 7 DAYS)</h2>
      <div id="daily-bars" class="empty">Loading...</div>
    </div>
  </div>

  <div class="main-grid">
    <div class="card">
      <h2>TOP CAMPAIGN SCORES</h2>
      <table>
        <thead><tr><th>#</th><th>SHIP</th><th>SECTOR</th><th>SCORE</th><th>KILLS</th><th>GEO</th></tr></thead>
        <tbody id="lb-body"><tr><td colspan="6" class="empty">Loading...</td></tr></tbody>
      </table>
    </div>
    <div class="card">
      <h2>INFINITE ABYSS (ENDLESS RECORDS)</h2>
      <table>
        <thead><tr><th>#</th><th>SHIP</th><th>WAVE</th><th>SCORE</th><th>KILLS</th><th>GEO</th></tr></thead>
        <tbody id="endless-body"><tr><td colspan="6" class="empty">Loading...</td></tr></tbody>
      </table>
    </div>
  </div>

  <div class="main-grid">
    <div class="card">
      <h2>RECENT LIVE ACTIVITY</h2>
      <table>
        <thead><tr><th>EVENT</th><th>SHIP</th><th>SEC / W</th><th>SCORE</th><th>GEO</th><th>TIME (UTC)</th></tr></thead>
        <tbody id="activity-body"><tr><td colspan="6" class="empty">Loading...</td></tr></tbody>
      </table>
    </div>
  </div>

  <script>
    const fleet = new Map(${JSON.stringify(SHIPS.map(({ id, name, codename }) => [id, { name, codename }]))});
    const moduleNames = new Map(${JSON.stringify(MODULES.map(({ id, name }) => [id, name]))});
    const threatNames = ${JSON.stringify(THREAT_NAMES)};
    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    function renderBars(containerId, items, fillClass = '') {
      const el = document.getElementById(containerId);
      if (!items || items.length === 0) {
        el.innerHTML = '<div class="empty">No data yet — play a mission to populate!</div>';
        return;
      }
      const max = Math.max(1, ...items.map(i => i.value));
      el.innerHTML = items.map(i => \`
        <div class="bar-row">
          <div class="bar-head"><span>\${esc(i.label)}</span><strong>\${esc(i.display ?? i.value)}</strong></div>
          <div class="track"><div class="fill \${fillClass}" style="width:\${Math.round((i.value / max) * 100)}%"></div></div>
        </div>
      \`).join('');
    }
    async function loadStats() {
      try {
        const res = await fetch('/api/analytics');
        const d = await res.json();
        document.getElementById('kpi-visitors').textContent = (d.summary.uniqueVisitors || 0).toLocaleString();
        document.getElementById('kpi-views').textContent = (d.summary.totalViews || 0).toLocaleString();
        document.getElementById('kpi-starts').textContent = (d.summary.missionsStarted || 0).toLocaleString();
        document.getElementById('kpi-clears').textContent = (d.summary.sectorsCleared || 0).toLocaleString();
        document.getElementById('kpi-kills').textContent = (d.summary.totalKills || 0).toLocaleString();
        document.getElementById('kpi-topscore').textContent = (d.summary.topScore || 0).toLocaleString();

        renderBars('ship-bars', (d.ships || []).map(s => ({
          label: fleet.get(s.ship_id)?.name ?? 'UNKNOWN',
          value: s.plays,
          display: \`\${s.plays} launches\`
        })));

        renderBars('country-bars', (d.countries || []).map(c => ({
          label: c.country || 'UNKNOWN',
          value: c.count,
          display: \`\${c.count} visits\`
        })), 'gold');

        renderBars('device-bars', (d.devices || []).map(dv => ({
          label: 'Device: ' + (dv.device || 'Desktop'),
          value: dv.count,
          display: \`\${dv.count} visits\`
        })), 'green');

        renderBars('sector-bars', (d.sectors || []).map(sc => ({
          label: \`Sector \${String(sc.sector_id).padStart(2, '0')}\`,
          value: sc.starts,
          display: \`\${sc.starts} plays / \${sc.clears} clears\`
        })));

        const outcomeLabels = {
          sector_clear: 'Sector cleared', game_over: 'Destroyed', run_abandon: 'Quit mid-sector',
          endless_over: 'Endless: destroyed', endless_abandon: 'Endless: quit',
          daily_over: 'Daily Run: destroyed', daily_abandon: 'Daily Run: quit'
        };
        renderBars('outcome-bars', (d.outcomes || []).map(o => ({
          label: outcomeLabels[o.event_type] || o.event_type,
          value: o.count,
          display: o.avgDuration ? \`\${o.count} runs / avg \${Math.round(o.avgDuration)}s\` : \`\${o.count} runs\`
        })), 'gold');

        renderBars('module-bars', (d.modules || []).map(m => ({
          label: moduleNames.get(m.id) || m.id,
          value: m.runs,
          display: \`\${m.runs} runs / \${Math.round((m.clears / m.runs) * 100)}% cleared\`
        })), 'green');

        renderBars('threat-bars', (d.threat || []).map(t => ({
          label: threatNames[t.threat] || 'THREAT ' + t.threat,
          value: t.starts,
          display: \`\${t.starts} plays / \${t.clears} clears\`
        })), 'gold');

        renderBars('camera-bars', (d.camera || []).map(c => ({
          label: c.camera.toUpperCase() + ' / ' + c.device,
          value: c.runs,
          display: c.avgDuration ? \`\${c.runs} runs / avg \${Math.round(c.avgDuration)}s\` : \`\${c.runs} runs\`
        })));

        renderBars('daily-bars', (d.daily || []).map(day => ({
          label: day.day,
          value: day.pilots,
          display: \`\${day.pilots} pilots / best \${Number(day.topScore).toLocaleString()}\`
        })));

        const lbEl = document.getElementById('lb-body');
        if (!d.topRuns || d.topRuns.length === 0) {
          lbEl.innerHTML = '<tr><td colspan="6" class="empty">No missions finished yet!</td></tr>';
        } else {
          lbEl.innerHTML = d.topRuns.map((row, i) => \`
            <tr>
              <td>#\${i + 1}</td>
              <td>\${fleet.get(row.ship_id)?.codename ?? 'UNKNOWN'}</td>
              <td>S\${String(row.sector_id).padStart(2,'0')}</td>
              <td style="color:var(--gold);font-weight:700;">\${Number(row.score).toLocaleString()}</td>
              <td>\${Number(row.kills || 0).toLocaleString()}</td>
              <td>\${esc(row.country || 'XX')}</td>
            </tr>
          \`).join('');
        }

        const endEl = document.getElementById('endless-body');
        if (!d.endlessTop || d.endlessTop.length === 0) {
          endEl.innerHTML = '<tr><td colspan="6" class="empty">No Endless Abyss runs recorded yet!</td></tr>';
        } else {
          endEl.innerHTML = d.endlessTop.map((row, i) => \`
            <tr>
              <td>#\${i + 1}</td>
              <td>\${fleet.get(row.ship_id)?.codename ?? 'UNKNOWN'}</td>
              <td style="color:var(--cyan);font-weight:700;">W\${row.sector_id || 1}</td>
              <td style="color:var(--gold);font-weight:700;">\${Number(row.score).toLocaleString()}</td>
              <td>\${Number(row.kills || 0).toLocaleString()}</td>
              <td>\${esc(row.country || 'XX')}</td>
            </tr>
          \`).join('');
        }

        const actEl = document.getElementById('activity-body');
        if (!d.recentEvents || d.recentEvents.length === 0) {
          actEl.innerHTML = '<tr><td colspan="6" class="empty">Waiting for live flights...</td></tr>';
        } else {
          actEl.innerHTML = d.recentEvents.map(ev => {
            const isEnd = /^(endless|daily)_/.test(ev.event_type);
            const cls = ev.event_type === 'sector_clear' ? 'clear' : (ev.event_type === 'game_over' || ev.event_type === 'endless_over' || ev.event_type === 'daily_over') ? 'over' : '';
            const secLabel = ev.sector_id ? (isEnd ? 'W' + ev.sector_id : 'S' + String(ev.sector_id).padStart(2,'0')) : '—';
            return \`
              <tr>
                <td><span class="tag \${cls}">\${esc(ev.event_type.toUpperCase())}</span></td>
                 <td>\${fleet.get(ev.ship_id)?.codename ?? '—'}</td>
                <td>\${secLabel}</td>
                <td>\${ev.score ? Number(ev.score).toLocaleString() : '—'}</td>
                <td>\${esc(ev.country || 'XX')}</td>
                <td style="color:var(--muted);font-size:0.8rem;">\${esc((ev.created_at || '').slice(5, 16))}</td>
              </tr>
            \`;
          }).join('');
        }

        document.getElementById('updated-at').textContent = 'LIVE • ' + new Date().toLocaleTimeString();
      } catch (err) {
        document.getElementById('updated-at').textContent = 'Error loading stats';
      }
    }
    loadStats();
    setInterval(loadStats, 15000);
  </script>
</body>
</html>`;

const CANONICAL_HOST = 'aegis.cikinodapz.dev';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    // 0. Redirect legacy workers.dev traffic to canonical custom domain
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      url.hostname.endsWith('.workers.dev')
    ) {
      return Response.redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301);
    }

    // 1. Live Standalone Analytics Dashboard
    if (pathname === '/stats' || pathname === '/stats/') {
      return new Response(STATS_DASHBOARD_HTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }
      });
    }

    // 2. Track visits & gameplay telemetry events
    if (pathname === '/api/track' && request.method === 'POST') {
      try {
        const body = await request.json();
        const visitorId = sanitizeText(body.visitorId || 'anon', 32) || 'anon';
        const eventType = String(body.eventType || '');
        if (!ALLOWED_EVENTS.has(eventType)) {
          return json({ ok: false, error: 'Invalid eventType' }, 400);
        }

        const country = sanitizeText(request.cf?.country || 'XX', 8) || 'XX';
        const device = detectDevice(request.headers.get('user-agent') || '');
        const referrer = String(body.referrer || '').slice(0, 120);

        if (eventType === 'page_view') {
          await env.DB.prepare(
            'INSERT INTO visits (visitor_id, country, device, referrer) VALUES (?, ?, ?, ?)'
          )
            .bind(visitorId, country, device, referrer)
            .run();
        } else {
          const shipId = sanitizeText(body.shipId || '', 20);
          const sectorId = Math.max(0, Math.min(999, Number(body.sectorId) || 0));
          const weaponLevel = Math.max(1, Math.min(10, Number(body.weaponLevel) || 1));
          const score = Math.max(0, Math.min(99999999, Math.floor(Number(body.score) || 0)));
          const kills = Math.max(0, Math.min(99999, Math.floor(Number(body.kills) || 0)));
          const rank = sanitizeText(body.rank || '', 4);
          const duration = Math.max(0, Math.min(36000, Math.floor(Number(body.duration) || 0)));
          const modules = sanitizeText(body.modules || '', 300);
          const threat = Math.max(0, Math.min(MAX_THREAT, Math.floor(Number(body.threat) || 0)));
          const camera = ['tactical', 'chase'].includes(body.camera) ? body.camera : '';

          await env.DB.prepare(
            `INSERT INTO events (visitor_id, event_type, ship_id, sector_id, weapon_level, score, kills, rank, country, device, duration, modules, threat, camera)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(visitorId, eventType, shipId, sectorId, weaponLevel, score, kills, rank, country, device, duration, modules, threat, camera)
            .run();
        }

        return json({ ok: true });
      } catch (err) {
        return json({ ok: false, error: 'Failed to track event' }, 500);
      }
    }

    // 2b. File a Daily Run. Keeps each pilot's best and answers with how many pilots that beats today.
    if (pathname === '/api/daily' && request.method === 'POST') {
      try {
        const body = await request.json();
        const visitorId = sanitizeText(body.visitorId || '', 32);
        const day = String(body.day || '');
        // A run started just before midnight UTC still counts for the day it was flown.
        if (!visitorId || ![dayKey(), dayKey(Date.now() - 86_400_000)].includes(day)) {
          return json({ ok: false, error: 'Unknown pilot or day' }, 400);
        }
        const score = Math.max(0, Math.min(99999999, Math.floor(Number(body.score) || 0)));
        const wave = Math.max(0, Math.min(999, Math.floor(Number(body.wave) || 0)));
        const kills = Math.max(0, Math.min(99999, Math.floor(Number(body.kills) || 0)));
        const country = sanitizeText(request.cf?.country || 'XX', 8) || 'XX';
        const device = detectDevice(request.headers.get('user-agent') || '');
        await env.DB.prepare(
          `INSERT INTO daily_runs (day, visitor_id, score, wave, kills, country, device)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(day, visitor_id) DO UPDATE SET score = excluded.score, wave = excluded.wave, kills = excluded.kills
           WHERE excluded.score > daily_runs.score`
        )
          .bind(day, visitorId, score, wave, kills, country, device)
          .run();
        const standing = await env.DB.prepare(
          `SELECT COUNT(*) AS pilots,
                  COALESCE(SUM(score < (SELECT score FROM daily_runs WHERE day = ? AND visitor_id = ?)), 0) AS beaten
           FROM daily_runs WHERE day = ?`
        )
          .bind(day, visitorId, day)
          .first();
        return json({ ok: true, pilots: standing.pilots, beaten: standing.beaten });
      } catch {
        return json({ ok: false, error: 'Failed to file the run' }, 500);
      }
    }

    // 3. Submit High Score to Global Hall of Fame
    if (pathname === '/api/score' && request.method === 'POST') {
      try {
        const body = await request.json();
        const callsign = sanitizeText(body.callsign || '', 16).toUpperCase();
        if (callsign.length < 2) {
          return json({ ok: false, error: 'Callsign must be at least 2 characters.' }, 400);
        }
        const shipId = getShipById(body.shipId).id;
        const sectorId = Math.max(1, Math.min(10, Math.floor(Number(body.sectorId) || 1)));
        const score = Math.max(0, Math.min(99999999, Math.floor(Number(body.score) || 0)));
        const kills = Math.max(0, Math.min(99999, Math.floor(Number(body.kills) || 0)));
        const weaponLevel = Math.max(1, Math.min(8, Math.floor(Number(body.weaponLevel) || 1)));
        const rank = sanitizeText(body.rank || 'C', 2) || 'C';
        const country = sanitizeText(request.cf?.country || 'XX', 8) || 'XX';

        if (score <= 0) {
          return json({ ok: false, error: 'Score must be greater than 0.' }, 400);
        }

        await env.DB.prepare(
          `INSERT INTO leaderboard (callsign, ship_id, sector_id, score, kills, weapon_level, rank, country)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(callsign, shipId, sectorId, score, kills, weaponLevel, rank, country)
          .run();

        const positionRow = await env.DB.prepare(
          'SELECT COUNT(*) + 1 AS pos FROM leaderboard WHERE score > ?'
        )
          .bind(score)
          .first();

        return json({ ok: true, position: positionRow?.pos || 1 });
      } catch (err) {
        return json({ ok: false, error: 'Failed to submit score' }, 500);
      }
    }

    // 4. Fetch Global Leaderboard
    if (pathname === '/api/leaderboard' && request.method === 'GET') {
      try {
        const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit')) || 20));
        const { results } = await env.DB.prepare(
          `SELECT id, callsign, ship_id, sector_id, score, kills, weapon_level, rank, country, created_at
           FROM leaderboard
           ORDER BY score DESC, created_at ASC
           LIMIT ?`
        )
          .bind(limit)
          .all();

        return json({ ok: true, entries: results || [] });
      } catch {
        return json({ ok: false, entries: [] }, 500);
      }
    }

    // 5. Fetch Aggregated Live Analytics JSON
    if (pathname === '/api/analytics' && request.method === 'GET') {
      try {
        const [
          visitStats,
          eventStats,
          topScoreRow,
          shipsRes,
          countriesRes,
          devicesRes,
          sectorsRes,
          lbRes,
          endlessRes,
          recentRes,
          outcomesRes,
          modulesRes,
          threatRes,
          cameraRes,
          dailyRes
        ] = await Promise.all([
          env.DB.prepare(
            'SELECT COUNT(*) AS totalViews, COUNT(DISTINCT visitor_id) AS uniqueVisitors FROM visits'
          ).first(),
          env.DB.prepare(
            `SELECT
               SUM(CASE WHEN event_type IN ('game_start', 'endless_start', 'daily_start') THEN 1 ELSE 0 END) AS missionsStarted,
               SUM(CASE WHEN event_type = 'sector_clear' THEN 1 ELSE 0 END) AS sectorsCleared,
               SUM(CASE WHEN event_type IN ('sector_clear', 'game_over', 'endless_over', 'daily_over') THEN kills ELSE 0 END) AS totalKills
             FROM events`
          ).first(),
          env.DB.prepare(
            "SELECT MAX(score) AS topScore FROM events WHERE event_type IN ('sector_clear', 'game_over', 'endless_over')"
          ).first(),
          env.DB.prepare(
            `SELECT ship_id, COUNT(*) AS plays
             FROM events
             WHERE event_type IN ('game_start', 'endless_start', 'daily_start') AND ship_id != ''
             GROUP BY ship_id
             ORDER BY plays DESC`
          ).all(),
          env.DB.prepare(
            `SELECT country, COUNT(*) AS count
             FROM visits
             GROUP BY country
             ORDER BY count DESC
             LIMIT 8`
          ).all(),
          env.DB.prepare(
            `SELECT device, COUNT(*) AS count
             FROM visits
             GROUP BY device
             ORDER BY count DESC`
          ).all(),
          env.DB.prepare(
            `SELECT
               sector_id,
               SUM(CASE WHEN event_type = 'game_start' THEN 1 ELSE 0 END) AS starts,
               SUM(CASE WHEN event_type = 'sector_clear' THEN 1 ELSE 0 END) AS clears
             FROM events
             WHERE sector_id > 0 AND sector_id <= 10 AND event_type IN ('game_start', 'sector_clear')
             GROUP BY sector_id
             ORDER BY sector_id ASC`
          ).all(),
          env.DB.prepare(
            `SELECT ship_id, sector_id, score, kills, rank, country
             FROM events
             WHERE event_type IN ('sector_clear', 'game_over') AND score > 0
             ORDER BY score DESC
             LIMIT 15`
          ).all(),
          env.DB.prepare(
            `SELECT ship_id, sector_id, score, kills, country
             FROM events
             WHERE event_type = 'endless_over' AND score > 0
             ORDER BY score DESC
             LIMIT 15`
          ).all(),
          env.DB.prepare(
            `SELECT event_type, ship_id, sector_id, score, country, created_at
             FROM events
             ORDER BY id DESC
             LIMIT 15`
          ).all(),
          env.DB.prepare(
            `SELECT event_type, COUNT(*) AS count, AVG(NULLIF(duration, 0)) AS avgDuration
             FROM events
             WHERE event_type IN ('sector_clear', 'game_over', 'run_abandon', 'endless_over', 'endless_abandon', 'daily_over', 'daily_abandon')
             GROUP BY event_type
             ORDER BY count DESC`
          ).all(),
          env.DB.prepare(
            `SELECT modules, COUNT(*) AS runs, SUM(CASE WHEN event_type = 'sector_clear' THEN 1 ELSE 0 END) AS clears
             FROM events
             WHERE modules != '' AND event_type IN ('sector_clear', 'game_over', 'run_abandon')
             GROUP BY modules`
          ).all(),
          env.DB.prepare(
            `SELECT threat,
               SUM(CASE WHEN event_type = 'game_start' THEN 1 ELSE 0 END) AS starts,
               SUM(CASE WHEN event_type = 'sector_clear' THEN 1 ELSE 0 END) AS clears
             FROM events
             WHERE threat > 0 AND event_type IN ('game_start', 'sector_clear')
             GROUP BY threat
             ORDER BY threat ASC`
          ).all(),
          env.DB.prepare(
            `SELECT camera, device, COUNT(*) AS runs, AVG(NULLIF(duration, 0)) AS avgDuration
             FROM events
             WHERE camera != ''
             GROUP BY camera, device
             ORDER BY runs DESC`
          ).all(),
          env.DB.prepare(
            'SELECT day, COUNT(*) AS pilots, MAX(score) AS topScore FROM daily_runs GROUP BY day ORDER BY day DESC LIMIT 7'
          ).all()
        ]);

        return json({
          ok: true,
          summary: {
            uniqueVisitors: visitStats?.uniqueVisitors || 0,
            totalViews: visitStats?.totalViews || 0,
            missionsStarted: eventStats?.missionsStarted || 0,
            sectorsCleared: eventStats?.sectorsCleared || 0,
            totalKills: eventStats?.totalKills || 0,
            topScore: topScoreRow?.topScore || 0
          },
          ships: shipsRes.results || [],
          countries: countriesRes.results || [],
          devices: devicesRes.results || [],
          sectors: sectorsRes.results || [],
          topRuns: lbRes.results || [],
          endlessTop: endlessRes.results || [],
          recentEvents: recentRes.results || [],
          outcomes: outcomesRes.results || [],
          modules: tallyModules(modulesRes.results || []),
          threat: threatRes.results || [],
          camera: cameraRes.results || [],
          daily: dailyRes.results || []
        });
      } catch (err) {
        return json({ ok: false, error: 'Failed to load analytics' }, 500);
      }
    }

    // 6. Serve static game files from dist/ via Cloudflare Assets binding
    return env.ASSETS.fetch(request);
  }
};

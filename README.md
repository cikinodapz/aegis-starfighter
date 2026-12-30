<div align="center">

# AEGIS STARFIGHTER 3D

Browser-based 3D deep-space tactical shooter built with Three.js, procedural Web Audio, and Cloudflare Workers + D1. Playable on desktop and portrait mobile with zero downloads.

[![Play Live](https://img.shields.io/badge/PLAY_LIVE-aegis.cikinodapz.dev-00E5FF?style=for-the-badge&logo=cloudflare&logoColor=050A16)](https://aegis.cikinodapz.dev)
[![Live Stats](https://img.shields.io/badge/LIVE_STATS-/stats-FF7A2F?style=for-the-badge&logo=cloudflareworkers&logoColor=050A16)](https://aegis.cikinodapz.dev/stats)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL_3D-111827?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Desktop & Mobile](https://img.shields.io/badge/Desktop_%26_Mobile-Responsive-22F295?style=for-the-badge&logo=googlechrome&logoColor=050A16)](https://aegis.cikinodapz.dev)

<br />

<a href="https://aegis.cikinodapz.dev">
  <img src="docs/media/gameplay_demo.gif" alt="AEGIS STARFIGHTER 3D demo: live 3D title poster transitioning into Sector 04 asteroid combat, Flow State x2 scoring, and the Nova Orbital Barrage laser" width="760" />
</a>

<sub>Live title poster, Sector 04 asteroid combat, Flow State (SCORE x2), and Nova Orbital Barrage captured from the current build.</sub>

</div>

---

## What is in the game

- **Live 3D title poster:** Your selected starfighter faces a backlit Omega Leviathan in real time, framed automatically for each hull and screen aspect ratio.
- **Procedural 3D combat (Three.js):** Six custom multi-part starfighters, brushed-armor canvas textures, machined thruster wakes, instanced bolts and particles, pooled enemy hulls, shockwave rings, and 3D chain-lightning Tesla arcs. All UI uses a single locally hosted `Saira` variable font (`public/assets/saira.woff2`).
- **Six unlocked ships:** Every fighter has its own stats, passive ability, and Ultimate. You can switch ships directly from the title dock or inspect them in the 360° Hangar turntable.
- **Eight-tier weapon evolution (`MK-I` to `MK-VIII`):** Pick up Power Cores and weapon crates mid-run to add homing seeker missiles, heavy nova rockets, piercing railguns, chain-lightning Tesla coils, nova cluster bombs, and autonomous wing drones.
- **10 campaign sectors and Endless (`Infinite Abyss`):** Nine enemy archetypes, three-phase bosses that shift at 66% and 33% HP, and one telegraphed signature move per boss archetype. Surviving a signature move exposes the boss to 1.5x damage for 2.4 seconds (it takes 0.5x damage while performing it).
- **Overclock Draft:** Time pauses twice per campaign sector (at 25% and 65% of waves) and after every third Endless wave to offer three choices from 16 modules across Arsenal, Reactor, Defense, and High Risk.
- **Flow State:** Chain grazes and kills to fill the Flow meter. When active, enemy time slows to 0.42x while your ship stays at full speed and score doubles until you take a hit.
- **Live asteroid fields:** In Sectors 2, 4, 6, 8, 10, and Endless, rocks sit on the combat plane. You can shoot them apart, crash into them, or use them as cover against enemy fire.
- **Threat Levels (I to V):** Any cleared sector can be replayed with stacking modifiers, up to +125% credits and score at Threat V.
- **Daily Ops:** One UTC-seeded Daily Run gives every pilot the same ship, the same two starting modules, hangar rank 2, and the same waves, with an automatic standing from D1. Three daily contracts reset at 00:00 UTC with no streak penalties.
- **Zero-asset Web Audio synth:** Compressor-mastered SFX (layered lasers, missile whoosh, railgun snap, Tesla arcs, combo-climbing kill chimes, boss explosions) and adaptive Menu, Combat, and Boss music.
- **Silent analytics:** Visits, run outcomes, ship picks, installed modules, threat levels, camera mode, and Daily Run standings are recorded automatically to Cloudflare D1 and displayed at [`/stats`](https://aegis.cikinodapz.dev/stats). There are no sign-up forms or manual leaderboard submissions.

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/preview_title.png" alt="Live 3D title poster showing Aegis Valkyrie MK-I facing a backlit Omega Leviathan" width="100%" /><br/>
      <sub><strong>Title poster</strong>: Valkyrie MK-I facing Omega Leviathan, rendered live in 3D with ship switching on the bottom dock.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/media/preview_hangar.png" alt="360-degree interactive Hangar showing Aegis Valkyrie MK-I and permanent upgrades" width="100%" /><br/>
      <sub><strong>360° Hangar</strong>: Inspect all six unlocked hulls, compare stats, and buy five permanent credit upgrades.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/preview_sectors.png" alt="10-sector campaign map showing cleared sectors with Threat Levels I and II, open Sector 06, and locked sectors" width="100%" /><br/>
      <sub><strong>Campaign map</strong>: Ten sectors with Threat Level badges on cleared stages and direct access to Infinite Abyss.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/media/preview_combat.png" alt="Sector 04 live combat with Valkyrie firing Nova Barrage laser, Flow State SCORE x2, 21-hit combo, and live asteroids" width="100%" /><br/>
      <sub><strong>Combat HUD</strong>: Sector 04 with Nova Barrage active, Flow State (SCORE x2), 21-hit combo timer, warm enemy fire, and asteroids.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/preview_draft.png" alt="Overclock Draft modal showing Second Wind, Arc Grazer, and Chain Reactor module cards over paused combat" width="100%" /><br/>
      <sub><strong>Overclock Draft</strong>: Mid-run 1-of-3 module choice over paused combat, selectable by click, tap, or keys 1, 2, 3.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/media/preview_daily.png" alt="Daily Ops screen showing today's seeded Daily Run ship, starting modules, and three daily contracts" width="100%" /><br/>
      <sub><strong>Daily Ops</strong>: Shared UTC-seeded run with fixed starting modules and three daily contracts (+250 CR bonus for all three).</sub>
    </td>
  </tr>
</table>

<details>
  <summary><strong>Mobile portrait layout</strong></summary>
  <br />
  <div align="center">
    <img src="docs/media/preview_mobile.png" alt="Mobile portrait layout of the live 3D title poster" width="320" />
    <p><sub>Portrait framing with unobstructed 3D poster, finger-offset touch steering in combat, and touch-sized pause and Ultimate controls.</sub></p>
  </div>
</details>

---

## Playable starfighters

All six fighters are unlocked from the start and can be launched directly via `?ship=<id>`.

| Ship | Concept art | Stats & role | Passive | Ultimate |
| :---: | :---: | :--- | :--- | :--- |
| [**Aegis Valkyrie MK-I**](https://aegis.cikinodapz.dev/?ship=valkyrie)<br/><sub>Heavy Assault Striker</sub> | <img src="public/assets/ship_valkyrie.jpg" alt="Aegis Valkyrie MK-I concept art" width="180" /> | Hull `140` / Shield `75`<br/>Speed `28` / DMG `1.15x`<br/>Fire rate `1.00x` | **Breacher Hull**: Ramming hurts 65% less, keeps your combo alive, and sets off a shockwave. | **Nova Orbital Barrage**: Twin hyper-rail beam, 14 homing plasma warheads, and bullet vaporization. |
| [**Phantom Viper-X**](https://aegis.cikinodapz.dev/?ship=viper)<br/><sub>Stealth Ion Interceptor</sub> | <img src="public/assets/ship_viper.jpg" alt="Phantom Viper-X concept art" width="180" /> | Hull `110` / Shield `95`<br/>Speed `35` / DMG `1.00x`<br/>Fire rate `1.28x` | **Phase Edge**: Grazes reach further and charge Flow and the Ultimate twice as fast. | **Ion Tempest Overdrive**: 1.5s phase invulnerability, sweeping ion-lightning storm, and piercing beam volley. |
| [**Crimson Sovereign**](https://aegis.cikinodapz.dev/?ship=sovereign)<br/><sub>Abyssal Bio-Storm Ravager</sub> | <img src="public/assets/ship_sovereign.jpg" alt="Crimson Sovereign concept art" width="180" /> | Hull `130` / Shield `85`<br/>Speed `32` / DMG `1.22x`<br/>Fire rate `1.12x` | **Blood Harvest**: Every kill repairs a sliver of hull. | **Abyssal Storm Apocalypse**: Crimson phase shield, singularity beam, 5-target chain lightning, and homing warheads. |
| [**Lumina Veil GT**](https://aegis.cikinodapz.dev/?ship=lumina)<br/><sub>Prism Drive Roadster (Lyra Vale)</sub> | <img src="public/assets/ship_lumina.jpg" alt="Lumina Veil GT concept art" width="180" /> | Hull `100` / Shield `105`<br/>Speed `37` / DMG `1.02x`<br/>Fire rate `1.18x` | **Slipstream**: Fire rate climbs with speed, up to +35% at full throttle. | **Prism Refraction Lance**: Core beam into a forward crystal node that splits into 7 chromatic beams plus prism seekers. |
| [**Aether Arc-Lance**](https://aegis.cikinodapz.dev/?ship=aether)<br/><sub>Twin-Prong Arc-Rail Interceptor</sub> | <img src="public/assets/ship_aether.jpg" alt="Aether Arc-Lance concept art" width="180" /> | Hull `125` / Shield `100`<br/>Speed `34` / DMG `1.20x`<br/>Fire rate `1.18x` | **Synapse Chain**: Every 5th combo kill discharges an arc through 3 targets. | **Synapse Rail Convergence**: Tri-beam hyper-rail convergence, 6-target synaptic lightning, rail slugs, and 8 cryo-arc missiles. |
| [**Noctis Vega**](https://aegis.cikinodapz.dev/?ship=noctis)<br/><sub>Vector Defense Interceptor</sub> | <img src="public/assets/ship_noctis.jpg" alt="Noctis Vega concept art" width="180" /> | Hull `115` / Shield `110`<br/>Speed `36` / DMG `1.06x`<br/>Fire rate `1.16x` | **Vector Gate**: Every 6 seconds, the next shot that would hit you is sent back instead. | **Cryo Scissor Convergence**: 1.5s phase invulnerability, quad counter-sweeping cryo-crimson scissor beams, piercing lances, and homing warheads. |

---

## Progression & combat systems

### Weapon evolution (`MK-I` to `MK-VIII`)

Collect Power Cores and weapon crates to raise your weapon tier during a run. Later sectors start with bonus XP so opening waves match your firepower.

| Tier | XP | Name | Unlocks & changes |
| :---: | :---: | :--- | :--- |
| `LV.1` | `0` | MK-I Twin Pulse | Twin plasma pulse blasters |
| `LV.2` | `45` | MK-II Seeker Missiles | Homing AoE missiles (2 per salvo) and faster blasters |
| `LV.3` | `115` | MK-III Triple Spread | Heavy Nova Rocket, 3-way spread, and twin wing blasters |
| `LV.4` | `210` | MK-IV Railgun Lance | Piercing Hyper-Rail Lance and 4-way plasma |
| `LV.5` | `330` | MK-V Tesla Arc Coil | 3D chain-lightning Tesla arcs (3 chains) and quad missiles |
| `LV.6` | `480` | MK-VI Nova Cluster | Explosive Nova Cluster Bombs (4-chain Tesla) and 5-way spread |
| `LV.7` | `670` | MK-VII Combat Drones | 2 autonomous orbital laser drones and faster cooldowns |
| `LV.8` | `900` | MK-VIII Omega Arsenal | 7-way spread, 6-missile salvos, 5-chain Tesla, twin rail, cluster bombs, and drones |

### Overclock Draft (16 modules)

Draft card descriptions and gameplay effects both read from `loadoutStats()` in `src/data/modules.js`.

| Category | Modules |
| :--- | :--- |
| **Arsenal** (5) | Split Warheads, Ricochet Rounds, Wing Escort, Chain Reactor, Rocket Frenzy |
| **Reactor** (4) | Arc Grazer, Kill Chain, Deep Flow, Extended Burn |
| **Defense** (4) | Nanite Salvage, Shield Nova, Point Defense, Second Wind |
| **High Risk** (3) | Glass Cannon, Hot Barrels, Last Stand |

### Threat Levels (I to V)

Rules stack: clearing a sector unlocks Threat I, and each clear opens the next rung for that sector.

| Level | Stacking rule added | Bounty & score |
| :---: | :--- | :---: |
| `I` | Enemies deal +7% damage and have +10% hull per Threat level | `+25%` |
| `II` | Enemies fire 25% faster | `+50%` |
| `III` | Two extra ships join every wave | `+75%` |
| `IV` | Destroyed ships fire a parting shot | `+100%` |
| `V` | Bosses trigger their signature move 70% more often | `+125%` |

---

## 10-sector campaign

| Sector | Name | Danger | Waves | Boss | Signature move | Asteroids | Clear bounty |
| :---: | :--- | :---: | :---: | :--- | :--- | :---: | :---: |
| `01` | Orbital Outpost | `LOW` | 11 | Vanguard Sentinel | Target Lock | No | `+220 CR` |
| `02` | Crimson Belt | `MODERATE` | 10 | Iron Jaw Crusher | Jaw Slam | Yes | `+300 CR` |
| `03` | Amethyst Nebula | `MODERATE+` | 9 | Nebula Wraith | Phase Blink | No | `+390 CR` |
| `04` | Solar Frontier | `ELEVATED` | 10 | Helios Valkyrion | Solar Sweep | Yes | `+480 CR` |
| `05` | Cryo Void | `HIGH` | 10 | Glacier Sovereign | Scramble | No | `+600 CR` |
| `06` | Titan Scrapyard | `HIGH+` | 10 | Colossus Behemoth | Fortress Wall | Yes | `+720 CR` |
| `07` | Plasma Tempest | `SEVERE` | 10 | Tempest Archon | Storm Grid | No | `+860 CR` |
| `08` | Obsidian Rift | `CRITICAL` | 10 | Crimson Reaper | Cross Scythe | Yes | `+1,020 CR` |
| `09` | Quantum Core | `EXTREME` | 10 | Quantum Hydra | Hydra Chorus | No | `+1,250 CR` |
| `10` | Omega Citadel | `APOCALYPSE` | 11 | Omega Leviathan | Omega Collapse | Yes | `+2,000 CR` |

Endless mode (`Infinite Abyss`) cycles escalating waves and bosses indefinitely, with asteroids enabled and Overclock Drafts every three waves.

---

## Controls

First-flight hints appear during Sector 1 until you clear it, and in the Pause menu.

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| Move ship | `WASD` or Arrow keys (optional Mouse Pointer Steering in Settings) | Drag anywhere on screen (auto-offset above finger) |
| Fire | `Space`, `J`, `Z`, or Left Click (optional Auto-Fire in Settings) | Auto-fires while dragging |
| Ultimate | `E`, `Shift`, `Q`, `X`, or Right Click | Tap the Ultimate gauge (bottom-right) |
| Camera view | `C` or HUD `VIEW` button (Tactical / Chase) | Switch in Settings |
| Pick Overclock module | `1`, `2`, `3`, or click | Tap a card |
| Quick retry (result screen) | `R` | Tap Play Again |
| Pause | `Esc` or `P` | Tap Pause (top-right) |

---

## Tech stack & project layout

- **Rendering:** Three.js (`WebGLRenderer`, ACES Filmic tone mapping, procedural canvas textures, instanced projectiles/particles, pooled enemy and pickup meshes)
- **Audio:** Web Audio API procedural synthesizer (`DynamicsCompressorNode`, FM lasers, filtered noise bursts, adaptive BGM)
- **Build & dev:** Custom `esbuild` scripts (`scripts/build.mjs`, `scripts/dev.mjs`), Node built-in test runner (`npm test`), headless balance simulator (`npm run sim`)
- **Hosting & analytics:** Cloudflare Workers Static Assets + Cloudflare D1 (`src/worker.js`, `schema.sql`, `migrations/`)

```text
├── index.html                  # App shell, local @font-face rules, HUD, modals, Open Graph tags
├── schema.sql                  # Fresh D1 schema (visits, events, daily_runs, leaderboard)
├── migrations/                 # One-shot ALTER/CREATE scripts for existing D1 databases
│   ├── 001_events_duration.sql
│   ├── 002_modules_threat_daily.sql
│   └── 003_camera.sql
├── wrangler.jsonc              # Cloudflare Workers, D1 binding, and Static Assets config
├── public/assets/              # Six ship concept images and local Saira variable font + OFL license
├── docs/
│   ├── media/                  # Demo GIF and screenshots used by this README
│   ├── game-feel-analysis.md   # Design plan and balance targets for Phases 1 to 5
│   ├── boss-death-optimization.md
│   └── monetization-roadmap.md
├── scripts/
│   ├── build.mjs               # esbuild production bundle -> dist/
│   ├── dev.mjs                 # Watch build and local dev server on http://localhost:5173
│   └── balance-sim.mjs         # Bot campaign simulator across sectors
├── tests/                      # Unit and integration tests (node --test)
└── src/
    ├── main.js                 # Bootstrap, screen routing, save/telemetry wiring
    ├── worker.js               # /stats dashboard, /api/track, /api/daily, /api/analytics
    ├── audio/SoundEngine.js    # Procedural SFX and adaptive BGM
    ├── data/                   # ships, levels, upgrades, modules, threat, daily, balance
    ├── game/                   # GameEngine, TitleScene, ShipBuilder, *Mesh, WeaponSystem,
    │                           # EnemyManager, BossSignatures, AsteroidField, VFXManager,
    │                           # ThrusterVFX, InstancedBatch, MeshPool, InputManager,
    │                           # Storage, Telemetry, environment/
    ├── ui/                     # UIManager.js, moduleIcons.js
    └── styles/main.css         # Desktop, tablet, and portrait mobile layout
```

---

## Local development & deployment

```bash
# Install dependencies
npm install

# Start local dev server (http://localhost:5173)
npm run dev

# Run unit and worker tests
npm test

# Run the campaign bot balance simulator (~30s)
npm run sim

# Build production bundle into dist/
npm run build

# Deploy to Cloudflare Workers + D1
npx wrangler deploy
```

For existing D1 databases created before newer columns or tables were added, apply the pending file in `migrations/` **before** deploying the Worker:

```bash
npx wrangler d1 execute aegis-starfigter-db --remote --file=migrations/<file>.sql
```

---

<div align="center">
  <sub><a href="https://aegis.cikinodapz.dev">Play AEGIS STARFIGHTER 3D</a> &nbsp;•&nbsp; <a href="https://aegis.cikinodapz.dev/stats">Live Stats</a> &nbsp;•&nbsp; Font: Saira (OFL)</sub>
</div>

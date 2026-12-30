---
description: Always-on project context, architecture, gotchas, and deployment guide for AEGIS STARFIGHTER 3D.
---

# AEGIS STARFIGHTER 3D — Project Memory & Engineering Guide

## 1. Project Identity & Live Infrastructure
- **Game:** `AEGIS STARFIGHTER 3D` — Browser-based 3D deep-space tactical combat shooter (Desktop + Mobile Portrait).
- **Live Game URL:** `https://aegis.cikinodapz.dev` (fallback workers.dev: `https://aegis-starfigter.ext-ompe.workers.dev`)
- **Live Analytics Dashboard:** `https://aegis.cikinodapz.dev/stats`
- **GitHub Repository:** `https://github.com/cikinodapz/aegis-starfighter` (note: Cloudflare Worker & D1 names retain `aegis-starfigter`)
- **Cloudflare Worker Name:** `aegis-starfigter` (configured in `wrangler.jsonc`)
- **Cloudflare D1 Database:** `aegis-starfigter-db` (ID: `876e1d9b-0dfd-4b12-b98a-d5ea8afae462`, binding: `env.DB`)

## 2. User Preferences (Always Respect)
- **Language / Tone:** Communicate casually and clearly in Indonesian when talking to the user; keep in-game UI/copy crisp English sci-fi.
- **No manual score-submission forms / popups:** Analytics must remain **100% automatic & silent** (`Telemetry.track()` -> `/api/track` -> D1 -> `/stats`). Do NOT re-add manual callsign input or leaderboard submission forms unless explicitly asked.
- **Full Desktop & Mobile Support:** Every new UI screen, HUD card, or control MUST be responsive for narrow portrait phones (`max-width: 820px`) without covering the 3D playfield or colliding with top/bottom HUD elements.
- **6 Unlocked Ships Matching Concept Art:**
  - `valkyrie` (**AEGIS VALKYRIE MK-I**, `public/assets/ship_valkyrie.jpg`) — Heavy Assault Striker, Ultimate: `NOVA ORBITAL BARRAGE`.
  - `viper` (**PHANTOM VIPER-X**, `public/assets/ship_viper.jpg`) — Stealth Ion Interceptor, Ultimate: `ION TEMPEST OVERDRIVE`.
  - `sovereign` (**CRIMSON SOVEREIGN**, `public/assets/ship_sovereign.jpg`) — Abyssal Bio-Storm Ravager (glowing crimson lightning-vein armor, demon-jaw vents, towering V-tail fins, violet bio-lightning tendrils, 4 underwing missiles), Ultimate: `ABYSSAL STORM APOCALYPSE`.
  - `lumina` (**LUMINA VEIL GT**, `public/assets/ship_lumina.jpg`): Lyra Vale's pearl induction roadster with a transparent cockpit and twin rear nitro exhausts. Ultimate: `PRISM REFRACTION LANCE`.
  - `aether` (`public/assets/ship_aether.jpg`): Ultimate: `SYNAPSE RAIL CONVERGENCE`.
  - `noctis` (**NOCTIS VEGA**, `public/assets/ship_noctis.jpg`): Ultimate: `CRYO SCISSOR CONVERGENCE`.
  - `PhantomOverdrive.js`, `PhantomVFX.js` and `VectorReversal.js` are former Ultimates that no ship currently equips. They are still tested; keep them for future passives.

## 3. Build, Dev & Deploy Workflow (CRITICAL!)
- **Why `esbuild` instead of Vite:** The local directory name (`Game#1`) contains `#`, which breaks Vite HTML module resolution. **ALWAYS** use the custom esbuild scripts:
  - `npm run dev` → runs `scripts/dev.mjs` (watches `src/` and serves `dist/` on `http://localhost:5173`).
  - `npm run build` → runs `scripts/build.mjs` (outputs `dist/bundle.js`, `dist/bundle.css`, `dist/index.html`, `dist/assets/`).
  - `npm run deploy` → builds `dist/` and runs `npx wrangler deploy`.
- **If `schema.sql` is modified:** Run `npx wrangler d1 execute aegis-starfigter-db --remote --file=schema.sql` before deploying.
- `npm test` runs the unit tests. `npm run sim` plays every sector with bots in about 30 seconds; run it after touching `src/data/balance.js`, `src/data/modules.js`, waves, bosses or weapons. Targets: 15-25% of `average` bot runs lost over 160 runs (`--runs 16 --bots average`), Sector 1 close to 0%.
- **Existing D1 databases:** `CREATE TABLE IF NOT EXISTS` never adds columns. Run new files in `migrations/` once with `npx wrangler d1 execute aegis-starfigter-db --remote --file=migrations/<file>.sql` **before** deploying the worker that uses them.
- **End-of-task checklist for feature updates:** `npm run build` → verify in headless Chrome (no JS errors, check mobile if UI changed) → `npx wrangler deploy` → `git add . && git commit ... && git push origin main`.

## 4. Codebase Architecture
- `index.html`: Shell, Open Graph meta tags, Title Poster, Hangar, 10-Sector Map, Settings, HUD, Pause, Result modals.
- `src/main.js`: Bootstraps `Storage`, `SoundEngine`, `GameEngine`, `UIManager`, and silent `Telemetry`. Any unlocked `?ship=<id>` can be previewed.
- `src/worker.js`: Cloudflare Worker handling `/stats` (live analytics HTML dashboard), `POST /api/track`, `POST /api/daily` (files a Daily Run and returns the pilot's standing), `GET /api/analytics`, and `env.ASSETS.fetch(request)`.
- `src/data/`:
  - `ships.js`: Ship stats, colors, weapon styles, and Ultimates.
  - `levels.js`: 10 escalating sectors (`Orbital Outpost` → `Omega Citadel`), themes, wave formations, and 10 Sector Boss configs.
  - `modules.js`: the 16 Overclock modules, draft timing, and `loadoutStats()`, the only place module numbers live (card text reads it too).
  - `threat.js`: Threat Levels I-V for cleared sectors (rules stack), what unlocks them, and where the "next" button leads.
  - `daily.js`: the seeded Daily Run, the three daily contracts and the standing text. Days roll over at 00:00 UTC. No streaks: a missed day costs nothing.
  - `balance.js`: Flow State, ship passives and every difficulty knob (HP, damage, XP, ult charge, boss HP per sector, par times) plus the rank formula.
  - `upgrades.js`: 8-tier in-run weapon evolution (`MK-I` → `MK-VIII OMEGA ARSENAL`) + 5 permanent Hangar upgrades.
- `src/game/`:
  - `ShipBuilder.js`: Procedural 3D meshes (`buildValkyrieMesh`, `buildViperMesh`, `buildEnemyMesh`, `buildBossMesh` with 5 boss archetypes, `buildPickupMesh`, `buildAsteroidMesh`) + cached canvas brushed-armor textures.
  - `WeaponSystem.js`: Primary spread, side cannons, AoE homing missiles, piercing railguns, 3D chain-lightning Tesla arcs, cluster shrapnel bombs, autonomous wing drones, and ship Ultimates.
  - `EnemyManager.js`: 9 enemy types, wave formations, multi-phase Boss AI (immune on arrival, phases at 66% and 33% HP), and hit-flash handling.
  - `BossSignatures.js`: one scripted move per boss archetype (generator functions, `yield seconds`). The boss takes half damage during it and 1.5x for 2.4 s after.
  - `AsteroidField.js`: rocks on the combat plane that block everyone's fire. The asteroids in `VFXManager.js` are scenery and never collide.
  - `TitleScene.js`: the title poster (chosen ship against a backlit Omega Leviathan). It frames both hulls inside `#title-stage`, so move that element in CSS to recompose the shot. It borrows the engine's lights and must give them back in `hide()`.
  - `VFXManager.js`: Scrolling starfield, nebula sprites, asteroids, explosion particles, shockwaves, Tesla 3D lightning lines, camera shake.
  - `GameEngine.js`: Three.js loop (`preview` | `hangar` | `playing` | `paused` | `draft` | `victory` | `gameover`), portrait FOV & touch offset, collisions, pickups (`weapon`, `missile_pod`, `tesla_coil`, `nova_bomb`, `shield`, `heal`, `ult`, `overdrive`).
  - `InputManager.js`: Keyboard, mouse, and multi-touch (`activeTouchId` tracking).
  - `Storage.js` & `Telemetry.js`: `localStorage` save state and beacon/fetch telemetry.
- `src/audio/SoundEngine.js`: Zero-asset Web Audio API synth with `DynamicsCompressorNode`, layered SFX, combo-scaling kill chimes, and adaptive BGM (`menu` / `combat` / `boss`).
- `src/ui/UIManager.js` & `src/styles/main.css`: UI rendering, instant touch HUD bindings, and desktop/tablet/mobile (`<= 820px`) responsive styles.

## 5. Critical Engineering Gotchas (Do Not Re-introduce!)
1. **Extrusion Z-Axis Convention (`ShipBuilder.js`):** `createExtrudedWing` MUST use `geo.rotateX(Math.PI / 2)` (positive `+90°`), so 2D `[x, z]` points map directly to world `(x, z)` where `-Z` is nose/forward and `+Z` is rear/thrusters. Use `createVerticalFin([z, y])` for vertical tail fins.
2. **Boss Hit-Flash Bug (`EnemyManager.js`):** Never mutate `child.material.emissive.setHex(0xffffff)` directly without per-material original state caching. Always rely on `collectUniqueMaterials(mesh)` caching `_origEmissiveHex` and `_origEmissiveIntensity`.
3. **Mobile Multi-Touch HUD (`InputManager.js` + `UIManager.js`):** Steering tracks a single `activeTouchId` on `#game-canvas`. Interactive HUD controls (`#btn-hud-ult`, `#btn-hud-pause`) MUST listen to `touchstart` + `pointerdown` with `e.stopPropagation()` and debounce, because browser `click` events can be swallowed while another finger is dragging on the canvas.
4. **Instanced fire & pooled hulls:** Bolts, enemy bullets, particles and rings have no `Mesh`; `bullet.mesh` is a plain `{ position, rotation }` drawn by `syncVisuals()`. Regular enemies and pickups come from `MeshPool.js`, so release them instead of disposing. Only boss hulls are disposed.
5. **Hostile fire is always warm:** `threatColor()` in `EnemyManager.js` remaps cool colours, so enemy bullets never look like the player's.
6. **Every exit banks the run:** Anything that leaves a run early must call `abandonRun()` in `main.js`; a hidden tab parks the run in `saveData.pendingRun`.
7. **A draft is part of the run:** check `engine.inRun`, not `mode === 'playing' || 'paused'`, whenever code asks "is a run in progress?".
8. **Never kill or clear inside the bullet loops:** chain effects go through `_queueBlast()` or `pendingArcs` and resolve after `_handleCollisions()`. Clearing bullets mid-loop crashes it.
9. **Flow slows the enemy clock only:** pass `enemyDt` to anything hostile (enemies, waves) and `dt` to the player.
10. **Boss hull movement has one owner:** while `boss.anchored` is set the signature move drives the hull; `_endSignature()` hands it back to the patrol. `boss.arriving` is the only sign that a boss is still flying in, never its z position.
11. **Daily Run randomness is named:** anything that decides waves, bosses or module offers must go through `engine._randomFor(label)`, or pilots stop flying the same run.
12. **Fonts are one local file:** `public/assets/saira.woff2` feeds three families declared in `index.html` (`Aegis Poster`, `Aegis Display`, `Aegis Text`). Do not add Google Fonts links back.
13. **Ships look equal in every menu:** no per-ship button or label styles. The only ship-specific touch is the accent colour under the selected name (`--ship`).

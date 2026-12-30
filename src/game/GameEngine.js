import * as THREE from 'three';
import { CinematicCamera } from './CinematicCamera.js';
import { SectorEnvironmentManager } from './environment/SectorEnvironmentManager.js';
import { getShipById } from '../data/ships.js';
import { getSectorById, SECTORS, ENDLESS_THEME, generateEndlessWave, getEndlessBoss } from '../data/levels.js';
import { BALANCE, BOSS_PHASES, rankRun } from '../data/balance.js';
import { DRAFT, draftModules, getModule, loadoutStats } from '../data/modules.js';
import { randomFrom } from '../data/daily.js';
import { threatStats } from '../data/threat.js';
import { buildPlayerShipMesh } from './ShipBuilder.js';
import { AsteroidField } from './AsteroidField.js';
import { TITLE_THEME, TitleScene } from './TitleScene.js';
import { EXPOSED_DAMAGE } from './BossSignatures.js';
import { enemyMeshes, pickupMeshes } from './MeshPool.js';
import { VFXManager } from './VFXManager.js';
import { WeaponSystem } from './WeaponSystem.js';
import { RETURN_COLOR, VECTOR_REVERSAL } from './VectorReversal.js';
import { ENEMY_TYPES, EnemyManager } from './EnemyManager.js';
import { InputManager } from './InputManager.js';

const BOUNDS = {
  minX: -19.5,
  maxX: 19.5,
  minZ: -17.0,
  maxZ: 15.5
};

const BOSS_KILL_SLOWMO = 0.95;
const DEATH_SLOWMO = 0.8;
const COMBO_WINDOW = 3.8;
const CRITICAL_HULL = 0.3;
const DRAFT_SLOWDOWN = 0.35;
const DRAFT_RAMP = 0.8;

const hullBox = new THREE.Box3();
const partBox = new THREE.Box3();

/** Measures solid parts only: plumes, beams and hidden Ultimate rigs would inflate the box. */
function hullHalfSpan(mesh) {
  hullBox.makeEmpty();
  mesh.updateWorldMatrix(true, true);
  mesh.traverseVisible((part) => {
    if (!part.isMesh || [].concat(part.material).some((mat) => mat.transparent)) return;
    part.geometry.computeBoundingBox();
    hullBox.union(partBox.copy(part.geometry.boundingBox).applyMatrix4(part.matrixWorld));
  });
  return Math.max(hullBox.max.x - mesh.position.x, mesh.position.x - hullBox.min.x);
}

export class GameEngine {
  constructor(canvas, sound, callbacks = {}) {
    this.canvas = canvas;
    this.sound = sound;
    this.callbacks = callbacks;

    this.mode = 'preview'; // 'preview' | 'hangar' | 'playing' | 'paused' | 'draft' | 'victory' | 'gameover'
    this.elapsed = 0;
    this.lastFrameTime = performance.now();
    this.hudEmitTimer = 0;

    // Three.js Core
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x060b1c, 0.0055);

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.1,
      300
    );
    this.camera.position.set(0, 32, 28);
    this.camera.lookAt(0, 0, -5);
    this.cameraMode = 'tactical';
    this.combatCamera = this.camera.clone();
    this.cinematicCamera = new CinematicCamera();
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.combatCameraTarget = new THREE.Vector3();
    this.chaseDrag = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    // Lighting (rich 3-point + hemisphere studio space lighting so metallic hulls & bosses gleam!)
    this.ambientLight = new THREE.AmbientLight(0x6688bb, 1.15);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xaad8ff, 0x1e2240, 1.15);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xeef8ff, 2.5);
    this.dirLight.position.set(16, 36, 20);
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x38a2ff, 1.35);
    this.rimLight.position.set(-20, 14, -22);
    this.scene.add(this.rimLight);

    this.title = new TitleScene(this.scene, {
      ambient: this.ambientLight,
      hemi: this.hemiLight,
      dir: this.dirLight,
      rim: this.rimLight
    }, document.getElementById('title-stage'));

    // Subsystems
    this.vfx = new VFXManager(this.scene);
    this.sectorEnvironment = new SectorEnvironmentManager(this.scene);
    this.weapons = new WeaponSystem(this.scene, this.sound, this.vfx);
    this.enemies = new EnemyManager(this.scene, this.sound, this.vfx);
    this.enemies.onSignature = (stage, boss) => this._onBossSignature(stage, boss);
    this.asteroids = new AsteroidField(this.scene, this.vfx);
    this.input = new InputManager(this.canvas);
    this.input.cameraCallback = () => this.callbacks.onToggleCamera?.();
    this.input.pauseCallback = () => {
      if (this.mode === 'playing') {
        this.pause();
      } else if (this.mode === 'paused') {
        this.resume();
      }
    };

    // Player state
    this.playerMesh = null;
    this.playerShieldDome = null;
    this.playerPos = new THREE.Vector3(0, 0, 10);
    this.playerVel = new THREE.Vector3();
    this.shipDef = getShipById('valkyrie');
    this.saveData = null;

    this.hp = 140;
    this.maxHp = 140;
    this.shield = 75;
    this.maxShield = 75;
    this.shieldRegenDelay = 0;
    this.invulnTimer = 0;

    this.ultCharge = 35; // Start with partial charge so player sees the bar alive
    this.ultCooldown = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.kills = 0;
    this.creditsEarned = 0;
    this.damageTaken = 0;
    this.maxCombo = 0;
    this.runTime = 0;

    // Game juice timers
    this.bossSlowMoTimer = 0;
    this.deathTimer = 0;
    this.hitstopTimer = 0;
    this.hitstopCooldown = 0;
    this.ultGuardTimer = 0;
    this.heartbeatTimer = 0;
    this.grazeTextTimer = 0;
    this.dmgTextTimer = 0;
    this._resetLoadout();
    this._setTerms();

    // Sector wave controller
    this.currentSector = getSectorById(1);
    this.isEndless = false;
    this.endlessWave = 0;
    this.endlessBossCycle = 0;
    this.endlessAmbushTimer = 0;
    this.lastEndlessBossName = '';
    this.currentDifficulty = 1;
    this.waveIndex = 0;
    this.waveTimer = 1.2;
    this.bossWarningTimer = 0;
    this.bossSpawned = false;
    this.victoryDelayTimer = 0;

    // Pickups
    this.pickups = [];

    // Preview demo state
    this.previewFireTimer = 1.4;
    this.hangarOrbitAngle = 0.5;
    this.hangarDragging = false;
    this.hangarLastX = 0;

    const turntable = document.querySelector('.hangar-center-spacer');
    this.hangarViewport = turntable;
    turntable.addEventListener('pointerdown', (e) => {
      if (this.mode === 'hangar') {
        this.hangarDragging = true;
        this.hangarLastX = e.clientX;
        turntable.setPointerCapture(e.pointerId);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (this.mode === 'hangar' && this.hangarDragging && turntable.hasPointerCapture(e.pointerId)) {
        const dx = e.clientX - this.hangarLastX;
        this.hangarLastX = e.clientX;
        this.hangarOrbitAngle += dx * 0.012;
      }
    });
    turntable.addEventListener('lostpointercapture', () => {
      this.hangarDragging = false;
    });

    // Resize listener + initial responsive FOV calibration
    this.isPortrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.95;
    this._onResize();
    window.addEventListener('resize', () => this._onResize());

    // Initial setup for preview mode
    this.vfx.applyTheme(this.currentSector.theme);
    this._spawnPlayerMesh('valkyrie');
    this.weapons.reset(this.shipDef, 0);
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.isPortrait = aspect < 0.95;
    this.camera.aspect = aspect;
    // Keep horizontal arena fully visible on narrow portrait phones while preserving crisp 52deg FOV on desktop
    this.camera.fov = this.isPortrait
      ? THREE.MathUtils.clamp(52 / Math.pow(aspect, 0.48), 58, 78)
      : 52;
    this.combatCamera.aspect = aspect;
    this.combatCamera.fov = this.camera.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.mode === 'hangar') this.hangarViewWidth = this.hangarViewport.clientWidth;
    if (this.inRun) this._updateCombatCamera(0, true);
    this._refreshEnvironmentQuality();
  }

  /** A run is in progress, whether or not time is moving. */
  get inRun() {
    return this.mode === 'playing' || this.mode === 'paused' || this.mode === 'draft';
  }

  /** Builds enemy hulls, textures and shaders one type at a time on the title screen, not mid-dogfight. */
  prewarm(types = [...ENEMY_TYPES]) {
    if (this.inRun) return;
    if (types.length === 0) {
      // Bolts, sparks and hostile fire draw nothing yet, so their shaders would otherwise compile on the first shot.
      this.renderer.compile(this.scene, this.camera);
      return;
    }
    const mesh = enemyMeshes.acquire(types.shift());
    this.renderer.compile(mesh, this.camera, this.scene);
    mesh.traverse((part) => {
      for (const slot of ['map', 'emissiveMap']) if (part.material?.[slot]) this.renderer.initTexture(part.material[slot]);
    });
    enemyMeshes.release(mesh);
    setTimeout(() => this.prewarm(types), 60);
  }

  applySettings(settings) {
    if (!settings) return;
    this.settings = settings;
    this.setCombatCamera(settings.cameraMode);
    const pr =
      settings.graphics === 'low'
        ? 1
        : settings.graphics === 'medium'
          ? Math.min(window.devicePixelRatio || 1, 1.5)
          : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.vfx.setGraphicsQuality(settings.graphics);
    this._refreshEnvironmentQuality();
  }

  _compactEnvironment() { return this.isPortrait || window.innerWidth <= 820; }

  _refreshEnvironmentQuality() {
    if (!this.sectorEnvironment.active) return;
    this.sectorEnvironment.setQuality(this.settings?.graphics, this._compactEnvironment());
    this._updateSectorEnvironment(0);
  }

  _updateSectorEnvironment(dt) {
    // Environment stages were authored for five waves; map longer sectors onto the same arc.
    const stage = this.waveIndex * 5 / Math.max(1, this.currentSector.waves.length);
    this.sectorEnvironment.update(dt, stage, this.bossWarningTimer > 0 || this.bossSpawned,
      this.isPortrait, this.reducedMotion.matches, this.enemies.boss?.mesh.position);
  }

  _clearSectorEnvironment() {
    if (!this.sectorEnvironment.active) return;
    this.sectorEnvironment.dispose();
    this.vfx.setCinematicAmbient(false);
  }

  setCombatCamera(mode) {
    const next = mode === 'chase' ? 'chase' : 'tactical';
    if (this.cameraMode === next) return;
    this.cameraMode = next;
    if (this.input.pointerActive) this._anchorCameraDrag(this.input.pointerNdcX, this.input.pointerNdcY);
    if (this.inRun) this._updateCombatCamera(0, true);
  }

  _anchorCameraDrag(ndcX, ndcY) {
    this.chaseDrag = {
      gesture: this.input.touchGesture,
      x: this.playerPos.x,
      z: this.playerPos.z,
      ndcX,
      ndcY
    };
  }

  _updateCombatCamera(dt, snap = false) {
    const { x, z } = this.playerPos;
    const chase = this.cameraMode === 'chase';
    const shake = snap ? { x: 0, y: 0 } : this.vfx.getShakeOffset(dt, this.settings?.screenShake !== false);
    const target = this.combatCameraTarget;
    const camera = this.combatCamera;

    if (chase) {
      const tanFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const distance = Math.max(16.5, 7.8 / (tanFov * camera.aspect));
      const height = distance * (this.isPortrait ? 0.79 : 0.58);
      target.set(x * 0.86 + shake.x * 0.42, height + shake.y * 0.45, z + distance);
      camera.position.lerp(target, snap ? 1 : 1 - Math.exp(-12 * dt));

      // Keep the stern in the lower third of the frame and the enemy lane ahead of it.
      const pitch = Math.atan2(height, distance) - Math.atan(tanFov * 0.35);
      const lookAhead = height / Math.tan(pitch);
      camera.lookAt(camera.position.x * 0.92, camera.position.y - height, camera.position.z - lookAhead);
    } else {
      target.set(x * (this.isPortrait ? 0.34 : 0.24) + shake.x,
        (this.isPortrait ? 43.5 : 33.5) + shake.y, (this.isPortrait ? 33.0 : 27.5) + z * 0.12);
      camera.position.lerp(target, snap ? 1 : Math.min(1, dt * 8));
      camera.lookAt(x * (this.isPortrait ? 0.2 : 0.14), 0, -5.5);
    }
    this.cinematicCamera.apply(this.camera, camera, this.weapons.phantomOverdrive,
      this.playerPos, this.isPortrait, this.reducedMotion.matches, shake);
  }

  skipUltimateCamera() {
    const phantom = this.weapons.phantomOverdrive;
    if (this.reducedMotion.matches || !phantom || !this.cinematicCamera.skip(phantom.age)) return false;
    this._emitHud(true);
    return true;
  }

  _spawnPlayerMesh(shipId) {
    this.weapons.releasePhantom();
    if (this.camera.fov !== this.combatCamera.fov) {
      this.camera.fov = this.combatCamera.fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.mode === 'hangar') {
      if (shipId === 'noctis') this.hangarOrbitAngle = Math.PI - .65;
      else if (shipId === 'lumina' || shipId === 'aether') this.hangarOrbitAngle = .62;
    }
    if (this.playerMesh && this.playerMeshId === getShipById(shipId).id) {
      // Same hull: keep it. Rebuilding would recompile its shaders and stall every retry.
      this.shipDef = getShipById(shipId);
      this.playerHull.visible = true;
      this.playerMesh.position.copy(this.playerPos);
      this.playerShieldDome.material.opacity = 0;
      return;
    }
    if (this.playerMesh) {
      this.scene.remove(this.playerMesh);
      const resources = new Set();
      this.playerMesh.traverse((part) => {
        if (part.geometry) resources.add(part.geometry);
        if (Array.isArray(part.material)) part.material.forEach((mat) => resources.add(mat));
        else if (part.material) resources.add(part.material);
      });
      // Armor textures are shared by the fleet; only release the outgoing instance's resources.
      for (const resource of resources) resource.dispose();
    }
    this.shipDef = getShipById(shipId);
    this.playerMesh = buildPlayerShipMesh(this.shipDef.id);
    this.playerMeshId = this.shipDef.id;
    // Blinking hides this inner hull, never the lights: a changing light count recompiles every lit shader mid-fight.
    this.playerHull = new THREE.Group();
    for (const part of [...this.playerMesh.children]) if (!part.isLight) this.playerHull.add(part);
    this.playerMesh.add(this.playerHull);
    this.playerMesh.position.copy(this.playerPos);
    this.scene.add(this.playerMesh);

    // Half the wingspan, so the title camera can fit any hull.
    this.playerHull.rotation.set(0, 0, 0);
    this.playerHalfSpan = hullHalfSpan(this.playerMesh);

    // Subtle energy hit-shield shell on player
    this.playerShieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 18, 12),
      new THREE.MeshBasicMaterial({
        color: this.shipDef.colors.accentGlow,
        transparent: true,
        opacity: 0,
        wireframe: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.playerHull.add(this.playerShieldDome);
  }

  setPreviewShip(shipId) {
    this._spawnPlayerMesh(shipId);
    this.weapons.shipDef = this.shipDef;
  }

  /** The title poster. Sector and Daily screens use enterPreview() instead. */
  enterTitle(shipId) {
    this.enterPreview(shipId);
    this._applySectorTheme(TITLE_THEME);
    this.vfx.setCinematicAmbient(true);
    this.title.show();
  }

  _leaveTitle() {
    if (!this.title.active) return;
    this.title.hide();
    this.vfx.setCinematicAmbient(false);
  }

  enterPreview(shipId, sectorId = 1) {
    this._leaveTitle();
    this._clearSectorEnvironment();
    this.asteroids.reset();
    this.mode = 'preview';
    this.enemies.clearAll();
    this._clearPickups();
    this.vfx.clearEffects();

    const sector = getSectorById(sectorId);
    this._applySectorAtmosphere(sector);
    this.playerPos.set(0, 0, 2);
    this._spawnPlayerMesh(shipId);
    this.weapons.reset(this.shipDef, 0);
    this.sound.setBGMMode('menu');
  }

  enterHangar(shipId) {
    if (this.title.active) this._applySectorAtmosphere(this.currentSector);
    this._leaveTitle();
    this._clearSectorEnvironment();
    this.asteroids.reset();
    this.mode = 'hangar';
    this.hangarViewWidth = this.hangarViewport.clientWidth;
    this.enemies.clearAll();
    this.weapons.clearProjectiles();
    this.weapons.clearDrones();
    this.weapons.clearUltBeams();
    this._clearPickups();
    this.playerPos.set(0, 0, 0);
    this._spawnPlayerMesh(shipId);
    this.playerMesh.rotation.set(0, 0, 0);
    this.sound.setBGMMode('menu');
  }

  startSector(sectorId, saveData, { cinematicEnvironment = false, threat = 0 } = {}) {
    this._resetRunState(saveData);
    this._setTerms(threat);
    this.isEndless = false;
    this.currentSector = getSectorById(sectorId);
    this.currentDifficulty = this.currentSector.difficulty;
    this.weapons.reset(this.shipDef, BALANCE.startXp[this.currentSector.id]);
    const loaded = cinematicEnvironment && this.currentSector.id === 1 && this.sectorEnvironment.load(this.currentSector.id, true,
      this.settings?.graphics, this._compactEnvironment());
    this.vfx.setCinematicAmbient(loaded);
    this._applySectorTheme(this.currentSector.theme);

    this.waveIndex = 0;
    this.waveTimer = this.currentSector.waves[0]?.delay || 1.2;
    this.asteroids.reset(BALANCE.asteroids.interval[this.currentSector.id]);
    this.draftWaves = DRAFT.campaign.map((share) => Math.ceil(this.currentSector.waves.length * share));
    this._updateSectorEnvironment(0);

    this.mode = 'playing';
    this._updateCombatCamera(0, true);
    this.sound.init();
    this.sound.setBGMMode('combat');
    this._emitHud(true);
  }

  /** `daily` ({ day, modules }) seeds waves, bosses and module offers, so every pilot flies the same run. */
  startEndless(saveData, { daily = null } = {}) {
    this._resetRunState(saveData);
    this._setTerms(0, daily);
    this.isEndless = true;
    this.endlessWave = 0;
    this.endlessBossCycle = 0;
    this.endlessAmbushTimer = 0;
    this.lastEndlessBossName = '';
    this.currentDifficulty = 3.5;
    this.weapons.reset(this.shipDef, BALANCE.startXp.endless);
    this.currentSector = {
      id: 0,
      name: daily ? 'DAILY RUN' : 'INFINITE ABYSS',
      subtitle: 'Endless Survival // Tier 1',
      difficulty: 3.5,
      rewardCredits: 180,
      waves: [],
      boss: null,
      theme: ENDLESS_THEME
    };
    this._applySectorTheme(ENDLESS_THEME);

    this.waveIndex = 0;
    this.waveTimer = 1.0;
    this.draftWaves = [DRAFT.endlessEvery];
    this.asteroids.reset(BALANCE.asteroids.interval.endless);
    for (const id of daily?.modules ?? []) this.installModule(id);

    this.mode = 'playing';
    this._updateCombatCamera(0, true);
    this.sound.init();
    this.sound.setBGMMode('combat');
    this._emitHud(true);
  }

  _resetRunState(saveData) {
    this._leaveTitle();
    this._clearSectorEnvironment();
    this.saveData = saveData;
    this.settings = saveData.settings;
    this.applySettings(saveData.settings);

    this.enemies.clearAll();
    this._clearPickups();
    this.vfx.clearEffects();
    this.input.reset();
    this.chaseDrag = null;

    this.shipDef = getShipById(saveData.selectedShipId);
    const up = saveData.upgrades || {};
    this.baseHull = this.shipDef.stats.hp + (up.hull || 0) * 20;
    this.baseShield = this.shipDef.stats.shield + (up.shield || 0) * 18;
    this.maxHp = this.baseHull;
    this.hp = this.maxHp;
    this.maxShield = this.baseShield;
    this.shield = this.maxShield;
    this.shieldRegenDelay = 0;
    this.invulnTimer = 1.5;

    this.moveSpeed = this.shipDef.stats.speed * (1 + (up.thrusters || 0) * 0.06);
    this.permanentDamageMult = 1 + (up.weapons || 0) * 0.1;
    this.ultChargeMult = this.shipDef.stats.ultChargeRate * (1 + (up.reactor || 0) * 0.14);

    this.weapons.reset(this.shipDef, 0);
    this._resetLoadout();

    this.playerPos.set(0, 0, 10.5);
    this.playerVel.set(0, 0, 0);
    this._spawnPlayerMesh(this.shipDef.id);
    this.playerMesh.rotation.set(0, 0, 0);

    this.ultCharge = 25;
    this.ultCooldown = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.kills = 0;
    this.creditsEarned = 0;
    this.damageTaken = 0;
    this.maxCombo = 0;
    this.runTime = 0;
    this.bossSlowMoTimer = 0;
    this.deathTimer = 0;
    this.hitstopTimer = 0;
    this.hitstopCooldown = 0;
    this.ultGuardTimer = 0;
    this.heartbeatTimer = 0;
    this._lastWaveHadBoss = false;
    this.sound.setCritical(false);
    this.sound.setFlow(false);
    this.grazeTextTimer = 0;
    this.dmgTextTimer = 0;

    this.bossWarningTimer = 0;
    this.bossSpawned = false;
    this.victoryDelayTimer = 0;
  }

  /** The conditions of this run: its Threat Level, and the day whose seed it follows. */
  _setTerms(threat = 0, daily = null) {
    this.threat = threatStats(threat);
    this.enemies.rules = this.threat;
    this.daily = daily;
  }

  /** Random stream for one decision. Named rather than shared, so play style cannot shift what comes later in a Daily Run. */
  _randomFor(label) {
    return this.daily ? randomFrom(`${this.daily.day}:${label}`) : Math.random;
  }

  _resetLoadout() {
    this.modules = {};
    this.loadout = loadoutStats();
    this.draftWaves = [];
    this.draftOptions = [];
    this.draftLead = 0;
    this.draftRamp = 0;

    this.flow = 0;
    this.flowIdle = 0;
    this.flowTimer = 0;
    this.flowTrailTimer = 0;
    this.tally = { grazes: 0, flows: 0, drafts: 0, asteroids: 0, turrets: 0, bosses: 0, signatures: 0 };
    this.enemyTime = 1;

    this.blasts = [];
    this.pendingArcs = [];
    this.pointDefenseTimer = 0;
    this.shieldNovaArmed = true;
    this.secondWindUsed = false;
    this.gateTimer = 0;
  }

  /** Slows the fight to a stop, then hands the player three modules. */
  _beginDraft() {
    this.draftOptions = draftModules(this.modules, this._randomFor(`draft:${this.tally.drafts}`));
    if (this.draftOptions.length > 0) this.draftLead = DRAFT_SLOWDOWN;
  }

  _openDraft() {
    this.mode = 'draft';
    this.sound.stopPhantomCue();
    this.sound.playDraft();
    this.callbacks.onDraft?.(this.draftOptions, this.modules);
  }

  /** Installs one of the offered modules and eases time back in. */
  pickModule(id) {
    if (this.mode !== 'draft' || !this.draftOptions.some((module) => module.id === id)) return false;
    this.draftOptions = [];
    this.tally.drafts++;
    this.installModule(id);
    this.mode = 'playing';
    this.lastFrameTime = performance.now();
    this.draftRamp = DRAFT_RAMP;
    this.invulnTimer = Math.max(this.invulnTimer, 0.9);
    this.input.ultimateRequested = false;
    this.sound.playPickup(true);
    this.vfx.spawnShockwave(this.playerPos, this.shipDef.colors.accentGlow, 9);
    this.callbacks.onFloatText?.(`${getModule(id).name} ONLINE`, 'upgrade', this._getPlayerScreenPercent());
    this._emitHud(true);
    return true;
  }

  installModule(id) {
    this.modules[id] = (this.modules[id] || 0) + 1;
    this.loadout = loadoutStats(this.modules);
    this.weapons.loadout = this.loadout;
    this.maxHp = Math.round(this.baseHull * this.loadout.hull);
    this.maxShield = Math.round(this.baseShield * this.loadout.shield);
    this.hp = Math.min(this.hp, this.maxHp);
    this.shield = Math.min(this.shield, this.maxShield);
    if (id === 'split_warheads') this.weapons.bonusMissiles = Math.min(4, this.weapons.bonusMissiles + 1);
  }

  _applySectorTheme(theme) {
    this.scene.background = new THREE.Color(theme.bgTop);
    this.scene.fog.color.set(theme.bgBottom);
    this.ambientLight.color.setHex(theme.ambientColor);
    this.dirLight.color.setHex(theme.dirLightColor);
    this.rimLight.color.setHex(theme.nebulaPrimary);
    this.vfx.applyTheme(theme);
  }

  _applySectorAtmosphere(sector) {
    this._applySectorTheme(sector.theme);
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.sound.stopPhantomCue();
    this.callbacks.onPauseChange?.(true);
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.lastFrameTime = performance.now();
    this.weapons.phantomOverdrive?.resumeSound();
    this.callbacks.onPauseChange?.(false);
  }

  triggerUltimateFromUI() {
    if (this.mode !== 'playing') return;
    this._tryActivateUltimate();
  }

  _gainUlt(amount) {
    if (this.weapons.ultActive || this.ultCooldown > 0) return;
    this.ultCharge = Math.min(100, this.ultCharge + amount * this.ultChargeMult);
  }

  _tryActivateUltimate() {
    if (this.deathTimer > 0) return false;
    if (this.ultCharge < 100 || this.weapons.ultActive || this.ultCooldown > 0) return false;
    const { ultimate } = this.shipDef;
    const isPhantom = ultimate.type === 'phantom_overdrive';
    const isReversal = ultimate.type === VECTOR_REVERSAL.type;
    if ((isPhantom || isReversal) && this.victoryDelayTimer > 0) return false;
    this.ultCharge = 0;
    this.ultCooldown = ultimate.cooldown || 0;
    this.cinematicCamera.reset();
    if (isReversal) {
      this.shield = Math.min(this.maxShield, this.shield + VECTOR_REVERSAL.activationShield);
    } else if (!isPhantom) {
      this.ultGuardTimer = Math.min(ultimate.duration, BALANCE.ultInvuln);
      this.invulnTimer = Math.max(this.invulnTimer, this.ultGuardTimer);
      this.enemies.clearEnemyBullets();
    }
    const graphics = this.settings?.graphics || 'high';
    const quality = this.isPortrait && graphics === 'high' ? 'medium' : graphics;
    this.weapons.activateUltimate(this.playerPos, this.enemies.enemies, this.playerMesh, quality, this.reducedMotion.matches);
    const subtitle = isPhantom ? `${this.shipDef.pilot.toUpperCase()} // REACTOR ONLINE`
      : isReversal ? 'FRONTAL COUNTERFIRE FIELD ONLINE' : 'ULTIMATE UNLEASHED!';
    const compactBossHud = isReversal && this.isPortrait && this.enemies.boss;
    if (!compactBossHud) {
      this.callbacks.onBanner?.(ultimate.name, subtitle, isPhantom ? 'phantom' : 'ult');
    }
    this._emitHud(true);
    return true;
  }

  _clearPickups() {
    for (const p of this.pickups) this._retirePickup(p);
    this.pickups = [];
  }

  _retirePickup(pickup) {
    this.scene.remove(pickup.mesh);
    pickupMeshes.release(pickup.mesh);
  }

  _spawnPickup(pos, forcedType = null) {
    let type = forcedType;
    if (!type) {
      const r = Math.random();
      if (r < 0.32) type = 'weapon';
      else if (r < 0.43) type = 'missile_pod';
      else if (r < 0.53) type = 'nova_rocket';
      else if (r < 0.62) type = 'tesla_coil';
      else if (r < 0.70) type = 'nova_bomb';
      else if (r < 0.80) type = 'ult';
      else if (r < 0.88) type = 'shield';
      else if (r < 0.94) type = 'heal';
      else type = 'overdrive';
    }
    const mesh = pickupMeshes.acquire(type);
    mesh.position.set(pos.x, 0, pos.z);
    this.scene.add(mesh);
    this.pickups.push({
      type,
      mesh,
      vx: (Math.random() - 0.5) * 3.5,
      vz: 6.2 + Math.random() * 2.0,
      age: 0
    });
  }

  _animateThrusters(boostAmount = 1.0, dt = 0.016) {
    const playing = this.mode === 'playing';
    const drive = playing && this.weapons.overdriveTimer > 0 ? Math.max(boostAmount, 1.7) : boostAmount;
    const phantom = this.weapons.phantomOverdrive;
    this.playerMesh?.userData.updateSystems?.(this.elapsed, playing && this.weapons.ultActive,
      drive, playing && this.weapons.ultActive ? (phantom?.power ?? 1.0) : 0);
    if (this.playerMesh?.userData?.flames) {
      for (const flame of this.playerMesh.userData.flames) {
        const flicker = 0.82 + Math.random() * 0.38;
        flame.scale.set(1.0, 1.0, boostAmount * flicker);
      }
    }
    if (this.playerMesh?.userData?.tipFlares) {
      for (const f of this.playerMesh.userData.tipFlares) {
        const s = 0.78 + Math.random() * 0.55;
        f.scale.setScalar(s);
      }
    }
    const rig = this.playerMesh?.userData?.lightningRig;
    if (rig) {
      rig.timer -= dt;
      if (rig.timer <= 0) {
        rig.timer = 0.045 + Math.random() * 0.035;
        let activeCount = 0;
        for (let i = 0; i < rig.bolts.length; i++) {
          const bolt = rig.bolts[i];
          // Randomly crackle 3-5 arcs at once so it behaves like authentic restless electric discharge!
          const show = Math.random() < 0.62 || (i < 2 && Math.random() < 0.82);
          bolt.outerLine.visible = show;
          bolt.coreLine.visible = show;
          if (!show) continue;
          activeCount++;

          const pos = bolt.geo.attributes.position;
          const segs = bolt.segments;
          for (let s = 0; s <= segs; s++) {
            const t = s / segs;
            let x = THREE.MathUtils.lerp(bolt.a.x, bolt.b.x, t);
            let y = THREE.MathUtils.lerp(bolt.a.y, bolt.b.y, t);
            let z = THREE.MathUtils.lerp(bolt.a.z, bolt.b.z, t);
            if (s > 0 && s < segs) {
              // Bell-curve envelope so lightning stays pinned at anchor tips and forks wildly in the middle
              const env = Math.sin(t * Math.PI);
              const j = bolt.jag * env;
              x += (Math.random() - 0.5) * 2.0 * j;
              y += (Math.random() - 0.35) * 1.8 * j;
              z += (Math.random() - 0.5) * 1.6 * j;
            }
            pos.setXYZ(s, x, y, z);
          }
          pos.needsUpdate = true;
          const flash = 0.6 + Math.random() * 0.4;
          bolt.outerMat.opacity = flash;
          bolt.coreMat.opacity = flash;
        }
        if (rig.stormLight) {
          rig.stormLight.intensity = 1.2 + activeCount * 0.55 + Math.random() * 0.8;
        }
      }
    }
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.mode === 'paused' || this.mode === 'draft') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Real-time juice cooldowns + dramatic Boss Kill Slow-Motion!
    if (this.grazeTextTimer > 0) this.grazeTextTimer = Math.max(0, this.grazeTextTimer - rawDt);
    if (this.dmgTextTimer > 0) this.dmgTextTimer = Math.max(0, this.dmgTextTimer - rawDt);

    const timeScale = this._timeScale(rawDt);
    const dt = rawDt * timeScale;

    this.elapsed += dt;

    if (this.mode === 'preview') {
      this._updatePreview(dt);
    } else if (this.mode === 'hangar') {
      this._updateHangar(dt);
    } else if (this.mode === 'playing') {
      if (this.deathTimer > 0) this._updateDying(rawDt, dt);
      else this._updatePlaying(dt);
    } else {
      // victory or gameover gentle drift
      this.vfx.update(dt, 0.5);
      this.asteroids.update(dt);
      this._animateThrusters(0.7, dt);
      if (this.playerMesh && this.mode === 'victory') {
        this.playerMesh.position.z -= 12 * dt;
        this.playerMesh.rotation.z = Math.sin(this.elapsed * 2) * 0.2;
      }
    }

    this._syncVisuals();
    this.renderer.render(this.scene, this.camera);
  }

  _syncVisuals() {
    this.vfx.syncVisuals();
    this.weapons.syncVisuals();
    this.enemies.syncVisuals();
    this.asteroids.syncVisuals();
  }

  /** Hitstop, death and boss-kill slow motion. Timers run on real time so they always last as long as authored. */
  _timeScale(rawDt) {
    this.hitstopCooldown = Math.max(0, this.hitstopCooldown - rawDt);
    if (this.mode !== 'playing') return 1;
    if (this.deathTimer > 0) return 0.22;
    if (this.draftLead > 0) {
      this.draftLead -= rawDt;
      if (this.draftLead <= 0) this._openDraft();
      return Math.max(0.02, this.draftLead / DRAFT_SLOWDOWN);
    }
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      return 0.04;
    }
    if (this.bossSlowMoTimer > 0) {
      this.bossSlowMoTimer = Math.max(0, this.bossSlowMoTimer - rawDt);
      const progress = 1 - this.bossSlowMoTimer / BOSS_KILL_SLOWMO;
      return 0.16 + 0.84 * progress ** 3;
    }
    if (this.draftRamp > 0) {
      // Long enough to find the ship again and put a thumb back on the screen.
      this.draftRamp = Math.max(0, this.draftRamp - rawDt);
      return 1 - 0.75 * (this.draftRamp / DRAFT_RAMP);
    }
    return 1;
  }

  /** Freezes the action for a few frames on heavy hits. Rate limited, or MK-VIII would turn into a slideshow. */
  _hitstop(seconds) {
    if (this.hitstopCooldown > 0) return;
    this.hitstopTimer = seconds;
    this.hitstopCooldown = 0.35;
  }

  _updateTitle(dt) {
    this.vfx.update(dt, 1.15);
    this._animateThrusters(1.25, dt);
    this.title.frame(this.camera, this.playerMesh, this.playerHalfSpan, this.elapsed, this.reducedMotion.matches);
  }

  _updatePreview(dt) {
    if (this.title.active) {
      this._updateTitle(dt);
      return;
    }
    this.vfx.update(dt, 1.15);

    // Dynamic cinematic space cruise for the landing preview
    const targetX = Math.sin(this.elapsed * 0.72) * 5.2;
    const targetY = Math.sin(this.elapsed * 1.15) * 0.75;
    const targetZ = 2.0 + Math.cos(this.elapsed * 0.55) * 2.2;

    const dx = targetX - this.playerPos.x;
    this.playerPos.set(targetX, targetY, targetZ);
    this.playerMesh.position.copy(this.playerPos);
    this.playerMesh.rotation.z = THREE.MathUtils.lerp(this.playerMesh.rotation.z, -dx * 1.8, dt * 4);
    this.playerMesh.rotation.x = Math.sin(this.elapsed * 0.9) * 0.08;
    this.playerMesh.rotation.y = Math.sin(this.elapsed * 0.4) * 0.14;
    this._animateThrusters(1.25, dt);

    // Heroic angled 3/4 preview camera — centered nicely in the open space window on portrait phones!
    if (this.shipDef.id === 'noctis') {
      // Keep the nose, smoked canopy and swept outboard blades in the same shot.
      const angle = 0.56 + Math.sin(this.elapsed * 0.32) * 0.11;
      const radius = this.isPortrait ? Math.max(9.6, 5.1 / this.camera.aspect) : 9.8;
      this.camera.position.set(targetX - Math.sin(angle) * radius, targetY + radius * 0.52, targetZ - Math.cos(angle) * radius);
      this.camera.lookAt(targetX, targetY, targetZ);
      this.camera.rotateX(this.isPortrait ? -0.2 : -0.04);
      this.camera.rotateY(Math.atan((this.isPortrait ? -0.066 : 0.15) * this.camera.aspect));
    } else if (this.shipDef.id === 'lumina') {
      // Keep Lyra and the near induction rim in view instead of following the exhaust.
      const angle = 0.76 + Math.sin(this.elapsed * 0.32) * 0.14;
      const radius = this.isPortrait ? Math.max(8.4, 4.5 / this.camera.aspect) : 9.1;
      this.camera.position.set(targetX - Math.sin(angle) * radius, targetY + 3.6, targetZ - Math.cos(angle) * radius);
      this.camera.lookAt(targetX, targetY + 0.25, targetZ);
      this.camera.rotateX(this.isPortrait ? -0.25 : -0.06);
      if (!this.isPortrait) this.camera.rotateY(Math.atan(0.15 * this.camera.aspect));
    } else if (this.isPortrait) {
      const camX = Math.sin(this.elapsed * 0.45) * 2.2;
      const camY = 5.4 + Math.cos(this.elapsed * 0.45) * 0.5;
      const camZ = 10.6;
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), dt * 3);
      // Look slightly downward in screen space so the ship sits in the upper-middle open gap above the mobile buttons
      this.camera.lookAt(this.playerPos.x * 0.5, this.playerPos.y - 4.8, this.playerPos.z - 2.2);
    } else {
      const camX = -3.6 + Math.sin(this.elapsed * 0.38) * 2.2;
      const camY = 4.6 + Math.cos(this.elapsed * 0.45) * 0.7;
      const camZ = 9.4;
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), dt * 3);
      this.camera.lookAt(this.playerPos.x - 1.1, this.playerPos.y, this.playerPos.z - 2.6);
    }

    // Occasional stylish preview pulse bolts
    this.previewFireTimer -= dt;
    if (this.previewFireTimer <= 0) {
      this.previewFireTimer = 2.1 + Math.random() * 1.5;
      const muzzle = this.shipDef.weaponStyle.muzzle;
      const offset = muzzle?.x ?? (this.shipDef.id === 'aether' ? 1.14 : this.shipDef.id === 'viper' ? 1.25 : 0.72);
      [-offset, offset].forEach((ox) => {
        this.weapons._spawnBullet(
          new THREE.Vector3(this.playerPos.x + ox, this.playerPos.y + (muzzle?.y ?? 0), this.playerPos.z + (muzzle?.z ?? -2.0)),
          0,
          -62,
          0,
          this.shipDef.colors.bulletColor,
          this.shipDef.weaponStyle.projectileShape
        );
      });
    }
    this.weapons.update(dt, this.elapsed, this.playerPos, false, [], 1.0);
  }

  _updateHangar(dt) {
    this.vfx.update(dt, 0.25);
    if (!this.hangarDragging) {
      this.hangarOrbitAngle += dt * 0.48;
    }
    this.playerMesh.position.set(0, Math.sin(this.elapsed * 1.8) * 0.16, 0);
    this.playerMesh.rotation.set(0.08, this.hangarOrbitAngle, Math.sin(this.elapsed * 0.9) * 0.06);
    this._animateThrusters(0.95, dt);

    // Frame the turntable itself, not the full canvas behind the side panels.
    const tanFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const viewW = this.hangarViewport?.clientWidth || window.innerWidth;
    const aspect = Math.max(0.4, viewW / Math.max(1, window.innerHeight));
    const halfSpan = this.shipDef.id === 'lumina' ? 4.55
      : this.shipDef.id === 'noctis' ? 4.45
      : this.shipDef.id === 'aether' ? 4.35 : 4.15;
    const horizDist = (halfSpan * 1.16) / (aspect * tanFov);
    const vertDist = (halfSpan * 0.85) / tanFov;
    const distance = Math.max(this.isPortrait ? 9.8 : 11.4, horizDist, vertDist);
    this.camera.position.set(0, distance * 0.36, distance);
    this.camera.lookAt(0, this.isPortrait ? 0.05 : -0.45, 0);
    if (this.isPortrait) this.camera.rotateX(-Math.atan(tanFov * 0.44));
  }

  _updateDying(rawDt, dt) {
    this.deathTimer -= rawDt;
    this.vfx.update(dt, 0.6);
    this.enemies.update(dt, this.playerPos, this.currentDifficulty);
    this.asteroids.update(dt, this.currentDifficulty);
    this.weapons.update(dt, this.elapsed, this.playerPos, false, []);
    this._updateSectorEnvironment(dt);
    this._updateCombatCamera(rawDt);
    if (this.deathTimer <= 0) {
      this.deathTimer = 0;
      this._triggerGameOver();
    }
  }

  _updatePlaying(dt) {
    this.runTime += dt;
    if (this.ultGuardTimer > 0) this.ultGuardTimer -= dt;
    // Flow slows the enemy's clock and the scenery. The ship, its guns and its cooldowns stay on real time.
    const targetTime = this.flowTimer > 0 ? BALANCE.flow.enemyTime : 1;
    this.enemyTime += (targetTime - this.enemyTime) * Math.min(1, dt * 9);
    const enemyDt = dt * this.enemyTime;
    const warp = (this.weapons.ultActive && !this.weapons.vectorReversal ? 1.85 : 1.0) * this.enemyTime;
    this.vfx.update(dt, warp, this.sectorEnvironment.active?.activity);

    // 1. Player Movement (WASD / Arrow keys + optional Touch/Mouse follow)
    const move = this.input.getMoveVector();
    let vx = move.x * this.moveSpeed;
    let vz = move.z * this.moveSpeed;

    if (this.input.pointerActive || (this.settings?.mouseAimMove && move.x === 0 && move.z === 0)) {
      const touch = this.input.pointerActive;
      const { pointerNdcX, pointerNdcY, touchGesture } = this.input;
      let targetX = pointerNdcX * 21;
      let targetZ = pointerNdcY * 18 - (touch ? 3.4 : 0);
      // A fixed drag origin prevents the moving chase camera from causing touch drift.
      // Retain relative steering until liftoff if the view is toggled mid-gesture.
      if (touch && (this.cameraMode === 'chase' || this.chaseDrag?.gesture === touchGesture)) {
        if (this.chaseDrag?.gesture !== touchGesture) this._anchorCameraDrag(this.input.touchStartNdcX, this.input.touchStartNdcY);
        const drag = this.chaseDrag;
        targetX = drag.x + (pointerNdcX - drag.ndcX) * 21;
        targetZ = drag.z + (pointerNdcY - drag.ndcY) * 22;
      }
      targetX = THREE.MathUtils.clamp(targetX, BOUNDS.minX, BOUNDS.maxX);
      targetZ = THREE.MathUtils.clamp(targetZ, BOUNDS.minZ, BOUNDS.maxZ);
      vx = THREE.MathUtils.clamp((targetX - this.playerPos.x) * 9.0, -this.moveSpeed * 1.25, this.moveSpeed * 1.25);
      vz = THREE.MathUtils.clamp((targetZ - this.playerPos.z) * 9.0, -this.moveSpeed * 1.25, this.moveSpeed * 1.25);
    }

    // Keep steering live during the shot and ease back to full speed as the camera releases.
    const phantom = this.weapons.phantomOverdrive;
    if (phantom && !this.reducedMotion.matches) {
      const authority = 1 - 0.33 * this.cinematicCamera.weight(phantom.age);
      vx *= authority;
      vz *= authority;
    }
    this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, vx, Math.min(1, dt * 14));
    this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, vz, Math.min(1, dt * 14));

    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x + this.playerVel.x * dt, BOUNDS.minX, BOUNDS.maxX);
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z + this.playerVel.z * dt, BOUNDS.minZ, BOUNDS.maxZ);
    this.playerPos.y = 0;

    this.playerMesh.position.copy(this.playerPos);

    // Smooth 3D banking/roll & pitch when maneuvering!
    const targetRoll = -this.playerVel.x * 0.022;
    const targetPitch = -this.playerVel.z * 0.008;
    this.playerMesh.rotation.z = THREE.MathUtils.lerp(this.playerMesh.rotation.z, targetRoll, dt * 12);
    this.playerMesh.rotation.x = THREE.MathUtils.lerp(this.playerMesh.rotation.x, targetPitch, dt * 12);
    this.playerMesh.rotation.y = 0;

    const boostFlame = this.playerVel.z < -4 ? 1.55 : this.playerVel.z > 4 ? 0.65 : 1.05;

    // Shield visual decay & invulnerability blink
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.playerHull.visible = Math.floor(this.invulnTimer * 18) % 2 === 0 || this.weapons.ultActive;
    } else {
      this.playerHull.visible = true;
    }

    if (this.playerShieldDome) {
      this.playerShieldDome.material.opacity = Math.max(0, this.playerShieldDome.material.opacity - dt * 2.2);
      this.playerShieldDome.rotation.y += dt * 2;
    }

    // Shield auto-regen
    if (this.shieldRegenDelay > 0) {
      this.shieldRegenDelay -= dt;
    } else if (this.shield < this.maxShield) {
      const regenRate = BALANCE.shieldRegen + (this.saveData?.upgrades?.shield || 0) * BALANCE.shieldRegenPerLevel;
      this.shield = Math.min(this.maxShield, this.shield + regenRate * dt);
    }

    // Critical hull heartbeat
    const critical = this._isCritical();
    this.sound.setCritical(critical);
    if (critical) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = 0.55 + (this.hp / this.maxHp) * 1.4;
        this.sound.playHeartbeat();
      }
    } else {
      this.heartbeatTimer = 0;
    }

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    this._updateFlow(dt);
    this._updatePassives(dt);

    // 2. Ultimate Activation
    if (this.ultCooldown > 0) {
      this.ultCooldown = Math.max(0, this.ultCooldown - dt);
      if (this.ultCooldown === 0) this.ultCharge = 100;
    }
    if (this.input.consumeUltimate()) {
      this._tryActivateUltimate();
    }

    // Passive slight ult trickle
    this._gainUlt(dt * 1.4 * BALANCE.ultCharge);

    // 3. Weapons Update
    const isFiring = this.input.isFiring(this.settings?.autoFire);
    const ultHits = this.weapons.update(
      dt,
      this.elapsed,
      this.playerPos,
      isFiring,
      this.enemies.enemies,
      this.permanentDamageMult
    );

    this._animateThrusters(this.weapons.ultActive && !this.weapons.phantomOverdrive ? 1.9 : boostFlame, dt);
    this._updateCombatCamera(dt);

    if (this.ultGuardTimer > 0 && this.weapons.beamUltimateActive && this.enemies.enemyBullets.length > 0) {
      // Vaporize incoming bullets near the ultimate beams
      const isPrism = this.weapons.ultType === 'prism_refraction';
      for (let i = this.enemies.enemyBullets.length - 1; i >= 0; i--) {
        const eb = this.enemies.enemyBullets[i];
        const dz = this.playerPos.z - eb.mesh.position.z;
        const half = isPrism
          ? (dz > 5.5 ? Math.min(18.0, 2.8 + (dz - 5.5) * 0.39) : 3.2)
          : 7.5;
        if (Math.abs(eb.mesh.position.x - this.playerPos.x) < half) {
          this.vfx.spawnHitSparks(eb.mesh.position, isPrism ? 0xb874ff : 0x45f8ff);
          this.enemies.removeBulletAt(i);
        }
      }
    }

    for (const hit of ultHits) {
      if (hit.turret) this._applyDamageToTurret(hit.turret, hit.damage, hit.kind);
      else this._applyDamageToEnemy(hit.enemy, hit.damage, hit.kind || 'ult');
    }

    // 4. Wave & Boss Spawning
    this._updateWaveProgression(enemyDt);
    this._updateSectorEnvironment(dt);

    // 5. Enemies Update
    this.enemies.update(enemyDt, this.playerPos, this.currentDifficulty);
    this.asteroids.update(enemyDt, this.currentDifficulty, !!this.enemies.boss);
    if (this.weapons.vectorReversal) {
      const restored = this.weapons.reflectEnemyFire(enemyDt, this.playerPos, this.enemies,
        this.permanentDamageMult, this.reducedMotion.matches);
      this.shield = Math.min(this.maxShield, this.shield + restored);
    }

    // 6. Collisions
    this._handleCollisions();
    this._handleAsteroids(dt);
    this._resolveChainEffects(dt);

    // 7. Pickups Update
    this._updatePickups(dt);

    // 8. Victory Delay Check
    if (this.victoryDelayTimer > 0) {
      this.victoryDelayTimer -= dt;
      if (this.victoryDelayTimer <= 0) {
        this._completeSector();
      }
    }

    // 9. Emit HUD state smoothly (~20Hz)
    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0) {
      this.hudEmitTimer = 0.05;
      this._emitHud();
    }
  }

  _updateWaveProgression(dt) {
    if (this.victoryDelayTimer > 0 || this.draftLead > 0) return;

    if (this.isEndless) {
      this._updateEndlessProgression(dt);
      return;
    }

    const waves = this.currentSector.waves;
    if (this.waveIndex < waves.length) {
      this.waveTimer -= dt;
      // Accelerate next wave if screen is already cleared!
      if (this.enemies.enemies.length === 0 && this.waveTimer > 1.6) {
        this.waveTimer = 1.6;
      }
      if (this.waveTimer <= 0) {
        if (this.waveIndex === this.draftWaves[0]) {
          this.draftWaves.shift();
          this._beginDraft();
          return;
        }
        const wave = waves[this.waveIndex];
        this.enemies.spawnWave(wave, this.currentDifficulty);
        this.waveIndex++;
        this.waveTimer = waves[this.waveIndex]?.delay || 4.0;
      }
    } else if (!this.bossSpawned) {
      // Wait for regular enemies to clear before boss warning
      if (this.enemies.enemies.length === 0) {
        if (this.bossWarningTimer === 0) {
          this.bossWarningTimer = 2.4;
          this.sound.playBossWarning();
          this.sound.setBGMMode('boss');
          this.callbacks.onBanner?.(
            `WARNING: ${this.currentSector.boss.name}`,
            this.currentSector.boss.title,
            'boss'
          );
        } else {
          this.bossWarningTimer -= dt;
          if (this.bossWarningTimer <= 0) {
            this.bossSpawned = true;
            this.enemies.spawnBoss(this.currentSector.boss, this.currentDifficulty, BALANCE.bossHp[this.currentSector.id]);
            this.callbacks.onBossReached?.({
              sectorId: this.currentSector.id,
              shipId: this.shipDef.id,
              weaponLevel: this.weapons.currentTier.level
            });
          }
        }
      }
    }
  }

  _updateEndlessProgression(dt) {
    // Pause wave spawning while a Random Abyss Boss is active
    if (this.enemies.boss || this.bossSpawned) return;

    // Trigger Random Boss warning once wave 3, 6, 9... enemies are cleared (or right on every 3rd wave)
    if (this.bossWarningTimer > 0) {
      this.bossWarningTimer -= dt;
      if (this.bossWarningTimer <= 0) {
        this.bossSpawned = true;
        const bossDef = getEndlessBoss(this.endlessBossCycle, this.lastEndlessBossName, this._randomFor(`boss:${this.endlessBossCycle}`));
        this.lastEndlessBossName = bossDef.name.replace(/\s+MK-\d+$/, '');
        this.enemies.spawnBoss(bossDef, this.currentDifficulty, BALANCE.bossHp.endless);
        this.callbacks.onBossReached?.({
          sectorId: this.endlessWave,
          shipId: this.shipDef.id,
          weaponLevel: this.weapons.currentTier.level
        });
      }
      return;
    }

    // Mid-wave flanking ambush on Wave 3+
    if (this.endlessAmbushTimer > 0) {
      this.endlessAmbushTimer -= dt;
      if (this.endlessAmbushTimer <= 0) {
        const ambushEnemy = this._randomFor(`ambush:${this.endlessWave}`)() < 0.55 ? 'kamikaze' : 'weaver';
        this.enemies.spawnWave(
          {
            formation: 'pincer',
            enemy: ambushEnemy,
            count: Math.min(8, 4 + Math.floor(this.endlessWave / 3))
          },
          this.currentDifficulty
        );
      }
    }

    this.waveTimer -= dt;
    if (this.enemies.enemies.length === 0 && this.waveTimer > 0.95) {
      this.waveTimer = 0.95;
    }

    if (this.waveTimer <= 0) {
      // Every 3rd wave cleared triggers a Random Boss!
      if (this.endlessWave > 0 && this.endlessWave % 3 === 0 && !this._lastWaveHadBoss) {
        if (this.enemies.enemies.length === 0) {
          this._lastWaveHadBoss = true;
          this.endlessBossCycle++;
          const nextBossTier = this.endlessBossCycle;
          this.bossWarningTimer = 2.2;
          this.sound.playBossWarning();
          this.sound.setBGMMode('boss');
          this.callbacks.onBanner?.(
            `ABYSS BOSS INCOMING (TIER ${nextBossTier})`,
            `WAVE ${this.endlessWave} SURVIVED — PREPARE FOR BATTLE`,
            'boss'
          );
        }
        return;
      }

      if (this.endlessWave === this.draftWaves[0]) {
        this.draftWaves[0] += DRAFT.endlessEvery;
        this._beginDraft();
        if (this.draftLead > 0) return;
      }

      this._lastWaveHadBoss = false;
      this.endlessWave++;
      this.currentDifficulty = 3.2 + (this.endlessWave - 1) * 0.72;

      const wave = generateEndlessWave(this.endlessWave, this._randomFor(`wave:${this.endlessWave}`));
      this.enemies.spawnWave(wave, this.currentDifficulty);
      this.waveTimer = wave.delay;
      if (wave.hasAmbush) {
        this.endlessAmbushTimer = 1.65;
      }
      this.callbacks.onFloatText?.(`WAVE ${this.endlessWave}`, 'gold', { xPct: 50, yPct: 22 });
    }
  }

  _rollDamage(damage, hitKind) {
    const baseCrit = this.shipDef.id === 'aether' ? 0.23 : this.shipDef.id === 'viper' ? 0.22 : this.shipDef.id === 'sovereign' ? 0.2 : 0.16;
    const kindBonus =
      hitKind === 'rail'
        ? 0.28
        : hitKind === 'tesla' || hitKind === 'cluster_bomb' || hitKind === 'heavy_rocket'
          ? 0.24
          : 0;
    const isCrit = hitKind !== 'ult' && hitKind !== 'collision' && Math.random() < baseCrit + kindBonus;
    const total = damage * (hitKind === 'collision' || hitKind === 'blast' ? 1 : this._damageMult());
    return { isCrit, finalDamage: Math.round(isCrit ? total * 1.75 : total) };
  }

  _damageMult() {
    const { damage, comboDamage, criticalDamage } = this.loadout;
    return damage * (1 + Math.min(comboDamage, this.combo * 0.01)) * (1 + (this._isCritical() ? criticalDamage : 0));
  }

  get _scoreMult() {
    return this.flowTimer > 0 ? BALANCE.flow.score : 1;
  }

  _addScore(points) {
    this.score += Math.round(points * this._scoreMult * this.threat.score);
  }

  _earn(credits) {
    this.creditsEarned += Math.round(credits * this.threat.bounty);
  }

  _onBossSignature(stage, boss) {
    const spot = this._projectWorldToScreenPercent(boss.mesh.position);
    if (stage === 'start') {
      this.callbacks.onFloatText?.(boss.signature.name, 'red', spot);
      return;
    }
    this.tally.signatures++;
    this.sound.playPickup(true);
    this.callbacks.onFloatText?.(`EXPOSED! x${EXPOSED_DAMAGE} DAMAGE`, 'gold', spot);
  }

  /** Feeds the Flow meter. Grazes also stretch a Flow that is already running, so staying close keeps it alive. */
  _gainFlow(amount, grazing = false) {
    const { extend, maxDuration } = BALANCE.flow;
    if (this.flowTimer > 0) {
      if (grazing && this.flowAge < maxDuration) this.flowTimer = Math.min(this.flowLength, this.flowTimer + extend);
      return;
    }
    this.flowIdle = 0;
    this.flow = Math.min(100, this.flow + amount * this.loadout.flowGain);
    if (this.flow >= 100) this._enterFlow();
  }

  _enterFlow() {
    this.flow = 0;
    this.flowAge = 0;
    this.tally.flows++;
    this.flowLength = BALANCE.flow.duration + this.loadout.flowBonus;
    this.flowTimer = this.flowLength;
    this.sound.setFlow(true);
    this.vfx.spawnShockwave(this.playerPos, 0x9ff8ff, 13);
    this.callbacks.onBanner?.('FLOW STATE', `TIME DILATED // SCORE x${BALANCE.flow.score}`, 'flow');
  }

  /** A hit ends Flow on the spot and costs part of a charging meter; that risk is what makes it worth chasing. */
  _breakFlow() {
    if (this.flowTimer > 0) this.callbacks.onFloatText?.('FLOW BROKEN', 'red', this._getPlayerScreenPercent());
    this.flow *= 1 - BALANCE.flow.hitLoss;
    this.flowTimer = 0;
    this.sound.setFlow(false);
  }

  _updateFlow(dt) {
    if (this.flowTimer > 0) {
      this.flowAge += dt;
      this.flowTimer -= dt;
      this.flowTrailTimer -= dt;
      if (this.flowTrailTimer <= 0) {
        this.flowTrailTimer = 0.035;
        const { x, z } = this.playerPos;
        this.vfx.spawnFlash({ x, y: -0.4, z: z + 1.2 }, this.shipDef.colors.accentGlow, 3.6, 0.3);
      }
      if (this.flowTimer <= 0) {
        this.flowTimer = 0;
        this.sound.setFlow(false);
      }
      return;
    }
    this.flowIdle += dt;
    if (this.flowIdle > BALANCE.flow.idleDelay) this.flow = Math.max(0, this.flow - BALANCE.flow.idleDrain * dt);
  }

  _updatePassives(dt) {
    const { id } = this.shipDef;
    if (id === 'lumina') {
      const throttle = Math.min(1, Math.hypot(this.playerVel.x, this.playerVel.z) / this.moveSpeed);
      const target = 1 + BALANCE.passives.lumina.fireRate * throttle;
      // Builds fast and fades slowly, so a direction change does not cost the bonus.
      this.weapons.tempo += (target - this.weapons.tempo) * Math.min(1, dt * (target > this.weapons.tempo ? 8 : 1.5));
    } else if (id === 'noctis') {
      if (this.gateTimer > 0) this.gateTimer -= dt;
      else this.playerShieldDome.material.opacity = Math.max(this.playerShieldDome.material.opacity, 0.12);
    }

    if (this.shield >= this.maxShield * 0.5) this.shieldNovaArmed = true;
    if (this.loadout.pointDefense) {
      this.pointDefenseTimer -= dt;
      if (this.pointDefenseTimer <= 0) this._firePointDefense();
    }
  }

  _firePointDefense() {
    let best = -1;
    let bestDist = 8.5 ** 2;
    this.enemies.enemyBullets.forEach((shot, i) => {
      const dist = shot.mesh.position.distanceToSquared(this.playerPos);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    if (best < 0) return;
    this.pointDefenseTimer = this.loadout.pointDefense;
    const { position } = this.enemies.enemyBullets[best].mesh;
    this.vfx.spawnLightningArc(this.playerPos, position, 0x6bffb8);
    this.vfx.spawnHitSparks(position, 0x6bffb8);
    this.enemies.removeBulletAt(best);
  }

  /** Queued instead of applied on the spot, so a chain reaction ripples outward instead of resolving inside one kill. */
  _queueBlast(position, radius, damage, color, delay = 0.06) {
    this.blasts.push({ position: position.clone(), radius, damage, color, delay });
  }

  _resolveChainEffects(dt) {
    const due = [];
    this.blasts = this.blasts.filter((blast) => {
      blast.delay -= dt;
      if (blast.delay > 0) return true;
      due.push(blast);
      return false;
    });
    for (const { position, radius, damage, color } of due) {
      this.vfx.spawnShockwave(position, color, radius);
      for (const enemy of [...this.enemies.enemies]) {
        const reach = radius + enemy.radius * 0.6;
        if (enemy.mesh.position.distanceToSquared(position) <= reach * reach) this._applyDamageToEnemy(enemy, damage, 'blast');
      }
      this._blastAsteroids(position, radius, damage);
    }

    const arcs = this.pendingArcs;
    this.pendingArcs = [];
    for (const [targets, damage, color] of arcs) this._dischargeArc(targets, damage, color);
  }

  _dischargeArc(targets, damage, color) {
    const hits = this.weapons.dischargeArc(this.playerPos, this.enemies.enemies, targets, damage, this.permanentDamageMult, color);
    for (const { enemy, damage: amount } of hits) this._applyDamageToEnemy(enemy, amount, 'tesla');
  }

  _clearFireAround(radius) {
    for (let i = this.enemies.enemyBullets.length - 1; i >= 0; i--) {
      const { position } = this.enemies.enemyBullets[i].mesh;
      if (position.distanceToSquared(this.playerPos) > radius * radius) continue;
      this.vfx.spawnHitSparks(position, 0x45f8ff);
      this.enemies.removeBulletAt(i);
    }
  }

  _applyDamageToEnemy(enemy, damage, hitKind = 'bolt', impactWorldPos = null) {
    if (enemy.dead || this.enemies.isImmune(enemy)) return;

    const { isCrit, finalDamage } = this._rollDamage(damage * this.enemies.exposure(enemy), hitKind);

    // Floating Damage Numbers for Crits, Railguns, Missiles, Bombs, Heavy Rockets, Tesla, or Boss hits
    if (hitKind !== 'collision' && finalDamage > 0) {
      const showSpecial =
        isCrit ||
        hitKind === 'rail' ||
        hitKind === 'missile' ||
        hitKind === 'cluster_bomb' ||
        hitKind === 'tesla' ||
        hitKind === 'heavy_rocket';
      if (showSpecial || (enemy.isBoss && this.dmgTextTimer <= 0)) {
        if (!showSpecial) this.dmgTextTimer = 0.11;
        if (isCrit) this.sound.playCrit();
        const pos3D = impactWorldPos || enemy.mesh.position;
        this.callbacks.onDamageNumber?.(finalDamage, isCrit, this._projectWorldToScreenPercent(pos3D));
      }
    }

    const killed = this.enemies.damageEnemy(enemy, finalDamage, (boss) => {
      this._hitstop(0.09);
      const last = boss.phase === BOSS_PHASES.length;
      this.callbacks.onBanner?.(
        `${boss.bossDef.name} ${last ? 'CRITICAL!' : 'ENRAGED!'}`,
        last ? 'FINAL PHASE // REACTOR UNSTABLE' : 'PHASE 2 // FIREPOWER RISING',
        'boss'
      );
    });
    this._gainUlt((killed ? 5.2 : 0.48) * BALANCE.ultCharge);

    if (killed) {
      this.kills++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = COMBO_WINDOW;
      const mult = Math.min(8, 1 + Math.floor(this.combo / 4));
      this._addScore(enemy.score * mult);
      this._earn(enemy.isBoss
        ? this.isEndless
          ? 140 + this.endlessBossCycle * 75
          : this.currentSector.rewardCredits
        : Math.max(1, Math.round((6 + this.currentDifficulty * 1.8) * BALANCE.killCredits)));
      this._onKillEffects(enemy);
      if (!enemy.isBoss) {
        this.sound.playKillConfirm(Math.min(8, Math.ceil(this.combo / 2)));
        if (enemy.maxHp >= 200) this._hitstop(0.035);
      }

      // Award base weapon XP on every kill + generous weapon/crate drops!
      const upgraded = this.weapons.addXp(Math.round(enemy.xp * 0.55));
      if (upgraded) {
        this._onWeaponTierUp(upgraded);
      }

      if (enemy.isBoss) {
        this.tally.bosses++;
        this.enemies.clearEnemyBullets();
        // Chain-detonate any remaining boss minions
        for (let k = this.enemies.enemies.length - 1; k >= 0; k--) {
          const minion = this.enemies.enemies[k];
          if (!minion.dead) {
            this.enemies.damageEnemy(minion, 99999);
          }
        }
        this.hitstopTimer = 0;
        this.bossSlowMoTimer = BOSS_KILL_SLOWMO;
        if (this.isEndless) {
          const bossBounty = 140 + this.endlessBossCycle * 75;
          this.bossSpawned = false;
          this.waveTimer = 2.3;
          this.shield = Math.min(this.maxShield, this.shield + this.maxShield * 0.35);
          this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.18);
          this.sound.setBGMMode('combat');
          // Shift deep-space nebula palette on every Boss defeat!
          const nextTheme = SECTORS[(this.endlessBossCycle * 2) % SECTORS.length].theme;
          this._applySectorTheme(nextTheme);
          this.callbacks.onBanner?.(
            `ABYSS BOSS DESTROYED! +${bossBounty} CR`,
            'ESCALATING TO NEXT WAVE TIER',
            'upgrade'
          );
        } else {
          this.victoryDelayTimer = Math.max(1.65, this.weapons.phantomOverdrive?.detonated ? this.weapons.ultTimer : 0);
          this.callbacks.onBanner?.('SECTOR BOSS DESTROYED!', `+${Math.round(this.currentSector.rewardCredits * this.threat.bounty)} CREDITS`, 'upgrade');
        }
      } else {
        const dropChance = this.weapons.currentTier.level < 5 ? 0.48 : 0.34;
        if (Math.random() < dropChance) {
          this._spawnPickup(enemy.mesh.position);
        }
      }
    }
  }

  _onKillEffects(enemy) {
    const { blast } = this.loadout;
    if (blast > 0 && !enemy.isBoss) this._queueBlast(enemy.mesh.position, 7, enemy.maxHp * blast, 0xff9a2e);
    if (this.threat.partingShot && !enemy.isBoss) this.enemies.partingShot(enemy, this.playerPos);
    // Ultimates rack up kills on their own, so they do not feed Flow.
    if (!this.weapons.ultActive) this._gainFlow(BALANCE.flow.kill);
    if (this.shipDef.id === 'sovereign') this._repair(BALANCE.passives.sovereign.killRepair);
    const { killsPerArc, arcTargets, arcDamage } = BALANCE.passives.aether;
    if (this.shipDef.id === 'aether' && this.combo % killsPerArc === 0) this.pendingArcs.push([arcTargets, arcDamage, 0x00f4ff]);
  }

  _repair(share) {
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * share);
  }

  _applyDamageToTurret(turret, damage, hitKind = 'bolt', impactWorldPos = null) {
    if (!turret || turret.dead || this.enemies.isImmune(turret.boss)) return;

    const { isCrit, finalDamage } = this._rollDamage(damage * this.enemies.exposure(turret.boss), hitKind);

    if (finalDamage > 0 && (isCrit || this.dmgTextTimer <= 0 || hitKind === 'rail' || hitKind === 'missile' || hitKind === 'heavy_rocket')) {
      if (!isCrit) this.dmgTextTimer = 0.1;
      if (isCrit) this.sound.playCrit();
      const pos3D = impactWorldPos || turret.worldPos;
      this.callbacks.onDamageNumber?.(finalDamage, isCrit, this._projectWorldToScreenPercent(pos3D));
    }

    const killed = this.enemies.damageTurret(turret, finalDamage);
    this._gainUlt((killed ? 6.5 : 0.6) * BALANCE.ultCharge);

    if (killed) {
      this._hitstop(0.06);
      this.tally.turrets++;
      this._addScore(500);
      this._earn(25);
      this._gainFlow(BALANCE.flow.turret);
      const dropType = Math.random() < 0.55 ? 'weapon' : 'ult';
      this._spawnPickup(turret.worldPos, dropType);
      this.callbacks.onFloatText?.(
        'WING TURRET DESTROYED!',
        'orange',
        this._projectWorldToScreenPercent(turret.worldPos, 1.2, -0.5)
      );
    }
  }

  _projectWorldToScreenPercent(worldVec, yOffset = 0.9, zOffset = -0.8) {
    const worldPt = worldVec.clone().add(new THREE.Vector3(0, yOffset, zOffset));
    worldPt.project(this.camera);
    const xPct = (worldPt.x * 0.5 + 0.5) * 100;
    const yPct = (-worldPt.y * 0.5 + 0.5) * 100;
    return {
      xPct: THREE.MathUtils.clamp(xPct, 10, 90),
      yPct: THREE.MathUtils.clamp(yPct, 14, 82)
    };
  }

  _getPlayerScreenPercent() {
    return this._projectWorldToScreenPercent(this.playerPos, 0.9, -1.6);
  }

  _onWeaponTierUp(tier) {
    this.sound.playPickup(true);
    this.vfx.spawnShockwave(this.playerPos, 0x00f6ff, 7.5);
    this.callbacks.onFloatText?.(`LV.${tier.level} ${tier.name}!`, 'upgrade', this._getPlayerScreenPercent());
    this.callbacks.onWeaponUpgrade?.({
      sectorId: this.currentSector.id,
      shipId: this.shipDef.id,
      weaponLevel: tier.level
    });
  }

  _detonateHeavyRocket(bullet, impactPos, directHitId = null) {
    const sr = bullet.splashRadius || 13.5;
    const sr2 = sr * sr;

    this.vfx.spawnExplosion(impactPos, 0xff5a1f, 3.6);
    this.vfx.spawnShockwave(impactPos, 0xffaa2b, sr * 1.05);
    this.vfx.spawnShockwave(impactPos, 0xffffff, sr * 0.58);
    this.vfx.addShake(1.15);
    this._hitstop(0.045);
    this.sound.playRocketDetonation();
    this.weapons.spawnRocketShrapnel(impactPos, bullet.damage);

    for (let k = this.enemies.enemies.length - 1; k >= 0; k--) {
      const other = this.enemies.enemies[k];
      if (!other || other.dead || other.id === directHitId) continue;
      const odx = other.mesh.position.x - impactPos.x;
      const odz = other.mesh.position.z - impactPos.z;
      const hitR = sr + other.radius * 0.6;
      if (odx * odx + odz * odz <= hitR * hitR) {
        this._applyDamageToEnemy(other, bullet.damage * 0.78, 'heavy_rocket');
      }
    }

    const turrets = this.enemies.boss?.turrets;
    if (turrets && turrets.length > 0) {
      for (const t of turrets) {
        if (t.dead || t.id === directHitId) continue;
        const tdx = t.worldPos.x - impactPos.x;
        const tdz = t.worldPos.z - impactPos.z;
        const hitR = sr + t.radius;
        if (tdx * tdx + tdz * tdz <= hitR * hitR) {
          this._applyDamageToTurret(t, bullet.damage * 0.85, 'heavy_rocket');
        }
      }
    }

    this._blastAsteroids(impactPos, sr, bullet.damage);

    // Vaporize incoming enemy bullets caught inside the thermobaric blast!
    for (let ebIdx = this.enemies.enemyBullets.length - 1; ebIdx >= 0; ebIdx--) {
      const eb = this.enemies.enemyBullets[ebIdx];
      const bdx = eb.mesh.position.x - impactPos.x;
      const bdz = eb.mesh.position.z - impactPos.z;
      if (bdx * bdx + bdz * bdz <= sr2) {
        this.vfx.spawnHitSparks(eb.mesh.position, 0xffb347);
        this.enemies.removeBulletAt(ebIdx);
      }
    }
  }

  _handleCollisions() {
    const activeBoss = this.enemies.boss;
    const bossTurrets = activeBoss && activeBoss.turrets ? activeBoss.turrets : null;

    // 1. Player Bullets vs Boss Wing Turrets & Enemies
    for (let i = this.weapons.bullets.length - 1; i >= 0; i--) {
      const b = this.weapons.bullets[i];
      let removeBullet = false;

      if (bossTurrets && bossTurrets.length > 0) {
        for (let tIdx = 0; tIdx < bossTurrets.length; tIdx++) {
          const t = bossTurrets[tIdx];
          if (t.dead || b.hitIds.has(t.id)) continue;

          const tdx = b.mesh.position.x - t.worldPos.x;
          const tdz = b.mesh.position.z - t.worldPos.z;
          const thitDist = b.radius + t.radius;
          if (tdx * tdx + tdz * tdz <= thitDist * thitDist) {
            b.hitIds.add(t.id);
            const impactPos = b.mesh.position.clone();
            this.vfx.spawnHitSparks(impactPos, 0xffaa33);
            this.sound.playHit(this.combo);
            this._applyDamageToTurret(t, b.damage, b.kind, impactPos);

            if (b.kind === 'heavy_rocket') {
              this._detonateHeavyRocket(b, impactPos, t.id);
            } else if (b.splashRadius > 0) {
              this.vfx.spawnShockwave(impactPos, 0xff9a2e, b.splashRadius * 0.85);
            }
            if (b.kind === 'missile' && !b.fragment) this.weapons.spawnFragments(impactPos, b.damage);
            if (!b.piercing) {
              removeBullet = true;
              break;
            }
          }
        }
      }

      if (removeBullet) {
        this.weapons.removeBulletAt(i);
        continue;
      }

      for (let j = this.enemies.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies.enemies[j];
        if (e.dead || b.hitIds.has(e.id)) continue;

        const dx = b.mesh.position.x - e.mesh.position.x;
        const dz = b.mesh.position.z - e.mesh.position.z;
        const hitDist = b.radius + e.radius;
        if (dx * dx + dz * dz <= hitDist * hitDist) {
          b.hitIds.add(e.id);
          const impactPos = b.mesh.position.clone();
          const sparkCol =
            b.kind === 'missile'
              ? 0xffaa2b
              : b.kind === 'cluster_bomb'
                ? 0xff3b6e
                : b.kind === 'reversal'
                  ? RETURN_COLOR
                  : b.kind === 'rail' ? 0xfff275 : 0x55eeff;

          this.vfx.spawnHitSparks(impactPos, sparkCol);
          this.sound.playHit(this.combo);
          this._applyDamageToEnemy(e, b.damage, b.kind, impactPos);

          // AoE splash blast for Heavy Rocket, Homing Missiles & Nova Cluster Bombs!
          if (b.kind === 'heavy_rocket') {
            this._detonateHeavyRocket(b, impactPos, e.id);
          } else if (b.splashRadius > 0) {
            const sr2 = b.splashRadius * b.splashRadius;
            this.vfx.spawnShockwave(impactPos, sparkCol, b.splashRadius * 0.85);
            if (b.kind === 'cluster_bomb') {
              this.weapons.spawnClusterShrapnel(impactPos, b.damage);
              this.vfx.addShake(0.32);
            }
            for (let k = this.enemies.enemies.length - 1; k >= 0; k--) {
              const other = this.enemies.enemies[k];
              if (!other || other.dead || other.id === e.id) continue;
              const odx = other.mesh.position.x - impactPos.x;
              const odz = other.mesh.position.z - impactPos.z;
              if (odx * odx + odz * odz <= sr2) {
                this._applyDamageToEnemy(other, b.damage * 0.65, b.kind);
              }
            }
          }

          if (b.kind === 'missile' && !b.fragment) this.weapons.spawnFragments(impactPos, b.damage);

          if (!b.piercing) {
            removeBullet = !this.weapons.ricochet(b, this.enemies.enemies);
            break;
          }
        }
      }

      if (!removeBullet && b.kind === 'heavy_rocket' && b.mesh.position.z <= b.autoDetonateZ) {
        this._detonateHeavyRocket(b, b.mesh.position.clone(), null);
        removeBullet = true;
      }

      if (removeBullet) {
        this.weapons.removeBulletAt(i);
      }
    }

    // 2. Enemy Bullets vs Player (+ Near-Miss GRAZE Mechanic!)
    const playerHitRadius = 0.95;
    const { grazeReach, grazeGain } = this.shipDef.id === 'viper' ? BALANCE.passives.viper : { grazeReach: 1, grazeGain: 1 };
    const grazeOuterRadius = 2.65 * grazeReach;
    for (let i = this.enemies.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemies.enemyBullets[i];
      if (!eb) continue; // Shield Nova or Second Wind just cleared the field.
      const dx = eb.mesh.position.x - this.playerPos.x;
      const dz = eb.mesh.position.z - this.playerPos.z;
      const distSq = dx * dx + dz * dz;
      const hitDist = eb.radius + playerHitRadius;

      if (distSq <= hitDist * hitDist) {
        this.enemies.removeBulletAt(i);
        if (!this._returnShot(eb)) this._damagePlayer(eb.damage);
      } else if (
        !eb.grazed &&
        !this.weapons.ultActive &&
        this.invulnTimer <= 0 &&
        this.victoryDelayTimer <= 0
      ) {
        const grazeDist = eb.radius + grazeOuterRadius;
        if (distSq <= grazeDist * grazeDist) {
          eb.grazed = true;
          // Flying close is the fast way to charge, so grazes skip the global ult nerf.
          this.tally.grazes++;
          this._gainUlt(3 * grazeGain);
          this._gainFlow(BALANCE.flow.graze * grazeGain, true);
          if (this.loadout.grazeArcs) this.pendingArcs.push([this.loadout.grazeArcs, 34, 0xc76bff]);
          this._addScore(50);
          if (this.combo > 0) this.comboTimer = Math.min(COMBO_WINDOW, this.comboTimer + 0.6);
          if (this.playerShieldDome) {
            this.playerShieldDome.material.opacity = Math.max(this.playerShieldDome.material.opacity, 0.36);
          }
          this.vfx.spawnHitSparks(eb.mesh.position, 0x45f8ff);
          this.sound.playGraze();
          if (this.grazeTextTimer <= 0) {
            this.grazeTextTimer = 0.32;
            this.callbacks.onFloatText?.('GRAZE! +FLOW', 'graze', this._getPlayerScreenPercent());
          }
        }
      }
    }

    // 3. Enemy Ships vs Player Hull
    for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies.enemies[i];
      if (e.dead) continue;
      const dx = e.mesh.position.x - this.playerPos.x;
      const dz = e.mesh.position.z - this.playerPos.z;
      const hitDist = e.radius * 0.8 + playerHitRadius;
      if (dx * dx + dz * dz <= hitDist * hitDist) {
        const ram = this.shipDef.id === 'valkyrie' && !e.isBoss;
        const impact = e.mesh.position;
        this._damagePlayer((e.isBoss ? 28 : 22) * BALANCE.enemyDamage * (ram ? BALANCE.passives.valkyrie.ramDamage : 1), ram);
        if (!e.isBoss) {
          if (ram) this._ramBlast(impact);
          this._applyDamageToEnemy(e, 999, 'collision');
        }
      }
    }
  }

  /** Rocks stop everyone's fire, so they are cover as well as a hazard. */
  _handleAsteroids(dt) {
    const { rocks } = this.asteroids;
    if (rocks.length === 0) return;

    for (let i = this.weapons.bullets.length - 1; i >= 0; i--) {
      const bullet = this.weapons.bullets[i];
      const rock = this.asteroids.at(bullet.mesh.position, bullet.radius);
      // Penetrating rounds pass through, but only bite each rock once.
      if (!rock || bullet.hitIds.has(rock)) continue;
      bullet.hitIds.add(rock);
      const impact = bullet.mesh.position.clone();
      this.vfx.spawnHitSparks(impact, 0xffa45c);
      if (bullet.kind === 'heavy_rocket') this._detonateHeavyRocket(bullet, impact);
      else this._damageAsteroid(rock, bullet.damage * this._damageMult());
      if (!bullet.piercing) this.weapons.removeBulletAt(i);
    }

    for (let i = this.enemies.enemyBullets.length - 1; i >= 0; i--) {
      const { position } = this.enemies.enemyBullets[i].mesh;
      if (!this.asteroids.at(position, 0.2)) continue;
      this.vfx.spawnHitSparks(position, 0xffa45c);
      this.enemies.removeBulletAt(i);
    }

    // Ultimate beams have no bullets to collide with, so they burn whatever drifts into the firing lane.
    if (this.weapons.beamUltimateActive) {
      for (const rock of [...rocks]) {
        const ahead = this.playerPos.z - rock.position.z;
        if (ahead > 0 && Math.abs(rock.position.x - this.playerPos.x) < 4 + rock.radius) this._damageAsteroid(rock, rock.maxHp * 5 * dt);
      }
    }

    const hit = this.asteroids.at(this.playerPos, 0.85);
    if (!hit || this.invulnTimer > 0) return;
    const ram = this.shipDef.id === 'valkyrie';
    this._damagePlayer(BALANCE.asteroids.ram * BALANCE.enemyDamage * (ram ? BALANCE.passives.valkyrie.ramDamage : 1), ram);
    if (ram) this._ramBlast(hit.position);
    this._damageAsteroid(hit, Infinity);
  }

  _damageAsteroid(rock, damage) {
    if (!this.asteroids.damage(rock, damage, this.currentDifficulty)) return;
    this.tally.asteroids++;
    this._addScore(BALANCE.asteroids.score);
    this.sound.playExplosion(false);
    if (rock.size > 1.7 && Math.random() < 0.18) this._spawnPickup(rock.position);
  }

  _blastAsteroids(position, radius, damage) {
    for (const rock of [...this.asteroids.rocks]) {
      if (rock.position.distanceToSquared(position) <= (radius + rock.radius) ** 2) this._damageAsteroid(rock, damage);
    }
  }

  _ramBlast(position) {
    const { blastRadius, blastDamage } = BALANCE.passives.valkyrie;
    const damage = blastDamage * this.weapons.currentTier.damageMult * this.permanentDamageMult;
    this._queueBlast(position, blastRadius, damage, this.shipDef.colors.accentGlow, 0);
    this.vfx.addShake(0.5);
  }

  /** Noctis' Vector Gate: every few seconds one shot goes back where it came from. */
  _returnShot(shot) {
    if (this.shipDef.id !== 'noctis' || this.gateTimer > 0 || this.invulnTimer > 0 || this.victoryDelayTimer > 0) return false;
    const { reload, returnDamage } = BALANCE.passives.noctis;
    this.gateTimer = reload;
    const scale = 56 / (Math.hypot(shot.vx, shot.vz) || 1);
    const bolt = this.weapons._spawnBullet(shot.mesh.position, -shot.vx * scale, -shot.vz * scale,
      shot.damage * returnDamage * this.permanentDamageMult, RETURN_COLOR, 'reversal');
    bolt.speed = 56;
    this.playerShieldDome.material.opacity = 0.8;
    this.sound.playVectorReversal(true);
    this.vfx.spawnShockwave(this.playerPos, RETURN_COLOR, 4.5);
    this.callbacks.onFloatText?.('SHOT RETURNED', 'gold', this._getPlayerScreenPercent());
    return true;
  }

  _damagePlayer(amount, ram = false) {
    if (this.invulnTimer > 0 || this.victoryDelayTimer > 0 || this.deathTimer > 0) return;

    this.invulnTimer = BALANCE.hitInvuln;
    this.shieldRegenDelay = BALANCE.shieldRegenDelay;
    this.damageTaken += amount;
    if (!ram) {
      this.combo = 0;
      this._breakFlow();
    }

    this.sound.playPlayerDamage();
    this.vfx.addShake(0.65);
    this.vfx.spawnHitSparks(this.playerPos, 0xff3b5c);

    if (this.playerShieldDome && this.shield > 0) {
      this.playerShieldDome.material.opacity = 0.72;
    }

    let remaining = amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, remaining);
      this.shield -= absorbed;
      remaining -= absorbed;
      if (this.shield <= 0 && this.loadout.shieldNova && this.shieldNovaArmed) this._fireShieldNova();
    }
    if (remaining > 0) {
      this.hp = Math.max(0, this.hp - remaining);
    }

    if (this.hp <= 0 && this.loadout.secondWind && !this.secondWindUsed) this._triggerSecondWind();
    if (this.hp <= 0) this._beginDeath();
    else this._hitstop(0.05);
    this._emitHud(true);
  }

  _fireShieldNova() {
    this.shieldNovaArmed = false;
    this._clearFireAround(13);
    const damage = 140 * this.shipDef.stats.damage * this.weapons.currentTier.damageMult * this.permanentDamageMult;
    this._queueBlast(this.playerPos, 13, damage, 0x6bffb8, 0);
    this.sound.playPlasmaBomb();
  }

  _triggerSecondWind() {
    this.secondWindUsed = true;
    this.hp = Math.round(this.maxHp * this.loadout.secondWind);
    this.invulnTimer = 2;
    this.enemies.clearEnemyBullets();
    this.vfx.spawnShockwave(this.playerPos, 0x6bffb8, 16);
    this.sound.playPickup(true);
    this.callbacks.onBanner?.('SECOND WIND', 'EMERGENCY REACTOR SPENT', 'upgrade');
  }

  _isCritical() {
    return this.hp > 0 && this.hp <= this.maxHp * CRITICAL_HULL;
  }

  /** The ship breaks up in slow motion before the result screen gets to say anything. */
  _beginDeath() {
    this.deathTimer = DEATH_SLOWMO;
    this.hitstopTimer = 0;
    this.bossSlowMoTimer = 0;
    this.weapons.clearPhantom();
    this.weapons.clearVectorReversal();
    this.weapons.clearUltBeams();
    this.weapons.ultActive = false;
    this.playerHull.visible = false;
    for (const drone of this.weapons.drones) drone.visible = false;
    this.draftLead = 0;
    this.draftRamp = 0;
    this.sound.setCritical(false);
    this.sound.setBGMMode('menu');
    this.sound.playExplosion(true);
    this.vfx.addShake(1.4);
    const { x, z } = this.playerPos;
    const burst = (dx, dz, color, size) => this.vfx.spawnExplosion(new THREE.Vector3(x + dx, 0.4, z + dz), color, size);
    burst(0, 0, 0xffffff, 1.5);
    this.vfx.queue(0.04, () => burst(-1.1, 0.6, 0xffaa2b, 1.3));
    this.vfx.queue(0.09, () => burst(0.3, -0.2, this.shipDef.colors.accentGlow, 2.6));
  }

  _updatePickups(dt) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.age += dt;
      p.mesh.rotation.y += dt * 2.8;
      if (p.mesh.userData.halo) {
        p.mesh.userData.halo.rotation.x += dt * 3.4;
      }

      // Magnetic pull toward player when close
      const dx = this.playerPos.x - p.mesh.position.x;
      const dz = this.playerPos.z - p.mesh.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 7.2) {
        const pull = 28 * dt;
        p.mesh.position.x += (dx / (dist || 1)) * pull;
        p.mesh.position.z += (dz / (dist || 1)) * pull;
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.z += p.vz * dt;
        p.vx *= 0.96;
      }

      if (dist < 2.15) {
        this._collectPickup(p.type);
        this._retirePickup(p);
        this.pickups.splice(i, 1);
        continue;
      }

      if (p.mesh.position.z > 22) {
        this._retirePickup(p);
        this.pickups.splice(i, 1);
      }
    }
  }

  _collectPickup(type) {
    this._addScore(85);
    if (this.loadout.repair) this._repair(this.loadout.repair);
    const pos = this._getPlayerScreenPercent();
    if (type === 'weapon') {
      const upgraded = this.weapons.addXp(56);
      if (upgraded) {
        this._onWeaponTierUp(upgraded);
      } else {
        this.sound.playPickup(false);
        this.vfx.spawnHitSparks(this.playerPos, 0x00f6ff);
        this.callbacks.onFloatText?.('+WEAPON CORE', 'cyan', pos);
      }
    } else if (type === 'missile_pod') {
      this.weapons.triggerMissileSwarm(this.playerPos, this.enemies.enemies, this.permanentDamageMult);
      const upgraded = this.weapons.addXp(32);
      if (upgraded) this._onWeaponTierUp(upgraded);
      else this.callbacks.onFloatText?.('SEEKER MISSILE SALVO!', 'orange', pos);
    } else if (type === 'nova_rocket') {
      this.weapons.triggerNovaRocketSalvo(this.playerPos, this.permanentDamageMult);
      const upgraded = this.weapons.addXp(36);
      if (upgraded) this._onWeaponTierUp(upgraded);
      else this.callbacks.onFloatText?.('HEAVY NOVA ROCKET!', 'red', pos);
    } else if (type === 'tesla_coil') {
      const hits = this.weapons.triggerTeslaStorm(this.playerPos, this.enemies.enemies, this.permanentDamageMult);
      for (const h of hits) this._applyDamageToEnemy(h.enemy, h.damage, 'tesla');
      const upgraded = this.weapons.addXp(32);
      if (upgraded) this._onWeaponTierUp(upgraded);
      else this.callbacks.onFloatText?.('TESLA EMP ARC!', 'purple', pos);
    } else if (type === 'nova_bomb') {
      this.weapons.triggerNovaBombSalvo(this.playerPos, this.permanentDamageMult);
      const upgraded = this.weapons.addXp(32);
      if (upgraded) this._onWeaponTierUp(upgraded);
      else this.callbacks.onFloatText?.('NOVA CLUSTER BOMBS!', 'red', pos);
    } else if (type === 'shield') {
      this.shield = Math.min(this.maxShield, this.shield + this.maxShield * 0.45);
      this.sound.playPickup(false);
      this.callbacks.onFloatText?.('+45% SHIELD', 'blue', pos);
    } else if (type === 'heal') {
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.32);
      this.sound.playPickup(false);
      this.callbacks.onFloatText?.('+32% HULL', 'green', pos);
    } else if (type === 'ult') {
      if (this.ultCooldown === 0) this.ultCharge = Math.min(100, this.ultCharge + 28);
      this.sound.playPickup(false);
      this.callbacks.onFloatText?.(this.ultCooldown > 0 ? 'REACTOR COOLING' : '+28% ULT', 'gold', pos);
    } else if (type === 'overdrive') {
      this.weapons.activateOverdrive(8.0);
      this.sound.playPickup(true);
      this.callbacks.onFloatText?.('OVERDRIVE!', 'pink', pos);
    }
  }

  _runResult() {
    const boss = this.enemies.boss;
    return {
      isEndless: this.isEndless,
      day: this.daily?.day ?? null,
      threat: this.threat.level,
      tally: { ...this.tally },
      shipId: this.shipDef.id,
      waveReached: this.endlessWave,
      bossesDefeated: this.endlessBossCycle - (boss || this.bossWarningTimer > 0 ? 1 : 0),
      sectorId: this.currentSector.id,
      sectorName: this.currentSector.name,
      score: this.score,
      kills: this.kills,
      maxCombo: this.maxCombo,
      damageTaken: Math.round(this.damageTaken),
      duration: Math.round(this.runTime),
      credits: Math.round(this.creditsEarned * (this.isEndless ? 0.85 : 0.65)),
      weaponLevel: this.weapons.currentTier.level,
      modules: { ...this.modules },
      bossName: boss?.bossDef.name,
      bossHpLeft: boss ? Math.max(1, Math.ceil((boss.hp / boss.maxHp) * 100)) : null
    };
  }

  /** What the current flight is worth if it stopped right now, or null when no run is in progress. */
  peekRun() {
    return this.inRun ? this._runResult() : null;
  }

  _completeSector() {
    this.mode = 'victory';
    this.asteroids.interval = 0;
    this._clearSectorEnvironment();
    this.weapons.clearPhantom();
    this.weapons.clearVectorReversal();
    this._updateCombatCamera(0, true);
    this.sound.setCritical(false);
    this.sound.setFlow(false);
    this.sound.playPickup(true);
    this.sound.setBGMMode('menu');
    const { rank, points } = rankRun({
      damageTaken: this.damageTaken,
      vitality: this.maxHp + this.maxShield,
      maxCombo: this.maxCombo,
      kills: this.kills,
      time: this.runTime,
      parTime: BALANCE.parTime[this.currentSector.id]
    });
    this.callbacks.onVictory?.({ ...this._runResult(), credits: this.creditsEarned, rank, points });
  }

  _triggerGameOver() {
    const result = this._runResult();
    this.mode = 'gameover';
    this.asteroids.interval = 0;
    this._clearSectorEnvironment();
    this._updateCombatCamera(0, true);
    if (this.isEndless) result.credits = Math.max(25, result.credits);
    this.callbacks.onGameOver?.(result);
  }

  _emitHud(force = false) {
    if (!this.callbacks.onHudUpdate) return;
    if (!force && this.mode !== 'playing') return;

    const totalWaves = this.currentSector.waves.length;
    const boss = this.enemies.boss;
    const phantom = this.weapons.phantomOverdrive;

    this.callbacks.onHudUpdate({
      isEndless: this.isEndless,
      isDaily: !!this.daily,
      threat: this.threat.level,
      sectorId: this.currentSector.id,
      sectorName: this.currentSector.name,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      shield: Math.ceil(this.shield),
      maxShield: this.maxShield,
      ultCharge: Math.floor(this.ultCharge),
      ultActive: this.weapons.ultActive,
      ultCooldown: this.ultCooldown,
      ultCooldownTotal: this.shipDef.ultimate.cooldown,
      ultCallout: this.weapons.vectorReversal
        ? `${this.weapons.ultTimer.toFixed(1)}s / ${this.weapons.vectorReversal.reflectedShots} RETURNED`
        : phantom?.callout,
      ultCameraSkippable: Boolean(phantom && !this.reducedMotion.matches && this.cinematicCamera.skipStart === null),
      cameraMode: this.cameraMode,
      ultName: this.shipDef.ultimate.shortName,
      score: this.score,
      combo: this.combo,
      comboLeft: this.combo > 0 ? Math.max(0, this.comboTimer / COMBO_WINDOW) : 0,
      critical: this._isCritical(),
      flow: this.flowTimer > 0 ? this.flowTimer / this.flowLength : this.flow / 100,
      flowActive: this.flowTimer > 0,
      difficulty: this.currentDifficulty,
      weaponTier: this.weapons.currentTier,
      weaponProgress: this.weapons.getNextTierProgress(),
      bonusMissiles: this.weapons.bonusMissiles,
      bonusRockets: this.weapons.bonusRockets,
      overdriveActive: this.weapons.overdriveTimer > 0,
      waveCurrent: this.isEndless ? this.endlessWave : Math.min(this.waveIndex, totalWaves),
      waveTotal: this.isEndless ? null : totalWaves,
      boss: boss
        ? {
            name: boss.bossDef.name,
            title: boss.bossDef.title,
            hp: Math.max(0, Math.ceil(boss.hp)),
            maxHp: boss.maxHp,
            layers: boss.hpLayers || 1,
            signature: boss.signature?.name ?? null,
            exposed: boss.exposedTimer > 0 ? EXPOSED_DAMAGE : 0,
            aliveTurrets: boss.turrets ? boss.turrets.filter((t) => !t.dead).length : 0
          }
        : null
    });
  }
}

import './styles/main.css';
import { Storage } from './game/Storage.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { GameEngine } from './game/GameEngine.js';
import { UIManager } from './ui/UIManager.js';
import { Telemetry } from './game/Telemetry.js';
import { HANGAR_UPGRADES, getUpgradeCost } from './data/upgrades.js';
import { SECTORS } from './data/levels.js';
import { SHIPS } from './data/ships.js';
import { ALL_CONTRACTS_BONUS, DAILY_UPGRADE_LEVEL, advanceContracts, dailyRun, dailyState, dayKey, standingText } from './data/daily.js';
import { THREAT_NAMES, unlockedThreat } from './data/threat.js';

const params = new URLSearchParams(window.location.search);
const cinematicEnvironment = params.get('env') === 'cinematic';
let saveData = Storage.load();
const sound = new SoundEngine();
sound.applySettings(saveData.settings);

// Unlock Web Audio on first user interaction
const unlockAudio = () => {
  sound.init();
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio);
};
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

const canvas = document.getElementById('game-canvas');
let activeSectorId = saveData.lastPlayedSector || 1;
let activeThreat = 0;
let activeMode = 'sector'; // 'sector' | 'endless' | 'daily'

const ui = new UIManager({
  onContinue() {
    sound.init();
    sound.playUI();
    const target = saveData.hasPlayed
      ? Math.min(saveData.lastPlayedSector || saveData.highestUnlockedSector, SECTORS.length)
      : 1;
    startSector(target);
  },

  onOpenSectors() {
    sound.init();
    sound.playUI();
    ui.showScreen('sectors');
    ui.renderSectors(saveData, saveData.highestUnlockedSector);
    engine.enterPreview(saveData.selectedShipId, saveData.highestUnlockedSector);
  },

  onOpenDaily() {
    sound.init();
    sound.playUI();
    ui.renderDaily(saveData);
    ui.showScreen('daily');
    engine.enterPreview(dailyRun(dayKey()).shipId, 10);
  },

  onStartDaily() {
    sound.init();
    sound.playUI();
    startDaily();
  },

  onOpenHangar() {
    abandonRun();
    sound.init();
    sound.playUI();
    ui.showScreen('hangar');
    ui.renderHangar(saveData);
    engine.enterHangar(saveData.selectedShipId);
  },

  onBackToTitle() {
    abandonRun();
    sound.playUI();
    ui.setPauseVisible(false);
    ui.showScreen('title');
    ui.renderTitle(saveData);
    engine.enterTitle(saveData.selectedShipId);
  },

  onSelectShip(shipId, fromScreen) {
    sound.init();
    sound.playUI();
    saveData.selectedShipId = shipId;
    Storage.save(saveData);
    Telemetry.track('ship_select', { shipId });
    engine.setPreviewShip(shipId);
    if (fromScreen === 'hangar') {
      ui.renderHangar(saveData);
    } else {
      ui.renderTitle(saveData);
    }
  },

  onBuyUpgrade(upgradeId) {
    const def = HANGAR_UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return;
    const current = saveData.upgrades[upgradeId] || 0;
    if (current >= def.maxLevel) return;
    const cost = getUpgradeCost(def, current);
    if (saveData.credits < cost) return;

    saveData.credits -= cost;
    saveData.upgrades[upgradeId] = current + 1;
    Storage.save(saveData);
    sound.playPickup(true);
    ui.renderHangar(saveData);
    ui.renderTitle(saveData);
  },

  onPreviewSectorTheme(sectorId) {
    sound.playUI();
    engine.enterPreview(saveData.selectedShipId, sectorId);
  },

  onStartSector(sectorId, threat = 0) {
    sound.init();
    sound.playUI();
    startSector(sectorId, threat);
  },

  onStartEndless() {
    sound.init();
    sound.playUI();
    startEndless();
  },

  onRestartSector() {
    abandonRun();
    sound.playUI();
    if (activeMode === 'daily') startDaily();
    else if (activeMode === 'endless') startEndless();
    else startSector(activeSectorId, activeThreat);
  },

  onNextFlight({ sectorId, threat }) {
    sound.playUI();
    startSector(sectorId, threat);
  },

  onPauseToggle() {
    sound.playUI();
    if (engine.mode === 'playing') engine.pause();
    else if (engine.mode === 'paused') engine.resume();
  },

  onResume() {
    sound.playUI();
    engine.resume();
  },

  onPickModule(id) {
    engine.pickModule(id);
  },

  onTriggerUlt() {
    engine.triggerUltimateFromUI();
  },

  onToggleCamera: toggleCombatCamera,

  getSettings() {
    return saveData.settings;
  },

  onPreviewSettings(newSettings) {
    sound.applySettings(newSettings);
  },

  onSaveSettings(newSettings) {
    sound.playUI();
    if (engine.cameraMode !== newSettings.cameraMode) ui.clearFloats();
    saveData.settings = { ...saveData.settings, ...newSettings };
    Storage.save(saveData);
    sound.applySettings(saveData.settings);
    engine.applySettings(saveData.settings);
    ui.setCombatCamera(engine.cameraMode);
  },

  onResetSave() {
    saveData = Storage.reset();
    sound.applySettings(saveData.settings);
    engine.applySettings(saveData.settings);
    ui.setCombatCamera(engine.cameraMode);
    ui.showScreen('title');
    ui.renderTitle(saveData);
    engine.enterTitle(saveData.selectedShipId);
  }
});

const engine = new GameEngine(canvas, sound, {
  onToggleCamera: toggleCombatCamera,
  onHudUpdate(data) {
    ui.updateHud(data);
  },
  onBanner(title, sub, style) {
    ui.showBanner(title, sub, style);
  },
  onFloatText(text, tone, pos) {
    ui.showFloatText(text, tone, pos);
  },
  onDamageNumber(amount, isCrit, pos) {
    ui.showDamageNumber(amount, isCrit, pos);
  },
  onPauseChange(paused) {
    ui.setPauseVisible(paused);
    if (paused) ui.renderBuild('pause-build', engine.modules);
  },
  onDraft(options, owned) {
    ui.showDraft(options, owned);
  },
  onWeaponUpgrade(info) {
    Telemetry.track('weapon_upgrade', info);
  },
  onBossReached(info) {
    Telemetry.track(activeMode === 'sector' ? 'boss_reached' : 'endless_boss', info);
  },
  onVictory(result) {
    const { records, progress } = bankRun(result);
    const threatBefore = unlockedThreat(saveData, result.sectorId);
    saveData.sectorBestRanks[result.sectorId] = bestRank(saveData.sectorBestRanks[result.sectorId], result.rank);
    if (!saveData.completedSectors.includes(result.sectorId)) {
      saveData.completedSectors.push(result.sectorId);
    }
    saveData.sectorThreat[result.sectorId] = Math.max(saveData.sectorThreat[result.sectorId] || 0, result.threat);
    const threatNow = unlockedThreat(saveData, result.sectorId);
    if (threatNow > threatBefore) progress.unshift({ text: `${THREAT_NAMES[threatNow]} unlocked for this sector`, value: 'SECTOR MAP', done: true });
    if (result.sectorId >= saveData.highestUnlockedSector && result.sectorId < SECTORS.length) {
      saveData.highestUnlockedSector = result.sectorId + 1;
    }
    saveData.lastPlayedSector = Math.min(SECTORS.length, result.sectorId + 1);
    Storage.save(saveData);
    trackRun('sector_clear', result);
    ui.showResult(true, result, { records, progress, saveData });
  },
  onGameOver(result) {
    const { records, progress } = bankRun(result);
    if (!result.isEndless) saveData.lastPlayedSector = result.sectorId;
    Storage.save(saveData);
    trackRun(result.day ? 'daily_over' : result.isEndless ? 'endless_over' : 'game_over', result);
    ui.showResult(false, result, { records, progress, saveData });
  }
});

function bestRank(previous, next) {
  const order = 'SABC';
  return previous && order.indexOf(previous) <= order.indexOf(next) ? previous : next;
}

/** Pays out a finished or interrupted run and reports the bests it beat and the contracts it moved. The caller saves. */
function bankRun(result) {
  const records = [];
  const beat = (label, previous, value) => {
    if (previous > 0 && value > previous) records.push(label);
    return Math.max(previous, value);
  };
  saveData.pendingRun = null;
  saveData.hasPlayed = true;
  saveData.credits += result.credits;
  saveData.highScore = Math.max(saveData.highScore, result.score);
  const today = dailyState(saveData);
  if (result.day) {
    if (result.day === today.day) {
      today.bestWave = Math.max(today.bestWave, result.waveReached);
      today.bestScore = beat("TODAY'S BEST", today.bestScore, result.score);
    }
    fileDaily(result);
  } else if (result.isEndless) {
    saveData.bestEndlessWave = beat('BEST WAVE', saveData.bestEndlessWave || 0, result.waveReached);
    saveData.bestEndlessScore = beat('BEST SCORE', saveData.bestEndlessScore || 0, result.score);
  } else {
    const best = saveData.sectorBestScores[result.sectorId] || 0;
    saveData.sectorBestScores[result.sectorId] = beat('SECTOR RECORD', best, result.score);
  }
  const { moved, credits, allDone } = advanceContracts(today, result);
  saveData.credits += credits;
  const progress = moved.map(({ text, goal, reward, progress: count, done }) => ({
    text, done, value: done ? `+${reward} CR` : `${count} / ${goal}`
  }));
  if (allDone) progress.push({ text: 'All contracts complete', value: `+${ALL_CONTRACTS_BONUS} CR`, done: true });
  return { records, progress };
}

/** Scores file themselves; the standing arrives a moment later and is simply left out when offline. */
async function fileDaily({ day, score, waveReached, kills }) {
  const standing = await Telemetry.submitDaily({ day, score, wave: waveReached, kills });
  if (!standing || dailyState(saveData).day !== day) return;
  saveData.daily.standing = standing;
  Storage.save(saveData);
  ui.setDailyStanding(standingText(standing));
}

function trackRun(eventType, result) {
  Telemetry.track(eventType, {
    shipId: result.shipId,
    sectorId: result.isEndless ? result.waveReached || 1 : result.sectorId,
    weaponLevel: result.weaponLevel,
    score: result.score,
    kills: result.kills,
    rank: result.rank,
    duration: result.duration,
    threat: result.threat || 0,
    camera: engine.cameraMode,
    modules: Object.keys(result.modules || {}).join(' ')
  });
}

function bankAbandoned(result) {
  bankRun(result);
  Storage.save(saveData);
  trackRun(result.day ? 'daily_abandon' : result.isEndless ? 'endless_abandon' : 'run_abandon', result);
}

/** Leaving a run early still pays what a defeat would have paid. */
function abandonRun() {
  const result = engine.peekRun();
  if (result) bankAbandoned(result);
}

// Phones often kill a hidden tab without warning, so park the run in the save and settle it on the next visit.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saveData.pendingRun = engine.peekRun();
    if (!saveData.pendingRun) return;
    engine.pause();
  } else {
    if (!saveData.pendingRun) return;
    saveData.pendingRun = null;
  }
  Storage.save(saveData);
});

window.addEventListener('keydown', (e) => {
  const slot = /^(?:Digit|Numpad)([123])$/.exec(e.code);
  if (slot && !e.repeat && ui.isDraftOpen()) ui.pickDraft(slot[1] - 1);
  if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && ui.isResultOpen()) ui.handlers.onRestartSector();
});

engine.applySettings(saveData.settings);
ui.setCombatCamera(engine.cameraMode);

function toggleCombatCamera() {
  if (engine.mode !== 'playing') return;
  if (engine.skipUltimateCamera()) {
    ui.clearFloats();
    return;
  }
  const mode = engine.cameraMode === 'chase' ? 'tactical' : 'chase';
  engine.setCombatCamera(mode);
  ui.setCombatCamera(mode);
  ui.clearFloats();
  saveData.settings.cameraMode = mode;
  Storage.save(saveData);
}

function startSector(sectorId, threat = 0) {
  activeMode = 'sector';
  activeSectorId = sectorId;
  activeThreat = threat;
  saveData.hasPlayed = true;
  saveData.lastPlayedSector = sectorId;
  Storage.save(saveData);

  ui.setPauseVisible(false);
  ui.clearFloats();
  ui.showScreen('hud');
  ui.showControls(sectorId === 1 && !saveData.completedSectors.includes(1));
  engine.startSector(sectorId, saveData, { cinematicEnvironment, threat });
  Telemetry.track('game_start', {
    shipId: saveData.selectedShipId,
    sectorId,
    threat
  });
  ui.showBanner(
    `SECTOR ${String(sectorId).padStart(2, '0')} — ${engine.currentSector.name}`,
    threat > 0 ? `${THREAT_NAMES[threat]} // ${engine.currentSector.boss.name} AWAITS` : engine.currentSector.subtitle,
    'upgrade'
  );
}

/** Today's shared run: fixed ship, fixed upgrades, same waves for every pilot. The save itself is untouched. */
function startDaily() {
  const daily = dailyRun(dayKey());
  activeMode = 'daily';
  saveData.hasPlayed = true;
  Storage.save(saveData);

  ui.setPauseVisible(false);
  ui.clearFloats();
  ui.showScreen('hud');
  engine.startEndless({
    ...saveData,
    selectedShipId: daily.shipId,
    upgrades: Object.fromEntries(HANGAR_UPGRADES.map(({ id }) => [id, DAILY_UPGRADE_LEVEL]))
  }, { daily });
  Telemetry.track('daily_start', { shipId: daily.shipId, sectorId: 1 });
  ui.showBanner('DAILY RUN', 'SAME SHIP, SAME WAVES, EVERY PILOT', 'boss');
}

function startEndless() {
  activeMode = 'endless';
  saveData.hasPlayed = true;
  Storage.save(saveData);

  ui.setPauseVisible(false);
  ui.clearFloats();
  ui.showScreen('hud');
  engine.startEndless(saveData);
  Telemetry.track('endless_start', {
    shipId: saveData.selectedShipId,
    sectorId: 1
  });
  ui.showBanner(
    'INFINITE ABYSS — ENDLESS SURVIVAL',
    'SURVIVE INFINITE WAVES • RANDOM BOSS EVERY 3 WAVES',
    'boss'
  );
}

if (saveData.pendingRun) bankAbandoned(saveData.pendingRun);

// Boot into live 3D Title Preview & log page visit!
const urlShip = params.get('ship');
if (SHIPS.some((ship) => ship.unlocked && ship.id === urlShip)) {
  saveData.selectedShipId = urlShip;
}
ui.showScreen('title');
ui.renderTitle(saveData);
engine.enterTitle(saveData.selectedShipId);
Telemetry.track('page_view');
setTimeout(() => engine.prewarm(), 700);

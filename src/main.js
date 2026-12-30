import './styles/main.css';
import { Storage } from './game/Storage.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { GameEngine } from './game/GameEngine.js';
import { UIManager } from './ui/UIManager.js';
import { Telemetry } from './game/Telemetry.js';
import { HANGAR_UPGRADES, getUpgradeCost } from './data/upgrades.js';
import { SECTORS } from './data/levels.js';
import { SHIPS } from './data/ships.js';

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
let activeEndlessMode = false;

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
    engine.enterPreview(saveData.selectedShipId, saveData.lastPlayedSector || 1);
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

  onStartSector(sectorId) {
    sound.init();
    sound.playUI();
    startSector(sectorId);
  },

  onStartEndless() {
    sound.init();
    sound.playUI();
    startEndless();
  },

  onRestartSector() {
    abandonRun();
    sound.playUI();
    if (activeEndlessMode) {
      startEndless();
    } else {
      startSector(activeSectorId);
    }
  },

  onNextSector() {
    sound.playUI();
    const next = Math.min(SECTORS.length, activeSectorId + 1);
    startSector(next);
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
    engine.enterPreview(saveData.selectedShipId, 1);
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
  },
  onWeaponUpgrade(info) {
    Telemetry.track('weapon_upgrade', info);
  },
  onBossReached(info) {
    Telemetry.track(activeEndlessMode ? 'endless_boss' : 'boss_reached', info);
  },
  onVictory(result) {
    const records = bankRun(result);
    saveData.sectorBestRanks[result.sectorId] = bestRank(saveData.sectorBestRanks[result.sectorId], result.rank);
    if (!saveData.completedSectors.includes(result.sectorId)) {
      saveData.completedSectors.push(result.sectorId);
    }
    if (result.sectorId >= saveData.highestUnlockedSector && result.sectorId < SECTORS.length) {
      saveData.highestUnlockedSector = result.sectorId + 1;
    }
    saveData.lastPlayedSector = Math.min(SECTORS.length, result.sectorId + 1);
    Storage.save(saveData);
    trackRun('sector_clear', result);
    ui.showResult(true, result, { records, saveData });
  },
  onGameOver(result) {
    const records = bankRun(result);
    if (!result.isEndless) saveData.lastPlayedSector = result.sectorId;
    Storage.save(saveData);
    trackRun(result.isEndless ? 'endless_over' : 'game_over', result);
    ui.showResult(false, result, { records, saveData });
  }
});

function bestRank(previous, next) {
  const order = 'SABC';
  return previous && order.indexOf(previous) <= order.indexOf(next) ? previous : next;
}

/** Pays out a finished or interrupted run and reports which personal bests it beat. The caller saves. */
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
  if (result.isEndless) {
    saveData.bestEndlessWave = beat('BEST WAVE', saveData.bestEndlessWave || 0, result.waveReached);
    saveData.bestEndlessScore = beat('BEST SCORE', saveData.bestEndlessScore || 0, result.score);
  } else {
    const best = saveData.sectorBestScores[result.sectorId] || 0;
    saveData.sectorBestScores[result.sectorId] = beat('SECTOR RECORD', best, result.score);
  }
  return records;
}

function trackRun(eventType, result) {
  Telemetry.track(eventType, {
    shipId: result.shipId,
    sectorId: result.isEndless ? result.waveReached || 1 : result.sectorId,
    weaponLevel: result.weaponLevel,
    score: result.score,
    kills: result.kills,
    rank: result.rank,
    duration: result.duration
  });
}

function bankAbandoned(result) {
  bankRun(result);
  Storage.save(saveData);
  trackRun(result.isEndless ? 'endless_abandon' : 'run_abandon', result);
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

function startSector(sectorId) {
  activeEndlessMode = false;
  activeSectorId = sectorId;
  saveData.hasPlayed = true;
  saveData.lastPlayedSector = sectorId;
  Storage.save(saveData);

  ui.setPauseVisible(false);
  ui.clearFloats();
  ui.showScreen('hud');
  engine.startSector(sectorId, saveData, { cinematicEnvironment });
  Telemetry.track('game_start', {
    shipId: saveData.selectedShipId,
    sectorId
  });
  ui.showBanner(
    `SECTOR ${String(sectorId).padStart(2, '0')} — ${engine.currentSector.name}`,
    engine.currentSector.subtitle,
    'upgrade'
  );
}

function startEndless() {
  activeEndlessMode = true;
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
engine.enterPreview(saveData.selectedShipId, saveData.lastPlayedSector || 1);
Telemetry.track('page_view');
setTimeout(() => engine.prewarm(), 700);

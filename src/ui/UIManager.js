import { SHIPS, getShipById } from '../data/ships.js';
import { SECTORS, getSectorById } from '../data/levels.js';
import { RANK_FLOOR } from '../data/balance.js';
import { HANGAR_UPGRADES, getUpgradeCost } from '../data/upgrades.js';
import { MODULE_KINDS, describeModule, getModule } from '../data/modules.js';
import { ALL_CONTRACTS_BONUS, contractsFor, dailyRun, dailyState, msUntilReset, standingText } from '../data/daily.js';
import { THREAT_NAMES, THREAT_RULES, nextFlight, threatStats, unlockedThreat } from '../data/threat.js';
import { moduleIcon } from './moduleIcons.js';

// A thumb or a held key from the dogfight must not pick a module by accident.
const DRAFT_INPUT_LOCK = 380;
const NEXT_RANK = { A: 'S', B: 'A', C: 'B' };

function isTouchDevice() {
  return window.matchMedia('(max-width: 820px)').matches || 'ontouchstart' in window;
}

export class UIManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.selectedSectorId = 1;
    this.selectedThreat = 0;
    this.bannerTimeout = null;
    this.settingsReturnScreen = 'title';
    const unlockedCount = SHIPS.filter((ship) => ship.unlocked).length;
    document.querySelectorAll('[data-unlocked-count]').forEach((el) => { el.textContent = unlockedCount; });

    this.screens = {
      title: document.getElementById('screen-title'),
      hangar: document.getElementById('screen-hangar'),
      sectors: document.getElementById('screen-sectors'),
      daily: document.getElementById('screen-daily'),
      settings: document.getElementById('screen-settings'),
      hud: document.getElementById('screen-hud'),
      draft: document.getElementById('screen-draft'),
      pause: document.getElementById('screen-pause'),
      result: document.getElementById('screen-result')
    };

    this._bindEvents();
  }

  _bindEvents() {
    // Title screen
    document.getElementById('btn-continue').addEventListener('click', () => this.handlers.onContinue());
    document.getElementById('btn-play').addEventListener('click', () => this.handlers.onOpenSectors());
    document.getElementById('btn-endless').addEventListener('click', () => this.handlers.onStartEndless());
    document.getElementById('btn-hangar').addEventListener('click', () => this.handlers.onOpenHangar());
    document.getElementById('btn-settings').addEventListener('click', () => this.openSettings('title'));

    // Hangar
    document.getElementById('btn-hangar-back').addEventListener('click', () => this.handlers.onBackToTitle());
    document.getElementById('btn-hangar-launch').addEventListener('click', () => this.handlers.onOpenSectors());

    // Daily Ops
    document.getElementById('btn-daily').addEventListener('click', () => this.handlers.onOpenDaily());
    document.getElementById('btn-daily-back').addEventListener('click', () => this.handlers.onBackToTitle());
    document.getElementById('btn-daily-launch').addEventListener('click', () => this.handlers.onStartDaily());

    // Sectors
    document.getElementById('btn-sectors-back').addEventListener('click', () => this.handlers.onBackToTitle());
    document.getElementById('btn-sectors-hangar').addEventListener('click', () => this.handlers.onOpenHangar());
    document.getElementById('btn-sectors-endless').addEventListener('click', () => this.handlers.onStartEndless());

    // Settings
    const bindRange = (inputId, valId) => {
      const el = document.getElementById(inputId);
      const valEl = document.getElementById(valId);
      el.addEventListener('input', () => {
        valEl.textContent = `${el.value}%`;
        this.handlers.onPreviewSettings(this._readSettingsForm());
      });
    };
    bindRange('opt-master', 'val-master');
    bindRange('opt-sfx', 'val-sfx');
    bindRange('opt-bgm', 'val-bgm');

    document.getElementById('btn-settings-close').addEventListener('click', () => this._closeSettings(false));
    document.getElementById('btn-settings-save').addEventListener('click', () => this._closeSettings(true));
    document.getElementById('btn-reset-save').addEventListener('click', () => {
      if (window.confirm('Reset all campaign progress, credits, and upgrades?')) {
        this.handlers.onResetSave();
        this._closeSettings(false);
      }
    });

    // HUD — instant touchstart/pointerdown response so mobile multi-touch (steering + tapping Rocket/Ult/Pause) ALWAYS works!
    const bindInstantHudTap = (btn, debounceMs, cb, bindPointerDown = true) => {
      let lastTap = 0;
      const trigger = (e) => {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        const now = performance.now();
        if (now - lastTap < debounceMs) return;
        lastTap = now;
        cb();
      };
      btn.addEventListener('touchstart', trigger, { passive: false });
      if (bindPointerDown) btn.addEventListener('pointerdown', trigger);
      btn.addEventListener('click', trigger);
    };

    bindInstantHudTap(document.getElementById('btn-hud-ult'), 180, () => this.handlers.onTriggerUlt());
    bindInstantHudTap(document.getElementById('btn-hud-camera'), 220, () => this.handlers.onToggleCamera());
    bindInstantHudTap(document.getElementById('btn-hud-pause'), 220, () => this.handlers.onPauseToggle(), false);

    // Pause
    document.getElementById('btn-pause-resume').addEventListener('click', () => this.handlers.onResume());
    document.getElementById('btn-pause-restart').addEventListener('click', () => this.handlers.onRestartSector());
    document.getElementById('btn-pause-settings').addEventListener('click', () => this.openSettings('pause'));
    document.getElementById('btn-pause-quit').addEventListener('click', () => this.handlers.onBackToTitle());

    // Result
    document.getElementById('btn-res-next').addEventListener('click', () => this.handlers.onNextFlight(this.nextFlight));
    document.getElementById('btn-res-retry').addEventListener('click', () => this.handlers.onRestartSector());
    document.getElementById('btn-res-hangar').addEventListener('click', () => this.handlers.onOpenHangar());
    document.getElementById('btn-res-menu').addEventListener('click', () => this.handlers.onBackToTitle());
  }

  showScreen(name) {
    this.screens.hud.classList.remove('hud-paused');
    Object.entries(this.screens).forEach(([key, el]) => {
      if (key === name) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    });
  }

  renderTitle(saveData) {
    const continueBtn = document.getElementById('btn-continue');
    const continueSub = document.getElementById('continue-sub');
    const targetSector = getSectorById(
      saveData.hasPlayed ? saveData.lastPlayedSector || saveData.highestUnlockedSector : 1
    );

    continueBtn.querySelector('.btn-label').textContent = saveData.hasPlayed
      ? 'CONTINUE CAMPAIGN'
      : 'LAUNCH MISSION';
    continueSub.textContent = `SECTOR ${String(targetSector.id).padStart(2, '0')} // ${targetSector.name}`;
    document.getElementById('endless-best-sub').textContent =
      saveData.bestEndlessWave > 0
        ? `BEST: W${saveData.bestEndlessWave} • ${(saveData.bestEndlessScore || 0).toLocaleString()}`
        : 'INFINITE ABYSS';
    document.getElementById('hangar-credits-sub').textContent = `${saveData.credits} CR`;
    const daily = dailyState(saveData);
    const done = contractsFor(daily.day).filter(({ goal }, i) => daily.progress[i] >= goal).length;
    document.getElementById('daily-sub').textContent = `${done} / 3 CONTRACTS`;

    const tabsEl = document.getElementById('preview-ship-tabs');
    tabsEl.innerHTML = '';
    const unlockedShips = SHIPS.filter((s) => s.unlocked);
    unlockedShips.forEach((ship) => {
      const btn = document.createElement('button');
      btn.className = `ship-pill ${ship.id === saveData.selectedShipId ? 'active' : ''}`;
      btn.textContent = ship.codename;
      btn.setAttribute('aria-pressed', String(ship.id === saveData.selectedShipId));
      if (ship.pilot) btn.classList.add('signature');
      btn.addEventListener('click', () => this.handlers.onSelectShip(ship.id, 'title'));
      tabsEl.appendChild(btn);
    });

    const activeShip = getShipById(saveData.selectedShipId);
    const cardEl = document.getElementById('preview-ship-card');
    cardEl.innerHTML = `
      <img class="ship-art-${activeShip.id}" src="${activeShip.image}" alt="${activeShip.name}" />
      <div class="preview-mini-info">
        <h4>${activeShip.name}</h4>
        <p>${activeShip.class}${activeShip.pilot ? ` / ${activeShip.pilot}` : ''}</p>
        <div class="preview-mini-ult">ULT: ${activeShip.ultimate.shortName}</div>
        <div class="preview-mini-passive">PASSIVE: ${activeShip.passive.name}</div>
      </div>
    `;
  }

  renderDaily(saveData) {
    const daily = dailyState(saveData);
    const { shipId, modules } = dailyRun(daily.day);
    const ship = getShipById(shipId);
    const minutes = Math.ceil(msUntilReset() / 60_000);
    document.getElementById('daily-reset').textContent = `NEW OPS IN ${Math.floor(minutes / 60)}H ${minutes % 60}M`;
    document.getElementById('daily-credits').textContent = saveData.credits;
    document.getElementById('daily-ship').innerHTML = `
      <img class="ship-art-${ship.id}" src="${ship.image}" alt="${ship.name}" />
      <div class="preview-mini-info">
        <h4>${ship.name}</h4>
        <p>${ship.class}</p>
        <div class="preview-mini-passive">PASSIVE: ${ship.passive.name}</div>
      </div>
    `;
    this.renderBuild('daily-build', Object.fromEntries(modules.map((id) => [id, 1])));
    document.getElementById('daily-best').textContent = daily.bestScore > 0
      ? `${daily.bestScore.toLocaleString()} // WAVE ${daily.bestWave}`
      : 'NOT FLOWN YET';
    const standing = document.getElementById('daily-standing');
    standing.classList.toggle('hidden', !daily.standing);
    if (daily.standing) standing.textContent = standingText(daily.standing);

    document.getElementById('daily-contracts').innerHTML = contractsFor(daily.day).map(({ text, goal, reward }, i) => {
      const progress = daily.progress[i];
      const done = progress >= goal;
      return `
        <div class="contract ${done ? 'done' : ''}">
          <div class="contract-head"><span>${text}</span><strong>${done ? 'PAID' : `+${reward} CR`}</strong></div>
          <div class="bar-track"><div class="bar-fill ${done ? 'hp' : 'weapon'}" style="width:${(progress / goal) * 100}%"></div></div>
          <div class="contract-count">${done ? 'COMPLETE' : `${progress} / ${goal}`}</div>
        </div>
      `;
    }).join('');
    document.getElementById('daily-bonus').textContent = `FINISH ALL THREE: +${ALL_CONTRACTS_BONUS} CR`;
  }

  renderHangar(saveData) {
    document.getElementById('hangar-credits').textContent = saveData.credits;
    const shipList = document.getElementById('hangar-ship-list');
    shipList.innerHTML = '';

    SHIPS.forEach((ship) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.disabled = !ship.unlocked;
      card.setAttribute('aria-pressed', String(ship.id === saveData.selectedShipId));
      card.className = `ship-card ${ship.id === saveData.selectedShipId ? 'selected' : ''} ${ship.unlocked ? '' : 'locked'}`;

      const thumbHtml = ship.unlocked
        ? `<img class="ship-thumb ship-art-${ship.id}" src="${ship.image}" alt="${ship.name}" />`
        : `<div class="ship-thumb-locked">LOCKED</div>`;

      card.innerHTML = `
        <div class="ship-card-head">
          ${thumbHtml}
          <div>
            ${ship.pilot ? '<span class="signature-label">Special Issue / 04</span>' : ''}
            <div class="ship-card-title">${ship.name}</div>
            <div class="ship-card-class">${ship.unlocked ? ship.class : ship.unlockHint}</div>
          </div>
        </div>
        ${
          ship.unlocked
            ? `<div class="mini-stats">
                <div class="m-stat"><span>FIREPOWER</span><div class="m-bar"><div style="width:${ship.statBars.firepower}%"></div></div></div>
                <div class="m-stat"><span>ARMOR</span><div class="m-bar"><div style="width:${ship.statBars.armor}%"></div></div></div>
                <div class="m-stat"><span>SPEED</span><div class="m-bar"><div style="width:${ship.statBars.speed}%"></div></div></div>
                <div class="m-stat"><span>ULTIMATE</span><div class="m-bar"><div style="width:${ship.statBars.ultimate}%"></div></div></div>
              </div>`
            : ''
        }
      `;

      if (ship.unlocked) {
        card.addEventListener('click', () => this.handlers.onSelectShip(ship.id, 'hangar'));
      }
      shipList.appendChild(card);
    });

    const selected = getShipById(saveData.selectedShipId);
    document.getElementById('hangar-3d-caption').innerHTML = `
      ${selected.pilot ? `<span class="signature-label">Pilot / ${selected.pilot}</span>` : ''}
      <h3>${selected.name}</h3>
      <p>${selected.tagline}</p>
      <p style="color: var(--gold); margin-top: 6px; font-weight: 700;">
        ULTIMATE: ${selected.ultimate.name} — ${selected.ultimate.description}
      </p>
      <p class="passive-line">PASSIVE: ${selected.passive.name} — ${selected.passive.description}</p>
    `;

    // Render Permanent Upgrades
    const upList = document.getElementById('hangar-upgrade-list');
    upList.innerHTML = '';
    HANGAR_UPGRADES.forEach((up) => {
      const lvl = saveData.upgrades[up.id] || 0;
      const isMax = lvl >= up.maxLevel;
      const cost = getUpgradeCost(up, lvl);
      const canAfford = !isMax && saveData.credits >= cost;

      let pips = '';
      for (let i = 0; i < up.maxLevel; i++) {
        pips += `<span class="pip ${i < lvl ? 'filled' : ''}"></span>`;
      }

      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="upgrade-info">
          <h4>${up.name} (LV.${lvl}/${up.maxLevel})</h4>
          <p>${up.desc}</p>
          <div class="pip-bar">${pips}</div>
        </div>
        <button class="btn ${canAfford ? 'btn-primary' : 'btn-ghost'} btn-sm" ${canAfford ? '' : 'disabled'}>
          ${isMax ? 'MAX' : `${cost} CR`}
        </button>
      `;

      if (canAfford) {
        row.querySelector('button').addEventListener('click', () => this.handlers.onBuyUpgrade(up.id));
      }
      upList.appendChild(row);
    });
  }

  renderSectors(saveData, focusSectorId = null) {
    if (focusSectorId) {
      if (focusSectorId !== this.selectedSectorId) this.selectedThreat = 0;
      this.selectedSectorId = focusSectorId;
    } else if (this.selectedSectorId > saveData.highestUnlockedSector) {
      this.selectedSectorId = saveData.highestUnlockedSector;
    }

    const activeShip = getShipById(saveData.selectedShipId);
    document.getElementById('sectors-ship-badge').textContent = `SHIP: ${activeShip.codename}`;

    const grid = document.getElementById('sector-grid');
    grid.innerHTML = '';

    SECTORS.forEach((sec) => {
      const unlocked = sec.id <= saveData.highestUnlockedSector;
      const cleared = saveData.completedSectors.includes(sec.id);
      const tile = document.createElement('div');
      tile.className = `sector-tile ${unlocked ? '' : 'locked'} ${sec.id === this.selectedSectorId ? 'selected' : ''}`;
      tile.innerHTML = `
        <div class="sector-num">
          <span>SECTOR ${String(sec.id).padStart(2, '0')}</span>
          <span class="sector-cleared">${cleared ? `✓ ${saveData.sectorThreat[sec.id] ? THREAT_NAMES[saveData.sectorThreat[sec.id]] : 'CLEARED'}` : unlocked ? 'OPEN' : '🔒 LOCKED'}</span>
        </div>
        <div class="sector-name">${sec.name}</div>
        <div class="sector-threat">DANGER: ${sec.threatLabel}</div>
      `;

      if (unlocked) {
        tile.addEventListener('click', () => {
          this.selectedSectorId = sec.id;
          this.renderSectors(saveData, sec.id);
          this.handlers.onPreviewSectorTheme(sec.id);
        });
      }
      grid.appendChild(tile);
    });

    const sec = getSectorById(this.selectedSectorId);
    const best = saveData.sectorBestScores[sec.id] || 0;
    const openThreat = unlockedThreat(saveData, sec.id);
    const threat = this.selectedThreat = Math.min(this.selectedThreat, openThreat);
    const terms = threatStats(threat);
    const detail = document.getElementById('sector-detail');
    detail.innerHTML = `
      <div>
        <div class="topbar-kicker">${sec.subtitle}</div>
        <h3>${sec.name}</h3>
        <p style="color: var(--muted); margin-top: 8px; line-height: 1.45;">${sec.description}</p>
        <div class="detail-meta">
          <div><span>Danger</span><strong style="color: var(--gold)">${sec.threatLabel} (${sec.difficulty}/10)</strong></div>
          <div><span>Hostile Waves</span><strong>${sec.waves.length} Waves + Boss</strong></div>
          <div><span>Sector Boss</span><strong style="color: var(--red)">${sec.boss.name}</strong></div>
          <div><span>Clear Bounty</span><strong style="color: var(--gold)">+${Math.round(sec.rewardCredits * terms.bounty)} CR</strong></div>
          <div><span>Best Score</span><strong>${best.toLocaleString()}</strong></div>
        </div>
        <div class="threat-box">
          ${openThreat === 0 ? '<p class="threat-rule">Clear this sector to open Threat Levels: harder fights, bigger bounties.</p>' : `
            <div class="threat-picker" role="group" aria-label="Threat Level">
              ${THREAT_NAMES.map((name, level) => `<button type="button" class="threat-pip" data-level="${level}" aria-label="${name}" aria-pressed="${level === threat}" ${level > openThreat ? 'disabled' : ''}>${level === 0 ? 'STD' : name.split(' ')[1]}</button>`).join('')}
            </div>
            <div class="threat-terms"><strong>${THREAT_NAMES[threat]}</strong><span>${threat > 0 ? `+${Math.round((terms.bounty - 1) * 100)}% credits and score` : ''}</span></div>
            <ul class="threat-rules">${(threat === 0 ? [THREAT_RULES[0]] : THREAT_RULES.slice(1, threat + 1)).map((rule) => `<li>${rule}</li>`).join('')}</ul>
          `}
        </div>
      </div>
      <button id="btn-deploy-sector" class="btn btn-primary btn-full">
        LAUNCH SECTOR ${String(sec.id).padStart(2, '0')} →
      </button>
    `;

    detail.querySelectorAll('.threat-pip').forEach((pip) => pip.addEventListener('click', () => {
      this.selectedThreat = Number(pip.dataset.level);
      this.renderSectors(saveData);
      document.querySelector(`.threat-pip[data-level="${this.selectedThreat}"]`).focus();
    }));
    document.getElementById('btn-deploy-sector').addEventListener('click', () => {
      this.handlers.onStartSector(sec.id, threat);
    });
  }

  openSettings(returnScreen) {
    this.settingsReturnScreen = returnScreen;
    const s = this.handlers.getSettings();
    document.getElementById('opt-master').value = Math.round(s.masterVolume * 100);
    document.getElementById('val-master').textContent = `${Math.round(s.masterVolume * 100)}%`;
    document.getElementById('opt-sfx').value = Math.round(s.sfxVolume * 100);
    document.getElementById('val-sfx').textContent = `${Math.round(s.sfxVolume * 100)}%`;
    document.getElementById('opt-bgm').value = Math.round(s.bgmVolume * 100);
    document.getElementById('val-bgm').textContent = `${Math.round(s.bgmVolume * 100)}%`;
    document.getElementById('opt-graphics').value = s.graphics || 'high';
    document.getElementById('opt-camera').value = s.cameraMode === 'chase' ? 'chase' : 'tactical';
    document.getElementById('opt-autofire').checked = !!s.autoFire;
    document.getElementById('opt-shake').checked = s.screenShake !== false;
    document.getElementById('opt-mouse').checked = !!s.mouseAimMove;

    if (returnScreen === 'pause') this.screens.pause.classList.remove('active');
    this.screens.settings.classList.add('active');
  }

  _readSettingsForm() {
    return {
      masterVolume: Number(document.getElementById('opt-master').value) / 100,
      sfxVolume: Number(document.getElementById('opt-sfx').value) / 100,
      bgmVolume: Number(document.getElementById('opt-bgm').value) / 100,
      graphics: document.getElementById('opt-graphics').value,
      cameraMode: document.getElementById('opt-camera').value,
      autoFire: document.getElementById('opt-autofire').checked,
      screenShake: document.getElementById('opt-shake').checked,
      mouseAimMove: document.getElementById('opt-mouse').checked
    };
  }

  _closeSettings(save) {
    if (save) {
      this.handlers.onSaveSettings(this._readSettingsForm());
    } else {
      this.handlers.onPreviewSettings(this.handlers.getSettings());
    }
    this.screens.settings.classList.remove('active');
    if (this.settingsReturnScreen === 'pause' && this.screens.hud.classList.contains('active')) {
      this.screens.pause.classList.add('active');
    }
  }

  setCombatCamera(mode, skippable = false) {
    const button = document.getElementById('btn-hud-camera');
    const chase = mode === 'chase';
    const label = skippable ? 'SKIP' : 'VIEW';
    const title = skippable ? 'Skip cinematic [C]' : `Camera View [C]: ${chase ? 'Chase' : 'Tactical'}`;
    if (button.title === title) return;
    button.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', skippable ? 'Skip cinematic' : 'Chase camera');
    if (skippable) button.removeAttribute('aria-pressed');
    else button.setAttribute('aria-pressed', String(chase));
  }

  isDraftOpen() {
    return this.screens.draft.classList.contains('active');
  }

  showDraft(options, owned) {
    this.draftOpenedAt = performance.now();
    const touch = isTouchDevice();
    document.getElementById('draft-sub').textContent = touch ? 'TAP ONE TO INSTALL' : 'CLICK OR PRESS 1 / 2 / 3';
    const cards = document.getElementById('draft-cards');
    cards.replaceChildren(...options.map((module, i) => {
      const level = (owned[module.id] || 0) + 1;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-card';
      card.dataset.kind = module.kind;
      card.style.setProperty('--i', i);
      card.innerHTML = `
        <span class="draft-icon">${moduleIcon(module.id)}</span>
        <span class="draft-kind">${MODULE_KINDS[module.kind]}${level > 1 ? ` // LV.${level}` : ''}</span>
        <strong class="draft-name">${module.name}</strong>
        <span class="draft-desc">${describeModule(module, owned)}</span>
        ${touch ? '' : `<kbd>${i + 1}</kbd>`}
      `;
      card.addEventListener('click', () => this.pickDraft(i));
      return card;
    }));
    this.draftOptions = options;
    this.renderBuild('draft-build', owned);
    this.screens.draft.classList.add('active');
  }

  pickDraft(index) {
    const module = this.draftOptions?.[index];
    if (!module || !this.isDraftOpen() || performance.now() - this.draftOpenedAt < DRAFT_INPUT_LOCK) return;
    this.screens.draft.classList.remove('active');
    this.handlers.onPickModule(module.id);
  }

  /** Lists installed modules as chips; hidden while there are none. */
  renderBuild(elementId, owned = {}) {
    const ids = Object.keys(owned);
    const el = document.getElementById(elementId);
    el.classList.toggle('hidden', ids.length === 0);
    el.innerHTML = ids.map((id) => {
      const { name, kind } = getModule(id);
      return `<span class="build-chip" data-kind="${kind}">${moduleIcon(id)}${name}${owned[id] > 1 ? ` ×${owned[id]}` : ''}</span>`;
    }).join('');
  }

  setPauseVisible(visible) {
    this.screens.hud.classList.toggle('hud-paused', !!visible);
    if (visible) {
      this.screens.pause.classList.add('active');
    } else {
      this.screens.pause.classList.remove('active');
      this.screens.settings.classList.remove('active');
    }
  }

  updateHud(data) {
    document.getElementById('hud-sector-name').textContent = data.isEndless
      ? data.isDaily ? 'DAILY RUN' : '∞ INFINITE ABYSS'
      : data.threat > 0
        ? `S${String(data.sectorId).padStart(2, '0')} // ${THREAT_NAMES[data.threat]}`
        : `SECTOR ${String(data.sectorId).padStart(2, '0')} // ${data.sectorName}`;
    document.getElementById('hud-wave-tag').textContent = data.boss
      ? data.isEndless
        ? `W${data.waveCurrent} • BOSS`
        : 'BOSS ENGAGED'
      : data.isEndless
        ? `WAVE ${data.waveCurrent} • ×${(data.difficulty || 1).toFixed(1)}`
        : `WAVE ${data.waveCurrent}/${data.waveTotal}`;

    document.getElementById('hud-hp-text').textContent = `${data.hp} / ${data.maxHp}`;
    document.getElementById('hud-hp-fill').style.width = `${Math.max(0, (data.hp / data.maxHp) * 100)}%`;

    this.screens.hud.classList.toggle('is-critical', data.critical);
    this.screens.hud.classList.toggle('has-boss', !!data.boss);
    this.screens.hud.classList.toggle('is-flow', data.flowActive);
    document.getElementById('hud-flow-text').textContent = data.flowActive ? 'SCORE x2' : `${Math.floor(data.flow * 100)}%`;
    document.getElementById('hud-flow-fill').style.width = `${data.flow * 100}%`;

    document.getElementById('hud-shield-text').textContent = `${data.shield} / ${data.maxShield}`;
    document.getElementById('hud-shield-fill').style.width = `${Math.max(0, (data.shield / Math.max(1, data.maxShield)) * 100)}%`;

    document.getElementById('hud-score').textContent = data.score.toLocaleString().padStart(6, '0');
    const comboEl = document.getElementById('hud-combo');
    if (data.combo >= 2) {
      comboEl.classList.remove('hidden');
      const mult = Math.min(8, 1 + Math.floor(data.combo / 4));
      document.getElementById('hud-combo-text').textContent = `${data.combo} HITS // x${mult}`;
      document.getElementById('hud-combo-time').style.transform = `scaleX(${data.comboLeft})`;
    } else {
      comboEl.classList.add('hidden');
    }

    // Weapon evolution HUD + Active lethal module chips
    document.getElementById('hud-weapon-lvl').textContent = `LV.${data.weaponTier.level}`;
    document.getElementById('hud-weapon-name').textContent = data.weaponTier.name;
    document.getElementById('hud-weapon-desc').textContent = data.weaponTier.summary;
    document.getElementById('hud-weapon-fill').style.width = `${Math.round(data.weaponProgress * 100)}%`;
    document.getElementById('hud-overdrive-tag').classList.toggle('hidden', !data.overdriveActive);

    const activeMods = new Set(data.weaponTier.unlockedModules || ['PULSE']);
    if (data.bonusMissiles > 0) activeMods.add('MISSILES');
    if (data.bonusRockets > 0) activeMods.add('ROCKET');
    document.querySelectorAll('#hud-weapon-modules .w-chip').forEach((chip) => {
      const mod = chip.getAttribute('data-mod');
      chip.classList.toggle('on', activeMods.has(mod));
    });

    // Ultimate gauge HUD
    const ultBtn = document.getElementById('btn-hud-ult');
    const isTouch = isTouchDevice();
    const cooling = data.ultCooldown > 0;
    const charge = cooling ? 100 * (1 - data.ultCooldown / data.ultCooldownTotal) : data.ultCharge;
    document.getElementById('hud-ult-name').textContent = data.ultName;
    document.getElementById('hud-ult-pct').textContent = data.ultActive ? 'ACTIVE!' : cooling ? `${Math.ceil(data.ultCooldown)}s` : `${data.ultCharge}%`;
    document.getElementById('hud-ult-fill').style.width = `${data.ultActive ? 100 : charge}%`;
    const ready = data.ultCharge >= 100 && !data.ultActive && !cooling;
    ultBtn.classList.toggle('ready', ready || data.ultActive);
    document.getElementById('hud-ult-hint').textContent = data.ultActive
      ? data.ultCallout || 'HYPER WEAPON ENGAGED!'
      : cooling ? 'REACTOR COOLDOWN'
      : ready ? (isTouch ? '⚡ TAP HERE TO ACTIVATE!' : 'READY! PRESS [E] / [SHIFT] / CLICK')
      : isTouch ? 'CHARGING... TAP WHEN 100%' : 'CHARGING... [E / SHIFT]';
    this.setCombatCamera(data.cameraMode, data.ultCameraSkippable);

    // Boss bar (supports multi-layered HP stacks!)
    const bossBox = document.getElementById('hud-boss-box');
    if (data.boss) {
      bossBox.classList.remove('hidden');
      const turretNote = data.boss.aliveTurrets > 0 ? ` [${data.boss.aliveTurrets} TURRET${data.boss.aliveTurrets > 1 ? 'S' : ''}]` : '';
      const { signature, exposed } = data.boss;
      bossBox.classList.toggle('is-signature', !!signature);
      bossBox.classList.toggle('is-exposed', exposed > 0);
      document.getElementById('hud-boss-name').textContent = signature
        ? `⚠ ${signature}`
        : exposed > 0 ? `EXPOSED // DAMAGE x${exposed}` : `${data.boss.name} — ${data.boss.title}${turretNote}`;
      document.getElementById('hud-boss-hp').textContent = `${data.boss.hp.toLocaleString('en-US')} / ${data.boss.maxHp.toLocaleString('en-US')}`;

      const totalLayers = Math.max(1, data.boss.layers || 1);
      const layerSize = data.boss.maxHp / totalLayers;
      const remainingLayers =
        data.boss.hp <= 0 ? 0 : Math.min(totalLayers, Math.max(1, Math.ceil(data.boss.hp / layerSize)));
      const layerFloor = Math.max(0, remainingLayers - 1) * layerSize;
      const layerPct =
        data.boss.hp <= 0 ? 0 : Math.min(100, Math.max(0, ((data.boss.hp - layerFloor) / layerSize) * 100));

      const layerColors = [
        'linear-gradient(90deg, #ff1e4d, #ff6c38)',
        'linear-gradient(90deg, #ff7b1c, #ffcf33)',
        'linear-gradient(90deg, #ffd028, #7bff57)',
        'linear-gradient(90deg, #00e5ff, #3e8eff)',
        'linear-gradient(90deg, #b84cff, #ff47c2)',
        'linear-gradient(90deg, #ffffff, #7ef6ff)'
      ];
      const trackUnderColors = [
        'rgba(255, 255, 255, 0.12)',
        'rgba(255, 42, 77, 0.34)',
        'rgba(255, 138, 36, 0.34)',
        'rgba(255, 208, 40, 0.32)',
        'rgba(0, 229, 255, 0.28)',
        'rgba(184, 76, 255, 0.32)'
      ];

      const colorIdx = Math.max(0, Math.min(layerColors.length - 1, remainingLayers - 1));
      const fillEl = document.getElementById('hud-boss-fill');
      const trackEl = document.getElementById('hud-boss-track');
      const layersEl = document.getElementById('hud-boss-layers');
      fillEl.style.width = `${layerPct}%`;
      fillEl.style.background = layerColors[colorIdx];
      if (trackEl) trackEl.style.background = trackUnderColors[colorIdx];
      if (layersEl) {
        if (totalLayers > 1 && remainingLayers > 0) {
          layersEl.textContent = `×${remainingLayers}`;
          layersEl.classList.remove('hidden');
        } else {
          layersEl.classList.add('hidden');
        }
      }
    } else {
      bossBox.classList.add('hidden');
    }
  }

  showBanner(title, subtitle, style = 'upgrade') {
    const el = document.getElementById('hud-banner');
    el.className = `hud-banner ${style}`;
    document.getElementById('hud-banner-title').textContent = title;
    document.getElementById('hud-banner-sub').textContent = subtitle;
    el.classList.remove('hidden');

    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => {
      el.classList.add('hidden');
    }, style === 'boss' ? 2100 : 1700);
  }

  showFloatText(text, tone = 'cyan', pos = { xPct: 50, yPct: 68 }) {
    const layer = document.getElementById('hud-float-layer');
    if (!layer) return;
    while (layer.children.length >= 16) {
      layer.firstChild.remove();
    }
    const el = document.createElement('div');
    el.className = `float-tag ${tone}`;
    el.textContent = text;
    const jitterX = (Math.random() - 0.5) * 6;
    const jitterY = -(layer.children.length % 3) * 3.0;
    el.style.left = `${Math.max(10, Math.min(90, pos.xPct + jitterX))}%`;
    el.style.top = `${Math.max(14, Math.min(82, pos.yPct + jitterY))}%`;
    layer.appendChild(el);

    setTimeout(() => {
      el.remove();
    }, 960);
  }

  showDamageNumber(amount, isCrit = false, pos = { xPct: 50, yPct: 40 }) {
    const layer = document.getElementById('hud-float-layer');
    if (!layer) return;
    while (layer.children.length >= 18) {
      layer.firstChild.remove();
    }
    const el = document.createElement('div');
    el.className = `dmg-num ${isCrit ? 'crit' : ''}`;
    el.textContent = isCrit ? `${amount}!` : `${amount}`;
    const jitterX = (Math.random() - 0.5) * 5.5;
    const jitterY = (Math.random() - 0.5) * 3.5;
    el.style.left = `${Math.max(8, Math.min(92, pos.xPct + jitterX))}%`;
    el.style.top = `${Math.max(12, Math.min(82, pos.yPct + jitterY))}%`;
    layer.appendChild(el);

    setTimeout(() => {
      el.remove();
    }, isCrit ? 680 : 540);
  }

  clearFloats() {
    const layer = document.getElementById('hud-float-layer');
    if (layer) layer.innerHTML = '';
    const banner = document.getElementById('hud-banner');
    if (banner) banner.classList.add('hidden');
  }

  isResultOpen() {
    return this.screens.result.classList.contains('active');
  }

  /** The three things worth knowing after a run: what you beat, how close you were, what it buys. */
  _renderResultHooks(isVictory, result, { records = [], progress = [], saveData }) {
    const progressEl = document.getElementById('result-progress');
    progressEl.classList.toggle('hidden', progress.length === 0);
    progressEl.innerHTML = progress.map(({ text, value, done }) =>
      `<div class="${done ? 'done' : ''}"><span>${text}</span><strong>${value}</strong></div>`).join('');

    const recordEl = document.getElementById('result-record');
    recordEl.classList.toggle('hidden', records.length === 0);
    recordEl.textContent = `NEW ${records.join(' + ')}`;

    const noteEl = document.getElementById('result-note');
    let note = '';
    if (result.bossHpLeft) note = `${result.bossName} HAD ${result.bossHpLeft}% HULL LEFT`;
    else if (isVictory && result.rank !== 'S') note = `${RANK_FLOOR[NEXT_RANK[result.rank]] - result.points} PTS FROM RANK ${NEXT_RANK[result.rank]}`;
    else if (isVictory) note = result.damageTaken === 0 ? 'FLAWLESS // ZERO DAMAGE TAKEN' : 'TOP RANK SECURED';
    noteEl.classList.toggle('hidden', !note);
    noteEl.textContent = note;

    const upgrades = HANGAR_UPGRADES
      .filter((def) => (saveData.upgrades[def.id] || 0) < def.maxLevel)
      .map((def) => ({ name: def.name, cost: getUpgradeCost(def, saveData.upgrades[def.id] || 0) }))
      .sort((a, b) => a.cost - b.cost);
    document.getElementById('result-upgrade').classList.toggle('hidden', upgrades.length === 0);
    if (upgrades.length === 0) return;
    const { name, cost } = upgrades[0];
    const short = cost - saveData.credits;
    document.getElementById('res-upgrade-name').textContent = name.toUpperCase();
    document.getElementById('res-upgrade-gap').textContent = short > 0 ? `${short} CR TO GO` : 'READY IN HANGAR';
    document.getElementById('res-upgrade-fill').style.width = `${Math.min(100, (saveData.credits / cost) * 100)}%`;
  }

  /** Arrives shortly after a Daily Run ends; ignored if the pilot has already moved on. */
  setDailyStanding(text) {
    if (!this.isResultOpen() || !this.resultDay) return;
    const noteEl = document.getElementById('result-note');
    noteEl.textContent = text;
    noteEl.classList.remove('hidden');
    noteEl.classList.add('standing');
  }

  showResult(isVictory, result, context) {
    this.resultDay = result.day;
    document.getElementById('result-note').classList.remove('standing');
    this._renderResultHooks(isVictory, result, context);
    this.renderBuild('result-build', result.modules);
    const retryBtn = document.getElementById('btn-res-retry');
    retryBtn.textContent = isTouchDevice() ? 'RETRY' : 'RETRY [R]';
    retryBtn.classList.toggle('btn-primary', !isVictory);
    retryBtn.classList.toggle('btn-secondary', isVictory);
    this.screens.result.classList.add('active');
    this.screens.hud.classList.add('hud-paused');
    const isEndless = !!result.isEndless;
    const isFinalClear = isVictory && result.sectorId >= SECTORS.length;

    document.getElementById('result-kicker').textContent = result.day
      ? `DAILY RUN ${result.day} — ${result.bossesDefeated} BOSS${result.bossesDefeated === 1 ? '' : 'ES'}`
      : isEndless
      ? `ABYSS SURVIVED — WAVE ${result.waveReached || 1} (${result.bossesDefeated || 0} BOSSES)`
      : isVictory
        ? isFinalClear
          ? 'GALACTIC CAMPAIGN CONQUERED!'
          : `SECTOR ${String(result.sectorId).padStart(2, '0')} SECURED${result.threat ? ` // ${THREAT_NAMES[result.threat]}` : ''}`
        : `SECTOR ${String(result.sectorId).padStart(2, '0')} FAILED`;

    document.getElementById('result-title').textContent = isEndless
      ? result.day ? 'DAILY RUN FILED' : 'INFINITE ABYSS ENDED'
      : isVictory
        ? isFinalClear
          ? 'ARMADA DESTROYED'
          : 'MISSION COMPLETE'
        : 'SHIP DESTROYED';

    const rankEl = document.getElementById('result-rank');
    rankEl.textContent = isEndless ? `W${result.waveReached || 1}` : isVictory ? result.rank : '✕';
    rankEl.classList.toggle('wide', rankEl.textContent.length > 2);
    rankEl.style.color = isEndless ? 'var(--cyan)' : isVictory ? 'var(--gold)' : 'var(--red)';
    rankEl.style.borderColor = isEndless ? 'var(--cyan)' : isVictory ? 'var(--gold)' : 'var(--red)';

    document.getElementById('res-score').textContent = result.score.toLocaleString();
    document.getElementById('res-kills').textContent = result.kills;
    document.getElementById('res-combo').textContent = result.maxCombo;
    document.getElementById('res-credits').textContent = `+${result.credits} CR`;

    const nextBtn = document.getElementById('btn-res-next');
    this.nextFlight = isVictory ? nextFlight(result, SECTORS.length) : null;
    nextBtn.classList.toggle('hidden', !this.nextFlight);
    if (this.nextFlight) {
      const { sectorId, threat } = this.nextFlight;
      nextBtn.textContent = `${threat > 0 ? THREAT_NAMES[threat] : `SECTOR ${String(sectorId).padStart(2, '0')}`} →`;
    }
  }
}

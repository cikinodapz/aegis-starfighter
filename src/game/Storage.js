const STORAGE_KEY = 'aegis_starfighter_3d_save_v1';

const DEFAULT_SAVE = {
  hasPlayed: false,
  selectedShipId: 'valkyrie',
  highestUnlockedSector: 1,
  lastPlayedSector: 1,
  completedSectors: [],
  credits: 150,
  highScore: 0,
  bestEndlessScore: 0,
  bestEndlessWave: 0,
  sectorBestScores: {},
  sectorBestRanks: {},
  sectorThreat: {},
  daily: null,
  pendingRun: null,
  upgrades: {
    hull: 0,
    shield: 0,
    weapons: 0,
    thrusters: 0,
    reactor: 0
  },
  settings: {
    masterVolume: 0.75,
    sfxVolume: 0.85,
    bgmVolume: 0.55,
    graphics: 'high',
    cameraMode: 'tactical',
    screenShake: true,
    autoFire: false,
    mouseAimMove: false
  }
};

export class Storage {
  static load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_SAVE),
        ...parsed,
        upgrades: {
          ...DEFAULT_SAVE.upgrades,
          ...(parsed.upgrades || {})
        },
        settings: {
          ...DEFAULT_SAVE.settings,
          ...(parsed.settings || {})
        },
        sectorBestScores: {
          ...(parsed.sectorBestScores || {})
        },
        sectorBestRanks: {
          ...(parsed.sectorBestRanks || {})
        },
        sectorThreat: {
          ...(parsed.sectorThreat || {})
        },
        completedSectors: Array.isArray(parsed.completedSectors) ? parsed.completedSectors : []
      };
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }

  static save(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
  }

  static reset() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    return structuredClone(DEFAULT_SAVE);
  }
}

export const SECTORS = [
  {
    id: 1,
    name: 'ORBITAL OUTPOST',
    subtitle: 'Sector 01 // Outer Perimeter',
    difficulty: 1,
    threatLabel: 'LOW',
    description: 'Patrol scouts have breached the outer relay ring. Test your flight systems and collect weapon cores.',
    rewardCredits: 220,
    theme: {
      bgTop: '#060c1f',
      bgBottom: '#0d1b3a',
      nebulaPrimary: 0x1e5aff,
      nebulaSecondary: 0x00d4ff,
      ambientColor: 0x5577aa,
      dirLightColor: 0xd8f0ff,
      asteroidCount: 10,
      asteroidColor: 0x4b5568,
      starSpeed: 1.0
    },
    waves: [
      { delay: 1.2, formation: 'line', enemy: 'scout', count: 5 },
      { delay: 4.5, formation: 'v_formation', enemy: 'scout', count: 5 },
      { delay: 4.5, formation: 'pincer', enemy: 'scout', count: 6 },
      { delay: 5.0, formation: 'escort', enemy: 'striker', escort: 'scout', count: 4 },
      { delay: 5.0, formation: 'v_formation', enemy: 'striker', count: 5 },
      { delay: 6.5, formation: 'sine_stream', enemy: 'scout', count: 7 },
      { delay: 5.0, formation: 'line', enemy: 'striker', count: 5 },
      { delay: 5.0, formation: 'pincer', enemy: 'weaver', count: 6 },
      { delay: 5.0, formation: 'swarm', enemy: 'scout', count: 9 },
      { delay: 5.0, formation: 'v_formation', enemy: 'weaver', count: 7 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'striker', count: 5 }
    ],
    boss: {
      name: 'VANGUARD SENTINEL',
      title: 'Orbital Patrol Corvette',
      archetype: 'sentinel',
      hp: 900,
      scale: 2.3,
      primaryColor: 0x566882,
      glowColor: 0xff5a36,
      attackSpeed: 1.0,
      patterns: ['spread3', 'aimed_burst']
    }
  },
  {
    id: 2,
    name: 'CRIMSON BELT',
    subtitle: 'Sector 02 // Asteroid Drift',
    difficulty: 2,
    threatLabel: 'MODERATE',
    description: 'Dense mineral asteroids and agile weaving interceptors lurk in the crimson dust field.',
    rewardCredits: 300,
    theme: {
      bgTop: '#16070d',
      bgBottom: '#2b0d19',
      nebulaPrimary: 0xd9384a,
      nebulaSecondary: 0xff8a3d,
      ambientColor: 0x885566,
      dirLightColor: 0xffd2b8,
      asteroidCount: 22,
      asteroidColor: 0x6e4742,
      starSpeed: 1.15
    },
    waves: [
      { delay: 1.2, formation: 'v_formation', enemy: 'scout', count: 6 },
      { delay: 4.2, formation: 'sine_stream', enemy: 'weaver', count: 6 },
      { delay: 4.5, formation: 'pincer', enemy: 'striker', count: 6 },
      { delay: 5.0, formation: 'line', enemy: 'weaver', count: 7 },
      { delay: 5.2, formation: 'escort', enemy: 'bomber', escort: 'scout', count: 5 },
      { delay: 6.5, formation: 'swarm', enemy: 'kamikaze', count: 6 },
      { delay: 5.0, formation: 'v_formation', enemy: 'striker', count: 7 },
      { delay: 5.0, formation: 'sine_stream', enemy: 'weaver', count: 8 },
      { delay: 5.0, formation: 'escort', enemy: 'gunship', escort: 'weaver', count: 6 },
      { delay: 5.0, formation: 'pincer', enemy: 'weaver', count: 8 }
    ],
    boss: {
      name: 'IRON JAW CRUSHER',
      title: 'Mining Siege Frigate',
      archetype: 'crusher',
      hp: 1350,
      scale: 2.5,
      primaryColor: 0x7c4a3d,
      glowColor: 0xff922b,
      attackSpeed: 1.08,
      patterns: ['spread5', 'radial_ring', 'aimed_burst']
    }
  },
  {
    id: 3,
    name: 'AMETHYST NEBULA',
    subtitle: 'Sector 03 // Ionized Drift',
    difficulty: 3,
    threatLabel: 'MODERATE+',
    description: 'Violet cosmic clouds conceal twin-cannon gunships and high-speed flankers.',
    rewardCredits: 390,
    theme: {
      bgTop: '#100624',
      bgBottom: '#260d48',
      nebulaPrimary: 0x8e3bff,
      nebulaSecondary: 0xff3bbd,
      ambientColor: 0x7755aa,
      dirLightColor: 0xe9ccff,
      asteroidCount: 14,
      asteroidColor: 0x52406e,
      starSpeed: 1.25
    },
    waves: [
      { delay: 1.2, formation: 'pincer', enemy: 'weaver', count: 6 },
      { delay: 4.0, formation: 'escort', enemy: 'gunship', escort: 'scout', count: 5 },
      { delay: 4.8, formation: 'swarm', enemy: 'kamikaze', count: 7 },
      { delay: 4.6, formation: 'v_formation', enemy: 'striker', count: 6 },
      { delay: 5.2, formation: 'escort', enemy: 'gunship', escort: 'weaver', count: 6 },
      { delay: 6.5, formation: 'line', enemy: 'shielder', count: 5 },
      { delay: 5.0, formation: 'sine_stream', enemy: 'weaver', count: 9 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'kamikaze', count: 6 },
      { delay: 5.0, formation: 'pincer', enemy: 'gunship', count: 6 }
    ],
    boss: {
      name: 'NEBULA WRAITH',
      title: 'Phantom Stealth Carrier',
      archetype: 'wraith',
      hp: 2100,
      hpLayers: 2,
      scale: 2.6,
      primaryColor: 0x4b3570,
      glowColor: 0xd946ff,
      attackSpeed: 1.15,
      patterns: ['spiral', 'spread5', 'summon_drones']
    }
  },
  {
    id: 4,
    name: 'SOLAR FRONTIER',
    subtitle: 'Sector 04 // Corona Edge',
    difficulty: 4,
    threatLabel: 'ELEVATED',
    description: 'Intense solar radiation amplifies hostile kamikaze raiders and shielded interceptors.',
    rewardCredits: 480,
    theme: {
      bgTop: '#1d0d04',
      bgBottom: '#3b1d07',
      nebulaPrimary: 0xff8c1a,
      nebulaSecondary: 0xffd23f,
      ambientColor: 0xaa7744,
      dirLightColor: 0xfff0c2,
      asteroidCount: 16,
      asteroidColor: 0x7d583a,
      starSpeed: 1.35
    },
    waves: [
      { delay: 1.2, formation: 'swarm', enemy: 'kamikaze', count: 8 },
      { delay: 4.2, formation: 'line', enemy: 'shielder', count: 5 },
      { delay: 4.8, formation: 'sine_stream', enemy: 'weaver', count: 8 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'kamikaze', count: 6 },
      { delay: 5.2, formation: 'pincer', enemy: 'gunship', count: 6 },
      { delay: 5.0, formation: 'v_formation', enemy: 'shielder', count: 6 },
      { delay: 6.5, formation: 'sniper_wall', enemy: 'sniper', count: 4 },
      { delay: 5.0, formation: 'swarm', enemy: 'kamikaze', count: 10 },
      { delay: 5.0, formation: 'escort', enemy: 'gunship', escort: 'weaver', count: 7 },
      { delay: 5.0, formation: 'line', enemy: 'striker', count: 8 }
    ],
    boss: {
      name: 'HELIOS VALKYRION',
      title: 'Solar Flare Destroyer',
      archetype: 'helios',
      hp: 2850,
      hpLayers: 2,
      scale: 2.8,
      primaryColor: 0x8a5828,
      glowColor: 0xffc830,
      attackSpeed: 1.22,
      patterns: ['twin_beam', 'spread5', 'radial_ring']
    }
  },
  {
    id: 5,
    name: 'CRYO VOID',
    subtitle: 'Sector 05 // Frozen Expanse',
    difficulty: 5,
    threatLabel: 'HIGH',
    description: 'Sub-zero starlight hides long-range Sniper Frigates and heavy armored carriers.',
    rewardCredits: 600,
    theme: {
      bgTop: '#031521',
      bgBottom: '#072a40',
      nebulaPrimary: 0x00c8ff,
      nebulaSecondary: 0x7df9ff,
      ambientColor: 0x5599bb,
      dirLightColor: 0xd9f8ff,
      asteroidCount: 18,
      asteroidColor: 0x4f788f,
      starSpeed: 1.4
    },
    waves: [
      { delay: 1.2, formation: 'sniper_wall', enemy: 'sniper', count: 4 },
      { delay: 4.5, formation: 'pincer', enemy: 'weaver', count: 8 },
      { delay: 4.8, formation: 'escort', enemy: 'shielder', escort: 'sniper', count: 6 },
      { delay: 5.0, formation: 'swarm', enemy: 'kamikaze', count: 10 },
      { delay: 5.2, formation: 'line', enemy: 'gunship', count: 6 },
      { delay: 5.2, formation: 'escort', enemy: 'bomber', escort: 'shielder', count: 6 },
      { delay: 6.5, formation: 'v_formation', enemy: 'elite', count: 5 },
      { delay: 5.0, formation: 'sniper_wall', enemy: 'sniper', count: 6 },
      { delay: 5.0, formation: 'sine_stream', enemy: 'weaver', count: 10 },
      { delay: 5.0, formation: 'pincer', enemy: 'gunship', count: 7 }
    ],
    boss: {
      name: 'GLACIER SOVEREIGN',
      title: 'Mid-Campaign Cryo Carrier',
      archetype: 'carrier',
      hp: 4000,
      hpLayers: 3,
      hasWingTurrets: true,
      scale: 3.0,
      primaryColor: 0x3b657d,
      glowColor: 0x00f7ff,
      attackSpeed: 1.28,
      patterns: ['twin_beam', 'summon_drones', 'spiral', 'spread7']
    }
  },
  {
    id: 6,
    name: 'TITAN SCRAPYARD',
    subtitle: 'Sector 06 // Wreckage Field',
    difficulty: 6,
    threatLabel: 'HIGH+',
    description: 'Navigate ancient battleship wreckage swarming with heavy bombers and armored gunships.',
    rewardCredits: 720,
    theme: {
      bgTop: '#161108',
      bgBottom: '#2d2312',
      nebulaPrimary: 0xc98a2c,
      nebulaSecondary: 0x7a5c32,
      ambientColor: 0x998055,
      dirLightColor: 0xffe8c2,
      asteroidCount: 28,
      asteroidColor: 0x6b5c49,
      starSpeed: 1.45
    },
    waves: [
      { delay: 1.2, formation: 'line', enemy: 'bomber', count: 5 },
      { delay: 4.5, formation: 'pincer', enemy: 'kamikaze', count: 10 },
      { delay: 4.8, formation: 'sniper_wall', enemy: 'sniper', count: 5 },
      { delay: 5.0, formation: 'escort', enemy: 'gunship', escort: 'shielder', count: 7 },
      { delay: 5.0, formation: 'sine_stream', enemy: 'striker', count: 9 },
      { delay: 5.2, formation: 'escort', enemy: 'bomber', escort: 'sniper', count: 7 },
      { delay: 6.5, formation: 'v_formation', enemy: 'shielder', count: 7 },
      { delay: 5.0, formation: 'swarm', enemy: 'kamikaze', count: 12 },
      { delay: 5.0, formation: 'escort', enemy: 'elite', escort: 'striker', count: 7 },
      { delay: 5.0, formation: 'line', enemy: 'bomber', count: 6 }
    ],
    boss: {
      name: 'COLOSSUS BEHEMOTH',
      title: 'Salvaged Siege Dreadnought',
      archetype: 'behemoth',
      hp: 5100,
      hpLayers: 3,
      hasWingTurrets: true,
      scale: 3.1,
      primaryColor: 0x695a46,
      glowColor: 0xff6e2b,
      attackSpeed: 1.32,
      patterns: ['spread7', 'radial_ring', 'aimed_burst', 'twin_beam']
    }
  },
  {
    id: 7,
    name: 'PLASMA TEMPEST',
    subtitle: 'Sector 07 // High-Energy Rift',
    difficulty: 7,
    threatLabel: 'SEVERE',
    description: 'Supercharged ion storms fuel elite striker wings and plasma-barrage corvettes.',
    rewardCredits: 860,
    theme: {
      bgTop: '#120526',
      bgBottom: '#2c0b59',
      nebulaPrimary: 0x6b2cff,
      nebulaSecondary: 0x00e1ff,
      ambientColor: 0x7766cc,
      dirLightColor: 0xdcd4ff,
      asteroidCount: 18,
      asteroidColor: 0x453b6e,
      starSpeed: 1.55
    },
    waves: [
      { delay: 1.1, formation: 'sine_stream', enemy: 'weaver', count: 10 },
      { delay: 4.2, formation: 'escort', enemy: 'elite', escort: 'striker', count: 6 },
      { delay: 4.8, formation: 'sniper_wall', enemy: 'sniper', count: 6 },
      { delay: 4.6, formation: 'swarm', enemy: 'kamikaze', count: 12 },
      { delay: 5.0, formation: 'pincer', enemy: 'gunship', count: 8 },
      { delay: 5.2, formation: 'escort', enemy: 'elite', escort: 'shielder', count: 7 },
      { delay: 6.5, formation: 'v_formation', enemy: 'elite', count: 7 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'sniper', count: 8 },
      { delay: 5.0, formation: 'sine_stream', enemy: 'striker', count: 11 },
      { delay: 5.0, formation: 'pincer', enemy: 'elite', count: 8 }
    ],
    boss: {
      name: 'TEMPEST ARCHON',
      title: 'Plasma Storm Battleship',
      archetype: 'archon',
      hp: 6300,
      hpLayers: 3,
      hasWingTurrets: true,
      scale: 3.15,
      primaryColor: 0x3b2f6e,
      glowColor: 0x42e8ff,
      attackSpeed: 1.38,
      patterns: ['spiral', 'twin_beam', 'spread7', 'summon_drones']
    }
  },
  {
    id: 8,
    name: 'OBSIDIAN RIFT',
    subtitle: 'Sector 08 // Event Horizon',
    difficulty: 8,
    threatLabel: 'CRITICAL',
    description: 'Deep crimson dark-space guarded by elite stealth squadrons and artillery walls.',
    rewardCredits: 1020,
    theme: {
      bgTop: '#120307',
      bgBottom: '#290611',
      nebulaPrimary: 0xc91432,
      nebulaSecondary: 0x690c36,
      ambientColor: 0x883344,
      dirLightColor: 0xffb3c1,
      asteroidCount: 20,
      asteroidColor: 0x3b242a,
      starSpeed: 1.65
    },
    waves: [
      { delay: 1.1, formation: 'pincer', enemy: 'elite', count: 6 },
      { delay: 4.2, formation: 'swarm', enemy: 'kamikaze', count: 14 },
      { delay: 4.6, formation: 'sniper_wall', enemy: 'sniper', count: 7 },
      { delay: 4.8, formation: 'escort', enemy: 'bomber', escort: 'elite', count: 7 },
      { delay: 5.0, formation: 'line', enemy: 'shielder', count: 8 },
      { delay: 5.0, formation: 'v_formation', enemy: 'elite', count: 7 },
      { delay: 5.2, formation: 'escort', enemy: 'gunship', escort: 'sniper', count: 8 },
      { delay: 6.5, formation: 'sine_stream', enemy: 'elite', count: 8 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'kamikaze', count: 9 },
      { delay: 5.0, formation: 'pincer', enemy: 'shielder', count: 9 }
    ],
    boss: {
      name: 'CRIMSON REAPER',
      title: 'Obsidian Void Executioner',
      archetype: 'reaper',
      hp: 7800,
      hpLayers: 4,
      hasWingTurrets: true,
      scale: 3.25,
      primaryColor: 0x4a2230,
      glowColor: 0xff1e4d,
      attackSpeed: 1.45,
      patterns: ['aimed_burst', 'twin_beam', 'radial_ring', 'spiral']
    }
  },
  {
    id: 9,
    name: 'QUANTUM CORE',
    subtitle: 'Sector 09 // Citadel Approach',
    difficulty: 9,
    threatLabel: 'EXTREME',
    description: 'Emerald hyper-space defense perimeter. Expect relentless elite waves and relentless crossfire.',
    rewardCredits: 1250,
    theme: {
      bgTop: '#031712',
      bgBottom: '#07362b',
      nebulaPrimary: 0x00e699,
      nebulaSecondary: 0x00b8d9,
      ambientColor: 0x339977,
      dirLightColor: 0xc8ffeb,
      asteroidCount: 22,
      asteroidColor: 0x2b5248,
      starSpeed: 1.75
    },
    waves: [
      { delay: 1.0, formation: 'v_formation', enemy: 'elite', count: 8 },
      { delay: 4.0, formation: 'sniper_wall', enemy: 'sniper', count: 8 },
      { delay: 4.5, formation: 'escort', enemy: 'gunship', escort: 'elite', count: 8 },
      { delay: 4.5, formation: 'swarm', enemy: 'kamikaze', count: 15 },
      { delay: 4.8, formation: 'pincer', enemy: 'bomber', count: 8 },
      { delay: 5.0, formation: 'escort', enemy: 'shielder', escort: 'elite', count: 9 },
      { delay: 5.0, formation: 'sine_stream', enemy: 'elite', count: 9 },
      { delay: 6.5, formation: 'line', enemy: 'gunship', count: 9 },
      { delay: 5.0, formation: 'swarm', enemy: 'kamikaze', count: 16 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'sniper', count: 10 }
    ],
    boss: {
      name: 'QUANTUM HYDRA',
      title: 'Hyper-Core Guardian',
      archetype: 'hydra',
      hp: 9600,
      hpLayers: 4,
      hasWingTurrets: true,
      scale: 3.4,
      primaryColor: 0x246358,
      glowColor: 0x00ffaa,
      attackSpeed: 1.52,
      patterns: ['spread7', 'spiral', 'twin_beam', 'summon_drones', 'radial_ring']
    }
  },
  {
    id: 10,
    name: 'OMEGA CITADEL',
    subtitle: 'Sector 10 // Final Stronghold',
    difficulty: 10,
    threatLabel: 'APOCALYPSE',
    description: 'The heart of the hostile armada. Push your weapon systems to MK-VIII and destroy the Omega Leviathan!',
    rewardCredits: 2000,
    theme: {
      bgTop: '#0c0417',
      bgBottom: '#29082b',
      nebulaPrimary: 0xff2674,
      nebulaSecondary: 0x5c2cff,
      ambientColor: 0x884499,
      dirLightColor: 0xffd6f6,
      asteroidCount: 20,
      asteroidColor: 0x3d2547,
      starSpeed: 1.9
    },
    waves: [
      { delay: 1.0, formation: 'v_formation', enemy: 'elite', count: 8 },
      { delay: 4.0, formation: 'escort', enemy: 'bomber', escort: 'sniper', count: 9 },
      { delay: 4.4, formation: 'swarm', enemy: 'kamikaze', count: 16 },
      { delay: 4.5, formation: 'pincer', enemy: 'elite', count: 10 },
      { delay: 4.8, formation: 'sniper_wall', enemy: 'sniper', count: 8 },
      { delay: 4.8, formation: 'escort', enemy: 'gunship', escort: 'shielder', count: 10 },
      { delay: 5.0, formation: 'line', enemy: 'elite', count: 10 },
      { delay: 6.5, formation: 'swarm', enemy: 'kamikaze', count: 18 },
      { delay: 5.0, formation: 'escort', enemy: 'bomber', escort: 'elite', count: 11 },
      { delay: 5.0, formation: 'pincer', enemy: 'gunship', count: 11 },
      { delay: 5.0, formation: 'v_formation', enemy: 'elite', count: 12 }
    ],
    boss: {
      name: 'OMEGA LEVIATHAN',
      title: 'Supreme Armada Flagship',
      archetype: 'leviathan',
      hp: 12800,
      hpLayers: 5,
      hasWingTurrets: true,
      scale: 3.8,
      primaryColor: 0x3b2952,
      glowColor: 0xff2975,
      attackSpeed: 1.62,
      patterns: ['twin_beam', 'spiral', 'spread7', 'radial_ring', 'summon_drones', 'aimed_burst']
    }
  }
];

export function getSectorById(id) {
  return SECTORS.find((s) => s.id === id) || SECTORS[0];
}

export const ENDLESS_THEME = {
  bgTop: '#130311',
  bgBottom: '#2d0622',
  nebulaPrimary: 0xff1e56,
  nebulaSecondary: 0x7b2cff,
  ambientColor: 0x994466,
  dirLightColor: 0xffd6e6,
  asteroidCount: 22,
  asteroidColor: 0x3f2438,
  starSpeed: 1.75
};

const ENDLESS_FORMATIONS = ['v_formation', 'pincer', 'sine_stream', 'escort', 'sniper_wall', 'swarm', 'line'];

/** `random` is seeded in the Daily Run, so everyone meets the same waves. */
export function generateEndlessWave(waveNum, random = Math.random) {
  const pool =
    waveNum <= 2
      ? ['striker', 'weaver', 'kamikaze']
      : waveNum <= 5
        ? ['striker', 'weaver', 'kamikaze', 'gunship', 'sniper', 'shielder']
        : ['striker', 'kamikaze', 'gunship', 'bomber', 'sniper', 'shielder', 'elite'];

  const enemy = pool[Math.floor(random() * pool.length)];
  const escortPool = ['scout', 'weaver', 'kamikaze', 'sniper', 'shielder'];
  const escort = escortPool[Math.floor(random() * escortPool.length)];

  let formation = ENDLESS_FORMATIONS[Math.floor(random() * ENDLESS_FORMATIONS.length)];
  if (enemy === 'kamikaze') formation = random() < 0.6 ? 'swarm' : 'pincer';
  if (enemy === 'sniper') formation = random() < 0.65 ? 'sniper_wall' : 'escort';

  const count = Math.min(16, 6 + Math.floor(waveNum * 0.85));
  const delay = Math.max(2.6, 4.1 - waveNum * 0.08);
  const hasAmbush = waveNum >= 3;

  return {
    waveNum,
    delay,
    formation,
    enemy,
    escort,
    count,
    hasAmbush
  };
}

export function getEndlessBoss(bossCycle, prevName = '', random = Math.random) {
  // Prefer higher-tier bosses as bossCycle rises, while keeping variety!
  const minIdx = Math.min(5, Math.floor((bossCycle - 1) * 0.8));
  const candidates = SECTORS.slice(minIdx).map((s) => s.boss);
  let picked = candidates[Math.floor(random() * candidates.length)];
  if (candidates.length > 1 && picked.name === prevName) {
    picked = candidates[(candidates.indexOf(picked) + 1) % candidates.length];
  }

  const allPatterns = ['spread7', 'spiral', 'twin_beam', 'radial_ring', 'aimed_burst', 'summon_drones'];
  const patternCount = Math.min(allPatterns.length, 3 + bossCycle);
  const patterns = allPatterns.slice(0, patternCount);

  return {
    ...picked,
    name: `${picked.name} MK-${bossCycle}`,
    title: `Abyss Anomaly // Tier ${bossCycle}`,
    hasWingTurrets: true,
    hpLayers: Math.min(6, 2 + bossCycle),
    hp: Math.round(3600 + bossCycle * 1850 + Math.pow(bossCycle, 1.6) * 520),
    attackSpeed: Math.min(2.35, 1.24 + bossCycle * 0.14),
    patterns
  };
}

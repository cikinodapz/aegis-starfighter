export const SHIPS = [
  {
    id: 'valkyrie',
    name: 'AEGIS VALKYRIE MK-I',
    codename: 'VALKYRIE',
    class: 'Heavy Assault Striker',
    unlocked: true,
    image: './assets/ship_valkyrie.jpg',
    tagline: 'Twin-pronged armored superiority fighter built for sustained frontal firepower.',
    stats: {
      hp: 140,
      shield: 75,
      speed: 28,
      damage: 1.15,
      fireRate: 1.0,
      ultChargeRate: 1.0
    },
    statBars: {
      firepower: 92,
      armor: 88,
      speed: 74,
      ultimate: 90
    },
    colors: {
      hullPrimary: 0x9aa4b2,
      hullSecondary: 0x3b4454,
      hullDark: 0x1d232d,
      accentGlow: 0x18b8ff,
      navLight: 0xff2b4a,
      engineFlame: 0x38d0ff,
      bulletColor: 0x4de2ff,
      heavyColor: 0xffb838,
      ultColor: 0x00d9ff
    },
    weaponStyle: {
      primaryName: 'Twin Vulcan Plasma',
      specialName: 'Seeker Warheads & Rail Lance',
      projectileShape: 'bolt'
    },
    ultimate: {
      name: 'NOVA ORBITAL BARRAGE',
      shortName: 'NOVA BARRAGE',
      description: 'Fires a devastating Twin Hyper-Rail Beam while launching 14 homing plasma warheads and vaporizing enemy bullets.',
      duration: 4.5,
      type: 'nova_barrage'
    },
    passive: {
      name: 'BREACHER HULL',
      description: 'Ramming hurts you 65% less, keeps your combo alive and detonates a shockwave.'
    }
  },
  {
    id: 'viper',
    name: 'PHANTOM VIPER-X',
    codename: 'VIPER-X',
    class: 'Stealth Ion Interceptor',
    unlocked: true,
    image: './assets/ship_viper.jpg',
    tagline: 'Ultra-agile dark-alloy interceptor armed with wing-mounted high-energy cyan ion lances.',
    stats: {
      hp: 110,
      shield: 95,
      speed: 35,
      damage: 1.0,
      fireRate: 1.28,
      ultChargeRate: 1.15
    },
    statBars: {
      firepower: 84,
      armor: 72,
      speed: 96,
      ultimate: 94
    },
    colors: {
      hullPrimary: 0x263142,
      hullSecondary: 0x4d5e75,
      hullDark: 0x131922,
      accentGlow: 0x00f0ff,
      navLight: 0x00b4ff,
      engineFlame: 0x00f2ff,
      bulletColor: 0x00f6ff,
      heavyColor: 0x7a5cff,
      ultColor: 0x45f8ff
    },
    weaponStyle: {
      primaryName: 'Twin Wing Ion Lances',
      specialName: 'Arc Plasma & Phantom Drones',
      projectileShape: 'lance'
    },
    ultimate: {
      name: 'ION TEMPEST OVERDRIVE',
      shortName: 'ION TEMPEST',
      description: 'Opens with a burst of Phase Invulnerability, unleashes a sweeping twin ion-lightning storm & rapid piercing beam volley across the arena.',
      duration: 5.0,
      type: 'ion_tempest'
    },
    passive: {
      name: 'PHASE EDGE',
      description: 'Grazes reach further and charge Flow and the ultimate twice as fast.'
    }
  },
  {
    id: 'sovereign',
    name: 'CRIMSON SOVEREIGN',
    codename: 'SOVEREIGN',
    class: 'Abyssal Bio-Storm Ravager',
    unlocked: true,
    image: './assets/ship_sovereign.jpg',
    tagline: 'Predatory obsidian bio-fighter laced with pulsing crimson energy veins and violet storm lightning.',
    stats: {
      hp: 130,
      shield: 85,
      speed: 32,
      damage: 1.22,
      fireRate: 1.12,
      ultChargeRate: 1.1
    },
    statBars: {
      firepower: 98,
      armor: 84,
      speed: 86,
      ultimate: 98
    },
    colors: {
      hullPrimary: 0x242630,
      hullSecondary: 0x3b3f4f,
      hullDark: 0x111218,
      accentGlow: 0xff1e48,
      navLight: 0xc278ff,
      engineFlame: 0xff2856,
      bulletColor: 0xff2e58,
      heavyColor: 0xc87aff,
      ultColor: 0xff1e56
    },
    weaponStyle: {
      primaryName: 'Abyssal Crimson Lances',
      specialName: 'Bio-Storm Lightning & Hellfire Pods',
      projectileShape: 'lance'
    },
    ultimate: {
      name: 'ABYSSAL STORM APOCALYPSE',
      shortName: 'ABYSSAL STORM',
      description: 'Engages Crimson Phase Shield, fires a colossal blood-violet Singularity Beam, chains 5-target lightning arcs nonstop & launches homing warheads.',
      duration: 5.0,
      type: 'crimson_storm'
    },
    passive: {
      name: 'BLOOD HARVEST',
      description: 'Every kill repairs a sliver of hull.'
    }
  },
  {
    id: 'lumina',
    name: 'LUMINA VEIL GT',
    codename: 'LUMINA',
    class: 'Prism Drive Roadster',
    pilot: 'Lyra Vale',
    unlocked: true,
    image: './assets/ship_lumina.jpg',
    tagline: 'A single-seat gravity racer with twin prism nitro exhausts, piloted by Lyra Vale.',
    stats: {
      hp: 100,
      shield: 105,
      speed: 37,
      damage: 1.02,
      fireRate: 1.18,
      ultChargeRate: 1.18
    },
    statBars: { firepower: 85, armor: 65, speed: 100, ultimate: 97 },
    colors: {
      hullPrimary: 0xe1e7f5,
      hullSecondary: 0x939cb7,
      hullDark: 0x171e31,
      accentGlow: 0x459dff,
      navLight: 0xcabaff,
      engineFlame: 0x368bff,
      bulletColor: 0x85caff,
      heavyColor: 0xb99dff,
      ultColor: 0x85adff
    },
    weaponStyle: {
      primaryName: 'Twin Prism Needles',
      specialName: 'Induction Drive',
      projectileShape: 'lance'
    },
    ultimate: {
      name: 'PRISM REFRACTION LANCE',
      shortName: 'PRISM LANCE',
      description: 'Fires a concentrated Prism Core Beam into a forward crystal node, refracting into 7 chromatic fan-beams across the arena while launching prism seeker needles.',
      duration: 5.0,
      type: 'prism_refraction'
    },
    passive: {
      name: 'SLIPSTREAM',
      description: 'Fire rate climbs with speed, up to +35% at full throttle.'
    }
  },
  {
    id: 'aether',
    name: 'AETHER ARC-LANCE',
    codename: 'AETHER',
    class: 'Twin-Prong Arc-Rail Interceptor',
    unlocked: true,
    image: './assets/ship_aether.jpg',
    tagline: 'Twin-lance cobalt interceptor wired with live cyan circuit-veins, dual outer rail-cannons, and an arc-bridged plasma core.',
    stats: {
      hp: 125,
      shield: 100,
      speed: 34,
      damage: 1.2,
      fireRate: 1.18,
      ultChargeRate: 1.14
    },
    statBars: {
      firepower: 97,
      armor: 82,
      speed: 92,
      ultimate: 100
    },
    colors: {
      hullPrimary: 0x2d4a7c,
      hullSecondary: 0x5682bd,
      hullDark: 0x0e1626,
      accentGlow: 0x00f0ff,
      navLight: 0x38b6ff,
      engineFlame: 0x00e5ff,
      bulletColor: 0x2cf2ff,
      heavyColor: 0x5c9eff,
      ultColor: 0x00f0ff
    },
    weaponStyle: {
      primaryName: 'Twin Outer Rail-Cannons',
      specialName: 'Prong Arc-Bridge & Synaptic Railguns',
      projectileShape: 'lance'
    },
    ultimate: {
      name: 'SYNAPSE RAIL CONVERGENCE',
      shortName: 'ARC CONVERGENCE',
      description: 'Overcharges the twin prong arc-reactor into a Tri-Beam Hyper-Rail Convergence, chains 6-target cyan synaptic lightning, fires piercing rail slugs & launches 8 cryo-arc missiles.',
      duration: 5.4,
      type: 'arc_convergence'
    },
    passive: {
      name: 'SYNAPSE CHAIN',
      description: 'Every 5th combo kill discharges an arc through 3 targets.'
    }
  },
  {
    id: 'noctis',
    name: 'NOCTIS VEGA',
    codename: 'NOCTIS',
    class: 'Vector Defense Interceptor',
    unlocked: true,
    image: './assets/ship_noctis.jpg',
    tagline: 'A low-slung carbon interceptor with swept blade wings, six cryo jets, and scissor-lattice cryo beams.',
    stats: {
      hp: 115,
      shield: 110,
      speed: 36,
      damage: 1.06,
      fireRate: 1.16,
      ultChargeRate: 1.12
    },
    statBars: { firepower: 88, armor: 76, speed: 98, ultimate: 98 },
    colors: {
      accentGlow: 0x64dfff,
      bulletColor: 0xa4edff,
      heavyColor: 0xff805e,
      ultColor: 0x58e8ff
    },
    weaponStyle: {
      primaryName: 'Twin Cryo Pulse Cannons',
      specialName: 'Vector Gate Array',
      projectileShape: 'lance',
      muzzle: { x: 0.90, y: -0.03, z: -3.05 }
    },
    ultimate: {
      name: 'CRYO SCISSOR CONVERGENCE',
      shortName: 'CRYO SCISSOR',
      description: 'Opens with a burst of Phase Invulnerability and unleashes counter-sweeping Quad Cryo-Crimson Scissor Beams with traveling shock rings, piercing cryo lances, and homing warheads.',
      duration: 5.0,
      type: 'cryo_scissor'
    },
    passive: {
      name: 'VECTOR GATE',
      description: 'Every 6 seconds, the next shot that would hit you is sent back instead.'
    }
  }
];

export function getShipById(id) {
  return SHIPS.find((s) => s.id === id && s.unlocked) || SHIPS[0];
}

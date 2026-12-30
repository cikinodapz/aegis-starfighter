/**
 * Overclock modules: the build choices offered mid-run.
 * `loadoutStats` is the only place their numbers live. The engine, the weapons and the card text all read it,
 * so a card can never promise something the game does not do.
 */
export const DRAFT = {
  choices: 3,
  // Share of a sector's waves already launched when each draft opens.
  campaign: [0.25, 0.65],
  endlessEvery: 3
};

export const MODULE_KINDS = { arsenal: 'ARSENAL', reactor: 'REACTOR', defense: 'DEFENSE', risk: 'HIGH RISK' };

const pct = (value) => `${Math.round(value * 100)}%`;

export const MODULES = [
  { id: 'split_warheads', kind: 'arsenal', name: 'SPLIT WARHEADS', max: 2, desc: (s) => `+1 seeker missile. Every missile bursts into ${s.fragments} homing fragments.` },
  { id: 'ricochet_rounds', kind: 'arsenal', name: 'RICOCHET ROUNDS', max: 2, desc: (s) => `Bolts bounce to ${s.bounces === 1 ? 'a second target' : `${s.bounces} more targets`} at ${pct(s.bounceDamage)} damage.` },
  { id: 'wing_escort', kind: 'arsenal', name: 'WING ESCORT', max: 2, desc: () => 'Deploys 2 more laser drones on your wings.' },
  { id: 'chain_reactor', kind: 'arsenal', name: 'CHAIN REACTOR', max: 2, desc: (s) => `Kills detonate, dealing ${pct(s.blast)} of the target's hull to everything nearby.` },
  { id: 'rocket_frenzy', kind: 'arsenal', name: 'ROCKET FRENZY', max: 2, desc: (s) => `Nova Rockets online. They reload ${pct(1 - s.rocketReload)} faster.` },

  { id: 'arc_grazer', kind: 'reactor', name: 'ARC GRAZER', max: 2, desc: (s) => `Every graze fires a tesla arc through ${s.grazeArcs} targets.` },
  { id: 'kill_chain', kind: 'reactor', name: 'KILL CHAIN', max: 2, desc: (s) => `+1% damage per combo hit, up to +${pct(s.comboDamage)}. A hit resets it.` },
  { id: 'deep_flow', kind: 'reactor', name: 'DEEP FLOW', max: 1, desc: (s) => `Flow State charges ${pct(s.flowGain - 1)} faster and lasts ${s.flowBonus}s longer.` },
  { id: 'extended_burn', kind: 'reactor', name: 'EXTENDED BURN', max: 2, desc: (s) => `Ultimates last ${pct(s.ultDuration - 1)} longer.` },

  { id: 'nanite_salvage', kind: 'defense', name: 'NANITE SALVAGE', max: 2, desc: (s) => `Every pickup repairs ${pct(s.repair)} of your hull.` },
  { id: 'shield_nova', kind: 'defense', name: 'SHIELD NOVA', max: 1, desc: () => 'A breaking shield wipes nearby fire and blasts everything close. Rearms at half shield.' },
  { id: 'point_defense', kind: 'defense', name: 'POINT DEFENSE', max: 2, desc: (s) => `Shoots down the closest incoming shot every ${s.pointDefense}s.` },
  { id: 'second_wind', kind: 'defense', name: 'SECOND WIND', max: 1, desc: (s) => `Once per run, a killing blow leaves you at ${pct(s.secondWind)} hull instead.` },

  { id: 'glass_cannon', kind: 'risk', name: 'GLASS CANNON', max: 1, desc: (s) => `+${pct(s.damage - 1)} damage. Maximum hull -${pct(1 - s.hull)}.` },
  { id: 'hot_barrels', kind: 'risk', name: 'HOT BARRELS', max: 2, desc: (s) => `+${pct(s.fireRate - 1)} fire rate. Maximum shield -${pct(1 - s.shield)}.` },
  { id: 'last_stand', kind: 'risk', name: 'LAST STAND', max: 1, desc: (s) => `+${pct(s.criticalDamage)} damage while your hull is critical.` }
];

const BY_ID = new Map(MODULES.map((module) => [module.id, module]));
export const getModule = (id) => BY_ID.get(id);

/** Every gameplay number a set of modules adds up to. With no modules, each value is neutral. */
export function loadoutStats(owned = {}) {
  const n = (id) => owned[id] || 0;
  return {
    fragments: n('split_warheads') ? 1 + 2 * n('split_warheads') : 0,
    fragmentDamage: 0.3,
    bounces: n('ricochet_rounds'),
    bounceDamage: 0.6,
    drones: 2 * n('wing_escort'),
    blast: [0, 0.35, 0.55][n('chain_reactor')],
    rocketReload: 0.6 ** n('rocket_frenzy'),
    rockets: n('rocket_frenzy') > 0,
    grazeArcs: 2 * n('arc_grazer'),
    comboDamage: 0.35 * n('kill_chain'),
    flowGain: n('deep_flow') ? 1.4 : 1,
    flowBonus: 2 * n('deep_flow'),
    ultDuration: 1 + 0.35 * n('extended_burn'),
    repair: 0.05 * n('nanite_salvage'),
    shieldNova: n('shield_nova') > 0,
    pointDefense: [0, 1.1, 0.6][n('point_defense')],
    secondWind: n('second_wind') ? 0.35 : 0,
    damage: n('glass_cannon') ? 1.45 : 1,
    hull: n('glass_cannon') ? 0.7 : 1,
    fireRate: 1 + 0.3 * n('hot_barrels'),
    shield: 0.75 ** n('hot_barrels'),
    criticalDamage: n('last_stand') ? 0.6 : 0
  };
}

/** What the card says: the total after installing one more. */
export function describeModule(module, owned = {}) {
  return module.desc(loadoutStats({ ...owned, [module.id]: (owned[module.id] || 0) + 1 }));
}

/** Up to three installable modules, from different kinds while possible, so each draft is a real either/or. */
export function draftModules(owned = {}, random = Math.random) {
  const pool = MODULES.filter((module) => (owned[module.id] || 0) < module.max);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const kinds = new Set();
  const first = pool.filter(({ kind }) => !kinds.has(kind) && kinds.add(kind));
  return [...first, ...pool.filter((module) => !first.includes(module))].slice(0, DRAFT.choices);
}

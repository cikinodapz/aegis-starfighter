/** 24x24 line glyphs, one per Overclock module. */
const PATHS = {
  split_warheads: 'M12 21v-8M12 13 5 4M12 13l7-9M12 13V3M3 7l2-3 3 1M16 5l3-1 2 3',
  ricochet_rounds: 'M3 20 10 6l5 10 6-12M16 4h5v5M3 3h8',
  wing_escort: 'M12 4 8 18l4-3 4 3ZM3 10l2-3 2 3-2 3ZM17 10l2-3 2 3-2 3Z',
  chain_reactor: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3',
  rocket_frenzy: 'M12 2c4 4 4 9 3 13H9C8 11 8 6 12 2ZM9 12l-4 4v3l4-3M15 12l4 4v3l-4-3M12 18v4',
  arc_grazer: 'M14 2 5 13h6l-2 9 10-12h-6Z',
  kill_chain: 'M4 20V14M9 20V11M14 20V7M19 20V3M3 10l6-5',
  deep_flow: 'M2 8c3-4 6-4 10 0s7 4 10 0M2 16c3-4 6-4 10 0s7 4 10 0',
  extended_burn: 'M12 3a9 9 0 1 0 9 9M12 7v5l4 2M16 3h5v5',
  nanite_salvage: 'M12 5v14M5 12h14M4 4h3M4 4v3M20 20h-3M20 20v-3',
  shield_nova: 'M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6ZM12 8v3M12 14v3M8 12h2M14 12h2',
  point_defense: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 2v5M12 17v5M2 12h5M17 12h5M12 12h.01',
  second_wind: 'M20 12a8 8 0 1 1-3-6M20 3v5h-5M7 12h3l1-3 2 6 1-3h3',
  glass_cannon: 'M12 2 5 9l7 13 7-13ZM5 9h14M12 2 9 9l3 13M12 2l3 7',
  hot_barrels: 'M6 21V9M12 21V6M18 21V9M6 6V4M12 3V1M18 6V4M3 21h18',
  last_stand: 'M12 3 2 20h20ZM12 9v5M12 17h.01'
};

export function moduleIcon(id) {
  return `<svg class="mod-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[id]}" /></svg>`;
}

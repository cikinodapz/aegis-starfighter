export const ORBITAL_SPEED = {
  stars: 0.065,
  nebula: 0.32,
  station: 2.15,
  debris: 12.5,
  streak: 23
};

const PROFILES = {
  low: { detail: 0, satellites: 2, patrols: 1, cargo: 1, platforms: 1, fleet: 1, fragments: 12, streaks: 0, events: 1 },
  medium: { detail: 1, satellites: 3, patrols: 2, cargo: 1, platforms: 2, fleet: 2, fragments: 24, streaks: 3, events: 2 },
  high: { detail: 2, satellites: 5, patrols: 3, cargo: 2, platforms: 3, fleet: 3, fragments: 40, streaks: 5, events: 3 }
};

export function orbitalProfile(quality, compact) {
  if (quality === 'low') return PROFILES.low;
  if (compact) return PROFILES.medium;
  return PROFILES[quality] ?? PROFILES.high;
}

export function orbitalPhase(wave, bossArrival) {
  return bossArrival ? 3 : wave >= 4 ? 2 : wave >= 2 ? 1 : 0;
}

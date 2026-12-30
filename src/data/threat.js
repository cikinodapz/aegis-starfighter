/**
 * Threat Levels: replaying a cleared sector on harder terms. Rules stack, so level III also carries I and II.
 * Clearing a sector at one level opens the next one for that sector.
 */
export const MAX_THREAT = 5;

export const THREAT_NAMES = ['STANDARD', 'THREAT I', 'THREAT II', 'THREAT III', 'THREAT IV', 'THREAT V'];

export const THREAT_RULES = [
  'The sector as you cleared it.',
  'Enemies hit harder and take more punishment. Both keep climbing with every level.',
  'Enemies fire 25% faster.',
  'Two more ships join every wave.',
  'Destroyed ships fire a parting shot.',
  'Bosses use their signature move far more often.'
];

export function threatStats(level = 0) {
  return {
    level,
    damage: 1 + 0.07 * level,
    hull: 1 + 0.1 * level,
    cadence: level >= 2 ? 1.25 : 1,
    extraShips: level >= 3 ? 2 : 0,
    partingShot: level >= 4,
    signatureRate: level >= 5 ? 1.7 : 1,
    bounty: 1 + 0.25 * level,
    score: 1 + 0.25 * level
  };
}

/** What the main button offers after a clear: the next sector, or the next rung for a pilot already climbing threat levels. */
export function nextFlight({ sectorId, threat = 0 }, sectorCount) {
  if ((threat > 0 || sectorId === sectorCount) && threat < MAX_THREAT) return { sectorId, threat: threat + 1 };
  return sectorId < sectorCount ? { sectorId: sectorId + 1, threat: 0 } : null;
}

/** Highest level this pilot may fly in a sector: none until it is cleared, then one above their best clear. */
export function unlockedThreat(saveData, sectorId) {
  if (!saveData.completedSectors.includes(sectorId)) return 0;
  return Math.min(MAX_THREAT, (saveData.sectorThreat[sectorId] || 0) + 1);
}

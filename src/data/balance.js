/**
 * Single source of truth for difficulty tuning.
 * After changing anything here run `npm run sim` and compare against the targets in docs/game-feel-analysis.md.
 */
export const BALANCE = {
  enemyHp: 2,
  enemyDamage: 3.9,
  bossDamage: 0.9,
  // Extra damage and hull per difficulty step above 1 (Sector 10 is difficulty 10; Endless keeps climbing).
  enemyDamagePerLevel: 0.055,
  enemyHpPerLevel: 0.2,
  weaponXp: 0.3,
  // Later sectors open with a head start, so their first elite wave never meets a bare MK-I.
  startXp: { 1: 0, 2: 0, 3: 20, 4: 60, 5: 70, 6: 125, 7: 125, 8: 190, 9: 210, 10: 240, endless: 60 },
  ultCharge: 0.3,
  // Ultimates only guarantee immunity for the opening burst; after that you still have to fly.
  ultInvuln: 1.5,
  hitInvuln: 0.55,
  shieldRegen: 5,
  shieldRegenPerLevel: 1.5,
  shieldRegenDelay: 4.5,
  // More waves per sector means more kills, so each kill pays less to keep the campaign payout steady.
  killCredits: 0.6,
  turretHpShare: 0.05,
  bossHp: { 1: 16, 2: 14, 3: 12, 4: 10, 5: 12, 6: 12, 7: 12, 8: 12, 9: 12, 10: 12, endless: 3 },
  // Flow State: chain grazes and kills, then the world slows down while you do not. A hit ends it and halves a charging meter.
  flow: { graze: 14, kill: 6, turret: 10, hitLoss: 0.5, idleDelay: 3, idleDrain: 8, duration: 4, extend: 0.3, maxDuration: 9, enemyTime: 0.42, score: 2 },
  // Rocks on the combat plane. `interval` is the average gap between them in seconds; sectors not listed stay clear.
  asteroids: { hp: 34, ram: 16, score: 60, interval: { 2: 1.5, 4: 2.8, 6: 2, 8: 2.6, 10: 3, endless: 4 } },
  // Boss signature moves: seconds until the first one, the gap between them, and the delay after a phase break.
  signature: { first: 4, every: 10, afterPhase: 2.2 },
  // One passive per ship (wording in ships.js).
  passives: {
    valkyrie: { ramDamage: 0.35, blastRadius: 8, blastDamage: 90 },
    viper: { grazeReach: 1.25, grazeGain: 2 },
    sovereign: { killRepair: 0.007 },
    lumina: { fireRate: 0.35 },
    aether: { killsPerArc: 5, arcTargets: 3, arcDamage: 40 },
    noctis: { reload: 6, returnDamage: 5 }
  },
  // Seconds a clean run takes; used for the rank's time component.
  parTime: { 1: 75, 2: 80, 3: 85, 4: 90, 5: 95, 6: 95, 7: 100, 8: 105, 9: 110, 10: 120 }
};

export const BOSS_PHASES = [2 / 3, 1 / 3];

export const RANK_FLOOR = { S: 88, A: 68, B: 45 };

/**
 * Rank a cleared sector from how it was flown, not from the hull left at the end (shield regen hides mistakes).
 * 50 pts damage taken, 25 pts best combo, 25 pts clear time.
 */
export function rankRun({ damageTaken, vitality, maxCombo, kills, time, parTime }) {
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const safety = 50 * clamp01(1 - damageTaken / (vitality * 1.5));
  const combo = 25 * clamp01(maxCombo / Math.max(1, kills * 0.6));
  const pace = 25 * clamp01((parTime * 1.75 - time) / (parTime * 0.75));
  const points = Math.round(safety + combo + pace);
  const rank = points >= RANK_FLOOR.S ? 'S' : points >= RANK_FLOOR.A ? 'A' : points >= RANK_FLOOR.B ? 'B' : 'C';
  return { rank, points };
}

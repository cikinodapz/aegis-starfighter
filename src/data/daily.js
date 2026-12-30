import { draftModules } from './modules.js';
import { SHIPS } from './ships.js';

/** Everyone flies the Daily Run with the same hangar level, so the standings compare flying and not credits. */
export const DAILY_UPGRADE_LEVEL = 2;
export const ALL_CONTRACTS_BONUS = 250;

/** Days roll over at 00:00 UTC, so the whole world shares one Daily Run. */
export const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

export const msUntilReset = (now = Date.now()) => 86_400_000 - (now % 86_400_000);

/** Deterministic random stream for a piece of text: same text, same numbers, on every device. */
export function randomFrom(text) {
  let state = 2166136261;
  for (let i = 0; i < text.length; i++) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailyRun(day) {
  const random = randomFrom(`${day}:setup`);
  const fleet = SHIPS.filter((ship) => ship.unlocked);
  return {
    day,
    shipId: fleet[Math.floor(random() * fleet.length)].id,
    modules: draftModules({}, random).slice(0, 2).map(({ id }) => id)
  };
}

const sum = (read) => ({ read, merge: (before, run) => before + run });
const best = (read) => ({ read, merge: Math.max });

// One contract per row is drawn each day, so there is always a quick one, a steady one and a stretch.
const CONTRACT_POOL = [
  [
    { id: 'kills', goal: 120, text: 'Destroy 120 hostiles', ...sum((run) => run.kills) },
    { id: 'grazes', goal: 40, text: 'Graze 40 shots', ...sum((run) => run.tally.grazes) },
    { id: 'asteroids', goal: 12, text: 'Shatter 12 asteroids', ...sum((run) => run.tally.asteroids) },
    { id: 'modules', goal: 4, text: 'Install 4 Overclock modules', ...sum((run) => run.tally.drafts) }
  ],
  [
    { id: 'flows', goal: 5, text: 'Enter Flow State 5 times', ...sum((run) => run.tally.flows) },
    { id: 'bosses', goal: 3, text: 'Destroy 3 bosses', ...sum((run) => run.tally.bosses) },
    { id: 'turrets', goal: 4, text: 'Destroy 4 boss wing turrets', ...sum((run) => run.tally.turrets) },
    { id: 'ship', goal: 1, ship: true, text: 'Clear a sector in the', ...sum((run) => (run.won ? 1 : 0)) }
  ],
  [
    { id: 'combo', goal: 30, text: 'Reach a 30 hit combo in one run', ...best((run) => run.maxCombo) },
    { id: 'wave', goal: 12, text: 'Reach wave 12 in Endless or the Daily Run', ...best((run) => (run.isEndless ? run.waveReached : 0)) },
    { id: 'rank', goal: 2, text: 'Clear 2 sectors with rank A or better', ...sum((run) => (run.won && 'SA'.includes(run.rank) ? 1 : 0)) },
    { id: 'exposed', goal: 6, text: 'Survive 6 boss signature moves', ...sum((run) => run.tally.signatures) }
  ]
];
const REWARDS = [120, 180, 260];

export function contractsFor(day) {
  const random = randomFrom(`${day}:contracts`);
  return CONTRACT_POOL.map((options, tier) => {
    const contract = { ...options[Math.floor(random() * options.length)], reward: REWARDS[tier] };
    if (contract.ship) {
      const ship = SHIPS[Math.floor(random() * SHIPS.length)];
      contract.shipId = ship.id;
      contract.text += ` ${ship.codename}`;
    }
    return contract;
  });
}

const freshDaily = (day) => ({ day, progress: [0, 0, 0], bestScore: 0, bestWave: 0, standing: null });

/** Today's record inside the save. Yesterday's simply expires: nothing is lost and nothing is owed. */
export function dailyState(saveData, day = dayKey()) {
  if (saveData.daily?.day !== day) saveData.daily = freshDaily(day);
  return saveData.daily;
}

/** Adds one finished run to today's contracts. Returns the ones it moved, and the credits it just earned. */
export function advanceContracts(state, { tally = {}, ...result }) {
  const run = { ...result, tally };
  const contracts = contractsFor(state.day);
  const finished = () => contracts.filter(({ goal }, i) => state.progress[i] >= goal).length;
  const before = finished();
  const moved = [];
  let credits = 0;
  contracts.forEach((contract, i) => {
    const previous = state.progress[i];
    if (previous >= contract.goal || (contract.shipId && contract.shipId !== run.shipId)) return;
    const progress = Math.min(contract.goal, contract.merge(previous, contract.read(run) || 0));
    if (progress <= previous) return;
    state.progress[i] = progress;
    const done = progress >= contract.goal;
    if (done) credits += contract.reward;
    moved.push({ text: contract.text, goal: contract.goal, reward: contract.reward, progress, done });
  });
  const allDone = before < contracts.length && finished() === contracts.length;
  if (allDone) credits += ALL_CONTRACTS_BONUS;
  return { moved, credits, allDone };
}

/** Turns the server's count into one honest line. Percentages only once there are enough pilots to mean something. */
export function standingText({ pilots, beaten }) {
  const others = pilots - 1;
  if (others <= 0) return 'FIRST PILOT ON THE BOARD TODAY';
  if (others < 20) return `AHEAD OF ${beaten} OF ${others} OTHER PILOT${others > 1 ? 'S' : ''} TODAY`;
  return `BETTER THAN ${Math.floor((beaten / others) * 100)}% OF PILOTS TODAY`;
}

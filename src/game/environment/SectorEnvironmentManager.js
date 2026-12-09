import { orbitalPhase, orbitalProfile } from './EnvironmentConfig.js';
import { OrbitalOutpost } from './OrbitalOutpost.js';

export class SectorEnvironmentManager {
  constructor(scene) {
    this.scene = scene;
    this.active = null;
  }

  load(sectorId, enabled, quality, compact) {
    this.dispose();
    if (sectorId !== 1 || !enabled) return false;
    this.active = new OrbitalOutpost(orbitalProfile(quality, compact));
    this.scene.add(this.active.root);
    return true;
  }

  setQuality(quality, compact) {
    const previous = this.active;
    if (!previous) return;
    const profile = orbitalProfile(quality, compact);
    if (previous.profile === profile) return;
    const next = new OrbitalOutpost(profile);
    next.age = previous.age;
    next.phase = previous.phase;
    next.phaseBlend = previous.phaseBlend;
    next.approach = previous.approach;
    next.bossAge = previous.bossAge;
    next.station.copyMotion(previous.station);
    previous.dispose();
    this.active = next;
    this.scene.add(next.root);
  }

  update(dt, wave, bossArrival, portrait, reducedMotion, bossPosition) {
    this.active?.update(dt, orbitalPhase(wave, bossArrival), portrait, reducedMotion, bossPosition);
  }

  dispose() {
    this.active?.dispose();
    this.active = null;
  }
}

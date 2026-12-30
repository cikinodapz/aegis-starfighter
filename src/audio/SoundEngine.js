// Layers: [waveform or filter, start Hz, end Hz, peak gain, attack, duration, delay?].
const PHANTOM_CUES = new Map([
  ['activation', {
    tones: [
      ['triangle', 58, 235, 0.14, 0.32, 0.90],
      ['sine', 174, 705, 0.07, 0.40, 0.86, 0.028]
    ],
    noise: [['bandpass', 260, 1650, 0.10, 0.33, 0.89]]
  }],
  ['charging', {
    tones: [
      ['triangle', 118, 295, 0.12, 1.23, 1.46],
      ['sine', 236, 590, 0.075, 1.20, 1.43, 0.03],
      ['sine', 354, 885, 0.035, 1.18, 1.41, 0.05]
    ],
    noise: [['bandpass', 720, 2350, 0.055, 1.24, 1.46]]
  }],
  ['clones', {
    tones: [
      ['triangle', 560, 820, 0.09, 0.012, 0.13],
      ['sine', 940, 625, 0.078, 0.009, 0.14, 0.14],
      ['triangle', 710, 1065, 0.073, 0.012, 0.16, 0.29],
      ['sine', 1290, 860, 0.055, 0.012, 0.17, 0.44]
    ],
    noise: [
      ['bandpass', 1850, 3100, 0.10, 0.009, 0.105],
      ['bandpass', 2600, 1500, 0.083, 0.012, 0.13, 0.29]
    ]
  }],
  ['singularity', {
    tones: [['sine', 176, 49, 0.13, 0.78, 0.96]],
    noise: [['bandpass', 3100, 170, 0.27, 0.80, 0.97]]
  }],
  ['detonation', {
    tones: [['sine', 112, 38, 0.27, 0.008, 0.68]],
    noise: [
      ['bandpass', 3150, 1120, 0.14, 0.005, 0.11],
      ['lowpass', 810, 125, 0.23, 0.018, 0.73]
    ]
  }],
  ['afterglow', {
    tones: [
      ['sine', 528, 494, 0.052, 0.15, 2.16],
      ['sine', 792, 741, 0.037, 0.21, 2.11, 0.045]
    ],
    noise: [['bandpass', 4600, 1950, 0.15, 0.12, 2.35]]
  }]
]);

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.noiseBuffer = null;
    this.bgmInterval = null;
    this.bgmStep = 0;
    this.bgmMode = 'menu';
    this.lastHitTime = 0;
    this.lastPlayed = new Map();
    this.critical = false;
    this.flow = false;
    this.phantomCue = null;
    this.settings = {
      masterVolume: 0.75,
      sfxVolume: 0.85,
      bgmVolume: 0.55
    };
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    // Studio-grade dynamics compressor prevents clipping & makes layered explosions/lasers punchy!
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
    this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
    this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.bgmGain = this.ctx.createGain();

    this.sfxGain.connect(this.compressor);
    this.bgmGain.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 1.5s white noise buffer for zero-latency explosions, missiles, snares & lightning!
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }

    this.applySettings(this.settings);
    this.startBGM(this.bgmMode);
  }

  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.masterVolume, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.04);
    this.bgmGain.gain.setTargetAtTime(this._bgmLevel(), now, 0.08);
    if (this.settings.masterVolume <= 0 || this.settings.sfxVolume <= 0) this.stopPhantomCue();
  }

  _bgmLevel() {
    return this.settings.bgmVolume * 0.34 * (this.critical ? 0.3 : this.flow ? 1.35 : 1);
  }

  /** Ducks the music while the hull is failing, so the heartbeat is what you hear. */
  setCritical(critical) {
    if (this.critical === critical) return;
    this.critical = critical;
    if (this.ctx) this.bgmGain.gain.setTargetAtTime(this._bgmLevel(), this.ctx.currentTime, critical ? 0.12 : 0.5);
  }

  /** Flow opens the music up: louder, plus a bright octave on every step (see startBGM). */
  setFlow(flow) {
    if (this.flow === flow) return;
    this.flow = flow;
    if (!this.ctx) return;
    this.bgmGain.gain.setTargetAtTime(this._bgmLevel(), this.ctx.currentTime, 0.1);
    this._sweep(flow ? 180 : 1400, flow ? 1700 : 220, flow ? 0.42 : 0.3, 0.13);
  }

  /** Two-note chime under a falling sweep: time stops, pick something. */
  playDraft() {
    this._sweep(900, 160, 0.4, 0.12);
    this.playPickup(false);
  }

  _sweep(from, to, duration, peak) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + duration);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + duration * 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playHeartbeat() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    [[0, 0.5], [0.16, 0.34]].forEach(([delay, peak]) => {
      const at = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(74, at);
      osc.frequency.exponentialRampToValueAtTime(40, at + 0.13);
      g.gain.setValueAtTime(0.001, at);
      g.gain.linearRampToValueAtTime(peak, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.17);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(at);
      osc.stop(at + 0.18);
    });
  }

  /** False when the same cue fired within `gap` seconds; stacked copies only add mud and voices. */
  _ready(cue, gap) {
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(cue) ?? -1) < gap) return false;
    this.lastPlayed.set(cue, now);
    return true;
  }

  setBGMMode(mode) {
    if (this.bgmMode === mode && this.bgmInterval) return;
    this.bgmMode = mode;
    if (this.ctx) {
      this.startBGM(mode);
    }
  }

  _playNoiseBurst(duration, filterType, startFreq, endFreq, gainPeak, dest = null, delay = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest || this.sfxGain);
    src.start(now, Math.random() * 0.4, duration + 0.02);
  }

  startBGM(mode) {
    if (this.bgmInterval) {
      clearInterval(this.bgmInterval);
      this.bgmInterval = null;
    }
    if (!this.ctx) return;

    const tempoMs = mode === 'boss' ? 132 : mode === 'combat' ? 152 : 240;
    const bassMenu = [55, 0, 55, 65.4, 49, 0, 49, 61.7];
    const bassCombat = [55, 55, 110, 55, 65.4, 65.4, 130.8, 65.4, 49, 49, 98, 49, 61.7, 73.4, 82.4, 73.4];
    const bassBoss = [49, 49, 98, 55, 49, 58.3, 110, 49, 43.65, 43.65, 87.3, 49, 55, 65.4, 73.4, 82.4];
    const arpCombat = [220, 261.63, 329.63, 392, 440, 392, 329.63, 293.66];
    const arpBoss = [293.66, 349.23, 440, 523.25, 466.16, 440, 349.23, 329.63];

    this.bgmInterval = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this.settings.masterVolume <= 0.01 || this.settings.bgmVolume <= 0.01) return;

      const now = this.ctx.currentTime;
      const step = this.bgmStep++;
      const seq = mode === 'boss' ? bassBoss : mode === 'combat' ? bassCombat : bassMenu;
      const freq = seq[step % seq.length];

      // Driving resonant synthwave bass
      if (freq > 0) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = mode === 'menu' ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        filter.type = 'lowpass';
        filter.Q.setValueAtTime(mode === 'boss' ? 5 : 3, now);
        filter.frequency.setValueAtTime(mode === 'boss' ? 680 : mode === 'combat' ? 500 : 300, now);
        filter.frequency.exponentialRampToValueAtTime(140, now + (tempoMs / 1000) * 0.9);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(mode === 'menu' ? 0.16 : 0.24, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (tempoMs / 1000) * 0.92);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + tempoMs / 1000);
      }

      // Cosmic synth arpeggio
      if (step % 2 === 0) {
        const notes = mode === 'boss' ? arpBoss : arpCombat;
        const arpFreq = notes[Math.floor(step / 2) % notes.length];
        const osc2 = this.ctx.createOscillator();
        const gain2 = this.ctx.createGain();
        osc2.type = mode === 'boss' ? 'sawtooth' : 'triangle';
        osc2.frequency.setValueAtTime(arpFreq, now);
        const filt2 = this.ctx.createBiquadFilter();
        filt2.type = 'lowpass';
        filt2.frequency.setValueAtTime(1600, now);
        gain2.gain.setValueAtTime(0.001, now);
        gain2.gain.linearRampToValueAtTime(mode === 'menu' ? 0.06 : 0.08, now + 0.015);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc2.connect(filt2);
        filt2.connect(gain2);
        gain2.connect(this.bgmGain);
        osc2.start(now);
        osc2.stop(now + 0.24);
      }

      if (this.flow && mode !== 'menu') {
        const notes = mode === 'boss' ? arpBoss : arpCombat;
        const lead = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        lead.type = 'square';
        lead.frequency.setValueAtTime(notes[(step * 3) % notes.length] * 4, now);
        lg.gain.setValueAtTime(0.045, now);
        lg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        lead.connect(lg);
        lg.connect(this.bgmGain);
        lead.start(now);
        lead.stop(now + 0.14);
      }

      // Punchy combat drums (kick + crisp snare + hi-hat)
      if (mode !== 'menu') {
        if (step % 4 === 0) {
          const kick = this.ctx.createOscillator();
          const kg = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(135, now);
          kick.frequency.exponentialRampToValueAtTime(34, now + 0.11);
          kg.gain.setValueAtTime(0.32, now);
          kg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
          kick.connect(kg);
          kg.connect(this.bgmGain);
          kick.start(now);
          kick.stop(now + 0.14);
        }
        if (step % 8 === 4) {
          this._playNoiseBurst(0.11, 'bandpass', 1800, 750, 0.14, this.bgmGain);
        }
        if (step % 2 === 1) {
          this._playNoiseBurst(0.035, 'highpass', 7200, 7200, 0.045, this.bgmGain);
        }
      }
    }, tempoMs);
  }

  /**
   * Layered punchy laser shot with organic micro-pitch variation + crisp transient snap!
   */
  playLaser(heavy = false, pitchOffset = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const jitter = (Math.random() - 0.5) * 60;

    // Main laser pitch drop
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    const startFreq = (heavy ? 660 : 1080) + pitchOffset + jitter;
    const endFreq = heavy ? 145 : 270;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + (heavy ? 0.11 : 0.075));

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(heavy ? 2400 : 3800, now);

    gain.gain.setValueAtTime(heavy ? 0.13 : 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.115 : 0.08));

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.125);

    // Subtle crisp punch transient click
    const click = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(heavy ? 260 : 420, now);
    click.frequency.exponentialRampToValueAtTime(75, now + 0.035);
    cg.gain.setValueAtTime(0.08, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    click.connect(cg);
    cg.connect(this.sfxGain);
    click.start(now);
    click.stop(now + 0.045);
  }

  /**
   * Addictive jet-whoosh + lock-on chirp for Homing Seeker Missiles!
   */
  playMissile() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this._playNoiseBurst(0.26, 'bandpass', 650, 2600, 0.22);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.16);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  /**
   * Deep heavy thruster ignition + pressurized tube launch for Heavy Nova Rocket!
   */
  playRocketLaunch() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this._playNoiseBurst(0.45, 'bandpass', 320, 1800, 0.36);

    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(175, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.28);
    tg.gain.setValueAtTime(0.26, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    thump.connect(tg);
    tg.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.31);

    const roar = this.ctx.createOscillator();
    const rg = this.ctx.createGain();
    roar.type = 'sawtooth';
    roar.frequency.setValueAtTime(110, now);
    roar.frequency.exponentialRampToValueAtTime(420, now + 0.25);
    rg.gain.setValueAtTime(0.11, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    roar.connect(rg);
    rg.connect(this.sfxGain);
    roar.start(now);
    roar.stop(now + 0.34);
  }

  /**
   * Massive thermobaric sub-bass detonation boom!
   */
  playRocketDetonation() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    this._playNoiseBurst(0.85, 'lowpass', 1150, 140, 0.52);

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.65);
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.7);

    const crack = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    crack.type = 'sawtooth';
    crack.frequency.setValueAtTime(340, now);
    crack.frequency.exponentialRampToValueAtTime(42, now + 0.36);
    cg.gain.setValueAtTime(0.22, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    crack.connect(cg);
    cg.connect(this.sfxGain);
    crack.start(now);
    crack.stop(now + 0.4);
  }

  /**
   * Electromagnetic hyper-snap crack for Piercing Railgun Lance!
   */
  playRailgun() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1950, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.26);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.29);

    // Metallic high harmonic ping
    const ping = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(2400, now);
    ping.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    pg.gain.setValueAtTime(0.11, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    ping.connect(pg);
    pg.connect(this.sfxGain);
    ping.start(now);
    ping.stop(now + 0.21);

    this._playNoiseBurst(0.16, 'highpass', 1600, 4200, 0.16);
  }

  /**
   * Crackling high-voltage electric arc ZZZAP for Chain-Lightning Tesla!
   */
  playTesla() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const base = 920 + i * 310 + Math.random() * 240;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.35, t + 0.055);
      g.gain.setValueAtTime(0.095, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.065);
    }
    this._playNoiseBurst(0.18, 'bandpass', 3600, 1200, 0.16);
  }

  /**
   * Deep heavy plasma mortar launch thump for Nova Cluster Bombs!
   */
  playPlasmaBomb() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(280, now);
    sub.frequency.exponentialRampToValueAtTime(58, now + 0.24);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(g);
    g.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.27);

    this._playNoiseBurst(0.16, 'lowpass', 1200, 260, 0.18);
  }

  /**
   * Crisp arcade hit-confirm tick (throttled slightly so rapid beams sound crisp, never muddy!)
   */
  playHit(combo = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastHitTime < 0.032) return;
    this.lastHitTime = now;

    const pitchBoost = Math.min(480, combo * 24);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.042);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.052);
  }

  /**
   * Crisp metallic snap for Critical Hits!
   */
  playCrit() {
    if (!this.ctx || this.ctx.state !== 'running' || !this._ready('crit', 0.06)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.085);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /**
   * High-speed electric ZIP! when grazing past an enemy bullet!
   */
  playGraze() {
    if (!this.ctx || this.ctx.state !== 'running' || !this._ready('graze', 0.04)) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(2200, now + 0.065);
    g.gain.setValueAtTime(0.095, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /**
   * Juicy dopamine combo-climbing kill confirm chime!
   */
  playKillConfirm(combo = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || !this._ready('kill', 0.045)) return;
    const now = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.09);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playExplosion(big = false) {
    if (!this.ctx || this.ctx.state !== 'running' || !this._ready(big ? 'blast' : 'pop', big ? 0.09 : 0.055)) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.68 : 0.3;

    // Punchy crackle + rumble noise
    this._playNoiseBurst(dur, 'lowpass', big ? 1300 : 1600, 70, big ? 0.42 : 0.24);

    // Chest-thumping sub-bass drop
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(big ? 135 : 165, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + dur * 0.85);
    sg.gain.setValueAtTime(big ? 0.44 : 0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.92);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + dur);
  }

  /**
   * Epic multi-stage chain detonation when a Sector Boss explodes!
   */
  playBossExplosion() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.playExplosion(true);
    setTimeout(() => this.playExplosion(false), 160);
    setTimeout(() => this.playExplosion(true), 340);
    setTimeout(() => this.playPickup(true), 620);
  }

  playPickup(isUpgrade = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = isUpgrade
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : [659.25, 987.77];

    notes.forEach((freq, i) => {
      const t = now + i * 0.058;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isUpgrade ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(isUpgrade ? 0.16 : 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (isUpgrade ? 0.28 : 0.16));
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playPhantomCue(phase) {
    const recipe = PHANTOM_CUES.get(phase);
    if (!recipe) return;
    this.stopPhantomCue();
    const { ctx, sfxGain, noiseBuffer } = this;
    if (!ctx || ctx.state !== 'running' || this.settings.masterVolume <= 0 || this.settings.sfxVolume <= 0) return;

    const now = ctx.currentTime;
    const cue = { ctx, bus: ctx.createGain(), voices: new Set() };
    cue.bus.connect(sfxGain);
    this.phantomCue = cue;

    const playLayer = ([type, from, to, peak, attack, duration, delay = 0], noise) => {
      if (noise && !noiseBuffer) return;
      const start = now + delay, end = start + duration;
      const source = noise ? ctx.createBufferSource() : ctx.createOscillator();
      const filter = noise ? ctx.createBiquadFilter() : null;
      const gain = ctx.createGain();
      if (filter) {
        source.buffer = noiseBuffer;
        source.loop = true; // Longer envelopes reuse the noise buffer until the layer stops.
        filter.type = type;
        source.connect(filter);
      } else {
        source.type = type;
      }
      const voiceNode = filter || source;
      voiceNode.frequency.setValueAtTime(from, start);
      voiceNode.frequency.exponentialRampToValueAtTime(to, end);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      voiceNode.connect(gain);
      gain.connect(cue.bus);

      const release = () => {
        if (!cue.voices.delete(voice)) return;
        source.onended = null;
        source.disconnect();
        filter?.disconnect();
        gain.disconnect();
        if (cue.voices.size === 0) {
          cue.bus.disconnect();
          if (this.phantomCue === cue) this.phantomCue = null;
        }
      };
      const voice = { source, end, release };
      cue.voices.add(voice);
      source.onended = release;
      if (noise) source.start(start, Math.random() * 0.4);
      else source.start(start);
      source.stop(end);
    };

    for (const layer of recipe.tones) playLayer(layer, false);
    for (const layer of recipe.noise) playLayer(layer, true);
  }

  stopPhantomCue() {
    const cue = this.phantomCue;
    if (!cue) return;
    this.phantomCue = null;
    const now = cue.ctx.currentTime;
    const running = cue.ctx.state === 'running';
    const cut = running ? now + 0.025 : now;
    if (running) cue.bus.gain.setTargetAtTime(0, now, 0.004);
    for (const voice of cue.voices) {
      if (cut < voice.end) voice.source.stop(cut);
      // A suspended context cannot deliver ended until it renders again.
      if (!running) voice.release();
    }
  }

  playVectorReversal(reflecting = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const voices = reflecting
      ? [[730, 360, .11, .068], [480, 1240, .14, .055]]
      : [[58, 140, .46, .14], [298, 565, .38, .11], [920, 420, .43, .072]];

    for (const [from, to, duration, volume] of voices) {
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      oscillator.type = reflecting ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(from, now);
      oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
      gain.gain.setValueAtTime(.001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + .018);
      gain.gain.exponentialRampToValueAtTime(.001, now + duration);
      oscillator.connect(gain);
      gain.connect(this.sfxGain);
      oscillator.start(now);
      oscillator.stop(now + duration);
    }
    if (!reflecting) this._playNoiseBurst(.33, 'bandpass', 2100, 660, .14);
  }

  playUltimate() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Dramatic hyper-reactor power chord surge
    [110, 165, 220, 330, 440].forEach((freq) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.5, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 2.2, now + 0.52);
      g.gain.setValueAtTime(0.085, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.88);
    });

    this._playNoiseBurst(0.75, 'bandpass', 400, 2800, 0.34);
    this.playExplosion(true);
  }

  playCryoScissor() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Crystalline sub-zero lock chime + sweeping scissor plasma discharge
    [520, 780, 1170].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq * 1.35, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + 0.55);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.075, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.64);
    });

    this._playNoiseBurst(0.68, 'bandpass', 700, 4200, 0.28);
    this.playExplosion(true);
  }

  /**
   * AETHER ARC-LANCE Ultimate: capacitor bank charge sweep, electric crackle,
   * then the resonant cyan-beam discharge boom of the Tri-Beam Hyper-Rail Convergence.
   */
  playArcConvergence() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Dual-oscillator rail capacitor charge sweep 180Hz -> 1650Hz
    ['sawtooth', 'triangle'].forEach((type, layer) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(7200, now + 0.46);
      filter.Q.value = 3.4;
      osc.type = type;
      osc.frequency.setValueAtTime(180 + layer * 24, now);
      osc.frequency.exponentialRampToValueAtTime(1650 + layer * 90, now + 0.46);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(layer === 0 ? 0.10 : 0.062, now + 0.30);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.54);
    });

    // High-voltage crackle band running alongside the charge
    this._playNoiseBurst(0.34, 'bandpass', 2400, 4200, 0.11, null, 0.10);
    this._playNoiseBurst(0.18, 'highpass', 3600, 6200, 0.075, null, 0.34);

    // Resonant sub-bass + cyan beam discharge boom
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(148, now + 0.44);
    sub.frequency.exponentialRampToValueAtTime(38, now + 1.12);
    subGain.gain.setValueAtTime(0.0001, now + 0.44);
    subGain.gain.linearRampToValueAtTime(0.24, now + 0.47);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.16);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(now + 0.44);
    sub.stop(now + 1.18);

    const beam = this.ctx.createOscillator();
    const beamGain = this.ctx.createGain();
    beam.type = 'square';
    beam.frequency.setValueAtTime(1240, now + 0.45);
    beam.frequency.exponentialRampToValueAtTime(196, now + 0.86);
    beamGain.gain.setValueAtTime(0.001, now + 0.45);
    beamGain.gain.linearRampToValueAtTime(0.085, now + 0.47);
    beamGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    beam.connect(beamGain);
    beamGain.connect(this.sfxGain);
    beam.start(now + 0.45);
    beam.stop(now + 0.94);

    this._playNoiseBurst(0.62, 'bandpass', 5200, 780, 0.26, null, 0.45);
    this.playTesla();
  }

  /**
   * LUMINA VEIL GT Ultimate: crystalline prism shimmer chord + refracted laser lance discharge.
   */
  playPrismRefraction() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t0 = now + i * 0.032;
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * 0.92, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.45, t0 + 0.34);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.072, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.68);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.72);
    });

    const beam = this.ctx.createOscillator();
    const beamGain = this.ctx.createGain();
    beam.type = 'sawtooth';
    beam.frequency.setValueAtTime(220, now + 0.08);
    beam.frequency.exponentialRampToValueAtTime(880, now + 0.42);
    beamGain.gain.setValueAtTime(0.001, now + 0.08);
    beamGain.gain.linearRampToValueAtTime(0.085, now + 0.14);
    beamGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    beam.connect(beamGain);
    beamGain.connect(this.sfxGain);
    beam.start(now + 0.08);
    beam.stop(now + 0.82);

    this._playNoiseBurst(0.65, 'bandpass', 1100, 4800, 0.24);
    this.playExplosion(true);
  }

  playBossWarning() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.38;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(480, start);
      osc.frequency.linearRampToValueAtTime(220, start + 0.28);
      gain.gain.setValueAtTime(0.15, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.34);
    }
  }

  playPlayerDamage() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.28);
    this._playNoiseBurst(0.18, 'lowpass', 900, 160, 0.22);
  }

  playUI() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1080, now + 0.055);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }
}

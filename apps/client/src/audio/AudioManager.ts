const AUDIO_PREFS_KEY = "mashro3_audio_prefs_v1";

interface AudioPrefs {
  sfxVolume: number;
  musicVolume: number;
  sfxMuted: boolean;
  musicMuted: boolean;
}

function loadPrefs(): AudioPrefs {
  try {
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<AudioPrefs>;
      return {
        sfxVolume: typeof p.sfxVolume === "number" ? Math.max(0, Math.min(1, p.sfxVolume)) : 0.75,
        musicVolume: typeof p.musicVolume === "number" ? Math.max(0, Math.min(1, p.musicVolume)) : 0.34,
        sfxMuted: Boolean(p.sfxMuted),
        musicMuted: Boolean(p.musicMuted),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { sfxVolume: 0.75, musicVolume: 0.34, sfxMuted: false, musicMuted: false };
}

/**
 * Zero-dependency Web Audio API Sound Effects & Cozy Bossa-Nova/Lo-Fi Shopping Music Engine.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxMaster: GainNode | null = null;
  private musicMaster: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private prefs: AudioPrefs = loadPrefs();
  private musicPlaying = false;
  private musicDucked = false;
  private musicTimer: number | null = null;
  private chordStep = 0;
  private boomboxTrack = 0; // 0: Cozy Lo-Fi, 1: Upbeat Market, 2: Chill Night, 3: Muted
  private lastFootstepAt = 0;
  private stepParity = false;

  public get muted(): boolean {
    return this.prefs.sfxMuted && this.prefs.musicMuted;
  }

  public set muted(val: boolean) {
    this.prefs.sfxMuted = val;
    this.prefs.musicMuted = val;
    this.applyGains();
    this.savePrefs();
  }

  public get sfxVolume(): number {
    return this.prefs.sfxVolume;
  }

  public set sfxVolume(v: number) {
    this.prefs.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.prefs.sfxVolume > 0) this.prefs.sfxMuted = false;
    this.applyGains();
    this.savePrefs();
  }

  public get musicVolume(): number {
    return this.prefs.musicVolume;
  }

  public set musicVolume(v: number) {
    this.prefs.musicVolume = Math.max(0, Math.min(1, v));
    if (this.prefs.musicVolume > 0) this.prefs.musicMuted = false;
    this.applyGains();
    this.savePrefs();
  }

  public get sfxMuted(): boolean {
    return this.prefs.sfxMuted;
  }

  public get musicMuted(): boolean {
    return this.prefs.musicMuted;
  }

  public setMusicMuted(muted: boolean) {
    this.prefs.musicMuted = muted;
    this.applyGains();
    this.savePrefs();
  }

  public setSfxMuted(muted: boolean) {
    this.prefs.sfxMuted = muted;
    this.applyGains();
    this.savePrefs();
  }

  private savePrefs() {
    try {
      localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // ignore storage errors
    }
  }

  public unlock() {
    this.ensureCtx();
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.sfxMaster = this.ctx.createGain();
      this.musicMaster = this.ctx.createGain();
      this.sfxMaster.connect(this.ctx.destination);
      this.musicMaster.connect(this.ctx.destination);
      this.applyGains();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyGains() {
    if (!this.ctx) return;
    if (this.prefs.sfxMuted && this.prefs.musicMuted) {
      if (this.ctx.state === "running") {
        void this.ctx.suspend().catch(() => {});
      }
      return;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    if (this.sfxMaster) {
      const sv = this.prefs.sfxMuted ? 0 : this.prefs.sfxVolume;
      this.sfxMaster.gain.setTargetAtTime(sv, now, 0.04);
    }
    if (this.musicMaster) {
      const duck = this.musicDucked ? 0.35 : 1.0;
      const mv = this.prefs.musicMuted ? 0 : this.prefs.musicVolume * duck;
      this.musicMaster.gain.setTargetAtTime(mv, now, 0.14);
    }
  }

  public setDucked(ducked: boolean) {
    if (this.musicDucked === ducked) return;
    this.musicDucked = ducked;
    this.applyGains();
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainVal = 0.08,
    delay = 0,
    target: "sfx" | "music" = "sfx",
  ) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (target === "sfx" && this.prefs.sfxMuted) return;
    if (target === "music" && this.prefs.musicMuted) return;

    const out = target === "music" ? this.musicMaster : this.sfxMaster;
    if (!out) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(duration: number, filterHz: number, gainVal: number, delay = 0, target: "sfx" | "music" = "sfx") {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const out = target === "music" ? this.musicMaster : this.sfxMaster;
    if (!out) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterHz, now);
    filter.Q.setValueAtTime(1.4, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // ==================== Cozy Background Shopping Music ====================

  public get currentBoomboxTrack(): number {
    return this.boomboxTrack;
  }

  public setBoomboxTrack(trackIndex: number) {
    const normalized = ((Math.round(trackIndex) % 4) + 4) % 4;
    if (normalized === this.boomboxTrack) return;
    this.boomboxTrack = normalized;
    if (this.boomboxTrack === 3) {
      this.stopMusicLoop();
    } else if (this.musicPlaying) {
      this.stopMusicLoop();
      this.startMusicLoop();
    }
  }

  public setShopMusicActive(active: boolean) {
    if (active === this.musicPlaying) return;
    this.musicPlaying = active;
    if (active && this.boomboxTrack !== 3) {
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  private startMusicLoop() {
    if (this.musicTimer !== null || typeof window === "undefined" || this.boomboxTrack === 3) return;
    this.chordStep = 0;
    const track = this.boomboxTrack;
    const intervalMs = track === 1 ? 1320 : track === 2 ? 2200 : 1750;
    const playStep = () => {
      if (!this.musicPlaying || this.boomboxTrack === 3) return;
      // Select chord palette per Boombox track
      const progressions: Array<{ bass: number; notes: number[]; melody: number[] }> =
        track === 1
          ? [
              { bass: 146.83, notes: [293.66, 369.99, 440.0, 587.33], melody: [880.0, 739.99, 659.25] },
              { bass: 164.81, notes: [329.63, 415.3, 493.88, 659.25], melody: [987.77, 880.0, 739.99] },
              { bass: 130.81, notes: [261.63, 329.63, 392.0, 523.25], melody: [783.99, 659.25, 587.33] },
              { bass: 196.0, notes: [293.66, 392.0, 493.88, 587.33], melody: [880.0, 783.99, 659.25] },
            ]
          : track === 2
            ? [
                { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0], melody: [523.25, 493.88, 440.0] },
                { bass: 98.0, notes: [196.0, 246.94, 293.66, 349.23], melody: [493.88, 440.0, 392.0] },
              ]
            : [
                { bass: 130.81, notes: [261.63, 329.63, 392.0, 493.88, 587.33], melody: [659.25, 587.33, 523.25] },
                { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0, 493.88], melody: [587.33, 523.25, 493.88] },
                { bass: 146.83, notes: [293.66, 349.23, 440.0, 523.25, 659.25], melody: [659.25, 587.33, 523.25] },
                { bass: 98.0, notes: [246.94, 293.66, 349.23, 440.0, 523.25], melody: [587.33, 493.88, 392.0] },
              ];
      const bar = progressions[this.chordStep % progressions.length];
      this.tone(bar.bass, 0.55, "sine", 0.085, 0, "music");
      this.tone(bar.bass * 1.5, 0.35, "sine", 0.048, intervalMs * 0.4, "music");
      bar.notes.forEach((f, idx) => {
        this.tone(f, 0.9, track === 1 ? "sine" : "triangle", track === 2 ? 0.024 : 0.032, idx * 0.04, "music");
      });
      this.tone(bar.melody[0], 0.32, "sine", 0.036, intervalMs * 0.2, "music");
      this.tone(bar.melody[1], 0.28, "sine", 0.032, intervalMs * 0.5, "music");
      this.tone(bar.melody[2], 0.4, "sine", 0.03, intervalMs * 0.75, "music");
      if (track !== 2) {
        this.noiseBurst(0.05, 4200, 0.015, intervalMs * 0.14, "music");
        this.noiseBurst(0.05, 4500, 0.014, intervalMs * 0.42, "music");
        this.noiseBurst(0.05, 4200, 0.015, intervalMs * 0.7, "music");
      }

      this.chordStep += 1;
    };

    playStep();
    this.musicTimer = window.setInterval(playStep, intervalMs);
  }

  private stopMusicLoop() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  // ==================== Contextual SFX ====================

  playClick() {
    this.tone(480, 0.045, "sine", 0.05);
  }

  playPop() {
    this.tone(540, 0.065, "triangle", 0.065);
  }

  playFootstep(surface: "tile" | "sidewalk" = "tile") {
    const now = performance.now();
    if (now - this.lastFootstepAt < 330) return;
    this.lastFootstepAt = now;
    this.stepParity = !this.stepParity;
    const baseHz = surface === "tile" ? (this.stepParity ? 620 : 560) : this.stepParity ? 360 : 320;
    this.noiseBurst(0.04, baseHz, surface === "tile" ? 0.025 : 0.032);
    this.tone(surface === "tile" ? 190 : 140, 0.04, "sine", 0.02);
  }

  playPickupBox() {
    this.tone(175, 0.09, "triangle", 0.08, 0);
    this.noiseBurst(0.07, 420, 0.04, 0.01);
  }

  playDumpsterClank() {
    this.tone(290, 0.11, "square", 0.045, 0);
    this.tone(410, 0.14, "triangle", 0.055, 0.05);
    this.noiseBurst(0.09, 1200, 0.035, 0.02);
  }

  playDoorbell() {
    this.tone(880, 0.16, "sine", 0.06, 0);
    this.tone(698.46, 0.28, "sine", 0.055, 0.14);
  }

  playCash() {
    this.tone(988, 0.08, "triangle", 0.08, 0);
    this.tone(1318, 0.18, "triangle", 0.09, 0.07);
    this.tone(1975, 0.14, "sine", 0.04, 0.12);
  }

  playPosSuccess() {
    this.tone(1046.5, 0.08, "sine", 0.07, 0);
    this.tone(1318.5, 0.1, "sine", 0.07, 0.07);
    this.tone(1567.98, 0.16, "sine", 0.08, 0.14);
  }

  playSuccess() {
    this.tone(523.25, 0.09, "sine", 0.07, 0);
    this.tone(659.25, 0.09, "sine", 0.07, 0.08);
    this.tone(783.99, 0.16, "sine", 0.08, 0.16);
  }

  playTaskComplete() {
    this.tone(659.25, 0.08, "triangle", 0.07, 0);
    this.tone(880, 0.09, "triangle", 0.075, 0.07);
    this.tone(1174.66, 0.18, "sine", 0.08, 0.14);
  }

  playFanfare() {
    // Celebratory Grand Opening / Level-Up chord fanfare
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, idx) => {
      this.tone(f, 0.28, "triangle", 0.075, idx * 0.085);
    });
    this.tone(1046.5, 0.55, "sine", 0.06, 0.44);
    this.tone(1567.98, 0.55, "sine", 0.05, 0.44);
  }

  playUpgradeFanfare() {
    // Golden furniture upgrade chime + shimmer sparkles
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((f, idx) => {
      this.tone(f, 0.2, "triangle", 0.08, idx * 0.065);
    });
    this.tone(1760.0, 0.35, "sine", 0.055, 0.26);
    this.tone(2349.32, 0.32, "sine", 0.04, 0.33);
  }

  playFirework() {
    const ctx = this.ensureCtx();
    if (!ctx || this.prefs.sfxMuted) return;
    const out = this.sfxMaster;
    if (!out) return;
    // Rising whistle -> sparkling burst
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.34);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.38);

    this.noiseBurst(0.22, 1800, 0.075, 0.35);
    this.tone(1760, 0.14, "sine", 0.04, 0.38);
    this.tone(2093, 0.14, "sine", 0.04, 0.44);
  }

  playAlert() {
    this.tone(440, 0.12, "sawtooth", 0.05, 0);
    this.tone(330, 0.15, "sawtooth", 0.05, 0.13);
  }

  playGavel() {
    this.tone(240, 0.1, "square", 0.06, 0);
    this.tone(360, 0.14, "triangle", 0.07, 0.08);
  }

  playBeep() {
    this.tone(1850, 0.06, "square", 0.05, 0);
  }

  playRestock() {
    this.tone(320, 0.07, "triangle", 0.07, 0);
    this.tone(460, 0.09, "triangle", 0.07, 0.06);
  }

  playPaperRustle() {
    this.tone(240, 0.04, "triangle", 0.04, 0);
    this.tone(340, 0.05, "sine", 0.03, 0.025);
  }

  playCoinClink() {
    this.tone(1950, 0.06, "sine", 0.05, 0);
    this.tone(2640, 0.09, "sine", 0.05, 0.035);
  }

  playBuzzer() {
    this.tone(155, 0.16, "sawtooth", 0.07, 0);
    this.tone(125, 0.2, "sawtooth", 0.07, 0.12);
  }

  /** Friendly dual-tone clay delivery van horn ("بيب بيب"). */
  playDeliveryHorn() {
    this.tone(523.25, 0.11, "triangle", 0.08, 0);
    this.tone(659.25, 0.11, "sine", 0.04, 0);
    this.tone(523.25, 0.14, "triangle", 0.08, 0.16);
    this.tone(659.25, 0.14, "sine", 0.04, 0.16);
  }

  playEmotePop() {
    this.tone(520, 0.06, "sine", 0.055, 0);
    this.tone(780, 0.08, "triangle", 0.05, 0.045);
  }

  playMopClean() {
    this.noiseBurst(0.14, 1600, 0.075, 0);
    this.noiseBurst(0.12, 2200, 0.06, 0.12);
    this.tone(660, 0.11, "sine", 0.05, 0.18);
    this.tone(990, 0.14, "triangle", 0.05, 0.25);
  }

  playVipChime() {
    [659.25, 830.61, 987.77, 1318.51].forEach((f, idx) => {
      this.tone(f, 0.2, "triangle", 0.075, idx * 0.06);
    });
  }

  playSirenBlip() {
    this.tone(880, 0.11, "triangle", 0.08, 0);
    this.tone(660, 0.11, "triangle", 0.075, 0.12);
    this.tone(880, 0.13, "triangle", 0.08, 0.24);
  }

  playPowerZap() {
    this.tone(190, 0.09, "sawtooth", 0.065, 0);
    this.noiseBurst(0.08, 2600, 0.065, 0.04);
    this.tone(140, 0.12, "sawtooth", 0.055, 0.11);
  }

  /** Urgent pulsing tension alarm when a thief steals a box from the player's shop. */
  playThiefAlarm() {
    const pulses = [0, 0.18, 0.36, 0.56];
    for (let i = 0; i < pulses.length; i++) {
      const t = pulses[i];
      this.tone(i % 2 === 0 ? 920 : 690, 0.14, "sawtooth", 0.075, t);
      this.tone(145, 0.12, "triangle", 0.07, t);
    }
    this.tone(1046, 0.22, "sawtooth", 0.065, 0.74);
  }

  /** Crisp coin exchange sound for Fakka ("فكة") helper & requester. */
  playFakkaExchange() {
    this.tone(1680, 0.06, "sine", 0.06, 0);
    this.tone(2150, 0.07, "sine", 0.06, 0.055);
    this.tone(2580, 0.12, "triangle", 0.065, 0.11);
  }
}

export const audioManager = new AudioManager();

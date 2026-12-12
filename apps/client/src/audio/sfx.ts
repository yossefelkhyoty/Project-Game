class SfxManager {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType = "sine", gainVal = 0.08, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playPop() {
    this.tone(520, 0.07, "triangle", 0.06);
  }

  playCash() {
    this.tone(988, 0.08, "triangle", 0.08, 0);
    this.tone(1318, 0.16, "triangle", 0.09, 0.07);
  }

  playSuccess() {
    this.tone(523, 0.09, "sine", 0.07, 0);
    this.tone(659, 0.09, "sine", 0.07, 0.08);
    this.tone(784, 0.16, "sine", 0.08, 0.16);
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
}

export const sfx = new SfxManager();

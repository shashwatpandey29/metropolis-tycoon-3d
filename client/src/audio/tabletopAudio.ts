/**
 * Pure Web Audio API procedural sound synthesizer for METROPOLIS TYCOON 3D.
 * Zero external MP3 dependencies; lazily unlocks on first user gesture.
 */
class TabletopAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.55;
  private lastClackAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
  }

  private gain(scale = 1): number {
    return this.volume * scale;
  }

  /** Multi-click cup/tabletop rattle when dice launch */
  public playDiceRattle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const offsets = [0, 0.045, 0.095, 0.16, 0.23, 0.32];
    offsets.forEach((off, idx) => {
      this.scheduleWoodClick(ctx, now + off, 700 + idx * 140 + Math.random() * 180, 0.16 * (1 - idx * 0.1));
    });
  }

  /** Velocity-scaled physics collision clack */
  public playDiceClack(intensity = 0.7): void {
    const nowMs = performance.now();
    if (nowMs - this.lastClackAt < 45) return;
    this.lastClackAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const clamped = Math.max(0.12, Math.min(1, intensity));
    this.scheduleWoodClick(
      ctx,
      ctx.currentTime,
      620 + Math.random() * 340,
      0.24 * clamped
    );
  }

  /** Metallic/felt tabletop tap as a die-cast token hops tile by tile */
  public playTokenTap(stepIndex = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const baseFreq = 260 + (stepIndex % 6) * 24;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.4, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.055);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.gain(0.22), now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Brass harmonic chime on rent / purchase / GO bonus */
  public playCashChime(positive = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = positive ? [587.33, 880, 1174.66] : [440, 349.23];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.gain(0.18), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** Warm woody spring drop thud when building a House or Hotel */
  public playBuildThud(isHotel = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isHotel ? 175 : 220, now);
    osc.frequency.exponentialRampToValueAtTime(isHotel ? 58 : 78, now + 0.14);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.gain(0.32), now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);

    if (isHotel) {
      this.playCashChime(true);
    }
  }

  /** Crisp tick for a live auction bid */
  public playAuctionBid(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(988, now + 0.07);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.gain(0.16), now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Mahogany auctioneer gavel double-strike ("Going once, SOLD!") */
  public playAuctionGavel(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleWoodClick(ctx, now, 310, 0.36);
    this.scheduleWoodClick(ctx, now + 0.16, 260, 0.44);
  }

  /** Paper card swoosh for Chance / Community Chest */
  public playCardFlip(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.13);
    filter.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gain(0.18), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter).connect(g).connect(ctx.destination);
    noise.start(now);
  }

  /** Metallic cell door clank for Jail */
  public playJailClank(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [220, 311, 466].forEach((freq) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(this.gain(0.08), now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  /** Gentle brass alert when your turn starts */
  public playTurnAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.gain(0.14), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /** Celebratory chord fanfare on victory */
  public playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.gain(0.22), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  /** Sparkling cascading metallic coin arpeggio for rent arcs & GO payouts */
  public playCoinShower(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [1174.66, 1396.91, 1567.98, 1760, 2093, 2349.32];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.042;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.gain(0.11), t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /** Brief stylized tabletop siren whoop on Jail arrest */
  public playJailSiren(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.linearRampToValueAtTime(860, now + 0.16);
    osc.frequency.linearRampToValueAtTime(480, now + 0.34);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.gain(0.1), now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  /** Festive ascending burst for jackpots & secret mission completions */
  public playConfettiFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.gain(0.18), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  /** Deep resonant landmark impact for Skyscraper builds */
  public playSkyscraperBoom(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.gain(0.36), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
    this.playConfettiFanfare();
  }

  /** Crisp broadcast news alert chime for City News market events */
  public playNewsChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [659.25, 880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.gain(0.15), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  private scheduleWoodClick(ctx: AudioContext, time: number, freq: number, level: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.35, time + 0.045);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(this.gain(level), time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.06);

    osc.connect(g).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.065);
  }
}

export const tabletopAudio = new TabletopAudioEngine();

import { WIND_MAX } from '../sim/constants';

/**
 * Everything is synthesised - the 1990 original shipped completely silent, so
 * there is nothing to be faithful to and nothing to ship as an asset.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private windSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private whistle: OscillatorNode | null = null;
  private whistleGain: GainNode | null = null;
  muted = false;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  resume(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
  }

  private burst(opts: {
    dur: number;
    freq: number;
    q: number;
    type: BiquadFilterType;
    gain: number;
    sweepTo?: number;
  }): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = opts.type;
    f.frequency.setValueAtTime(opts.freq, t);
    if (opts.sweepTo !== undefined) f.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + opts.dur);
    f.Q.value = opts.q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + opts.dur + 0.02);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', to?: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== undefined) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  click(): void {
    this.burst({ dur: 0.04, freq: 2200, q: 1, type: 'highpass', gain: 0.06 });
    this.tone(880, 0.05, 0.04, 'square');
  }

  /** Cannon ignition: a low thump with a dirt-blast tail. */
  fire(power: number): void {
    const p = Math.max(0, Math.min(1, power));
    this.tone(120 - p * 30, 0.28, 0.5, 'sine', 40);
    this.burst({ dur: 0.22, freq: 900, q: 0.8, type: 'lowpass', gain: 0.4, sweepTo: 160 });
  }

  whistleStart(): void {
    if (!this.ctx || !this.master || this.whistle) return;
    const t = this.ctx.currentTime;
    this.whistle = this.ctx.createOscillator();
    this.whistle.type = 'triangle';
    this.whistle.frequency.setValueAtTime(500, t);
    this.whistleGain = this.ctx.createGain();
    this.whistleGain.gain.setValueAtTime(0.0001, t);
    this.whistleGain.gain.setTargetAtTime(0.05, t, 0.05);
    this.whistle.connect(this.whistleGain).connect(this.master);
    this.whistle.start(t);
  }

  /** Pitch tracks vertical speed, so the arc reads with your ears. */
  whistleUpdate(vy: number): void {
    if (!this.ctx || !this.whistle) return;
    this.whistle.frequency.setTargetAtTime(
      260 + Math.abs(vy) * 1.1,
      this.ctx.currentTime,
      0.03,
    );
  }

  whistleStop(): void {
    if (!this.ctx || !this.whistle || !this.whistleGain) return;
    const t = this.ctx.currentTime;
    this.whistleGain.gain.cancelScheduledValues(t);
    this.whistleGain.gain.setTargetAtTime(0.0001, t, 0.03);
    this.whistle.stop(t + 0.15);
    this.whistle = null;
    this.whistleGain = null;
  }

  crunch(): void {
    this.burst({ dur: 0.16, freq: 1500, q: 1.2, type: 'bandpass', gain: 0.3, sweepTo: 220 });
    this.tone(90, 0.14, 0.22, 'sine', 45);
  }

  boom(): void {
    this.tone(70, 0.9, 0.6, 'sine', 26);
    this.burst({ dur: 0.8, freq: 1400, q: 0.6, type: 'lowpass', gain: 0.55, sweepTo: 90 });
    this.burst({ dur: 0.25, freq: 3000, q: 1, type: 'highpass', gain: 0.2 });
  }

  fanfare(win: boolean): void {
    const notes = win ? [523, 659, 784, 1047] : [392, 330, 262];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.tone(n, 0.22, 0.16, 'square'), i * 130);
    });
  }

  setWind(mag: number): void {
    if (!this.ctx || !this.master) return;
    if (!this.windSrc) {
      if (!this.noise) return;
      this.windSrc = this.ctx.createBufferSource();
      this.windSrc.buffer = this.noise;
      this.windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 380;
      this.windFilter.Q.value = 0.7;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
      this.windSrc.start();
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.13;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain).connect(this.windFilter.frequency);
      lfo.start();
    }
    const level = Math.min(1, Math.abs(mag) / WIND_MAX);
    this.windGain?.gain.setTargetAtTime(level * 0.09, this.ctx.currentTime, 0.4);
    this.windFilter?.frequency.setTargetAtTime(260 + level * 420, this.ctx.currentTime, 0.4);
  }
}

import { DT } from './sim/constants';
import type { ShotResult } from './sim/types';

/**
 * Plays back a ShotResult that was already solved in full. The wall clock only
 * chooses *how fast to walk the precomputed samples*, so a 60 Hz and a 144 Hz
 * display see the identical shot (report 5.2, pitfall 2).
 */
export class ShotPlayback {
  private t = 0;
  private impactFired = false;
  readonly total: number;
  private settle = 0.4;

  constructor(private readonly result: ShotResult) {
    this.total = result.flightTime;
  }

  get simTime(): number {
    return this.t;
  }

  get done(): boolean {
    return this.t >= this.total + this.settle;
  }

  get impactPending(): boolean {
    return !this.impactFired && this.t >= this.total;
  }

  markImpact(): void {
    this.impactFired = true;
  }

  /** True once the blast has fired; the shell itself must stop being drawn. */
  get landed(): boolean {
    return this.impactFired;
  }

  /**
   * Wall clock maps 1:1 onto sim time. No slow motion: the samples already
   * encode gravity, so easing near impact made the shell visibly decelerate on
   * the way down, which reads as a physics bug rather than as emphasis.
   */
  update(dt: number): void {
    this.t = Math.min(this.total + this.settle, this.t + dt);
  }

  pos(): { x: number; y: number; vx: number; vy: number } | null {
    const s = this.result.samples;
    const n = this.result.sampleCount;
    if (n < 2) return null;
    const f = Math.max(0, Math.min(this.t, this.total)) / DT;
    const i = Math.min(n - 2, Math.floor(f));
    const frac = Math.max(0, Math.min(1, f - i));
    const x0 = s[i * 2];
    const y0 = s[i * 2 + 1];
    const x1 = s[i * 2 + 2];
    const y1 = s[i * 2 + 3];
    return {
      x: x0 + (x1 - x0) * frac,
      y: y0 + (y1 - y0) * frac,
      vx: (x1 - x0) / DT,
      vy: (y1 - y0) / DT,
    };
  }
}

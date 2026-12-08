import { describe, expect, it } from 'vitest';
import { ShotPlayback } from '../src/playback';
import { DT } from '../src/sim/constants';
import { resolveShot } from '../src/sim/shot';
import { cfg, makeState } from './helpers';

function playbackFor(angleDeg: number, velocityKmh: number): ShotPlayback {
  const state = makeState();
  const result = resolveShot(
    state,
    { player: 0, angleDeg, velocityKmh },
    cfg({ divotsEnabled: false }),
  );
  return new ShotPlayback(result);
}

describe('shot playback', () => {
  it('maps wall clock onto sim time 1:1, with no easing near impact', () => {
    // A 45 deg / 600 km/h shot flies well over a second, so any slow-motion
    // window near impact would show up here as a short delta.
    const pb = playbackFor(45, 600);
    expect(pb.total).toBeGreaterThan(1);
    const dt = 1 / 60;
    let prev = 0;
    const deltas: number[] = [];
    while (pb.simTime < pb.total) {
      pb.update(dt);
      if (pb.simTime <= pb.total) deltas.push(pb.simTime - prev);
      prev = pb.simTime;
    }
    expect(deltas.length).toBeGreaterThan(5);
    for (const d of deltas) expect(Math.abs(d - dt)).toBeLessThan(1e-12);
  });

  it('renders a descent that keeps accelerating, never decelerating', () => {
    // A tall lob: the shell must fall faster and faster all the way to impact.
    const pb = playbackFor(70, 500);
    const ys: number[] = [];
    // Stop short of the clamp at total, where pos() repeats the impact sample.
    while (pb.simTime < pb.total - DT) {
      pb.update(DT);
      ys.push(pb.pos()!.y);
    }
    ys.pop();
    const apex = ys.indexOf(Math.max(...ys));
    const descent = ys.slice(apex);
    expect(descent.length).toBeGreaterThan(10);
    for (let i = 2; i < descent.length; i++) {
      const prevStep = descent[i - 1] - descent[i - 2];
      const thisStep = descent[i] - descent[i - 1];
      expect(thisStep).toBeLessThanOrEqual(prevStep + 1e-6);
    }
  });

  it('reports landed only after the impact has been acknowledged', () => {
    const pb = playbackFor(45, 600);
    expect(pb.landed).toBe(false);
    let guard = 0;
    while (!pb.impactPending && guard++ < 2000) pb.update(1 / 60);
    expect(pb.impactPending).toBe(true);
    expect(pb.landed).toBe(false);
    pb.markImpact();
    expect(pb.landed).toBe(true);
    expect(pb.done).toBe(false);
  });

  it('finishes so the turn can be handed over', () => {
    const pb = playbackFor(30, 400);
    let guard = 0;
    while (!pb.done && guard++ < 5000) pb.update(1 / 60);
    expect(pb.done).toBe(true);
  });
});

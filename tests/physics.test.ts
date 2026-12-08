import { describe, expect, it } from 'vitest';
import { integrateFlight, levelGroundRange, speedForTarget } from '../src/sim/ballistics';
import {
  DT,
  FIELD_H,
  G,
  VELOCITY_MAX,
  VIEW_W,
  WIND_ACCEL,
  velocityToPx,
} from '../src/sim/constants';
import { makeState, cfg, findSelfHit } from './helpers';
import { cannonBox, resolveShot } from '../src/sim/shot';
import type { Cannon } from '../src/sim/types';

function cannonArea(c: Cannon, acc: 'strict' | 'normal' | 'forgiving'): number {
  const b = cannonBox(c, acc);
  return (b.x1 - b.x0) * (b.y1 - b.y0);
}

function flatFlight(opts: {
  speedPx: number;
  angleDeg: number;
  windAccel?: number;
  terrain: Float32Array;
  x0?: number;
  y0?: number;
}) {
  const a = (opts.angleDeg * Math.PI) / 180;
  return integrateFlight({
    x0: opts.x0 ?? 60,
    y0: opts.y0 ?? 80,
    vx0: opts.speedPx * Math.cos(a),
    vy0: opts.speedPx * Math.sin(a),
    windAccel: opts.windAccel ?? 0,
    terrain: opts.terrain,
    targets: [],
    ownId: 0,
    ownGraceS: 0,
  });
}

describe('ballistics', () => {
  it('matches the closed-form level-ground range', () => {
    const ground = makeState().terrain[0];
    const terrain = makeState().terrain;
    for (const angle of [30, 45, 60]) {
      for (const kmh of [200, 350, 500]) {
        const speed = velocityToPx(kmh);
        // Launch from the surface itself so the closed form applies exactly.
        const flight = flatFlight({ speedPx: speed, angleDeg: angle, terrain, y0: ground });
        expect(flight.hit?.kind).toBe('terrain');
        const travelled = flight.hit!.x - 60;
        const expected = levelGroundRange(speed, angle);
        expect(Math.abs(travelled - expected) / expected).toBeLessThan(0.02);
      }
    }
  });

  it('drifts by half a times t squared and mirrors about zero wind', () => {
    const terrain = makeState().terrain;
    const speed = velocityToPx(500);
    const tReturn = (2 * speed) / G;
    const driftAt = (wind: number) => {
      const flight = flatFlight({
        speedPx: speed,
        angleDeg: 90,
        windAccel: wind * WIND_ACCEL,
        terrain,
        x0: 240,
      });
      const idx = Math.round(tReturn / DT) * 2;
      expect(idx < flight.sampleCount * 2).toBe(true);
      return flight.samples[idx] - 240;
    };
    for (const wind of [-12, 6, 15]) {
      const drift = driftAt(wind);
      const expected = 0.5 * wind * WIND_ACCEL * tReturn * tReturn;
      expect(Math.abs(drift - expected) / Math.abs(expected)).toBeLessThan(0.04);
    }
    expect(driftAt(9)).toBeGreaterThan(0);
    expect(Math.abs(driftAt(9) + driftAt(-9))).toBeLessThan(1.5);
  });

  it('never tunnels through a one-pixel ridge at max velocity', () => {
    const terrain = makeState().terrain;
    const spikeX = 240;
    terrain[spikeX] = FIELD_H - 30;
    const speed = velocityToPx(VELOCITY_MAX);
    expect(speed * DT).toBeGreaterThan(1); // an endpoint-only sample would skip the spike
    const flight = flatFlight({ speedPx: speed, angleDeg: 0, terrain, x0: 60, y0: 110 });
    expect(flight.hit).not.toBeNull();
    expect(Math.abs(flight.hit!.x - spikeX)).toBeLessThan(1.5);
  });

  it('is frame-rate agnostic: the sample grid is fixed at DT', () => {
    const terrain = makeState().terrain;
    const flight = flatFlight({ speedPx: velocityToPx(600), angleDeg: 50, terrain });
    const steps = Math.round(flight.time / DT);
    expect(flight.sampleCount).toBe(steps + 1);
  });

  it('solves launch speed for a raised target', () => {
    const terrain = makeState().terrain;
    const v = speedForTarget(300, 60, 55);
    const flight = flatFlight({ speedPx: v, angleDeg: 55, terrain, x0: 60, y0: 100 });
    // Walk the path to x = x0 + 300 and check the shell is 60 above launch there.
    let y = flight.samples[1];
    for (let i = 1; i < flight.sampleCount; i++) {
      y = flight.samples[i * 2 + 1];
      if (flight.samples[i * 2] >= 360) break;
    }
    expect(y).toBeGreaterThan(156);
    expect(y).toBeLessThan(164);
  });
});

describe('shot resolution', () => {
  it('is deterministic: the same seed and inputs give byte-identical paths', () => {
    const state = makeState({ wind: 7 });
    const config = cfg();
    const a = resolveShot(state, { player: 0, angleDeg: 52, velocityKmh: 640 }, config);
    const b = resolveShot(state, { player: 0, angleDeg: 52, velocityKmh: 640 }, config);
    expect(a.sampleCount).toBe(b.sampleCount);
    expect(a.samples.subarray(0, a.sampleCount * 2)).toEqual(b.samples.subarray(0, b.sampleCount * 2));
    expect(a.readout).toBe(b.readout);
  });

  it('does not mutate the round state', () => {
    const state = makeState();
    const before = Float32Array.from(state.terrain);
    resolveShot(state, { player: 0, angleDeg: 40, velocityKmh: 700 }, cfg());
    expect(state.terrain).toEqual(before);
    expect(state.turn).toBe(0);
  });

  it('reports SHORT and LONG on the correct side of the target', () => {
    const state = makeState();
    const config = cfg({ divotsEnabled: false });
    const short = resolveShot(state, { player: 0, angleDeg: 45, velocityKmh: 300 }, config);
    expect(short.readout).toBe('SHORT');
    expect(short.errorPx).toBeLessThan(0);
    const long = resolveShot(state, { player: 0, angleDeg: 45, velocityKmh: 900 }, config);
    expect(['LONG', 'OFF SCREEN']).toContain(long.readout);
    // Mirrored for the right-hand cannon.
    const mirrored = resolveShot(state, { player: 1, angleDeg: 45, velocityKmh: 300 }, config);
    expect(mirrored.readout).toBe('SHORT');
    expect(mirrored.errorPx).toBeLessThan(0);
  });

  it('kills on a direct hit and hands the round to the opponent on a self hit', () => {
    const state = makeState();
    const config = cfg({ divotsEnabled: false });
    let hit = false;
    for (let v = 200; v <= 900 && !hit; v += 5) {
      const r = resolveShot(state, { player: 0, angleDeg: 45, velocityKmh: v }, config);
      if (r.killed === 1) hit = true;
    }
    expect(hit).toBe(true);

    // A near-vertical lob into a stiff headwind lands on the shooter.
    expect(findSelfHit(cfg())).not.toBeNull();
  });

  it('carves a crater that lowers terrain without producing NaN or sub-floor columns', () => {
    const state = makeState();
    const r = resolveShot(state, { player: 0, angleDeg: 45, velocityKmh: 480 }, cfg());
    expect(r.terrainAfter).not.toBeNull();
    const after = r.terrainAfter!;
    for (let x = 0; x < VIEW_W; x++) {
      expect(Number.isFinite(after[x])).toBe(true);
      expect(after[x]).toBeGreaterThanOrEqual(6);
      expect(after[x]).toBeLessThanOrEqual(state.terrain[x]);
    }
    expect(r.crater).not.toBeNull();
    const touched = Array.from(r.terrainDelta!.before).some(
      (v, i) => v !== after[r.terrainDelta!.x0 + i],
    );
    expect(touched).toBe(true);
  });

  it('leaves the terrain untouched when divots are off', () => {
    const state = makeState();
    const r = resolveShot(state, { player: 0, angleDeg: 45, velocityKmh: 480 }, cfg({ divotsEnabled: false }));
    expect(r.terrainAfter).toBeNull();
    expect(r.crater).toBeNull();
  });

  it('scales the hitbox with the advertised accuracy setting', () => {
    const state = makeState();
    const c = state.cannons[1];
    const strict = cannonArea(c, 'strict');
    const normal = cannonArea(c, 'normal');
    const forgiving = cannonArea(c, 'forgiving');
    expect(strict).toBeLessThan(normal);
    expect(normal).toBeLessThan(forgiving);
  });
});

import { describe, expect, it } from 'vitest';
import {
  CANNON_PAD_HALF,
  FIELD_H,
  LEFT_BAND,
  RIGHT_BAND,
  VIEW_W,
} from '../src/sim/constants';
import { canHit, createRound } from '../src/sim/battlefield';
import { carveCrater, generateBattlefield, restoreTerrain, surfaceAt } from '../src/sim/terrain';
import { makeRng } from '../src/sim/rng';
import { cfg, makeState } from './helpers';

describe('rng', () => {
  it('replays identically from the same seed and differs across seeds', () => {
    const seq = (seed: number) => Array.from({ length: 8 }, makeRng(seed));
    expect(seq(1234)).toEqual(seq(1234));
    expect(seq(1234)).not.toEqual(seq(1235));
    const values = seq(7);
    expect(new Set(values).size).toBe(8);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('terrain generation', () => {
  it('keeps cannons in their bands with flat pads and sane heights', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const bf = generateBattlefield(seed * 31 + 7);
      const [lx, rx] = bf.cannonX;
      expect(lx).toBeGreaterThanOrEqual(LEFT_BAND[0] * VIEW_W);
      expect(lx).toBeLessThanOrEqual(LEFT_BAND[1] * VIEW_W);
      expect(rx).toBeGreaterThanOrEqual(RIGHT_BAND[0] * VIEW_W);
      expect(rx).toBeLessThanOrEqual(RIGHT_BAND[1] * VIEW_W);
      expect(lx).toBeLessThan(rx);
      for (const x of bf.cannonX) {
        const a = Math.round(x - CANNON_PAD_HALF);
        const b = Math.round(x + CANNON_PAD_HALF);
        for (let i = a; i <= b; i++) {
          expect(bf.terrain[i]).toBeCloseTo(surfaceAt(bf.terrain, x), 6);
        }
      }
      for (let x = 0; x < VIEW_W; x++) {
        expect(Number.isFinite(bf.terrain[x])).toBe(true);
        expect(bf.terrain[x]).toBeGreaterThanOrEqual(6);
        expect(bf.terrain[x]).toBeLessThanOrEqual(FIELD_H);
      }
    }
  });

  it('is reproducible per seed', () => {
    expect(Array.from(generateBattlefield(99).terrain)).toEqual(
      Array.from(generateBattlefield(99).terrain),
    );
    expect(Array.from(generateBattlefield(99).terrain)).not.toEqual(
      Array.from(generateBattlefield(100).terrain),
    );
  });

  it('carves a circular notch and can be undone', () => {
    const state = makeState();
    const before = Float32Array.from(state.terrain);
    const delta = carveCrater(state.terrain, 240, before[240], 14);
    expect(state.terrain[240]).toBeLessThan(before[240]);
    expect(state.terrain[240 - 20]).toBe(before[240 - 20]);
    restoreTerrain(state.terrain, delta);
    expect(Array.from(state.terrain)).toEqual(Array.from(before));
  });
});

describe('map solvability', () => {
  it('every generated round admits a real shot at each cannon', () => {
    const config = cfg();
    for (let round = 1; round <= 25; round++) {
      const state = createRound(20261208, round, config);
      expect(canHit(state, config, 0)).toBe(true);
      expect(canHit(state, config, 1)).toBe(true);
    }
  });

  it('rolls a fresh constant wind and terrain per round', () => {
    const config = cfg();
    const a = createRound(4242, 1, config);
    const b = createRound(4242, 2, config);
    expect(Array.from(a.terrain)).not.toEqual(Array.from(b.terrain));
    const winds = new Set<number>();
    for (let round = 1; round <= 10; round++) winds.add(createRound(999, round, config).wind);
    expect(winds.size).toBeGreaterThan(1);
    for (const w of winds) expect(Math.abs(w)).toBeLessThanOrEqual(15);
  });
});

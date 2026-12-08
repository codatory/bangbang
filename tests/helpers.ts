import { CANNON_PAD_HALF, FIELD_H, VIEW_W, DEFAULT_ANGLE, DEFAULT_VELOCITY } from '../src/sim/constants';
import { meanElev } from '../src/sim/terrain';
import type { Cannon, MatchConfig, RoundState, ShotResult } from '../src/sim/types';
import { DEFAULT_CONFIG } from '../src/sim/rules';
import { resolveShot } from '../src/sim/shot';

export function flatTerrain(elev: number): Float32Array {
  return new Float32Array(VIEW_W).fill(elev);
}

export function makeState(opts: {
  terrain?: Float32Array;
  cannonX?: [number, number];
  wind?: number;
  round?: number;
} = {}): RoundState {
  const terrain = opts.terrain ?? flatTerrain(Math.round(FIELD_H * 0.3));
  const xs = opts.cannonX ?? [60, 420];
  const mk = (id: 0 | 1, side: Cannon['side'], x: number): Cannon => ({
    id,
    side,
    x,
    elev: meanElev(terrain, x, CANNON_PAD_HALF),
    alive: true,
  });
  return {
    seed: 1,
    round: opts.round ?? 1,
    terrain,
    wind: opts.wind ?? 0,
    cannons: [mk(0, 'left', xs[0]), mk(1, 'right', xs[1])],
    turn: 0,
    aim: [
      { angleDeg: DEFAULT_ANGLE, velocityKmh: DEFAULT_VELOCITY },
      { angleDeg: DEFAULT_ANGLE, velocityKmh: DEFAULT_VELOCITY },
    ],
    shotLog: [],
    craters: [],
    over: false,
    winner: null,
    lastResult: null,
  };
}

export function cfg(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}

/** Scans for a shot that kills the opponent, proving a map is winnable in practice. */
export function findWinningShot(
  state: RoundState,
  config: MatchConfig,
  player: 0 | 1,
): { angleDeg: number; velocityKmh: number } | null {
  const probe = { ...config, divotsEnabled: false };
  for (let angle = 8; angle <= 90; angle += 1) {
    for (let v = 60; v <= 900; v += 5) {
      const r = resolveShot(state, { player, angleDeg: angle, velocityKmh: v }, probe);
      if (r.killed === ((1 - player) as 0 | 1)) return { angleDeg: angle, velocityKmh: v };
    }
  }
  return null;
}

/** A near-vertical lob into a headwind that lands on the shooter's own pad. */
export function findSelfHit(config: MatchConfig): ShotResult | null {
  for (let wind = -1; wind >= -15; wind -= 1) {
    for (let angle = 88; angle <= 95; angle += 1) {
      for (let v = 80; v <= 700; v += 10) {
        const state = makeState({ wind });
        const r = resolveShot(state, { player: 0, angleDeg: angle, velocityKmh: v }, config);
        if (r.selfHit) return r;
      }
    }
  }
  return null;
}


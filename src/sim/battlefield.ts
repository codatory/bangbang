import {
  CANNON_PAD_HALF,
  DEFAULT_ANGLE,
  DEFAULT_VELOCITY,
  FIELD_H,
  LEFT_BAND,
  RIGHT_BAND,
  VIEW_W,
  WIND_MAX,
} from './constants';
import { generateBattlefield, meanElev, type Battlefield } from './terrain';
import { resolveShot } from './shot';
import { makeRng, randInt, randSign, type Rng } from './rng';
import type { Cannon, MatchConfig, PlayerId, RoundState } from './types';

function rollWind(rng: Rng): number {
  let mag = randInt(rng, 0, WIND_MAX);
  if (mag <= 1 && rng() < 0.7) mag = randInt(rng, 3, WIND_MAX);
  return mag * randSign(rng);
}

function buildRoundState(
  bf: Battlefield,
  seed: number,
  round: number,
  config: MatchConfig,
  rng: Rng,
): RoundState {
  const mk = (id: PlayerId, side: Cannon['side'], x: number): Cannon => ({
    id,
    side,
    x,
    elev: meanElev(bf.terrain, x, CANNON_PAD_HALF),
    alive: true,
  });
  return {
    seed,
    round,
    terrain: bf.terrain,
    wind: config.windEnabled ? rollWind(rng) : 0,
    cannons: [mk(0, 'left', bf.cannonX[0]), mk(1, 'right', bf.cannonX[1])],
    turn: ((round - 1) % 2) as PlayerId,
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

/**
 * A map is only playable if a real shot can actually reach each cannon, so we
 * prove it with the same solver the game uses instead of trusting the generator.
 */
export function canHit(state: RoundState, config: MatchConfig, shooter: PlayerId): boolean {
  const probe: MatchConfig = { ...config, divotsEnabled: false };
  for (let angle = 12; angle <= 84; angle += 6) {
    for (let v = 120; v <= 900; v += 40) {
      const r = resolveShot(state, { player: shooter, angleDeg: angle, velocityKmh: v }, probe);
      if (r.killed === ((1 - shooter) as PlayerId)) return true;
    }
  }
  return false;
}

function flatFallback(roundSeed: number, round: number, config: MatchConfig, rng: Rng): RoundState {
  const terrain = new Float32Array(VIEW_W).fill(Math.round(FIELD_H * 0.32));
  const bf: Battlefield = {
    terrain,
    cannonX: [
      Math.round(((LEFT_BAND[0] + LEFT_BAND[1]) / 2) * VIEW_W),
      Math.round(((RIGHT_BAND[0] + RIGHT_BAND[1]) / 2) * VIEW_W),
    ],
    ridgeFactor: 0,
  };
  return buildRoundState(bf, roundSeed, round, config, rng);
}

export function createRound(seed: number, round: number, config: MatchConfig): RoundState {
  const roundSeed = (seed + round * 7919) >>> 0;
  const rng = makeRng((roundSeed ^ 0x5bf03635) >>> 0);
  const ridges = [0.45, 0.34, 0.24, 0.16];
  for (const ridge of ridges) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const s = (roundSeed + attempt * 104729 + Math.round(ridge * 1000) * 7907) >>> 0;
      const bf = generateBattlefield(s, ridge);
      const state = buildRoundState(bf, s, round, config, rng);
      if (canHit(state, config, 0) && canHit(state, config, 1)) return state;
    }
  }
  return flatFallback(roundSeed, round, config, rng);
}

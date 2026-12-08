import { integrateFlight, speedForTarget, type FlightTarget } from './ballistics';
import {
  ANGLE_MAX,
  ANGLE_MIN,
  BLAST_RADIUS,
  V_PX_PER_KMH,
  VELOCITY_MAX,
  VELOCITY_MIN,
  clamp,
  velocityToPx,
  windToAccel,
} from './constants';
import { makeRng, randGauss, randRange, type Rng } from './rng';
import { cannonBox, dirOf, muzzlePoint } from './shot';
import type {
  AiTierName,
  AimParams,
  Cannon,
  MatchConfig,
  PlayerId,
  RoundState,
  ShotResult,
} from './types';

export interface AiTier {
  name: AiTierName;
  /** Fractional range error on the opening ranging shot. */
  firstErr: number;
  /** Per-shot sigma on the bracketing correction. */
  noise: number;
  /** Per-shot sigma on the elevation hold, degrees. */
  angleNoise: number;
  /** Does it read the ridge line and commit to a lob when a flat shot is blocked? */
  terrainAware: boolean;
  /** Does it correct for wind drift up front? */
  windAware: boolean;
  /** How much of the ideal bracketing correction a human actually applies. */
  correction: number;
  lobStep: number;
  thinkMs: [number, number];
}

export const AI_TIERS: Record<AiTierName, AiTier> = {
  easy: {
    name: 'easy',
    firstErr: 0.34,
    noise: 0.075,
    angleNoise: 3.2,
    terrainAware: false,
    windAware: false,
    correction: 0.6,
    lobStep: 6,
    thinkMs: [650, 1300],
  },
  medium: {
    name: 'medium',
    firstErr: 0.17,
    noise: 0.035,
    angleNoise: 1.5,
    terrainAware: true,
    windAware: false,
    correction: 0.8,
    lobStep: 9,
    thinkMs: [800, 1600],
  },
  hard: {
    name: 'hard',
    firstErr: 0.085,
    noise: 0.014,
    angleNoise: 0.6,
    terrainAware: true,
    windAware: true,
    correction: 0.95,
    lobStep: 11,
    thinkMs: [900, 1700],
  },
};

function targetsOf(state: RoundState, config: MatchConfig): FlightTarget[] {
  const out: FlightTarget[] = [];
  for (const c of state.cannons) {
    if (c.alive) out.push({ id: c.id, box: cannonBox(c, config.accuracy) });
  }
  return out;
}

function probeClears(
  state: RoundState,
  config: MatchConfig,
  own: Cannon,
  angle: number,
  speedPx: number,
  range: number,
): boolean {
  const a = (angle * Math.PI) / 180;
  const o = muzzlePoint(own, angle);
  const flight = integrateFlight({
    x0: o.x,
    y0: o.y,
    vx0: dirOf(own) * speedPx * Math.cos(a),
    vy0: speedPx * Math.sin(a),
    windAccel: config.windEnabled ? windToAccel(state.wind) : 0,
    terrain: state.terrain,
    targets: targetsOf(state, config),
    ownId: own.id,
    ownGraceS: 0.25,
  });
  if (!flight.hit || flight.hit.kind !== 'terrain') return true;
  return (flight.hit.x - own.x) * dirOf(own) >= 0.7 * range;
}

/**
 * A human's shot process, not a ballistics solver: estimate, fire, read where it
 * landed, then bisect the error with the range-scales-with-v-squared rule. The
 * tier controls how bad the first estimate is and how much jitter the
 * corrections carry, so the AI brackets - and misses - like a person.
 */
export class AiBrain {
  private lastAim: AimParams | null = null;
  private lastError: number | null = null;
  private lobBias = 0;

  constructor(
    readonly tier: AiTier,
    private rng: Rng = makeRng(1),
  ) {}

  reset(seed?: number): void {
    this.lastAim = null;
    this.lastError = null;
    this.lobBias = 0;
    if (seed !== undefined) this.rng = makeRng(seed);
  }

  observe(result: ShotResult): void {
    // A shell that sails clean off the map is still information: a human reads
    // "it went right over him" as a big miss long and pulls power back.
    if (result.readout !== 'HIT') {
      this.lastError = result.errorPx;
      this.lastAim = {
        angleDeg: result.input.angleDeg,
        velocityKmh: result.input.velocityKmh,
      };
    }
  }

  private solveSpeed(
    range: number,
    rise: number,
    angle: number,
    windAccel: number,
    dir: number,
  ): number {
    let v = speedForTarget(range, rise, angle);
    if (this.tier.windAware) {
      for (let i = 0; i < 2; i++) {
        const ca = Math.cos((angle * Math.PI) / 180);
        const t = range / Math.max(1, v * ca);
        // Wind pushes in world +x; the shooter may be aiming the other way.
        const drift = 0.5 * windAccel * t * t * dir;
        const next = speedForTarget(Math.max(20, range - drift), rise, angle);
        if (!Number.isFinite(next) || next <= 0) break;
        v = next;
      }
    }
    return v;
  }

  plan(state: RoundState, config: MatchConfig, player: PlayerId): AimParams {
    const own = state.cannons[player];
    const target = state.cannons[1 - player];
    const d = dirOf(own);
    const range = Math.max(24, (target.x - own.x) * d);
    const rise = target.elev - own.elev;
    const windAccel = config.windEnabled ? windToAccel(state.wind) : 0;

    const blocked = this.lastError !== null && this.lastError < -0.35 * range;
    if (blocked) this.lobBias = Math.min(20, this.lobBias + this.tier.lobStep);
    else if (this.lastError !== null) this.lobBias = Math.max(0, this.lobBias - this.tier.lobStep * 0.5);

    let angle: number;
    if (this.tier.terrainAware) {
      // Pick the firing lane up front, the way a player reads the ridge line:
      // the flattest angle that clears the middle and does not land on own ground.
      let clearing: number | null = null;
      let chosen: number | null = null;
      for (const cand of [28, 38, 48, 58, 68, 76]) {
        const trial = clamp(cand + this.lobBias, ANGLE_MIN, 80);
        const v = this.solveSpeed(range, rise, trial, windAccel, d);
        if (!probeClears(state, config, own, trial, v, range)) continue;
        if (clearing === null) clearing = trial;
        if (!this.wouldSelfHit(state, config, own, trial, v)) {
          chosen = trial;
          break;
        }
      }
      angle = chosen ?? clearing ?? 45;
    } else {
      angle = clamp(45 + this.lobBias + randRange(this.rng, -12, 8), ANGLE_MIN, 80);
    }

    const base = this.solveSpeed(range, rise, angle, windAccel, d);
    let speedPx: number;
    if (this.lastAim && this.lastError !== null && !blocked) {
      // The bracketing calculation: range goes as v^2, so the correction is a
      // square root of the observed shortfall. A human over- and under-corrects,
      // and never doubles power in one go, so the delta is damped and bounded.
      const observed = clamp(range + this.lastError, range * 0.1, range * 3);
      const ideal = Math.sqrt(range / observed);
      const damped = clamp(1 + (ideal - 1) * this.tier.correction, 0.55, 1.8);
      speedPx = velocityToPx(this.lastAim.velocityKmh) * damped;
    } else {
      // Opening shot: estimate, badly.
      speedPx = base * (1 + this.tier.firstErr * (this.rng() < 0.6 ? -1 : 1));
    }

    speedPx *= 1 + randGauss(this.rng) * this.tier.noise;
    angle = clamp(angle + randGauss(this.rng) * this.tier.angleNoise, ANGLE_MIN, ANGLE_MAX);

    return {
      angleDeg: round1(angle),
      velocityKmh: round1(clamp(speedPx / V_PX_PER_KMH, VELOCITY_MIN, VELOCITY_MAX)),
    };
  }

  private wouldSelfHit(
    state: RoundState,
    config: MatchConfig,
    own: Cannon,
    angle: number,
    speedPx: number,
  ): boolean {
    const a = (angle * Math.PI) / 180;
    const o = muzzlePoint(own, angle);
    const flight = integrateFlight({
      x0: o.x,
      y0: o.y,
      vx0: dirOf(own) * speedPx * Math.cos(a),
      vy0: speedPx * Math.sin(a),
      windAccel: config.windEnabled ? windToAccel(state.wind) : 0,
      terrain: state.terrain,
      targets: targetsOf(state, config),
      ownId: own.id,
      ownGraceS: 0.25,
    });
    if (!flight.hit) return false;
    if (flight.hit.kind === 'cannon') return flight.hit.cannonId === own.id;
    return config.divotsEnabled && Math.abs(flight.hit.x - own.x) <= BLAST_RADIUS;
  }
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function thinkDelay(tier: AiTier, rng: Rng): number {
  return randRange(rng, tier.thinkMs[0], tier.thinkMs[1]);
}

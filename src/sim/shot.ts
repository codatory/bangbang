import { integrateFlight, type FlightTarget } from './ballistics';
import {
  ACCURACY_SCALE,
  ANGLE_MAX,
  ANGLE_MIN,
  BARREL_LEN,
  BLAST_RADIUS,
  BURIAL_DROP,
  CANNON_HITBOX,
  CANNON_PAD_HALF,
  TRUNNION_H,
  VELOCITY_MAX,
  VELOCITY_MIN,
  clamp,
  velocityToPx,
  windToAccel,
} from './constants';
import { carveCrater, meanElev } from './terrain';
import type {
  Accuracy,
  Cannon,
  Crater,
  MatchConfig,
  PlayerId,
  Rect,
  RoundState,
  ShotInput,
  ShotResult,
  TerrainDelta,
} from './types';

export function dirOf(c: Cannon): number {
  return c.side === 'left' ? 1 : -1;
}

export function pivotOf(c: Cannon): { x: number; y: number } {
  return { x: c.x, y: c.elev + TRUNNION_H };
}

export function muzzlePoint(c: Cannon, angleDeg: number): { x: number; y: number } {
  const a = (angleDeg * Math.PI) / 180;
  const p = pivotOf(c);
  return {
    x: p.x + dirOf(c) * BARREL_LEN * Math.cos(a),
    y: p.y + BARREL_LEN * Math.sin(a),
  };
}

/**
 * The hitbox is the drawn silhouette, scaled only by the advertised accuracy
 * setting - no invisible padding, so the game never claims a hit in empty air
 * (report 5.2, pitfall 4).
 */
export function cannonBox(c: Cannon, accuracy: Accuracy): Rect {
  const s = ACCURACY_SCALE[accuracy];
  const p = pivotOf(c);
  return {
    x0: p.x + CANNON_HITBOX.x0 * s,
    x1: p.x + CANNON_HITBOX.x1 * s,
    y0: p.y + CANNON_HITBOX.y0 * s,
    y1: p.y + CANNON_HITBOX.y1 * s,
  };
}

export function normalizeAim(angleDeg: number, velocityKmh: number): {
  angleDeg: number;
  velocityKmh: number;
} {
  return {
    angleDeg: clamp(angleDeg, ANGLE_MIN, ANGLE_MAX),
    velocityKmh: clamp(velocityKmh, VELOCITY_MIN, VELOCITY_MAX),
  };
}

/**
 * Runs a whole shot to completion, headless. Pure with respect to `state`:
 * the carved heightmap comes back on the result and is committed by applyShot.
 */
export function resolveShot(
  state: RoundState,
  input: ShotInput,
  config: MatchConfig,
): ShotResult {
  const shooter = state.cannons[input.player];
  const opponent = state.cannons[1 - input.player];
  const aim = normalizeAim(input.angleDeg, input.velocityKmh);
  const angleRad = (aim.angleDeg * Math.PI) / 180;
  const speedPx = velocityToPx(aim.velocityKmh);
  const origin = muzzlePoint(shooter, aim.angleDeg);

  const terrain = config.divotsEnabled ? Float32Array.from(state.terrain) : state.terrain;
  const targets: FlightTarget[] = [];
  for (const c of state.cannons) {
    if (c.alive) targets.push({ id: c.id, box: cannonBox(c, config.accuracy) });
  }

  const flight = integrateFlight({
    x0: origin.x,
    y0: origin.y,
    vx0: dirOf(shooter) * speedPx * Math.cos(angleRad),
    vy0: speedPx * Math.sin(angleRad),
    windAccel: config.windEnabled ? windToAccel(state.wind) : 0,
    terrain,
    targets,
    ownId: shooter.id,
    ownGraceS: 0.25,
  });

  let impactKind: ShotResult['impactKind'] = 'timeout';
  let killed: PlayerId | null = null;
  let buried: PlayerId | null = null;
  let impact: { x: number; y: number } | null = null;
  let crater: Crater | null = null;
  let terrainAfter: Float32Array | null = null;
  let terrainDelta: TerrainDelta | null = null;
  const cannonElev: [number, number] = [state.cannons[0].elev, state.cannons[1].elev];

  if (flight.hit) {
    impact = { x: flight.hit.x, y: flight.hit.y };
    if (flight.hit.kind === 'cannon') {
      impactKind = 'cannon';
      killed = flight.hit.cannonId ?? null;
    } else {
      impactKind = 'terrain';
      if (config.divotsEnabled) {
        const delta = carveCrater(terrain, flight.hit.x, flight.hit.y, BLAST_RADIUS);
        terrainAfter = terrain;
        terrainDelta = delta;
        crater = { x: flight.hit.x, y: flight.hit.y, r: BLAST_RADIUS };
        for (const c of state.cannons) {
          if (!c.alive) continue;
          const next = meanElev(terrain, c.x, CANNON_PAD_HALF);
          cannonElev[c.id] = next;
          const overCannon = Math.abs(c.x - flight.hit.x) <= BLAST_RADIUS;
          if (overCannon && c.elev - next >= BURIAL_DROP) {
            buried = c.id;
            killed = c.id;
            impactKind = 'buried';
          }
        }
      }
    }
  } else if (flight.exited) {
    impactKind = 'offscreen';
  }

  const d = dirOf(shooter);
  let errorPx: number;
  if (impact) {
    errorPx = (impact.x - opponent.x) * d;
  } else {
    const lastX = flight.samples[(flight.sampleCount - 1) * 2];
    errorPx = (lastX - opponent.x) * d;
  }

  let readout: ShotResult['readout'];
  if (killed !== null) readout = 'HIT';
  else if (impactKind === 'offscreen') readout = 'OFF SCREEN';
  else if (impactKind === 'timeout') readout = 'LOST';
  else readout = errorPx < 0 ? 'SHORT' : 'LONG';

  return {
    input: { player: input.player, angleDeg: aim.angleDeg, velocityKmh: aim.velocityKmh },
    origin,
    samples: flight.samples,
    sampleCount: flight.sampleCount,
    flightTime: flight.time,
    impact,
    impactKind,
    killed,
    buried,
    selfHit: killed === input.player,
    terrainAfter,
    terrainDelta,
    crater,
    cannonElev,
    errorPx,
    readout,
    speedPx,
  };
}

/** Commits a resolved shot to the round state and advances the turn. */
export function applyShot(state: RoundState, result: ShotResult, config: MatchConfig): void {
  if (result.terrainAfter) state.terrain = result.terrainAfter;
  if (result.crater) state.craters.push(result.crater);
  for (const c of state.cannons) c.elev = result.cannonElev[c.id];
  if (result.killed !== null) state.cannons[result.killed].alive = false;

  state.aim[result.input.player] = {
    angleDeg: result.input.angleDeg,
    velocityKmh: result.input.velocityKmh,
  };
  state.shotLog.push(result.input);
  state.lastResult = result;

  if (result.killed !== null) {
    state.over = true;
    state.winner = result.selfHit ? (1 - result.input.player as PlayerId) : result.input.player;
  } else {
    state.turn = (1 - state.turn) as PlayerId;
  }
  void config;
}

import { DT, G, MAX_FLIGHT_S, OFFSCREEN_MARGIN, VIEW_W } from './constants';
import type { PlayerId, Rect } from './types';

export interface FlightTarget {
  id: PlayerId;
  box: Rect;
}

export interface FlightRequest {
  x0: number;
  y0: number;
  vx0: number;
  vy0: number;
  windAccel: number;
  terrain: Float32Array;
  targets: FlightTarget[];
  /** The shooter's own cannon is not a target until the shell has cleared it. */
  ownId: PlayerId;
  ownGraceS: number;
}

export interface FlightHit {
  kind: 'cannon' | 'terrain';
  x: number;
  y: number;
  cannonId?: PlayerId;
}

export interface Flight {
  samples: Float32Array;
  sampleCount: number;
  time: number;
  hit: FlightHit | null;
  exited: boolean;
}

export const MAX_STEPS = Math.ceil(MAX_FLIGHT_S / DT);

function inBox(x: number, y: number, b: Rect): boolean {
  return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
}

/**
 * Walks the step's segment in sub-pixel increments instead of sampling its
 * endpoint, so a max-velocity shell cannot skip through a thin ridge
 * (report 5.2, pitfall 3).
 */
function sweep(
  req: FlightRequest,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  t: number,
): FlightHit | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.5));
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    const sx = x0 + dx * f;
    const sy = y0 + dy * f;
    for (const tg of req.targets) {
      if (tg.id === req.ownId && t < req.ownGraceS) continue;
      if (inBox(sx, sy, tg.box)) {
        return { kind: 'cannon', x: sx, y: sy, cannonId: tg.id };
      }
    }
    if (sx >= 0 && sx < req.terrain.length && sy <= req.terrain[Math.floor(sx)]) {
      return { kind: 'terrain', x: sx, y: sy };
    }
  }
  return null;
}

/**
 * Semi-implicit Euler at a fixed step. Deterministic and frame-rate agnostic:
 * the caller animates these samples, it never integrates here.
 */
export function integrateFlight(req: FlightRequest): Flight {
  const samples = new Float32Array((MAX_STEPS + 1) * 2);
  let x = req.x0;
  let y = req.y0;
  let vx = req.vx0;
  let vy = req.vy0;
  let n = 0;
  samples[0] = x;
  samples[1] = y;
  n = 1;

  for (let step = 0; step < MAX_STEPS; step++) {
    const px = x;
    const py = y;
    vx += req.windAccel * DT;
    vy -= G * DT;
    x += vx * DT;
    y += vy * DT;
    const t = (step + 1) * DT;
    if (n < samples.length / 2) {
      samples[n * 2] = x;
      samples[n * 2 + 1] = y;
      n++;
    }

    const hit = sweep(req, px, py, x, y, t);
    if (hit) return { samples, sampleCount: n, time: t, hit, exited: false };

    if (x < -OFFSCREEN_MARGIN || x > VIEW_W + OFFSCREEN_MARGIN) {
      return { samples, sampleCount: n, time: t, hit: null, exited: true };
    }
  }
  return { samples, sampleCount: n, time: MAX_STEPS * DT, hit: null, exited: false };
}

/** Level-ground range for the calibration test: v^2 * sin(2*theta) / g. */
export function levelGroundRange(speedPx: number, angleDeg: number): number {
  const a = (angleDeg * Math.PI) / 180;
  return (speedPx * speedPx * Math.sin(2 * a)) / G;
}

/**
 * Solves for the launch speed that carries `range` horizontally while climbing
 * `rise`, at a fixed angle. Monotonic in speed, so bisection is safe.
 */
export function speedForTarget(range: number, rise: number, angleDeg: number): number {
  const a = (angleDeg * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const reach = (v: number) => {
    const vx = v * ca;
    if (vx <= 1e-6) return -1;
    const disc = v * v * sa * sa - 2 * G * rise;
    if (disc < 0) return -1;
    return (vx / G) * (v * sa + Math.sqrt(disc));
  };
  let lo = 1;
  let hi = 5000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (reach(mid) < range) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

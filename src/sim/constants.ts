/**
 * Every tunable lives here so the physics can be calibrated by test instead of
 * by feel. Coordinates in the sim are "elevation space": +x right, +y up from
 * the bottom of the play field.
 */

export const VIEW_W = 480;
export const VIEW_H = 270;
export const HUD_H = 26;
export const FIELD_H = VIEW_H - HUD_H;

/** Fixed physics step. Decoupled from requestAnimationFrame (report 5.2). */
export const DT = 1 / 120;
export const MAX_FLIGHT_S = 24;

/** Downward acceleration, field px/s^2. */
export const G = 160;
/** Horizontal acceleration per unit of wind, field px/s^2. */
export const WIND_ACCEL = 3.0;
/** Launch speed conversion: the original's 50..900 km/h readout -> field px/s. */
export const V_PX_PER_KMH = 0.46;

export const ANGLE_MIN = 0;
export const ANGLE_MAX = 95;
export const VELOCITY_MIN = 50;
export const VELOCITY_MAX = 900;
export const DEFAULT_ANGLE = 45;
export const DEFAULT_VELOCITY = 500;

export const WIND_MAX = 15;

export const BLAST_RADIUS = 14;
/** A crater that drops a cannon's pad this far drops the cannon with it. */
export const BURIAL_DROP = 6;

/** Cannon silhouette hitbox, relative to the muzzle pivot (elevation coords). */
export const CANNON_HITBOX = { x0: -8, x1: 8, y0: -11, y1: 3 };
export const ACCURACY_SCALE: Record<'strict' | 'normal' | 'forgiving', number> = {
  strict: 0.65,
  normal: 1,
  forgiving: 1.6,
};

/** Trunnion (barrel pivot) height above the ground pad, and barrel length. */
export const TRUNNION_H = 9;
export const BARREL_LEN = 13;
export const CANNON_PAD_HALF = 13;

/** Off-screen margin past which a shell can never come back. */
export const OFFSCREEN_MARGIN = 24;

/** Terrain generation bands (fractions of FIELD width). */
export const LEFT_BAND: [number, number] = [0.1, 0.2];
export const RIGHT_BAND: [number, number] = [0.8, 0.9];

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function velocityToPx(velocityKmh: number): number {
  return velocityKmh * V_PX_PER_KMH;
}

export function windToAccel(wind: number): number {
  return wind * WIND_ACCEL;
}

import {
  CANNON_PAD_HALF,
  FIELD_H,
  LEFT_BAND,
  RIGHT_BAND,
  VIEW_W,
  clamp,
} from './constants';
import { randRange, type Rng, makeRng } from './rng';

export interface Battlefield {
  terrain: Float32Array;
  cannonX: [number, number];
  ridgeFactor: number;
}

export function surfaceAt(terrain: Float32Array, x: number): number {
  const i = clamp(Math.floor(x), 0, terrain.length - 1);
  return terrain[i];
}

export function meanElev(terrain: Float32Array, x: number, half: number): number {
  const a = clamp(Math.round(x - half), 0, terrain.length - 1);
  const b = clamp(Math.round(x + half), 0, terrain.length - 1);
  let sum = 0;
  for (let i = a; i <= b; i++) sum += terrain[i];
  return sum / (b - a + 1);
}

function boxBlur(h: Float32Array, radius: number, passes: number): void {
  const n = h.length;
  const out = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    for (let x = 0; x < n; x++) {
      let sum = 0;
      let count = 0;
      for (let k = -radius; k <= radius; k++) {
        const i = x + k;
        if (i < 0 || i >= n) continue;
        sum += h[i];
        count++;
      }
      out[x] = sum / count;
    }
    h.set(out);
  }
}

function midpointRoughness(rng: Rng, h: Float32Array, l: number, r: number, amp: number): void {
  if (r - l < 2) {
    for (let x = l; x <= r; x++) h[x] += randRange(rng, -amp, amp) * 0.35;
    return;
  }
  const m = (l + r) >> 1;
  h[m] += randRange(rng, -amp, amp);
  midpointRoughness(rng, h, l, m, amp * 0.55);
  midpointRoughness(rng, h, m, r, amp * 0.55);
}

function flattenPad(h: Float32Array, x: number, half: number): void {
  const level = meanElev(h, x, half);
  const blend = 10;
  const a = Math.round(x - half);
  const b = Math.round(x + half);
  for (let i = a; i <= b; i++) {
    if (i >= 0 && i < h.length) h[i] = level;
  }
  for (let k = 1; k <= blend; k++) {
    const f = 1 - k / (blend + 1);
    const li = a - k;
    const ri = b + k;
    if (li >= 0) h[li] = h[li] * (1 - f) + level * f;
    if (ri < h.length) h[ri] = h[ri] * (1 - f) + level * f;
  }
}

/**
 * Summed sines + midpoint displacement, clamped so no ridge between the two
 * cannons can wall off every trajectory (report 4.3).
 */
export function generateBattlefield(seed: number, ridgeFactor = 0.45): Battlefield {
  const rng = makeRng(seed);
  const h = new Float32Array(VIEW_W);
  const base = randRange(rng, FIELD_H * 0.2, FIELD_H * 0.3);
  const octaves = 4;
  const amps: number[] = [];
  const freqs: number[] = [];
  const phases: number[] = [];
  for (let k = 0; k < octaves; k++) {
    amps.push(randRange(rng, 20, 44) / (k + 1));
    freqs.push((k + 1) * randRange(rng, 0.9, 2.1));
    phases.push(randRange(rng, 0, Math.PI * 2));
  }
  for (let x = 0; x < VIEW_W; x++) {
    const u = x / VIEW_W;
    let v = base;
    for (let k = 0; k < octaves; k++) {
      v += amps[k] * Math.sin(2 * Math.PI * freqs[k] * u + phases[k]);
    }
    h[x] = v;
  }
  midpointRoughness(rng, h, 0, VIEW_W - 1, randRange(rng, 10, 20));
  boxBlur(h, 2, 2);

  const cannonX: [number, number] = [
    Math.round(randRange(rng, LEFT_BAND[0], LEFT_BAND[1]) * VIEW_W),
    Math.round(randRange(rng, RIGHT_BAND[0], RIGHT_BAND[1]) * VIEW_W),
  ];

  const padL = meanElev(h, cannonX[0], CANNON_PAD_HALF);
  const padR = meanElev(h, cannonX[1], CANNON_PAD_HALF);
  const padLow = Math.min(padL, padR);
  const ceiling = padLow + ridgeFactor * (FIELD_H - padLow);
  for (let x = 0; x < VIEW_W; x++) {
    if (h[x] > ceiling) h[x] = ceiling + (h[x] - ceiling) * 0.15;
  }
  boxBlur(h, 1, 1);

  for (let x = 0; x < VIEW_W; x++) h[x] = clamp(h[x], 16, FIELD_H - 26);
  flattenPad(h, cannonX[0], CANNON_PAD_HALF);
  flattenPad(h, cannonX[1], CANNON_PAD_HALF);
  for (let x = 0; x < VIEW_W; x++) h[x] = clamp(h[x], 12, FIELD_H - 20);
  flattenPad(h, cannonX[0], CANNON_PAD_HALF);
  flattenPad(h, cannonX[1], CANNON_PAD_HALF);

  return { terrain: h, cannonX, ridgeFactor };
}

/** Carves a disc out of the heightmap and returns the columns it changed. */
export function carveCrater(
  terrain: Float32Array,
  cx: number,
  cy: number,
  r: number,
): { x0: number; x1: number; before: Float32Array } {
  const x0 = clamp(Math.floor(cx - r), 0, terrain.length - 1);
  const x1 = clamp(Math.ceil(cx + r), 0, terrain.length - 1);
  const before = terrain.slice(x0, x1 + 1);
  for (let x = x0; x <= x1; x++) {
    const dx = x - cx;
    const inside = r * r - dx * dx;
    if (inside <= 0) continue;
    const chord = Math.sqrt(inside);
    const floor = cy - chord;
    if (floor < terrain[x]) terrain[x] = Math.max(6, floor);
  }
  return { x0, x1, before };
}

export function restoreTerrain(
  terrain: Float32Array,
  delta: { x0: number; x1: number; before: Float32Array },
): void {
  for (let i = 0; i < delta.before.length; i++) terrain[delta.x0 + i] = delta.before[i];
}

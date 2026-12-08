/**
 * A locked ~40-colour set, in the 32-bit handheld tradition: olive/brown ground
 * so the lime and red guns stay readable against it, and a dithered sky rather
 * than a smooth gradient.
 */
export const PAL = {
  skyTop: '#3a86cf',
  skyMid: '#5ea6e0',
  skyLow: '#8ac8ee',
  skyFlat: '#c2e6f8',
  cloudLit: '#ffffff',
  cloudShade: '#d3e7f6',

  grassLit: '#c8f06a',
  grass: '#74cc4e',
  grassDark: '#4a9c40',
  dirtLit: '#c9a26c',
  dirtMid: '#a3805a',
  dirtDark: '#7c6039',
  rock: '#463626',
  scorch: '#33261a',
  outline: '#15100c',

  redLit: '#ffb096',
  red: '#e8412f',
  redDark: '#8a1e16',
  limeLit: '#e8ffb0',
  lime: '#86f055',
  limeDark: '#2f7a26',

  metalLit: '#f2f5fb',
  metal: '#a8b0c2',
  metalDark: '#4a5164',

  hudBg: '#3b3654',
  hudFace: '#544c74',
  hudEdge: '#7d74a4',
  ink: '#f2f0ff',
  inkDim: '#9a93b8',
  gold: '#ffd23a',
  ember: '#ff6a1e',
  smoke: '#c8c2bc',
  white: '#ffffff',
  black: '#000000',
} as const;

export type PalKey = keyof typeof PAL;

const cache = new Map<string, string>();

/** Accepts a palette key or a literal colour. */
export function col(key: PalKey | string): string {
  const hex = (PAL as Record<string, string>)[key] ?? key;
  if (!cache.has(hex)) cache.set(hex, hex);
  return cache.get(hex)!;
}

/** 4x4 ordered dither matrix, values 0..15. */
export const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

export function dither(x: number, y: number, level: number): boolean {
  return BAYER4[(y & 3) * 4 + (x & 3)] / 16 < level;
}

/** Picks between two colours with an ordered dither at the given mix. */
export function ditherPick(a: string, b: string, x: number, y: number, mix: number): string {
  if (mix <= 0) return a;
  if (mix >= 1) return b;
  return dither(x, y, mix) ? b : a;
}

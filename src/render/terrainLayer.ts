import { FIELD_H, VIEW_H, VIEW_W } from '../sim/constants';
import type { Crater } from '../sim/types';
import { makeRng, randRange } from '../sim/rng';
import { PAL, dither } from './palette';

function hexToRgba(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (255 << 24) | (b << 16) | (g << 8) | r;
}

const C = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, hexToRgba(v)])) as Record<
  keyof typeof PAL,
  number
>;

function mix(a: number, b: number, x: number, y: number, level: number): number {
  if (level <= 0) return a;
  if (level >= 1) return b;
  return dither(x, y, level) ? b : a;
}

interface Cloud {
  x: number;
  y: number;
  puffs: [number, number, number][];
}

function makeClouds(seed: number): Cloud[] {
  const rng = makeRng(seed ^ 0x51ab3d);
  const out: Cloud[] = [];
  const count = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) {
    const x = randRange(rng, 20, VIEW_W - 60);
    const y = randRange(rng, 12, FIELD_H * 0.4);
    const puffs: [number, number, number][] = [];
    const n = 3 + Math.floor(rng() * 4);
    for (let p = 0; p < n; p++) {
      puffs.push([p * randRange(rng, 7, 12), randRange(rng, -3, 3), randRange(rng, 5, 10)]);
    }
    out.push({ x, y, puffs });
  }
  return out;
}

/**
 * Sky and ground are rasterised once per terrain change into a 1:1 offscreen
 * buffer: dithered bands instead of gradients, which is both the 32-bit look and
 * far cheaper than re-shading 130k pixels every frame.
 */
export class TerrainLayer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private image: ImageData;
  private pixels: Uint32Array;
  private clouds: Cloud[] = [];
  private cloudSeed = -1;
  private key = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = VIEW_W;
    this.canvas.height = VIEW_H;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable');
    this.ctx = ctx;
    this.image = ctx.createImageData(VIEW_W, VIEW_H);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  draw(terrain: Float32Array, craters: Crater[], seed: number): void {
    let sum = 0;
    for (let i = 0; i < terrain.length; i += 7) sum += terrain[i];
    const key = `${seed}:${craters.length}:${Math.round(sum * 1000)}`;
    if (key === this.key) return;
    this.key = key;
    if (this.cloudSeed !== seed) {
      this.cloudSeed = seed;
      this.clouds = makeClouds(seed);
    }

    const buf = this.pixels;
    buf.fill(0);

    const sky = [C.skyTop, C.skyMid, C.skyLow, C.skyFlat];
    for (let y = 0; y < FIELD_H; y++) {
      const f = (y / (FIELD_H - 1)) * (sky.length - 1);
      const i = Math.min(sky.length - 2, Math.floor(f));
      const level = f - i;
      for (let x = 0; x < VIEW_W; x++) {
        buf[y * VIEW_W + x] = mix(sky[i], sky[i + 1], x, y, level);
      }
    }

    for (const cloud of this.clouds) {
      for (const [ox, oy, r] of cloud.puffs) {
        const cx = cloud.x + ox;
        const cy = cloud.y + oy;
        for (let dy = -r; dy <= r; dy++) {
          const w = Math.sqrt(Math.max(0, r * r - dy * dy));
          const y = Math.round(cy + dy);
          if (y < 0 || y >= FIELD_H) continue;
          const x0 = Math.round(cx - w);
          const x1 = Math.round(cx + w);
          for (let x = x0; x <= x1; x++) {
            if (x < 0 || x >= VIEW_W) continue;
            buf[y * VIEW_W + x] = dy <= -r * 0.35 ? C.cloudLit : C.cloudShade;
          }
        }
      }
    }

    const surface = new Int32Array(VIEW_W);
    for (let x = 0; x < VIEW_W; x++) {
      const top = FIELD_H - Math.round(terrain[x]);
      surface[x] = top;
      for (let y = top; y < FIELD_H; y++) {
        const d = y - top;
        let c: number;
        if (d === 0) c = C.grassLit;
        else if (d <= 2) c = C.grass;
        else if (d <= 5) c = mix(C.grass, C.grassDark, x, y, (d - 2) / 3);
        else if (d <= 12) c = mix(C.grassDark, C.dirtLit, x, y, (d - 5) / 7);
        else if (d <= 26) c = mix(C.dirtLit, C.dirtMid, x, y, (d - 12) / 14);
        else c = mix(C.dirtMid, C.dirtDark, x, y, Math.min(1, (d - 26) / 20));
        buf[y * VIEW_W + x] = c;
      }
    }

    // Scorch: a dithered dark rim on the ground around each impact, so craters
    // read as burns rather than holes punched in the paper. Sky is never touched.
    for (const cr of craters) {
      const cy = FIELD_H - cr.y;
      const inner = cr.r - 1;
      const outer = cr.r + 4;
      for (let y = Math.round(cy - outer); y <= cy + outer; y++) {
        if (y < 0 || y >= FIELD_H) continue;
        for (let x = Math.round(cr.x - outer); x <= cr.x + outer; x++) {
          if (x < 0 || x >= VIEW_W || y < surface[x]) continue;
          const dist = Math.hypot(x - cr.x, y - cy);
          if (dist < inner || dist > outer) continue;
          if (dither(x, y, 1 - (dist - inner) / (outer - inner))) {
            buf[y * VIEW_W + x] = C.scorch;
          }
        }
      }
    }

    this.ctx.putImageData(this.image, 0, 0);
  }
}

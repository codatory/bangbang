import { BARREL_LEN, TRUNNION_H } from '../sim/constants';
import { col } from './palette';

export interface GunStyle {
  lit: string;
  base: string;
  dark: string;
}

export const GUN_RED: GunStyle = { lit: 'redLit', base: 'red', dark: 'redDark' };
export const GUN_LIME: GunStyle = { lit: 'limeLit', base: 'lime', dark: 'limeDark' };

export function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = col(color);
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

export function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = col(color);
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function disc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
): void {
  ctx.fillStyle = col(color);
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.sqrt(Math.max(0, r * r - dy * dy));
    ctx.fillRect(Math.round(cx - w), Math.round(cy + dy), Math.round(w * 2) + 1, 1);
  }
}

export function ring(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
): void {
  ctx.fillStyle = col(color);
  let x = r;
  let y = 0;
  let err = 1 - r;
  while (x >= y) {
    const pts = [
      [x, y], [y, x], [-x, y], [-y, x],
      [x, -y], [y, -x], [-x, -y], [-y, -x],
    ];
    for (const [dx, dy] of pts) ctx.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
    y++;
    err += 2 * y + 1;
    if (err > 0) {
      x--;
      err -= 2 * x + 1;
    }
  }
}

/**
 * The gun is drawn procedurally rather than as a fixed sprite because the barrel
 * has to track the aim angle. Everything is 1px on the 480x270 buffer, so it
 * still reads as pixel art.
 */
export function drawGun(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  angleDeg: number,
  dir: number,
  style: GunStyle,
  recoil = 0,
): void {
  const gx = Math.round(x);
  const gy = Math.round(groundY);
  const a = (angleDeg * Math.PI) / 180;
  const tx = gx;
  const ty = gy - TRUNNION_H;

  // Carriage, then wheels, then the barrel on top.
  rect(ctx, gx - 7, gy - 8, 14, 2, style.dark);
  rect(ctx, gx - 6, gy - 10, 12, 2, style.base);
  rect(ctx, gx - 5, gy - 11, 10, 1, style.lit);
  rect(ctx, gx - 6, gy - 8, 12, 3, style.dark);
  rect(ctx, gx - 5, gy - 7, 10, 2, style.base);

  for (const wx of [gx - 5, gx + 5]) {
    disc(ctx, wx, gy - 3, 3, style.dark);
    disc(ctx, wx, gy - 3, 2, style.base);
    px(ctx, wx, gy - 3, style.lit);
  }

  const ux = dir * Math.cos(a);
  const uy = -Math.sin(a);
  const kick = recoil * 3;
  const bx = tx - ux * kick;
  const by = ty - uy * kick;
  const pxp = -uy;
  const pyp = ux;
  for (let t = 1; t <= BARREL_LEN; t++) {
    const cx = bx + ux * t;
    const cy = by + uy * t;
    const shade = t > BARREL_LEN - 2 ? style.lit : t > BARREL_LEN / 2 ? style.base : style.dark;
    px(ctx, cx + pxp, cy + pyp, shade);
    px(ctx, cx, cy, style.lit);
    px(ctx, cx - pxp, cy - pyp, shade);
  }
  disc(ctx, bx, by, 2, style.dark);
  disc(ctx, bx, by, 1, style.base);
}

export function drawWreck(ctx: CanvasRenderingContext2D, x: number, groundY: number): void {
  const gx = Math.round(x);
  const gy = Math.round(groundY);
  rect(ctx, gx - 7, gy - 6, 14, 3, 'rock');
  rect(ctx, gx - 5, gy - 8, 9, 2, 'outline');
  px(ctx, gx - 6, gy - 7, 'rock');
  px(ctx, gx + 4, gy - 9, 'rock');
  // A bent, scorched barrel stub.
  for (let t = 1; t <= 7; t++) px(ctx, gx - 1 - t * 0.6, gy - TRUNNION_H - t * 0.5, 'rock');
  for (const wx of [gx - 5, gx + 5]) {
    disc(ctx, wx, gy - 2, 2, 'outline');
  }
}

export function drawFlames(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  t: number,
): void {
  for (let i = 0; i < 4; i++) {
    const ph = t * 6 + i * 1.7;
    const h = 3 + Math.abs(Math.sin(ph)) * 4;
    const ox = Math.round(Math.sin(ph * 0.7 + i) * 4);
    rect(ctx, x + ox - 1, groundY - 6 - h, 2, h, i % 2 ? 'ember' : 'gold');
  }
}

/**
 * The flag is the original's wind tell and stays the primary one here: it points
 * downwind and its length grows with the gust.
 */
export function drawFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  wind: number,
  t: number,
): void {
  const gx = Math.round(x);
  const gy = Math.round(groundY);
  rect(ctx, gx, gy - 12, 1, 12, 'metalLit');
  px(ctx, gx, gy - 13, 'gold');
  const mag = Math.abs(wind);
  if (mag < 0.5) {
    rect(ctx, gx + 1, gy - 12, 2, 1, 'ink');
    return;
  }
  const dir = wind > 0 ? 1 : -1;
  const len = Math.min(11, 3 + Math.round(mag * 0.6));
  for (let i = 0; i < len; i++) {
    const wave = Math.round(Math.sin(t * 7 - i * 0.7) * 1.2);
    const h = Math.max(1, 4 - Math.round((i / len) * 3));
    rect(ctx, gx + dir * (i + 1), gy - 12 + wave, dir, h, i > len - 3 ? 'gold' : 'ink');
  }
}

export function drawShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spin: number,
): void {
  // Dark ball with a hard glint: legible on the bright sky and on the ground.
  disc(ctx, x, y, 2, 'outline');
  disc(ctx, x, y, 1, 'metalDark');
  px(ctx, x - Math.cos(spin), y - Math.sin(spin), 'metalLit');
}

import { FIELD_H, HUD_H, VIEW_W } from '../sim/constants';
import { drawText, drawTextCentered, textWidth } from '../render/bitmapFont';
import { col, PAL } from '../render/palette';

export interface HudInfo {
  wind: number;
  windEnabled: boolean;
  turnLabel: string;
  turnColor: string;
  scores: [number, number];
  roundsToWin: number;
  round: number;
  readout: string | null;
  readoutColor: string;
  seed: number;
}

function bevel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = col('hudBg');
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col('hudEdge');
  ctx.fillRect(x, y, w, 1);
  ctx.fillStyle = col('hudFace');
  ctx.fillRect(x, y + 1, w, 1);
}

/** Wind is the one number the player must trust, so it gets a gauge, not a digit. */
function drawWindGauge(ctx: CanvasRenderingContext2D, x: number, y: number, wind: number): void {
  drawText(ctx, 'WIND', x, y + 1, 'inkDim');
  const gx = x + 30;
  const gw = 74;
  const mid = gx + gw / 2;
  ctx.fillStyle = col('hudBg');
  ctx.fillRect(gx, y, gw, 9);
  ctx.fillStyle = col('hudFace');
  ctx.fillRect(gx, y + 8, gw, 1);
  ctx.fillStyle = col('inkDim');
  ctx.fillRect(Math.round(mid), y + 1, 1, 7);

  const mag = Math.min(15, Math.abs(wind));
  const len = Math.round((mag / 15) * (gw / 2 - 4));
  if (len > 0) {
    const x0 = wind > 0 ? mid + 1 : mid - len;
    ctx.fillStyle = col(mag > 9 ? 'ember' : 'gold');
    ctx.fillRect(Math.round(x0), y + 3, len, 3);
    const tipX = wind > 0 ? x0 + len : x0 - 3;
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(Math.round(tipX + (wind > 0 ? i : -i)), y + 2 + i, 1, 3 - i);
    }
  }
  const label = mag === 0 ? 'CALM' : `${mag}`;
  drawText(ctx, label, gx + gw + 5, y + 1, 'ink');
}

export function drawHud(ctx: CanvasRenderingContext2D, info: HudInfo): void {
  const y0 = FIELD_H;
  bevel(ctx, 0, y0, VIEW_W, HUD_H);

  if (info.windEnabled) drawWindGauge(ctx, 6, y0 + 4, info.wind);
  else drawText(ctx, 'WIND OFF', 6, y0 + 5, 'inkDim');

  drawTextCentered(ctx, info.turnLabel, VIEW_W / 2, y0 + 4, info.turnColor);

  // Right edge, laid out right-to-left so nothing can collide.
  const target = `TO ${info.roundsToWin}`;
  const score = `${info.scores[0]}-${info.scores[1]}`;
  const round = `R${info.round}`;
  const xTarget = VIEW_W - 8 - textWidth(target);
  const xScore = xTarget - 8 - textWidth(score);
  const xRound = xScore - 8 - textWidth(round);
  drawText(ctx, target, xTarget, y0 + 4, 'inkDim');
  drawText(ctx, score, xScore, y0 + 4, 'ink');
  drawText(ctx, round, xRound, y0 + 4, 'gold');

  if (info.readout) {
    drawText(ctx, info.readout, 6, y0 + 16, info.readoutColor);
  } else {
    drawText(ctx, 'MAKE YOUR SHOT COUNT', 6, y0 + 16, 'inkDim');
  }
  const seedTxt = `SEED ${info.seed}`;
  drawText(ctx, seedTxt, VIEW_W - textWidth(seedTxt) - 8, y0 + 16, 'inkDim');
}

export function drawBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  sub: string | null,
  accent: string,
): void {
  const w = Math.max(textWidth(text, 2), sub ? textWidth(sub) : 0) + 24;
  const h = sub ? 40 : 28;
  const x = Math.round((VIEW_W - w) / 2);
  const y = Math.round(FIELD_H * 0.3);
  ctx.fillStyle = col('outline');
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = col('hudBg');
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col(accent);
  ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = col(PAL.hudEdge);
  ctx.fillRect(x, y + h - 2, w, 2);
  drawTextCentered(ctx, text, VIEW_W / 2, y + (sub ? 10 : 10), accent, 2);
  if (sub) drawTextCentered(ctx, sub, VIEW_W / 2, y + 26, 'ink');
}

/** Dotted ghost of a player's previous shot, in their gun colour. */
export function drawDottedPath(
  ctx: CanvasRenderingContext2D,
  pts: Float32Array,
  count: number,
  color: string,
  step = 6,
  alpha = 1,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = col(color);
  for (let i = 0; i < count; i += step) {
    const x = Math.round(pts[i * 2]);
    const y = Math.round(FIELD_H - pts[i * 2 + 1]);
    if (x < 0 || x >= VIEW_W || y < 0 || y >= FIELD_H) continue;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.globalAlpha = 1;
}

export function drawPreviewArc(
  ctx: CanvasRenderingContext2D,
  pts: Float32Array,
  count: number,
): void {
  // Gold reads against both the bright sky and the ground, and stays clearly
  // "an aid" rather than looking like the shot itself.
  ctx.fillStyle = col(PAL.gold);
  for (let i = 2; i < count; i += 5) {
    const x = Math.round(pts[i * 2]);
    const y = Math.round(FIELD_H - pts[i * 2 + 1]);
    if (x < 0 || x >= VIEW_W || y < 0 || y >= FIELD_H) continue;
    ctx.fillRect(x, y, 2, 1);
  }
}

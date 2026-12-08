import { FIELD_H, TRUNNION_H, VIEW_H, VIEW_W } from '../sim/constants';
import type { Cannon, Crater, PlayerId } from '../sim/types';
import { drawBanner, drawDottedPath, drawHud, drawPreviewArc, type HudInfo } from '../ui/hud';
import { ParticleField } from './particles';
import { col } from './palette';
import { TerrainLayer } from './terrainLayer';
import { drawFlag, drawFlames, drawGun, drawShell, drawWreck, GUN_LIME, GUN_RED, ring } from './sprites';
import { drawTextCentered } from './bitmapFont';

export interface Scene {
  terrain: Float32Array;
  craters: Crater[];
  seed: number;
  wind: number;
  windAccel: number;
  windEnabled: boolean;
  cannons: [Cannon, Cannon];
  aimAngle: [number, number];
  activePlayer: PlayerId | null;
  shell: { x: number; y: number } | null;
  spin: number;
  ghosts: [Float32Array | null, Float32Array | null];
  ghostCounts: [number, number];
  preview: Float32Array | null;
  previewCount: number;
  impactMark: { x: number; y: number; color: string } | null;
  particles: ParticleField;
  recoil: [number, number];
  shake: number;
  time: number;
  banner: { text: string; sub: string | null; accent: string } | null;
  titleCard: string | null;
  hud: HudInfo;
  dim: boolean;
}

const GUN_STYLES = [GUN_RED, GUN_LIME] as const;

export class Renderer {
  private buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private terrainLayer = new TerrainLayer();
  scale = 1;
  private dpr = 1;

  constructor(private view: HTMLCanvasElement) {
    this.buffer = document.createElement('canvas');
    this.buffer.width = VIEW_W;
    this.buffer.height = VIEW_H;
    const bctx = this.buffer.getContext('2d');
    if (!bctx) throw new Error('2d context unavailable');
    this.bctx = bctx;
    this.bctx.imageSmoothingEnabled = false;
  }

  /**
   * Integer upscale with letterboxing, so pixels stay square on any monitor.
   * Below 1:1 we fall back to a fractional fit - slightly soft, but a phone
   * gets a playable board instead of a clipped one.
   */
  resize(availW: number, availH: number): void {
    const fit = Math.min(availW / VIEW_W, availH / VIEW_H);
    const scale = fit >= 1 ? Math.floor(fit) : Math.max(0.45, fit);
    this.scale = scale;
    const dpr = Math.max(1, Math.min(3, Math.round(window.devicePixelRatio || 1)));
    const cssW = Math.round(VIEW_W * scale);
    const cssH = Math.round(VIEW_H * scale);
    this.view.style.width = `${cssW}px`;
    this.view.style.height = `${cssH}px`;
    this.view.width = Math.round(cssW * dpr);
    this.view.height = Math.round(cssH * dpr);
    this.dpr = dpr;
    const vctx = this.view.getContext('2d');
    if (vctx) vctx.imageSmoothingEnabled = false;
  }

  draw(scene: Scene): void {
    const ctx = this.bctx;
    ctx.imageSmoothingEnabled = false;
    this.terrainLayer.draw(scene.terrain, scene.craters, scene.seed);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.drawImage(this.terrainLayer.canvas, 0, 0);

    this.drawWindStreaks(ctx, scene);
    this.drawGhosts(ctx, scene);
    if (scene.preview && scene.previewCount > 0) {
      drawPreviewArc(ctx, scene.preview, scene.previewCount);
    }
    this.drawMarks(ctx, scene);
    this.drawGuns(ctx, scene);
    if (scene.shell) {
      drawShell(ctx, Math.round(scene.shell.x), Math.round(FIELD_H - scene.shell.y), scene.spin);
    }
    scene.particles.draw(ctx);

    if (scene.dim) {
      // Just enough to push the field back behind a dialog. Any heavier and it
      // reads as a tint over the whole game instead of a focused overlay.
      ctx.fillStyle = 'rgba(10, 12, 20, 0.28)';
      ctx.fillRect(0, 0, VIEW_W, FIELD_H);
    }
    drawHud(ctx, scene.hud);
    if (scene.titleCard) drawTitleCard(ctx, scene.time, scene.titleCard);
    if (scene.banner) {
      drawBanner(ctx, scene.banner.text, scene.banner.sub, scene.banner.accent);
    }

    const vctx = this.view.getContext('2d');
    if (!vctx) return;
    const dpr = this.dpr;
    const ox = Math.round((Math.random() - 0.5) * scene.shake * 6) * dpr;
    const oy = Math.round((Math.random() - 0.5) * scene.shake * 6) * dpr;
    vctx.imageSmoothingEnabled = false;
    vctx.clearRect(0, 0, this.view.width, this.view.height);
    vctx.drawImage(this.buffer, ox, oy, this.view.width, this.view.height);
  }

  /** Faint dashes that drift downwind: a second, wordless wind tell. */
  private drawWindStreaks(ctx: CanvasRenderingContext2D, scene: Scene): void {
    if (!scene.windEnabled || Math.abs(scene.wind) < 2) return;
    const speed = scene.wind * 9;
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = col('white');
    for (let i = 0; i < 14; i++) {
      const base = (i * 137 + scene.time * speed) % (VIEW_W + 40);
      const x = Math.round(base < 0 ? base + VIEW_W + 40 : base) - 20;
      const y = Math.round(14 + ((i * 53) % Math.round(FIELD_H * 0.55)));
      const len = 3 + (i % 3);
      ctx.fillRect(x, y, len, 1);
    }
    ctx.globalAlpha = 1;
  }

  private drawGhosts(ctx: CanvasRenderingContext2D, scene: Scene): void {
    for (let i = 0 as PlayerId; i < 2; i = (i + 1) as PlayerId) {
      const pts = scene.ghosts[i];
      const n = scene.ghostCounts[i];
      if (!pts || n < 4) continue;
      drawDottedPath(ctx, pts, n, i === 0 ? 'redLit' : 'limeLit', 4, 0.9);
    }
  }

  private drawMarks(ctx: CanvasRenderingContext2D, scene: Scene): void {
    const mark = scene.impactMark;
    if (!mark) return;
    const y = Math.round(FIELD_H - mark.y);
    ring(ctx, Math.round(mark.x), y, 3, 'outline');
    ring(ctx, Math.round(mark.x), y, 2, mark.color);
    ctx.fillStyle = col(mark.color);
    ctx.fillRect(Math.round(mark.x), y - 9, 1, 5);
  }

  private drawGuns(ctx: CanvasRenderingContext2D, scene: Scene): void {
    for (let i = 0 as PlayerId; i < 2; i = (i + 1) as PlayerId) {
      const c = scene.cannons[i];
      const groundY = Math.round(FIELD_H - c.elev);
      const style = GUN_STYLES[i];
      if (c.alive) {
        drawGun(ctx, c.x, groundY, scene.aimAngle[i], i === 0 ? 1 : -1, style, scene.recoil[i]);
        if (scene.activePlayer === i) {
          const bob = Math.round(Math.sin(scene.time * 4) * 1.5);
          ctx.fillStyle = col(i === 0 ? 'redLit' : 'limeLit');
          const ty = groundY - TRUNNION_H - 20 + bob;
          ctx.fillRect(Math.round(c.x) - 2, ty + 4, 5, 1);
          ctx.fillRect(Math.round(c.x), ty + 5, 1, 2);
        }
      } else {
        drawWreck(ctx, c.x, groundY);
        drawFlames(ctx, c.x, groundY, scene.time);
      }
    }
    const flagL = Math.round(scene.cannons[0].x + 26);
    const flagR = Math.round(scene.cannons[1].x - 26);
    drawFlag(ctx, flagL, Math.round(FIELD_H - scene.terrain[flagL]), scene.wind, scene.time);
    drawFlag(ctx, flagR, Math.round(FIELD_H - scene.terrain[flagR]), scene.wind, scene.time);
  }
}

export function drawTitleCard(ctx: CanvasRenderingContext2D, time: number, line: string): void {
  drawTextCentered(ctx, 'BANG! BANG!', VIEW_W / 2, 62, 'gold', 4);
  drawTextCentered(ctx, 'A 1990 DUEL, REBUILT', VIEW_W / 2, 96, 'ink', 1);
  if (Math.floor(time * 2) % 2 === 0) {
    drawTextCentered(ctx, line, VIEW_W / 2, 150, 'ink', 1);
  }
}

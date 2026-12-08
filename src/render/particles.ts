import { col } from './palette';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  tail: string;
  gravity: number;
  wind: number;
}

/**
 * Screen-space particles (y down). They are pure decoration and never feed back
 * into the sim, so they are free to be frame-rate dependent.
 */
export class ParticleField {
  private list: Particle[] = [];

  clear(): void {
    this.list.length = 0;
  }

  private add(p: Particle): void {
    if (this.list.length > 700) this.list.shift();
    this.list.push(p);
  }

  puff(x: number, y: number, n: number, spread: number, color: string, tail: string, wind: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * spread;
      this.add({
        x,
        y,
        vx: Math.cos(a) * s + wind * 6,
        vy: Math.sin(a) * s - 6,
        life: 0,
        max: 0.5 + Math.random() * 0.9,
        size: 1 + Math.floor(Math.random() * 2),
        color,
        tail,
        gravity: -4,
        wind: 0.4,
      });
    }
  }

  muzzle(x: number, y: number, dir: number, wind: number): void {
    for (let i = 0; i < 14; i++) {
      this.add({
        x,
        y,
        vx: dir * (30 + Math.random() * 90) + wind * 4,
        vy: -10 - Math.random() * 40,
        life: 0,
        max: 0.35 + Math.random() * 0.6,
        size: 1 + Math.floor(Math.random() * 2),
        color: i < 4 ? 'gold' : 'smoke',
        tail: 'smoke',
        gravity: -14,
        wind: 0.6,
      });
    }
  }

  dirt(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * Math.random();
      const s = 25 + Math.random() * 95;
      this.add({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0,
        max: 0.4 + Math.random() * 0.7,
        size: 1 + Math.floor(Math.random() * 2),
        color: i % 3 === 0 ? 'grass' : i % 3 === 1 ? 'dirtLit' : 'dirtMid',
        tail: 'dirtDark',
        gravity: 150,
        wind: 0.1,
      });
    }
  }

  blast(x: number, y: number, big: boolean): void {
    this.dirt(x, y, big ? 34 : 18);
    this.puff(x, y, big ? 20 : 10, big ? 40 : 22, 'smoke', 'metal', 0);
    for (let i = 0; i < (big ? 14 : 6); i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 120;
      this.add({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 30,
        life: 0,
        max: 0.25 + Math.random() * 0.4,
        size: 1,
        color: i % 2 ? 'ember' : 'gold',
        tail: 'ember',
        gravity: 90,
        wind: 0.2,
      });
    }
  }

  trail(x: number, y: number, wind: number): void {
    this.add({
      x,
      y,
      vx: -wind * 3 + (Math.random() - 0.5) * 6,
      vy: -4 - Math.random() * 6,
      life: 0,
      max: 0.45 + Math.random() * 0.4,
      size: 1,
      color: 'metalDark',
      tail: 'rock',
      gravity: -6,
      wind: 0.5,
    });
  }

  ember(x: number, y: number): void {
    this.add({
      x: x + (Math.random() - 0.5) * 8,
      y,
      vx: (Math.random() - 0.5) * 8,
      vy: -14 - Math.random() * 16,
      life: 0,
      max: 0.5 + Math.random() * 0.6,
      size: 1,
      color: Math.random() < 0.5 ? 'ember' : 'gold',
      tail: 'smoke',
      gravity: -10,
      wind: 0.7,
    });
  }

  update(dt: number, windAccel: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life += dt;
      if (p.life >= p.max) {
        this.list.splice(i, 1);
        continue;
      }
      p.vx += windAccel * p.wind * dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.list) {
      const f = p.life / p.max;
      if (f > 0.75 && (p.life * 20) % 2 > 1) continue;
      ctx.fillStyle = col(f > 0.5 ? p.tail : p.color);
      const s = Math.max(1, p.size - (f > 0.7 ? 1 : 0));
      ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
    }
  }
}

import { describe, expect, it } from 'vitest';
import { Game, DEFAULT_CONFIG } from '../src/sim/rules';
import {
  ANGLE_MAX,
  ANGLE_MIN,
  BURIAL_DROP,
  CANNON_PAD_HALF,
  VELOCITY_MAX,
  VELOCITY_MIN,
} from '../src/sim/constants';
import { meanElev } from '../src/sim/terrain';
import { cfg, makeState, findSelfHit, findWinningShot } from './helpers';
import { applyShot, resolveShot } from '../src/sim/shot';

describe('turn machine', () => {
  it('prefills each player with their own remembered aim', () => {
    const game = new Game(cfg({ windEnabled: false, divotsEnabled: false }), 77);
    expect(game.turn).toBe(0);
    game.fire(0, { angleDeg: 61.3, velocityKmh: 712.4 });
    expect(game.turn).toBe(1);
    expect(game.aimFor(0)).toEqual({ angleDeg: 61.3, velocityKmh: 712.4 });
    // Player 2 still has the defaults - player 1's shot must not leak over.
    expect(game.aimFor(1)).toEqual({ angleDeg: 45, velocityKmh: 500 });
    game.fire(1, { angleDeg: 33, velocityKmh: 640 });
    expect(game.aimFor(1)).toEqual({ angleDeg: 33, velocityKmh: 640 });
    expect(game.turn).toBe(0);
    expect(game.aimFor(0).angleDeg).toBe(61.3);
  });

  it('keeps wind fixed for the whole round', () => {
    const game = new Game(cfg({ divotsEnabled: false }), 909);
    const wind = game.state.wind;
    for (let i = 0; i < 6 && !game.over; i++) {
      const p = game.turn;
      game.fire(p, game.aimFor(p));
      expect(game.state.wind).toBe(wind);
    }
  });

  it('refuses out-of-turn and post-round shots', () => {
    const game = new Game(cfg(), 5);
    expect(() => game.fire(1, { angleDeg: 45, velocityKmh: 500 })).toThrow();
    game.fire(0, { angleDeg: 45, velocityKmh: 500 });
    expect(game.canFire(0)).toBe(false);
  });

  it('clamps aim into the original 0..95 degree, 50..900 km/h envelope', () => {
    const game = new Game(cfg(), 11);
    game.setAim(0, { angleDeg: -20, velocityKmh: 5000 });
    expect(game.aimFor(0)).toEqual({ angleDeg: ANGLE_MIN, velocityKmh: VELOCITY_MAX });
    game.setAim(0, { angleDeg: 200, velocityKmh: 1 });
    expect(game.aimFor(0)).toEqual({ angleDeg: ANGLE_MAX, velocityKmh: VELOCITY_MIN });
  });

  it('scores rounds and ends the match at best-of-three', () => {
    const game = new Game(cfg({ roundsToWin: 2, divotsEnabled: false }), 31337);
    let guard = 0;
    while (!game.matchOver && guard++ < 20) {
      const p = game.turn;
      const kill = findWinningShot(game.state, game.config, p);
      expect(kill, `round ${game.round} has no winning shot for player ${p}`).not.toBeNull();
      game.fire(p, kill!);
      expect(game.over).toBe(true);
      expect(game.state.winner).toBe(p);
      if (!game.matchOver) game.startNextRound();
    }
    expect(game.matchOver).toBe(true);
    expect(Math.max(game.scores[0], game.scores[1])).toBe(2);
  });

  it('awards the round to the survivor when a player destroys their own cannon', () => {
    const state = makeState({ wind: -14 });
    const config = cfg();
    const r = findSelfHit(config);
    expect(r).not.toBeNull();
    applyShot(state, r!, config);
    expect(state.over).toBe(true);
    expect(state.winner).toBe(1);
    expect(state.cannons[0].alive).toBe(false);
  });

  it('re-seats cannons onto carved ground and buries them if the pad drops out', () => {
    const state = makeState();
    const config = cfg({ divotsEnabled: true });
    let checked = 0;
    for (let angle = 20; angle <= 80; angle += 7) {
      for (let v = 150; v <= 900; v += 55) {
        const r = resolveShot(state, { player: 0, angleDeg: angle, velocityKmh: v }, config);
        if (!r.terrainAfter) continue;
        checked++;
        for (const c of state.cannons) {
          expect(r.cannonElev[c.id]).toBeCloseTo(meanElev(r.terrainAfter, c.x, CANNON_PAD_HALF), 6);
        }
        if (r.buried !== null) {
          const drop = state.cannons[r.buried].elev - r.cannonElev[r.buried];
          expect(drop).toBeGreaterThanOrEqual(BURIAL_DROP);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('exposes the shot log for replays', () => {
    const game = new Game(cfg({ divotsEnabled: false }), 606);
    game.fire(0, { angleDeg: 50, velocityKmh: 600 });
    game.fire(1, { angleDeg: 40, velocityKmh: 610 });
    expect(game.state.shotLog).toHaveLength(2);
    expect(game.state.shotLog[0]).toEqual({ player: 0, angleDeg: 50, velocityKmh: 600 });
  });
});

describe('config presets', () => {
  it('defaults to a wind-and-divots duel decided at best of five', () => {
    expect(DEFAULT_CONFIG.roundsToWin).toBe(3);
    expect(DEFAULT_CONFIG.windEnabled).toBe(true);
    expect(DEFAULT_CONFIG.divotsEnabled).toBe(true);
    expect(DEFAULT_CONFIG.accuracy).toBe('normal');
  });
});

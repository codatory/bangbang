import { describe, expect, it } from 'vitest';
import { AI_TIERS, AiBrain, thinkDelay } from '../src/sim/ai';
import { Game, DEFAULT_CONFIG } from '../src/sim/rules';
import { makeRng } from '../src/sim/rng';
import { cfg } from './helpers';
import type { AiTierName, PlayerId } from '../src/sim/types';

/**
 * Plays one side of a duel in isolation: the human side is parked so the AI's
 * bracketing loop is measured on its own, then the same loop is run head-to-head.
 */
function duel(tier: AiTierName, seed: number, maxTurns: number) {
  const config = cfg({ mode: 'ai', aiTier: tier });
  const game = new Game(config, seed);
  const brain = new AiBrain(AI_TIERS[tier], makeRng(seed ^ 0x9e37));
  const aiSide: PlayerId = 1;
  let turns = 0;
  while (!game.over && turns < maxTurns) {
    game.state.turn = aiSide;
    const aim = brain.plan(game.state, config, aiSide);
    const result = game.fire(aiSide, aim);
    brain.observe(result);
    turns++;
  }
  return { game, turns };
}

describe('bracketing ai', () => {
  it('converges: hard lands a kill inside eight of its own shots on most maps', () => {
    let wins = 0;
    const maps = 30;
    for (let i = 1; i <= maps; i++) {
      const { game } = duel('hard', i * 6151, 8);
      if (game.over && game.state.winner === 1) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(Math.floor(maps * 0.7));
  });

  it('narrows its error shot by shot instead of wandering', () => {
    const shots: number[] = [];
    for (let i = 1; i <= 30; i++) {
      const { game, turns } = duel('hard', i * 6151, 8);
      if (game.over && game.state.winner === 1) shots.push(turns);
    }
    shots.sort((a, b) => a - b);
    const median = shots[Math.floor(shots.length / 2)];
    expect(median).toBeLessThanOrEqual(5);
  });

  it('is beatable: easy needs many more shots than hard', () => {
    const shotsToKill = (tier: AiTierName) => {
      let total = 0;
      for (let i = 1; i <= 20; i++) {
        const { game, turns } = duel(tier, i * 6151, 14);
        total += game.over && game.state.winner === 1 ? turns : 14;
      }
      return total / 20;
    };
    expect(shotsToKill('hard')).toBeLessThan(shotsToKill('easy'));
  });

  it('rarely nails the ranging shot', () => {
    let firstShotKills = 0;
    for (let i = 1; i <= 20; i++) {
      const config = cfg();
      const game = new Game(config, i * 3571);
      const brain = new AiBrain(AI_TIERS.hard, makeRng(i));
      game.state.turn = 1;
      const result = game.fire(1, brain.plan(game.state, config, 1));
      if (result.killed === 0) firstShotKills++;
    }
    expect(firstShotKills).toBeLessThanOrEqual(4);
  });

  it('produces legal aims and stays inside the envelope', () => {
    const config = cfg();
    for (let i = 1; i <= 12; i++) {
      const game = new Game(config, i * 999);
      const brain = new AiBrain(AI_TIERS.medium, makeRng(i));
      for (let t = 0; t < 5 && !game.over; t++) {
        game.state.turn = 1;
        const aim = brain.plan(game.state, config, 1);
        expect(aim.angleDeg).toBeGreaterThanOrEqual(0);
        expect(aim.angleDeg).toBeLessThanOrEqual(95);
        expect(aim.velocityKmh).toBeGreaterThanOrEqual(50);
        expect(aim.velocityKmh).toBeLessThanOrEqual(900);
        brain.observe(game.fire(1, aim));
      }
    }
  });

  it('is reproducible from a seed', () => {
    const run = () => {
      const config = cfg();
      const game = new Game(config, 4477);
      const brain = new AiBrain(AI_TIERS.hard, makeRng(5));
      const aims: string[] = [];
      while (!game.over && aims.length < 6) {
        game.state.turn = 1;
        const aim = brain.plan(game.state, config, 1);
        aims.push(`${aim.angleDeg}/${aim.velocityKmh}`);
        brain.observe(game.fire(1, aim));
      }
      return aims;
    };
    expect(run()).toEqual(run());
  });

  it('takes a human-sized beat before firing', () => {
    const rng = makeRng(3);
    for (const tier of ['easy', 'medium', 'hard'] as const) {
      const d = thinkDelay(AI_TIERS[tier], rng);
      const [lo, hi] = AI_TIERS[tier].thinkMs;
      expect(d).toBeGreaterThanOrEqual(lo);
      expect(d).toBeLessThanOrEqual(hi);
    }
  });

  it('keeps the default match settings pointed at a mid-tier opponent', () => {
    expect(DEFAULT_CONFIG.mode).toBe('ai');
    expect(DEFAULT_CONFIG.aiTier).toBe('medium');
  });
});

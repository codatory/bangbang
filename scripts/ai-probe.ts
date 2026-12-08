import { AI_TIERS, AiBrain } from '../src/sim/ai';
import { Game, DEFAULT_CONFIG } from '../src/sim/rules';
import { makeRng } from '../src/sim/rng';

const config = { ...DEFAULT_CONFIG };
let firstKills = 0;
const rows: string[] = [];
for (let i = 1; i <= 20; i++) {
  const game = new Game(config, i * 3571);
  const brain = new AiBrain(AI_TIERS.hard, makeRng(i));
  game.state.turn = 1;
  const aim = brain.plan(game.state, config, 1);
  const r = game.fire(1, aim);
  const dist = Math.abs(game.state.cannons[1].x - game.state.cannons[0].x);
  rows.push(
    `seed${i} dist=${dist.toFixed(0)} wind=${game.state.wind} a=${aim.angleDeg} v=${aim.velocityKmh} err=${r.errorPx.toFixed(1)} ${r.readout}`,
  );
  if (r.killed === 0) firstKills++;
}
console.log(rows.join('\n'));
console.log('first-shot kills', firstKills, '/20');

console.log('--- convergence trace (hard, seed 6151) ---');
{
  const game = new Game(config, 6151);
  const brain = new AiBrain(AI_TIERS.hard, makeRng(6151 ^ 0x9e37));
  for (let t = 0; t < 8 && !game.over; t++) {
    game.state.turn = 1;
    const aim = brain.plan(game.state, config, 1);
    const r = game.fire(1, aim);
    brain.observe(r);
    console.log(
      `t${t} a=${aim.angleDeg} v=${aim.velocityKmh} err=${r.errorPx.toFixed(1)} ${r.readout} kind=${r.impactKind}`,
    );
  }
  console.log('over', game.over, 'winner', game.state.winner);
}

console.log('--- win rate by tier over 8 shots ---');
for (const tier of ['easy', 'medium', 'hard'] as const) {
  let wins = 0;
  let shotSum = 0;
  for (let i = 1; i <= 30; i++) {
    const game = new Game(config, i * 6151);
    const brain = new AiBrain(AI_TIERS[tier], makeRng((i * 6151) ^ 0x9e37));
    let t = 0;
    while (!game.over && t < 8) {
      game.state.turn = 1;
      const aim = brain.plan(game.state, config, 1);
      const r = game.fire(1, aim);
      brain.observe(r);
      t++;
    }
    if (game.over && game.state.winner === 1) {
      wins++;
      shotSum += t;
    } else shotSum += 8;
  }
  console.log(tier, 'wins', wins, '/30 avgShots', (shotSum / 30).toFixed(2));
}

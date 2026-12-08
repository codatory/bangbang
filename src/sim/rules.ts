import { createRound } from './battlefield';
import { applyShot, normalizeAim, resolveShot } from './shot';
import type { AimParams, MatchConfig, PlayerId, RoundState, ShotResult } from './types';

export const DEFAULT_CONFIG: MatchConfig = {
  mode: 'ai',
  aiTier: 'medium',
  windEnabled: true,
  divotsEnabled: true,
  accuracy: 'normal',
  roundsToWin: 3,
  ghostTrail: true,
  previewArc: true,
};

/**
 * Owns the turn machine. Every shot goes through resolveShot (pure) then
 * applyShot (commit), so the sim can be replayed or probed without side effects.
 */
export class Game {
  config: MatchConfig;
  seed: number;
  round = 1;
  scores: [number, number] = [0, 0];
  state: RoundState;

  constructor(config: MatchConfig, seed: number) {
    this.config = config;
    this.seed = seed >>> 0;
    this.state = createRound(this.seed, this.round, config);
  }

  get turn(): PlayerId {
    return this.state.turn;
  }

  get over(): boolean {
    return this.state.over;
  }

  get matchOver(): boolean {
    return this.scores[0] >= this.config.roundsToWin || this.scores[1] >= this.config.roundsToWin;
  }

  aimFor(player: PlayerId): AimParams {
    return { ...this.state.aim[player] };
  }

  setAim(player: PlayerId, aim: AimParams): void {
    this.state.aim[player] = normalizeAim(aim.angleDeg, aim.velocityKmh);
  }

  canFire(player: PlayerId): boolean {
    return !this.state.over && player === this.state.turn && this.state.cannons[player].alive;
  }

  /** Pure: resolves without touching state, so the UI can snapshot first. */
  planFire(player: PlayerId, aim: AimParams): ShotResult {
    if (!this.canFire(player)) throw new Error(`player ${player} cannot fire right now`);
    const clean = normalizeAim(aim.angleDeg, aim.velocityKmh);
    return resolveShot(this.state, { player, ...clean }, this.config);
  }

  commit(result: ShotResult): void {
    applyShot(this.state, result, this.config);
    if (this.state.over && this.state.winner !== null) this.scores[this.state.winner] += 1;
  }

  fire(player: PlayerId, aim: AimParams): ShotResult {
    const result = this.planFire(player, aim);
    this.commit(result);
    return result;
  }

  /** What a shot would do, without committing it - used by the aim preview. */
  probe(player: PlayerId, aim: AimParams): ShotResult {
    const clean = normalizeAim(aim.angleDeg, aim.velocityKmh);
    return resolveShot(this.state, { player, ...clean }, { ...this.config, divotsEnabled: false });
  }

  startNextRound(): void {
    this.round += 1;
    this.state = createRound(this.seed, this.round, this.config);
  }

  restart(seed: number, config: MatchConfig): void {
    this.config = config;
    this.seed = seed >>> 0;
    this.round = 1;
    this.scores = [0, 0];
    this.state = createRound(this.seed, this.round, config);
  }
}

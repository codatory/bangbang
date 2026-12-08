export type PlayerId = 0 | 1;
export type Side = 'left' | 'right';
export type Accuracy = 'strict' | 'normal' | 'forgiving';
export type Mode = 'hotseat' | 'ai' | 'solo';
export type AiTierName = 'easy' | 'medium' | 'hard';

export interface AimParams {
  angleDeg: number;
  velocityKmh: number;
}

export interface ShotInput extends AimParams {
  player: PlayerId;
}

export type ImpactKind = 'cannon' | 'terrain' | 'buried' | 'offscreen' | 'timeout';

export interface Cannon {
  id: PlayerId;
  side: Side;
  /** Muzzle pivot x, in field pixels from the left edge. */
  x: number;
  /** Ground elevation under the cannon, in field pixels from the bottom. */
  elev: number;
  alive: boolean;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Crater {
  x: number;
  y: number;
  r: number;
}

export interface TerrainDelta {
  x0: number;
  x1: number;
  before: Float32Array;
}

export interface ShotResult {
  input: ShotInput;
  /** Launch point in elevation coords (y up from field bottom). */
  origin: { x: number; y: number };
  /** x,y pairs sampled every DT seconds, in elevation coords. */
  samples: Float32Array;
  sampleCount: number;
  flightTime: number;
  impact: { x: number; y: number } | null;
  impactKind: ImpactKind;
  /** The cannon that was destroyed, if any. */
  killed: PlayerId | null;
  /** Set when the kill came from the ground collapsing under the cannon. */
  buried: PlayerId | null;
  /** True when the shell destroyed the shooter's own cannon. */
  selfHit: boolean;
  /** Post-carve heightmap, or null when the terrain did not change. */
  terrainAfter: Float32Array | null;
  terrainDelta: TerrainDelta | null;
  crater: Crater | null;
  /** Ground elevation each cannon should now sit at. */
  cannonElev: [number, number];
  /** Signed error along the firing direction: negative = short, positive = long. */
  errorPx: number;
  readout: 'SHORT' | 'LONG' | 'HIT' | 'OFF SCREEN' | 'LOST';
  /** Muzzle velocity converted to field px/s, kept for the renderer's whistle. */
  speedPx: number;
}

export interface MatchConfig {
  mode: Mode;
  aiTier: AiTierName;
  windEnabled: boolean;
  divotsEnabled: boolean;
  accuracy: Accuracy;
  roundsToWin: number;
  ghostTrail: boolean;
  previewArc: boolean;
}

export interface RoundState {
  seed: number;
  round: number;
  terrain: Float32Array;
  /** Signed wind in game units; positive blows left -> right. */
  wind: number;
  cannons: [Cannon, Cannon];
  turn: PlayerId;
  aim: [AimParams, AimParams];
  shotLog: ShotInput[];
  craters: Crater[];
  over: boolean;
  winner: PlayerId | null;
  lastResult: ShotResult | null;
}

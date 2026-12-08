import { Sfx } from './audio/sfx';
import { ShotPlayback } from './playback';
import { loadSettings, saveSettings, type Settings } from './store';
import { AI_TIERS, AiBrain, thinkDelay } from './sim/ai';
import { FIELD_H, VIEW_H, VIEW_W, windToAccel } from './sim/constants';
import { Game } from './sim/rules';
import { muzzlePoint, pivotOf } from './sim/shot';
import { makeRng, seedFromString } from './sim/rng';
import type { AimParams, Cannon, Crater, PlayerId, ShotInput, ShotResult } from './sim/types';
import { ParticleField } from './render/particles';
import { Renderer, type Scene } from './render/renderer';
import { FireControl } from './ui/fireControl';
import { bindInput } from './ui/input';
import {
  configureBody,
  Dialogs,
  HELP_BODY,
  readConfigure,
  syncConfigureVisibility,
} from './ui/menus';
import type { HudInfo } from './ui/hud';

type Phase = 'title' | 'banner' | 'aim' | 'thinking' | 'flying' | 'roundOver' | 'matchOver' | 'replay';

interface Snapshot {
  terrain: Float32Array;
  craters: Crater[];
  cannons: [Cannon, Cannon];
}

const PLAYER_NAMES = ['PLAYER 1', 'PLAYER 2'] as const;
const PLAYER_COLORS = ['redLit', 'limeLit'] as const;

function seedFromUrl(): { seed: number; shared: boolean } {
  const raw = new URLSearchParams(location.search).get('seed');
  if (!raw) return { seed: (Date.now() >>> 0) % 100000, shared: false };
  const numeric = Number(raw);
  return {
    seed: Number.isFinite(numeric) && numeric > 0 ? (numeric >>> 0) : seedFromString(raw),
    shared: true,
  };
}

export class App {
  private renderer: Renderer;
  private dialogs: Dialogs;
  private panel: FireControl;
  private sfx = new Sfx();
  private particles = new ParticleField();
  private settings: Settings;
  private game: Game;
  private aiBrain: AiBrain;
  private aiRng = makeRng(1);

  private phase: Phase = 'title';
  private time = 0;
  private bannerTimer = 0;
  private banner: { text: string; sub: string | null; accent: string } | null = null;
  private playback: ShotPlayback | null = null;
  private flightResult: ShotResult | null = null;
  private snapshot: Snapshot | null = null;
  private ghosts: [Float32Array | null, Float32Array | null] = [null, null];
  private ghostCounts: [number, number] = [0, 0];
  private recoil: [number, number] = [0, 0];
  private shake = 0;
  private impactMark: { x: number; y: number; color: string } | null = null;
  private readout: { text: string; color: string } | null = null;
  private preview: Float32Array | null = null;
  private previewCount = 0;
  private previewDirty = true;
  private aiTimer = 0;
  private lastTs = 0;
  private spin = 0;
  private replayQueue: ShotInput[] = [];
  private savedGame: Game | null = null;
  private replaySpeed = 1;

  constructor(canvas: HTMLCanvasElement, panelRoot: HTMLElement, overlayRoot: HTMLElement) {
    this.renderer = new Renderer(canvas);
    this.dialogs = new Dialogs(overlayRoot);
    this.settings = loadSettings();
    const url = seedFromUrl();
    this.game = new Game(this.settings.config, url.seed);
    this.aiRng = makeRng(this.game.seed ^ 0x9e37);
    this.aiBrain = new AiBrain(AI_TIERS[this.settings.config.aiTier], this.aiRng);

    this.panel = new FireControl(panelRoot, {
      onFire: () => this.tryFire(),
      onChange: (aim) => this.applyAim(aim),
      onInteract: () => this.sfx.click(),
    });

    bindInput(canvas, {
      canAim: () => this.phase === 'aim' && !this.isAiTurn(this.game.turn),
      onDragAngle: (x, y) => this.dragAngle(canvas, x, y),
      onAngleStep: (d) => this.nudge(this.panel.value.angleDeg + d, this.panel.value.velocityKmh),
      onVelocityStep: (d) => this.nudge(this.panel.value.angleDeg, this.panel.value.velocityKmh + d),
      onCommand: (cmd) => this.handleCommand(cmd),
    });

    this.layout();
    // The panel's height decides how much room the stage has, and it changes
    // with wrapping and orientation, so watch the stage itself rather than
    // trusting window resizes - that is what kept the canvas from painting over
    // the fire control in landscape.
    const observer = new ResizeObserver(() => this.layout());
    observer.observe(document.getElementById('stage')!);

    this.bindChrome();
    this.syncPanel();
    this.openTitle();
    this.loop = this.loop.bind(this);
    requestAnimationFrame((ts) => {
      this.lastTs = ts;
      requestAnimationFrame(this.loop);
    });
  }

  // ---------- layout ----------

  private layout(): void {
    const stage = document.getElementById('stage')!;
    const cs = getComputedStyle(stage);
    const padX = Number.parseFloat(cs.paddingLeft) + Number.parseFloat(cs.paddingRight);
    const padY = Number.parseFloat(cs.paddingTop) + Number.parseFloat(cs.paddingBottom);
    this.renderer.resize(
      Math.max(160, stage.clientWidth - padX),
      Math.max(100, stage.clientHeight - padY),
    );
  }

  private bindChrome(): void {
    const map: Record<string, 'help' | 'configure' | 'mute' | 'new'> = {
      help: 'help',
      configure: 'configure',
      mute: 'mute',
      new: 'new',
    };
    document.querySelectorAll<HTMLButtonElement>('#topbar [data-cmd]').forEach((btn) => {
      const cmd = map[btn.dataset.cmd ?? ''];
      if (!cmd) return;
      btn.addEventListener('click', () => this.handleCommand(cmd));
    });
    this.refreshMuteButton();
  }

  private refreshMuteButton(): void {
    const btn = document.querySelector<HTMLButtonElement>('#topbar [data-cmd="mute"]');
    if (btn) btn.textContent = this.settings.muted ? 'SOUND OFF' : 'SOUND ON';
  }

  // ---------- game state helpers ----------

  private isAiTurn(player: PlayerId): boolean {
    return this.settings.config.mode === 'ai' && player === 1;
  }

  private get liveCannons(): [Cannon, Cannon] {
    return this.game.state.cannons;
  }

  private get view(): Snapshot {
    return this.snapshot ?? {
      terrain: this.game.state.terrain,
      craters: this.game.state.craters,
      cannons: this.liveCannons,
    };
  }

  private turnLabel(): { text: string; color: string } {
    const p = this.game.turn;
    if (this.phase === 'replay' || this.savedGame !== null) return { text: 'REPLAY', color: 'gold' };
    if (this.phase === 'thinking') return { text: 'CPU IS AIMING', color: 'inkDim' };
    if (this.phase === 'flying') return { text: 'IN FLIGHT', color: 'gold' };
    if (this.isAiTurn(p)) return { text: 'CPU TO FIRE', color: 'inkDim' };
    if (this.settings.config.mode === 'solo') return { text: `PRACTICE - ${PLAYER_NAMES[p]}`, color: PLAYER_COLORS[p] };
    if (this.settings.config.mode === 'ai') return { text: 'YOU TO FIRE', color: PLAYER_COLORS[p] };
    return { text: `${PLAYER_NAMES[p]} TO FIRE`, color: PLAYER_COLORS[p] };
  }

  private describe(result: ShotResult): { text: string; color: string } {
    if (result.killed !== null) {
      return result.selfHit
        ? { text: 'SELF INFLICTED - ROUND LOST', color: 'ember' }
        : { text: 'DIRECT HIT', color: 'gold' };
    }
    if (result.readout === 'OFF SCREEN') return { text: 'OFF SCREEN - NO REFERENCE', color: 'inkDim' };
    if (result.readout === 'LOST') return { text: 'SHELL LOST', color: 'inkDim' };
    const metres = Math.abs(Math.round(result.errorPx));
    return {
      text: `${result.readout} BY ${metres} M`,
      color: result.readout === 'SHORT' ? 'redLit' : 'limeLit',
    };
  }

  // ---------- turn flow ----------

  private openTitle(): void {
    this.phase = 'title';
    this.panel.setEnabled(false);
    this.dialogs.open(
      'BANG! BANG!',
      `<div class="title-card">
         <p class="lede">Two guns, one ball each, and a wind that never changes.
         First direct hit takes the round.</p>
         <p class="meta">Seed <b>${this.game.seed}</b> &middot; remade from David B.
         Lutton II's 1990 shareware original</p>
       </div>`,
      [
        { label: 'START', primary: true, onClick: () => this.beginRound(true) },
        { label: 'CONFIGURE', onClick: () => this.openConfigure() },
        { label: 'HELP', onClick: () => this.openHelp() },
      ],
      { dismissable: false, wide: true },
    );
  }

  private beginRound(fresh: boolean): void {
    this.sfx.resume();
    this.sfx.setMuted(this.settings.muted);
    this.sfx.setWind(this.game.state.wind);
    if (fresh) {
      this.ghosts = [null, null];
      this.ghostCounts = [0, 0];
    }
    this.aiBrain = new AiBrain(AI_TIERS[this.settings.config.aiTier], this.aiRng);
    this.aiBrain.reset(this.game.seed + this.game.round * 31);
    this.readout = null;
    this.impactMark = null;
    this.snapshot = null;
    this.particles.clear();
    this.previewDirty = true;
    this.syncPanel();
    this.showTurnBanner();
  }

  private showTurnBanner(): void {
    const p = this.game.turn;
    this.banner = {
      text: this.isAiTurn(p) ? 'CPU TURN' : `${PLAYER_NAMES[p]} TO FIRE`,
      sub: this.readout ? this.readout.text : null,
      accent: this.isAiTurn(p) ? 'ink' : PLAYER_COLORS[p],
    };
    this.bannerTimer = this.isAiTurn(p) ? 0.7 : 1.15;
    this.phase = 'banner';
    this.panel.setEnabled(false);
  }

  private enterAim(): void {
    this.banner = null;
    this.phase = 'aim';
    this.previewDirty = true;
    const p = this.game.turn;
    if (this.isAiTurn(p)) {
      this.phase = 'thinking';
      this.panel.setEnabled(false);
      this.aiTimer = thinkDelay(AI_TIERS[this.settings.config.aiTier], this.aiRng) / 1000;
    } else {
      this.panel.setEnabled(true);
      this.panel.focusFire();
    }
  }

  private syncPanel(): void {
    const p = this.game.turn;
    const shots = this.game.state.shotLog.filter((s) => s.player === p);
    const last = shots.length ? { angleDeg: shots[shots.length - 1].angleDeg, velocityKmh: shots[shots.length - 1].velocityKmh } : null;
    const label = this.isAiTurn(p)
      ? `CPU - ${this.settings.config.aiTier.toUpperCase()}`
      : this.settings.config.mode === 'ai'
        ? 'YOU - RED GUN'
        : `${PLAYER_NAMES[p]} - ${p === 0 ? 'RED' : 'LIME'} GUN`;
    this.panel.setPlayer(p, label, this.game.aimFor(p), last);
  }

  private applyAim(aim: AimParams): void {
    this.game.setAim(this.game.turn, aim);
    this.previewDirty = true;
  }

  private nudge(angleDeg: number, velocityKmh: number): void {
    if (this.phase !== 'aim' || this.isAiTurn(this.game.turn)) return;
    this.sfx.click();
    this.panel.setAim({ angleDeg, velocityKmh });
  }

  private dragAngle(canvas: HTMLCanvasElement, clientX: number, clientY: number): void {
    const p = this.game.turn;
    const gun = this.liveCannons[p];
    if (!gun.alive) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((clientY - rect.top) / rect.height) * VIEW_H;
    if (y > FIELD_H) return;
    const pivot = pivotOf(gun);
    const dir = p === 0 ? 1 : -1;
    const dx = (x - gun.x) * dir;
    const dy = FIELD_H - y - pivot.y;
    const angle = dx <= 0.5 ? 90 : (Math.atan2(dy, dx) * 180) / Math.PI;
    this.sfx.click();
    this.panel.setAim({ angleDeg: angle, velocityKmh: this.panel.value.velocityKmh });
  }

  private tryFire(): void {
    if (this.phase !== 'aim' || this.isAiTurn(this.game.turn)) return;
    this.fire(this.game.turn, this.panel.value);
  }

  private fire(player: PlayerId, aim: AimParams): void {
    const result = this.game.planFire(player, aim);
    // Freeze what the player can see at the pre-shot state; the crater and the
    // wreck only appear when the shell actually lands.
    this.snapshot = {
      terrain: Float32Array.from(this.game.state.terrain),
      craters: [...this.game.state.craters],
      cannons: this.liveCannons.map((c) => ({ ...c })) as [Cannon, Cannon],
    };
    this.game.commit(result);

    const gun = this.snapshot.cannons[player];
    const tip = muzzlePoint(gun, result.input.angleDeg);
    this.particles.muzzle(tip.x, FIELD_H - tip.y, player === 0 ? 1 : -1, this.game.state.wind / 15);
    this.recoil[player] = 1;
    this.shake = 0.28;
    this.sfx.resume();
    this.sfx.fire(result.input.velocityKmh / 900);
    this.sfx.whistleStart();

    this.flightResult = result;
    this.playback = new ShotPlayback(result);
    this.impactMark = null;
    this.readout = null;
    this.phase = 'flying';
    this.panel.setEnabled(false);
  }

  private onImpact(result: ShotResult): void {
    const impact = result.impact ?? { x: result.origin.x, y: result.origin.y };
    const big = result.killed !== null;
    this.particles.blast(impact.x, FIELD_H - impact.y, big);
    this.shake = big ? 1 : 0.55;
    if (big) this.sfx.boom();
    else this.sfx.crunch();
    this.impactMark = {
      x: impact.x,
      y: impact.y,
      color: big ? 'gold' : result.input.player === 0 ? 'red' : 'lime',
    };
    this.readout = this.describe(result);
    this.snapshot = null;
    this.ghosts[result.input.player] = result.samples;
    this.ghostCounts[result.input.player] = result.sampleCount;
    if (result.killed !== null) this.sfx.fanfare(!result.selfHit);
  }

  private endFlight(): void {
    this.sfx.whistleStop();
    this.playback = null;
    this.flightResult = null;
    if (this.savedGame !== null) {
      if (this.replayQueue.length > 0) this.fireNextReplay();
      else this.finishReplay();
      return;
    }
    if (this.game.over) {
      this.phase = this.game.matchOver ? 'matchOver' : 'roundOver';
      this.openRoundDialog();
      return;
    }
    this.syncPanel();
    this.showTurnBanner();
  }

  private aiFire(): void {
    const p = this.game.turn;
    const aim = this.aiBrain.plan(this.game.state, this.settings.config, p);
    const result = this.game.planFire(p, aim);
    this.snapshot = {
      terrain: Float32Array.from(this.game.state.terrain),
      craters: [...this.game.state.craters],
      cannons: this.liveCannons.map((c) => ({ ...c })) as [Cannon, Cannon],
    };
    this.game.commit(result);
    this.aiBrain.observe(result);
    const gun = this.snapshot.cannons[p];
    const tip = muzzlePoint(gun, result.input.angleDeg);
    this.particles.muzzle(tip.x, FIELD_H - tip.y, -1, this.game.state.wind / 15);
    this.recoil[p] = 1;
    this.shake = 0.28;
    this.sfx.fire(result.input.velocityKmh / 900);
    this.sfx.whistleStart();
    this.flightResult = result;
    this.playback = new ShotPlayback(result);
    this.impactMark = null;
    this.readout = null;
    this.phase = 'flying';
  }

  // ---------- replay ----------

  /**
   * Replays the round from the recorded input log against a fresh copy of the
   * same seeded round. This only works because the sim is deterministic and the
   * renderer already plays back precomputed shots - no new physics involved.
   */
  private startReplay(): void {
    const log = this.game.state.shotLog;
    if (log.length === 0) return;
    this.savedGame = this.game;
    const replay = new Game(this.settings.config, this.game.seed);
    for (let i = 1; i < this.game.round; i++) replay.startNextRound();
    this.game = replay;
    this.replayQueue = [...log];
    this.replaySpeed = 2.4;
    this.ghosts = [null, null];
    this.ghostCounts = [0, 0];
    this.readout = null;
    this.impactMark = null;
    this.snapshot = null;
    this.particles.clear();
    this.dialogs.close();
    this.phase = 'replay';
    this.banner = { text: 'REPLAY', sub: `${log.length} SHOTS AT 2.4X`, accent: 'gold' };
    this.bannerTimer = 1.1;
    this.panel.setEnabled(false);
  }

  private fireNextReplay(): void {
    const input = this.replayQueue.shift();
    if (!input) {
      this.finishReplay();
      return;
    }
    const result = this.game.planFire(input.player, input);
    this.snapshot = {
      terrain: Float32Array.from(this.game.state.terrain),
      craters: [...this.game.state.craters],
      cannons: this.liveCannons.map((c) => ({ ...c })) as [Cannon, Cannon],
    };
    this.game.commit(result);
    const gun = this.snapshot.cannons[input.player];
    const tip = muzzlePoint(gun, result.input.angleDeg);
    this.particles.muzzle(tip.x, FIELD_H - tip.y, input.player === 0 ? 1 : -1, this.game.state.wind / 15);
    this.recoil[input.player] = 1;
    this.shake = 0.28;
    this.sfx.fire(result.input.velocityKmh / 900);
    this.flightResult = result;
    this.playback = new ShotPlayback(result);
    this.impactMark = null;
    this.readout = null;
    this.phase = 'flying';
  }

  private finishReplay(): void {
    this.sfx.whistleStop();
    this.playback = null;
    this.flightResult = null;
    this.game = this.savedGame ?? this.game;
    this.savedGame = null;
    this.replaySpeed = 1;
    this.banner = null;
    this.snapshot = null;
    this.phase = this.game.matchOver ? 'matchOver' : 'roundOver';
    this.openRoundDialog();
  }

  // ---------- dialogs ----------

  private openRoundDialog(): void {
    const winner = this.game.state.winner;
    const [a, b] = this.game.scores;
    if (this.phase === 'matchOver') {
      const humanWon = winner === 0 || this.settings.config.mode !== 'ai';
      this.sfx.fanfare(humanWon);
      this.dialogs.open(
        'MATCH',
        `<div class="result"><p class="big">${PLAYER_NAMES[winner ?? 0]} WINS ${a} - ${b}</p>
         <p class="meta">Seed <b>${this.game.seed}</b>. Same seed, same hills, same wind.</p></div>`,
        [
          { label: 'NEW MATCH', primary: true, onClick: () => this.newMatch() },
          { label: 'COPY SEED LINK', onClick: () => void this.copySeedLink() },
          { label: 'CONFIGURE', onClick: () => this.openConfigure() },
        ],
        { dismissable: false, wide: true },
      );
      return;
    }
    this.dialogs.open(
      `ROUND ${this.game.round}`,
      `<div class="result"><p class="big">${winner !== null ? `${PLAYER_NAMES[winner]} TAKES ROUND ${this.game.round}` : 'ROUND DRAW'}</p>
       <p class="meta">Score ${a} - ${b} &middot; first to ${this.settings.config.roundsToWin}</p></div>`,
      [
        { label: 'NEXT ROUND', primary: true, onClick: () => this.nextRound() },
        { label: 'REPLAY ROUND', onClick: () => this.startReplay() },
        { label: 'COPY SEED LINK', onClick: () => void this.copySeedLink() },
        { label: 'NEW MATCH', onClick: () => this.newMatch() },
      ],
      { dismissable: false },
    );
  }

  private nextRound(): void {
    this.game.startNextRound();
    this.sfx.setWind(this.game.state.wind);
    this.beginRound(true);
  }

  private newMatch(): void {
    this.game.restart((Math.random() * 0xffffff) >>> 0, this.settings.config);
    this.aiRng = makeRng(this.game.seed ^ 0x9e37);
    history.replaceState(null, '', location.pathname);
    this.beginRound(true);
  }

  private async copySeedLink(): Promise<void> {
    const url = `${location.origin}${location.pathname}?seed=${this.game.seed}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toast('SEED LINK COPIED');
    } catch {
      window.prompt('Copy this match link', url);
    }
  }

  private toast(text: string): void {
    this.readout = { text, color: 'gold' };
  }

  /**
   * Help and Configure replace the dialog they were opened from, so closing them
   * has to put the original back or the player is left with no dialog at all.
   */
  private backFromSubDialog(): void {
    if (this.phase === 'title') this.openTitle();
    else if (this.phase === 'roundOver' || this.phase === 'matchOver') this.openRoundDialog();
  }

  private openConfigure(): void {
    const box = this.dialogs.open(
      'CONFIGURE GAME',
      configureBody(this.settings.config),
      [
        { label: 'OK', primary: true, onClick: () => this.applyConfigure(box) },
        { label: 'CANCEL', onClick: () => this.backFromSubDialog() },
      ],
      { wide: true },
    );
    syncConfigureVisibility(box);
    box.querySelector('select[data-k="mode"]')?.addEventListener('change', () => syncConfigureVisibility(box));
  }

  private applyConfigure(box: HTMLElement): void {
    const next = readConfigure(box, this.settings.config);
    const changed = JSON.stringify(next) !== JSON.stringify(this.settings.config);
    this.settings.config = next;
    saveSettings(this.settings);
    if (changed) {
      this.game.restart(this.game.seed, next);
      this.beginRound(true);
    } else if (this.phase === 'title') {
      this.openTitle();
    } else {
      this.panel.setEnabled(this.phase === 'aim' && !this.isAiTurn(this.game.turn));
    }
  }

  private openHelp(): void {
    this.dialogs.open('HOW TO PLAY', HELP_BODY, [
      { label: 'CLOSE', primary: true, onClick: () => this.backFromSubDialog() },
    ], { wide: true });
  }

  private handleCommand(cmd: 'help' | 'configure' | 'mute' | 'new' | 'fire' | 'escape'): void {
    if (cmd === 'mute') {
      this.settings.muted = !this.settings.muted;
      this.sfx.setMuted(this.settings.muted);
      saveSettings(this.settings);
      this.refreshMuteButton();
      this.toast(this.settings.muted ? 'SOUND OFF' : 'SOUND ON');
      return;
    }
    if (this.dialogs.isOpen) {
      if (this.dialogs.canDismiss && (cmd === 'escape' || cmd === 'fire')) this.dialogs.close();
      return;
    }
    switch (cmd) {
      case 'help':
        this.openHelp();
        break;
      case 'configure':
        this.openConfigure();
        break;
      case 'new':
        this.newMatch();
        break;
      case 'fire':
        if (this.phase === 'title') this.beginRound(true);
        else this.tryFire();
        break;
      case 'escape':
        break;
    }
  }

  // ---------- frame ----------

  private loop(ts: number): void {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.update(dt);
    this.render();
    requestAnimationFrame(this.loop);
  }

  private update(dt: number): void {
    this.time += dt;
    const windPx = this.settings.config.windEnabled ? windToAccel(this.game.state.wind) : 0;
    this.particles.update(dt, windPx);
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.recoil[0] = Math.max(0, this.recoil[0] - dt * 5);
    this.recoil[1] = Math.max(0, this.recoil[1] - dt * 5);

    if (this.phase === 'banner' || this.phase === 'replay') {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        if (this.phase === 'replay') {
          this.banner = null;
          this.fireNextReplay();
        } else {
          this.enterAim();
        }
      }
    } else if (this.phase === 'thinking') {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) this.aiFire();
    } else if (this.phase === 'flying' && this.playback) {
      this.playback.update(dt * this.replaySpeed);
      const pos = this.playback.landed ? null : this.playback.pos();
      if (pos) {
        this.spin += dt * 9;
        this.sfx.whistleUpdate(pos.vy);
        if (Math.random() < 0.6) this.particles.trail(pos.x, FIELD_H - pos.y, this.game.state.wind / 15);
      }
      if (this.playback.impactPending && this.flightResult) {
        this.playback.markImpact();
        this.onImpact(this.flightResult);
      }
      if (this.playback.done) this.endFlight();
    }

    if (this.phase === 'aim' && this.previewDirty) {
      this.previewDirty = false;
      this.rebuildPreview();
    }
  }

  private rebuildPreview(): void {
    if (!this.settings.config.previewArc || this.phase !== 'aim' || this.isAiTurn(this.game.turn)) {
      this.preview = null;
      this.previewCount = 0;
      return;
    }
    const p = this.game.turn;
    const aim = this.game.aimFor(p);
    const result = this.game.probe(p, aim);
    const n = Math.min(result.sampleCount, 46);
    this.preview = result.samples;
    this.previewCount = n;
  }

  private render(): void {
    const view = this.view;
    const label = this.turnLabel();
    const pos = this.playback && !this.playback.landed ? this.playback.pos() : null;
    const scene: Scene = {
      terrain: view.terrain,
      craters: view.craters,
      seed: this.game.seed + this.game.round,
      wind: this.game.state.wind,
      windAccel: windToAccel(this.game.state.wind),
      windEnabled: this.settings.config.windEnabled,
      cannons: view.cannons,
      aimAngle: [this.game.aimFor(0).angleDeg, this.game.aimFor(1).angleDeg],
      activePlayer: this.phase === 'aim' && !this.isAiTurn(this.game.turn) ? this.game.turn : null,
      shell: pos ? { x: pos.x, y: pos.y } : null,
      spin: this.spin,
      ghosts: this.settings.config.ghostTrail ? this.ghosts : [null, null],
      ghostCounts: this.ghostCounts,
      preview: this.preview,
      previewCount: this.previewCount,
      impactMark: this.impactMark,
      particles: this.particles,
      recoil: this.recoil,
      shake: this.shake,
      time: this.time,
      banner: this.banner,
      dim: this.phase === 'title' || this.dialogs.isOpen,
      titleCard: this.phase === 'title' && !this.dialogs.isOpen ? 'CLICK START TO BURN POWDER' : null,
      hud: {
        wind: this.game.state.wind,
        windEnabled: this.settings.config.windEnabled,
        turnLabel: label.text,
        turnColor: label.color,
        scores: this.game.scores,
        roundsToWin: this.settings.config.roundsToWin,
        round: this.game.round,
        readout: this.readout?.text ?? null,
        readoutColor: this.readout?.color ?? 'ink',
        seed: this.game.seed,
      } satisfies HudInfo,
    };
    this.renderer.draw(scene);
  }
}

function boot(): void {
  const canvas = document.getElementById('field') as HTMLCanvasElement | null;
  const panel = document.getElementById('fire-control');
  const overlay = document.getElementById('overlay');
  if (!canvas || !panel || !overlay) throw new Error('missing boot elements');
  new App(canvas, panel, overlay);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

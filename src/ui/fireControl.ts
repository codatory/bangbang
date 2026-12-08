import { ANGLE_MAX, ANGLE_MIN, VELOCITY_MAX, VELOCITY_MIN } from '../sim/constants';
import type { AimParams, PlayerId } from '../sim/types';

export interface FireControlHooks {
  onFire: () => void;
  onChange: (aim: AimParams) => void;
  onInteract: () => void;
}

const TEMPLATE = `
<div class="fc-inner">
  <div class="fc-who">
    <span class="fc-chip" data-chip></span>
    <span class="fc-name" data-name></span>
    <span class="fc-last" data-last></span>
  </div>
  <div class="fc-groups">
    <div class="fc-group" data-field="angle">
      <div class="fc-label">ANGLE<span>0-95 DEG</span></div>
      <div class="fc-row">
        <button type="button" class="step" data-k="angle" data-s="-10">-10</button>
        <button type="button" class="step" data-k="angle" data-s="-1">-1</button>
        <button type="button" class="step fine" data-k="angle" data-s="-0.1">-.1</button>
        <input class="fc-value" data-input="angle" inputmode="decimal" autocomplete="off" />
        <button type="button" class="step fine" data-k="angle" data-s="0.1">+.1</button>
        <button type="button" class="step" data-k="angle" data-s="1">+1</button>
        <button type="button" class="step" data-k="angle" data-s="10">+10</button>
      </div>
    </div>
    <div class="fc-group" data-field="velocity">
      <div class="fc-label">VELOCITY<span>50-900 KM/H</span></div>
      <div class="fc-row">
        <button type="button" class="step" data-k="velocity" data-s="-10">-10</button>
        <button type="button" class="step" data-k="velocity" data-s="-1">-1</button>
        <button type="button" class="step fine" data-k="velocity" data-s="-0.1">-.1</button>
        <input class="fc-value" data-input="velocity" inputmode="decimal" autocomplete="off" />
        <button type="button" class="step fine" data-k="velocity" data-s="0.1">+.1</button>
        <button type="button" class="step" data-k="velocity" data-s="1">+1</button>
        <button type="button" class="step" data-k="velocity" data-s="10">+10</button>
      </div>
    </div>
  </div>
  <button type="button" class="fc-fire" data-fire>FIRE</button>
</div>
`;

/**
 * The original's `Aim!` modal, un-modaled: the Cannon Fire Control values stay
 * on screen and prefill from the player's previous shot, which is what turns
 * every turn into a delta calculation instead of a fresh guess.
 */
export class FireControl {
  private root: HTMLElement;
  private chip: HTMLElement;
  private name: HTMLElement;
  private last: HTMLElement;
  private angleInput: HTMLInputElement;
  private velocityInput: HTMLInputElement;
  private fireBtn: HTMLButtonElement;
  private groups: Record<string, HTMLElement>;
  private aim: AimParams = { angleDeg: 45, velocityKmh: 500 };
  private enabled = false;

  constructor(root: HTMLElement, private hooks: FireControlHooks) {
    this.root = root;
    this.root.innerHTML = TEMPLATE;
    this.chip = this.q('[data-chip]');
    this.name = this.q('[data-name]');
    this.last = this.q('[data-last]');
    this.angleInput = this.q<HTMLInputElement>('[data-input="angle"]');
    this.velocityInput = this.q<HTMLInputElement>('[data-input="velocity"]');
    this.fireBtn = this.q<HTMLButtonElement>('[data-fire]');
    this.groups = {
      angle: this.q('[data-field="angle"]'),
      velocity: this.q('[data-field="velocity"]'),
    };

    this.root.querySelectorAll<HTMLButtonElement>('button.step').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.enabled) return;
        const key = btn.dataset.k as 'angle' | 'velocity';
        const step = Number(btn.dataset.s);
        this.hooks.onInteract();
        if (key === 'angle') this.nudgeAngle(step);
        else this.nudgeVelocity(step);
      });
    });

    for (const [input, key] of [
      [this.angleInput, 'angle'],
      [this.velocityInput, 'velocity'],
    ] as const) {
      input.addEventListener('change', () => {
        if (!this.enabled) return;
        const v = Number.parseFloat(input.value);
        if (!Number.isFinite(v)) {
          this.render();
          return;
        }
        this.hooks.onInteract();
        if (key === 'angle') this.setAim({ angleDeg: v, velocityKmh: this.aim.velocityKmh });
        else this.setAim({ angleDeg: this.aim.angleDeg, velocityKmh: v });
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
          this.hooks.onFire();
        }
      });
    }

    this.fireBtn.addEventListener('click', () => {
      if (this.enabled) this.hooks.onFire();
    });
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    const el = this.root.querySelector(sel);
    if (!el) throw new Error(`fire control: missing ${sel}`);
    return el as T;
  }

  private clampFor(key: 'angle' | 'velocity', v: number): number {
    return key === 'angle'
      ? Math.min(ANGLE_MAX, Math.max(ANGLE_MIN, v))
      : Math.min(VELOCITY_MAX, Math.max(VELOCITY_MIN, v));
  }

  private nudgeAngle(delta: number): void {
    this.setAim({ angleDeg: this.aim.angleDeg + delta, velocityKmh: this.aim.velocityKmh });
  }

  private nudgeVelocity(delta: number): void {
    this.setAim({ angleDeg: this.aim.angleDeg, velocityKmh: this.aim.velocityKmh + delta });
  }

  get value(): AimParams {
    return { ...this.aim };
  }

  setAim(aim: AimParams, notify = true): void {
    this.aim = {
      angleDeg: Math.round(this.clampFor('angle', aim.angleDeg) * 10) / 10,
      velocityKmh: Math.round(this.clampFor('velocity', aim.velocityKmh) * 10) / 10,
    };
    this.render();
    if (notify) this.hooks.onChange(this.aim);
  }

  /** @param last is the player's own previous shot, shown beside the fields. */
  setPlayer(player: PlayerId, label: string, aim: AimParams, last: AimParams | null): void {
    this.chip.dataset.player = String(player);
    this.name.textContent = label;
    this.last.textContent = last
      ? `LAST  ${last.angleDeg.toFixed(1)} DEG  /  ${last.velocityKmh.toFixed(1)} KM/H`
      : 'FIRST SHOT - NO REFERENCE YET';
    this.setAim(aim, false);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.root.classList.toggle('is-locked', !enabled);
    this.fireBtn.disabled = !enabled;
    this.root.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.disabled = !enabled;
    });
    for (const input of [this.angleInput, this.velocityInput]) input.disabled = !enabled;
  }

  focusFire(): void {
    this.fireBtn.focus({ preventScroll: true });
  }

  private render(): void {
    if (document.activeElement !== this.angleInput) {
      this.angleInput.value = this.aim.angleDeg.toFixed(1);
    }
    if (document.activeElement !== this.velocityInput) {
      this.velocityInput.value = this.aim.velocityKmh.toFixed(1);
    }
    this.groups.angle.classList.toggle('is-hot', Math.abs(this.aim.angleDeg - 45) < 0.05);
  }
}

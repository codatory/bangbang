import type { MatchConfig } from '../sim/types';

export interface DialogButton {
  label: string;
  onClick?: () => void;
  primary?: boolean;
}

export class Dialogs {
  private layer: HTMLElement;
  private current: HTMLElement | null = null;
  private onDismiss: (() => void) | null = null;
  private dismissable = true;

  constructor(root: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'dialog-layer';
    this.layer.hidden = true;
    root.appendChild(this.layer);
    this.layer.addEventListener('click', (e) => {
      if (e.target === this.layer) this.dismiss();
    });
  }

  get isOpen(): boolean {
    return this.current !== null;
  }

  /** Title and match dialogs must be answered, not escaped out of. */
  get canDismiss(): boolean {
    return this.isOpen && this.dismissable;
  }

  open(
    title: string,
    body: string,
    buttons: DialogButton[],
    opts: { dismissable?: boolean; wide?: boolean } = {},
  ): HTMLElement {
    this.close();
    const box = document.createElement('div');
    box.className = 'dialog' + (opts.wide ? ' is-wide' : '');
    box.innerHTML = `
      <div class="dialog-title"><span>${title}</span>${
        opts.dismissable !== false ? '<button type="button" class="dialog-x" aria-label="Close">X</button>' : ''
      }</div>
      <div class="dialog-body">${body}</div>
      <div class="dialog-buttons"></div>
    `;
    const bar = box.querySelector<HTMLDivElement>('.dialog-buttons')!;
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dialog-btn' + (b.primary ? ' is-primary' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        this.close();
        b.onClick?.();
      });
      bar.appendChild(btn);
    }
    if (opts.dismissable !== false) {
      this.onDismiss = buttons[0]?.onClick ?? null;
      box.querySelector('.dialog-x')?.addEventListener('click', () => this.dismiss());
    }
    this.layer.hidden = false;
    this.layer.appendChild(box);
    this.current = box;
    this.dismissable = opts.dismissable !== false;
    return box;
  }

  close(): void {
    if (this.current) {
      this.current.remove();
      this.current = null;
    }
    this.layer.hidden = true;
    this.onDismiss = null;
  }

  private dismiss(): void {
    const fn = this.onDismiss;
    this.close();
    fn?.();
  }
}

function option<T extends string>(value: T, label: string, current: string): string {
  return `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`;
}

export function configureBody(config: MatchConfig): string {
  const counts = [1, 3, 5]
    .map((n) => `<option value="${n}"${n === config.roundsToWin ? ' selected' : ''}>${n}</option>`)
    .join('');
  return `
  <form class="cfg" onsubmit="return false">
    <fieldset>
      <legend>Match</legend>
      <label class="cfg-row"><span>Opponent</span>
        <select data-k="mode">
          ${option('ai', 'Play the computer', config.mode)}
          ${option('hotseat', 'Two players, one machine', config.mode)}
          ${option('solo', 'Solo practice (both guns)', config.mode)}
        </select>
      </label>
      <label class="cfg-row" data-only="ai"><span>CPU skill</span>
        <select data-k="aiTier">
          ${option('easy', 'Recruit - wild first shots', config.aiTier)}
          ${option('medium', 'Gunner - brackets in four or five', config.aiTier)}
          ${option('hard', 'Master gunner - tight and fast', config.aiTier)}
        </select>
      </label>
      <label class="cfg-row"><span>Round wins needed</span>
        <select data-k="roundsToWin">${counts}</select>
      </label>
    </fieldset>
    <fieldset>
      <legend>Battlefield modifiers</legend>
      <label class="cfg-check"><input type="checkbox" data-k="windEnabled"${config.windEnabled ? ' checked' : ''}/> Wind - constant all round</label>
      <label class="cfg-check"><input type="checkbox" data-k="divotsEnabled"${config.divotsEnabled ? ' checked' : ''}/> Divots - shots carve the ground</label>
      <label class="cfg-row"><span>Hit tolerance</span>
        <select data-k="accuracy">
          ${option('strict', 'Strict', config.accuracy)}
          ${option('normal', 'Normal', config.accuracy)}
          ${option('forgiving', 'Forgiving', config.accuracy)}
        </select>
      </label>
    </fieldset>
    <fieldset>
      <legend>Assists</legend>
      <label class="cfg-check"><input type="checkbox" data-k="ghostTrail"${config.ghostTrail ? ' checked' : ''}/> Ghost trail of your last shot</label>
      <label class="cfg-check"><input type="checkbox" data-k="previewArc"${config.previewArc ? ' checked' : ''}/> Preview arc while aiming</label>
    </fieldset>
  </form>`;
}

export function readConfigure(box: HTMLElement, base: MatchConfig): MatchConfig {
  const next: MatchConfig = { ...base };
  box.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
    const key = el.dataset.k as keyof MatchConfig;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      (next as unknown as Record<string, unknown>)[key] = el.checked;
    } else if (el instanceof HTMLSelectElement) {
      if (key === 'roundsToWin') next.roundsToWin = Number(el.value);
      else (next as unknown as Record<string, unknown>)[key] = el.value;
    }
  });
  return next;
}

export function syncConfigureVisibility(box: HTMLElement): void {
  const mode = box.querySelector<HTMLSelectElement>('select[data-k="mode"]');
  const row = box.querySelector<HTMLElement>('[data-only="ai"]');
  if (mode && row) row.style.display = mode.value === 'ai' ? '' : 'none';
}

export const HELP_BODY = `
<div class="help">
  <p class="lede">One cannonball a turn, one hit to kill, and a wind that never
  changes for the whole round. That was the whole 1990 game, and it is still the
  whole game here.</p>
  <h3>Winning is arithmetic</h3>
  <p>Fire short, read <b>SHORT BY 42</b>, add a little power. Range grows with the
  <i>square</i> of velocity, so the same nudge moves the landing point much
  further at high power than at low. Three or four shots should put you on
  target - that is the entire sport of it.</p>
  <h3>Controls</h3>
  <ul>
    <li><b>Drag</b> on the field to swing the barrel.</li>
    <li><b>Wheel</b> over the field to change velocity.</li>
    <li><span class="k">A</span>/<span class="k">D</span> angle and
      <span class="k">W</span>/<span class="k">S</span> velocity. Hold
      <span class="k">Shift</span> for coarse, <span class="k">Alt</span> for
      fine.</li>
    <li><span class="k">Space</span> fires. <span class="k">H</span> help,
      <span class="k">C</span> configure, <span class="k">M</span> mute.</li>
  </ul>
  <h3>Beware</h3>
  <p>A steep lob into a headwind comes down on your own gun, and a crater under
  your wheels drops the gun with it. Both are legal. Both are your own fault.</p>
</div>`;

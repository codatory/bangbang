export interface InputHooks {
  canAim: () => boolean;
  onDragAngle: (clientX: number, clientY: number) => void;
  onAngleStep: (deltaDeg: number) => void;
  onVelocityStep: (deltaKmh: number) => void;
  onCommand: (cmd: 'help' | 'configure' | 'mute' | 'new' | 'fire' | 'escape') => void;
}

function typingInField(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

export function bindInput(canvas: HTMLCanvasElement, hooks: InputHooks): () => void {
  let dragging = false;

  const onPointerDown = (e: PointerEvent) => {
    if (!hooks.canAim()) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    hooks.onDragAngle(e.clientX, e.clientY);
    e.preventDefault();
  };
  const onPointerMove = (e: PointerEvent) => {
    if (dragging) hooks.onDragAngle(e.clientX, e.clientY);
  };
  const endDrag = (e: PointerEvent) => {
    dragging = false;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  const onWheel = (e: WheelEvent) => {
    if (!hooks.canAim()) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    hooks.onVelocityStep(e.deltaY < 0 ? step : -step);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') {
      hooks.onCommand('escape');
      return;
    }
    if (typingInField()) return;
    // Shift = coarse (+/-10), Alt = fine (+/-0.1), neither = +/-1.
    const mul = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    let handled = true;
    switch (key) {
      case 'a':
      case 'arrowleft':
        hooks.onAngleStep(-mul);
        break;
      case 'd':
      case 'arrowright':
        hooks.onAngleStep(mul);
        break;
      case 'w':
      case 'arrowup':
        hooks.onVelocityStep(mul);
        break;
      case 's':
      case 'arrowdown':
        hooks.onVelocityStep(-mul);
        break;
      case ' ':
      case 'enter':
        hooks.onCommand('fire');
        break;
      case 'h':
        hooks.onCommand('help');
        break;
      case 'c':
        hooks.onCommand('configure');
        break;
      case 'm':
        hooks.onCommand('mute');
        break;
      case 'n':
        hooks.onCommand('new');
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);

  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', endDrag);
    canvas.removeEventListener('pointercancel', endDrag);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
  };
}

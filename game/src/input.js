// Keyboard and mouse: the pilot flies with either. Arrow keys / WASD pitch
// and bank, W/S (or Shift/Ctrl, or the wheel) work the throttle, and moving
// the mouse steers toward the pointer — the pointer's offset from centre is
// the stick. Every frame the game reads one merged input object.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0.5, y: 0.5, active: false, inside: false };
  let wheelDelta = 0;
  let throttleSet = null;
  const pressed = new Set();

  function key(e) {
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  }

  function onKeyDown(e) {
    const k = key(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (!e.repeat) pressed.add(k);
    keys.add(k);
  }

  function onKeyUp(e) {
    keys.delete(key(e));
  }

  function onMouseMove(e) {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / Math.max(1, r.width);
    mouse.y = (e.clientY - r.top) / Math.max(1, r.height);
    mouse.active = true;
    mouse.inside = true;
  }

  function onMouseLeave() {
    mouse.inside = false;
  }

  function onWheel(e) {
    e.preventDefault();
    wheelDelta += -Math.sign(e.deltaY);
  }

  function onBlur() {
    keys.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function read() {
    // Pitch: ArrowUp/W pull up, ArrowDown/S push down; mouse up = pull up.
    let pitch = 0;
    if (keys.has('ArrowUp') || keys.has('w')) pitch += 1;
    if (keys.has('ArrowDown') || keys.has('s')) pitch -= 1;
    // Roll: ArrowLeft/A bank left, ArrowRight/D bank right.
    let roll = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) roll -= 1;
    if (keys.has('ArrowRight') || keys.has('d')) roll += 1;
    // Mouse steering blends in while the pointer is over the game.
    if (mouse.active && mouse.inside) {
      const mx = (mouse.x - 0.5) * 2;
      const my = (mouse.y - 0.5) * 2;
      roll += mx * 0.9;
      pitch += -my * 0.8;
    }
    // Throttle: Shift up, Control down, wheel steps, 0-9 jump to a setting.
    let throttleDelta = 0;
    if (keys.has('Shift')) throttleDelta += 1;
    if (keys.has('Control')) throttleDelta -= 1;
    throttleDelta += wheelDelta * 0.35;
    wheelDelta = 0;
    for (let d = 0; d <= 9; d++) {
      if (keys.has(String(d))) throttleSet = d / 9;
    }
    const out = {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta,
      throttleSet,
    };
    throttleSet = null;
    return out;
  }

  function consume(action) {
    const hit = pressed.has(action);
    if (hit) pressed.delete(action);
    return hit;
  }

  // Edge-triggered actions, read once per frame by the main loop.
  function actions() {
    return {
      confirm: consume('Enter') || consume(' '),
      pause: consume('p') || consume('Escape'),
      restart: consume('r'),
      mute: consume('m'),
    };
  }

  return { read, actions, debug: () => ({ mouse: { ...mouse }, keys: [...keys] }) };
}

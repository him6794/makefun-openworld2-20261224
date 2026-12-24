// Keyboard input: held keys give a movement vector; one-shot presses queue as
// ACTION_* flags taken once by the loop. Shift = run.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_INTERACT = 4;
export const ACTION_HELP = 8; // H toggles the controls help (see main.js)

const KEYS = {
  ArrowLeft: 'x', KeyA: 'x', ArrowRight: 'x', KeyD: 'x',
  ArrowUp: 'y', KeyW: 'y', ArrowDown: 'y', KeyS: 'y',
};

export function createInput(target) {
  const held = new Set();
  let actions = 0;
  let running = false;

  window.addEventListener('keydown', (event) => {
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') { running = true; return; }
    if (KEYS[event.code]) { held.add(event.code); event.preventDefault(); return; }
    if (['Space', 'Enter'].includes(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (['KeyP', 'Escape'].includes(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (['KeyE', 'KeyF'].includes(event.code)) { if (!event.repeat) actions |= ACTION_INTERACT; }
    else if (event.code === 'KeyH') { if (!event.repeat) actions |= ACTION_HELP; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') { running = false; return; }
    held.delete(event.code);
  });
  window.addEventListener('blur', () => { held.clear(); running = false; });
  target.addEventListener('pointerdown', () => { actions |= ACTION_CONFIRM; });

  return {
    vector() {
      let x = 0, y = 0;
      for (const code of held) {
        if (code === 'ArrowLeft' || code === 'KeyA') x -= 1;
        else if (code === 'ArrowRight' || code === 'KeyD') x += 1;
        else if (code === 'ArrowUp' || code === 'KeyW') y -= 1;
        else if (code === 'ArrowDown' || code === 'KeyS') y += 1;
      }
      return { x, y };
    },
    isRunning() { return running; },
    takeActions() { const taken = actions; actions = 0; return taken; },
  };
}

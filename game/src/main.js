// Boot and the one loop: fixed 1/60s steps, camera rendering. Screens: title,
// play, paused, win, over. ?seed=N fixes the world; ?shot=start|play|end stages
// a scene, paints twice, and sets window.__shotReady for screenshots.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_WIN, EVENT_OVER } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_INTERACT, ACTION_HELP, createInput } from './input.js';
import { createRenderer, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_TITLE, SCREEN_WIN, SCREEN_OVER } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.distance === 'number' ? parsed : null;
  } catch { return null; }
}
function saveBest() {
  try { window.localStorage.setItem(BEST_KEY, JSON.stringify({ distance: world.state.distance, elapsed: world.state.elapsed })); } catch { /* private windows */ }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  const announce = (m) => { status.textContent = m; };

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Ashfall Frontier. Find 3 relics, return to the Beacon Tower.');
  }
  function finishGame(win) {
    screen = win ? SCREEN_WIN : SCREEN_OVER;
    if (win && (!best || world.state.distance > best.distance)) { best = { distance: world.state.distance, elapsed: world.state.elapsed }; saveBest(); }
    announce(win ? 'Frontier saved!' : 'Lost to the ash.');
  }
  // Controls help (H): pause the run and announce the full control set
  // through the live region, so keyboard-only and screen-reader players can
  // re-learn the game without leaving the world. H again resumes play.
  const HELP_TEXT = 'Controls: WASD / arrows move, Shift run, E or F interact / mount or dismount the cart, P or Esc pause, H help, Space or click confirm. Find 3 relic shrines, return them to the Beacon Tower, then survive the hound pack for 20 seconds.';
  let helpVisible = false;
  let frameActions = 0;
  function handleActions() {
    frameActions = input.takeActions();
    const actions = frameActions;
    if (actions & ACTION_HELP && screen === SCREEN_PLAY) {
      helpVisible = !helpVisible;
      if (helpVisible) { screen = SCREEN_PAUSED; announce(HELP_TEXT); }
      else { screen = SCREEN_PLAY; announce('Playing.'); }
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
    else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      const vec = input.vector();
      let interactPending = (frameActions & ACTION_INTERACT) !== 0;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        const flags = (input.isRunning() ? 1 : 0) | (interactPending ? 2 : 0);
        interactPending = false;
        const events = world.step(STEP, vec, flags);
        accumulator -= STEP;
        if (events & EVENT_WIN) finishGame(true);
        else if (events & EVENT_OVER) finishGame(false);
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
  });
  announce('Ashfall Frontier. Press Space or click to set out.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

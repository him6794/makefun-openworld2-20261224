// Screenshot scenes behind ?shot=start|play|end (with &seed=N). Play stages a
// real drive: mount the cart, then steer toward the revealed shrine for up to
// 45s of game time. End stages a finished run. Same seed -> same frame.
import { STEP } from './config.js';
import { FLAG_INTERACT } from './world.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_WIN } from './render.js';

const PLAY_LIMIT_SECONDS = 45;

function steerTo(state, tx, ty) {
  const dx = tx - state.player.x, dy = ty - state.player.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d };
}

export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    // Mount the cart, then drive at the revealed shrine.
    world.teleport(world.state.cart.x, world.state.cart.y);
    world.step(STEP, { x: 0, y: 0 }, FLAG_INTERACT);
    const target = world.state.shrines.find((s) => s.revealed && !s.taken) ?? world.state.shrines[0];
    for (let i = 0; i < PLAY_LIMIT_SECONDS / STEP; i++) {
      if (world.state.over) break;
      const s = world.state.shrines.find((sh) => sh.revealed && !sh.taken);
      if (!s) break;
      world.step(STEP, steerTo(world.state, s.x, s.y), 0);
      if (Math.hypot(world.state.player.x - s.x, world.state.player.y - s.y) < 44) {
        world.step(STEP, { x: 0, y: 0 }, FLAG_INTERACT);
        break;
      }
    }
    // Then drive on toward the Beacon so the frame shows travel, not a
    // parked cart: up to 10 s of game time, stopping if the run ends.
    for (let i = 0; i < 10 / STEP; i++) {
      if (world.state.over) break;
      world.step(STEP, steerTo(world.state, world.beacon.x, world.beacon.y), 0);
    }
    return { screen: SCREEN_PLAY, best: null };
  }
  if (name === 'end') {
    // A finished run: relics in, escape survived, hounds still on screen.
    world.winNow();
    world.state.elapsed = 487;
    world.state.distance = 12340;
    world.state.rumoursHeard = 3;
    world.state.player.x = world.beacon.x + 120;
    world.state.player.y = world.beacon.y;
    world.state.hounds = [
      { x: world.beacon.x + 200, y: world.beacon.y - 80, cd: 0, wobble: 1 },
      { x: world.beacon.x - 60, y: world.beacon.y + 140, cd: 0, wobble: 2 },
    ];
    world.step(STEP, { x: 0, y: 0 }, 0); // marks visited tiles so minimap shows terrain
    return { screen: SCREEN_WIN, best: null };
  }
  // start: title over the live world (a few harmless steps to mark fog).
  for (let i = 0; i < 5; i++) world.step(STEP, { x: 0, y: 0 }, 0);
  return { screen: SCREEN_TITLE, best: null };
}

// Staging metadata for the screenshot helpers: what each ?shot scene is
// meant to show, so a maker (or a future automated capture) can verify at a
// glance that the frame actually contains its subject before saving it.
export function describeShot(name) {
  switch (name) {
    case 'play':
      return { screen: 'play', expect: ['player on foot or cart', 'minimap with fog of war', 'HUD with relic progress'], seedSensitive: true };
    case 'start':
      return { screen: 'title', expect: ['title panel over the live world', 'controls listed'], seedSensitive: false };
    case 'end':
      return { screen: 'win', expect: ['win panel', 'hound pack near the Beacon'], seedSensitive: true };
    default:
      return { screen: 'unknown', expect: [], seedSensitive: false };
  }
}

// Whether a staged scene is worth saving: the play scene must show the
// player moving through terrain (visited tiles beyond the spawn area) and
// the end scene must be a real win. Guards against capturing a blank frame
// if the drive loop stalled before any world was explored.
export function shotLooksGood(name, world) {
  if (name === 'play') {
    let visited = 0;
    for (let i = 0; i < world.state.visited.length; i++) if (world.state.visited[i]) visited++;
    return visited > 40;
  }
  if (name === 'end') return world.state.won === true;
  return true;
}

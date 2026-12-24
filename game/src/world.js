// Ashfall Frontier rules: no drawing, no browser. A 6000x6000 seeded world of
// terrain tiles, roads joining landmarks, 3 relic shrines, NPC rumours, a cart,
// roaming ash hounds and an escape timer. step(dt, vec, flags) advances one
// fixed step; vec is {x, y} in -1..1 (diagonal normalised), flags is a bit mask.
import { WORLD, TILE, PLAYER, CART, GAME, ATMOSPHERE, compassWord } from './config.js';

export const FLAG_RUN = 1;
export const FLAG_INTERACT = 2;
export const EVENT_COLLECT = 1;
export const EVENT_DEPOSIT = 2;
export const EVENT_RUMOR = 4;
export const EVENT_MOUNT = 8;
export const EVENT_ESCAPE_START = 16;
export const EVENT_WIN = 32;
export const EVENT_OVER = 64;
export const EVENT_HOUND = 128;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Seeded blobs: scatter circular patches of a terrain type.
function paintBlobs(grid, random, count, type, minR, maxR, keepClear) {
  for (let i = 0; i < count; i++) {
    const cx = 20 + random() * (WORLD.grid - 40);
    const cy = 20 + random() * (WORLD.grid - 40);
    const r = minR + random() * (maxR - minR);
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || y < 0 || x >= WORLD.grid || y >= WORLD.grid) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && !keepClear(x, y)) grid[y * WORLD.grid + x] = type;
      }
    }
  }
}

function carveRoad(grid, ax, ay, bx, by) {
  // Bresenham-ish line, 1 tile wide, then clear a 1-tile apron so roads stay drivable.
  let x = Math.round(ax / WORLD.tile), y = Math.round(ay / WORLD.tile);
  const tx = Math.round(bx / WORLD.tile), ty = Math.round(by / WORLD.tile);
  const dx = Math.abs(tx - x), dy = Math.abs(ty - y);
  const sx = x < tx ? 1 : -1, sy = y < ty ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    if (x >= 0 && y >= 0 && x < WORLD.grid && y < WORLD.grid) grid[y * WORLD.grid + x] = TILE.ROAD;
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}

export function createWorld(random) {
  const grid = new Uint8Array(WORLD.grid * WORLD.grid); // all GRASS
  // Landmark positions: Beacon near centre-west, others spread out.
  const beacon = { x: 900, y: 3000, kind: 'beacon', name: 'Beacon Tower' };
  const landmarks = [
    beacon,
    { x: 4700, y: 900, kind: 'mine', name: 'Mine Shaft' },
    { x: 4800, y: 4800, kind: 'chapel', name: 'Sunken Chapel' },
    { x: 900, y: 5200, kind: 'ferry', name: 'Old Ferry Bridge' },
    { x: 3000, y: 3000, kind: 'tower', name: 'Watchtower' },
  ];
  const shrines = [
    { x: 5200, y: 2800, kind: 'shrine', name: 'Shrine of Embers', taken: false, revealed: false },
    { x: 1500, y: 900, kind: 'shrine', name: 'Shrine of Tides', taken: false, revealed: false },
    { x: 2800, y: 5400, kind: 'shrine', name: 'Shrine of Ash', taken: false, revealed: false },
  ];
  const npcSpots = [
    { x: 1100, y: 2900, name: 'Mara, the courier' },
    { x: 4600, y: 1100, name: 'Old Pell, miner' },
    { x: 4700, y: 4700, name: 'Sister Ila, chapel keeper' },
    { x: 1100, y: 5100, name: 'Ferryman Bo' },
  ];

  // Terrain: lakes, forests, rock, desert — kept off landmarks/shrines/spawn.
  const keepClear = (tx, ty) => {
    const px = (tx + 0.5) * WORLD.tile, py = (ty + 0.5) * WORLD.tile;
    for (const p of [...landmarks, ...shrines, { x: beacon.x + 120, y: beacon.y }]) {
      if (Math.hypot(px - p.x, py - p.y) < 180) return true;
    }
    return false;
  };
  paintBlobs(grid, random, 9, TILE.WATER, 6, 14, keepClear);
  paintBlobs(grid, random, 26, TILE.FOREST, 4, 11, keepClear);
  paintBlobs(grid, random, 8, TILE.ROCK, 3, 8, keepClear);
  paintBlobs(grid, random, 6, TILE.DESERT, 5, 12, keepClear);
  // Roads: Beacon -> every landmark, plus a ring road between the three far ones.
  for (const lm of landmarks.slice(1)) carveRoad(grid, beacon.x, beacon.y, lm.x, lm.y);
  carveRoad(grid, landmarks[1].x, landmarks[1].y, landmarks[2].x, landmarks[2].y);
  carveRoad(grid, landmarks[2].x, landmarks[2].y, landmarks[3].x, landmarks[3].y);
  // Clear the spawn pad around the Beacon and cart start.
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
    const tx = Math.floor(beacon.x / WORLD.tile) + x, ty = Math.floor(beacon.y / WORLD.tile) + y;
    if (tx >= 0 && ty >= 0 && tx < WORLD.grid && ty < WORLD.grid) grid[ty * WORLD.grid + tx] = TILE.GRASS;
  }

  const state = {
    grid, landmarks, shrines,
    player: { x: beacon.x + 140, y: beacon.y + 40, hp: PLAYER.hpMax, stamina: PLAYER.staminaMax, onCart: false, facing: 1 },
    cart: { x: beacon.x + 220, y: beacon.y + 40 },
    hounds: [], npcs: [],
    relics: 0, revealed: 0, rumoursHeard: 0,
    escaping: false, escapeLeft: 0, won: false, over: false,
    elapsed: 0, distance: 0, kills: 0, houndTimer: 0, message: '', messageTimer: 0,
    visited: new Uint8Array(WORLD.grid * WORLD.grid),
  };

  function tileAt(x, y) {
    const tx = Math.floor(x / WORLD.tile), ty = Math.floor(y / WORLD.tile);
    if (tx < 0 || ty < 0 || tx >= WORLD.grid || ty >= WORLD.grid) return TILE.ROCK; // world edge acts as cliff
    return grid[ty * WORLD.grid + tx];
  }
  function isBlocked(x, y) { const t = tileAt(x, y); return t === TILE.WATER || t === TILE.ROCK; }
  function speedFactor(x, y) {
    const t = tileAt(x, y);
    if (state.player.onCart) {
      if (t === TILE.ROAD) return CART.roadSpeed / CART.baseSpeed;
      if (t === TILE.FOREST) return CART.forestFactor;
      if (t === TILE.DESERT) return CART.desertFactor;
      return 1;
    }
    if (t === TILE.FOREST) return PLAYER.forestFactor;
    if (t === TILE.DESERT) return PLAYER.desertFactor;
    if (t === TILE.ROAD) return 1.15;
    return 1;
  }
  function near(x, y, r) { return Math.hypot(state.player.x - x, state.player.y - y) <= r; }
  function say(msg) { state.message = msg; state.messageTimer = 4; }
  function revealOne() {
    const hidden = state.shrines.filter((s) => !s.taken && !s.revealed);
    if (!hidden.length) return null;
    const pick = hidden[Math.floor(random() * hidden.length)];
    pick.revealed = true; state.revealed++;
    return pick;
  }

  function reset() {
    state.player = { x: beacon.x + 140, y: beacon.y + 40, hp: PLAYER.hpMax, stamina: PLAYER.staminaMax, onCart: false, facing: 1 };
    state.cart = { x: beacon.x + 220, y: beacon.y + 40 };
    state.hounds = []; state.relics = 0; state.revealed = 0; state.rumoursHeard = 0;
    state.escaping = false; state.escapeLeft = 0; state.won = false; state.over = false;
    state.elapsed = 0; state.distance = 0; state.kills = 0; state.houndTimer = 0;
    state.message = ''; state.messageTimer = 0; state.visited.fill(0);
    for (const s of state.shrines) { s.taken = false; s.revealed = false; }
    // First shrine is rumoured at spawn so the objective is always actionable.
    const first = state.shrines[0]; first.revealed = true; state.revealed = 1;
    state.npcs = npcSpots.map((n, i) => ({ ...n, x: n.x, y: n.y, seed: random() * Math.PI * 2, phase: i * 1.7 }));
  }

  function interact() {
    let events = 0;
    const p = state.player;
    if (p.onCart) { // dismount
      p.onCart = false; state.cart.x = p.x + 30; state.cart.y = p.y;
      say('Dismounted. The cart waits here.'); events |= EVENT_MOUNT; return events;
    }
    if (near(state.cart.x, state.cart.y, CART.mountRadius)) {
      p.onCart = true; say('Mounted the cart. Roads are fast; off-road is slow.'); events |= EVENT_MOUNT; return events;
    }
    for (const s of state.shrines) {
      if (!s.taken && near(s.x, s.y, GAME.shrineRadius)) {
        s.taken = true; state.relics++; events |= EVENT_COLLECT;
        say(`Relic recovered (${state.relics}/${GAME.relicCount}). Return it to the Beacon Tower.`);
        if (state.relics === GAME.relicCount) say('All relics recovered! Return to the Beacon Tower and press E.');
        return events;
      }
    }
    for (const n of state.npcs) {
      if (near(n.x, n.y, GAME.rumorRadius)) {
        state.rumoursHeard++;
        const found = revealOne();
        say(found ? `${n.name}: "I heard the ${found.name} glitters near ${Math.round(found.x)}, ${Math.round(found.y)} — watch the minimap."` : `${n.name}: "No more rumours, traveller. The map is yours now."`);
        events |= EVENT_RUMOR; return events;
      }
    }
    if (near(beacon.x, beacon.y, GAME.beaconRadius)) {
      if (state.relics >= GAME.relicCount && !state.escaping && !state.won) {
        state.escaping = true; state.escapeLeft = GAME.escapeSeconds; events |= EVENT_ESCAPE_START;
        say('Relics deposited! Ash hounds are coming — survive the escape!');
      } else {
        say(state.relics === 0 ? 'Beacon Tower. Find 3 relics (minimap shows revealed shrines).' : `Beacon Tower: ${state.relics}/${GAME.relicCount} relics deposited so far.`);
      }
    }
    return events;
  }

  function step(dt, vec, flags = 0) {
    let events = 0;
    if (state.won || state.over) return events;
    state.elapsed += dt;
    if (state.messageTimer > 0) state.messageTimer = Math.max(0, state.messageTimer - dt);

    // Movement: axis-separated so sliding along water/rock edges works.
    const len = Math.hypot(vec.x, vec.y) || 1;
    let mx = vec.x / len, my = vec.y / len;
    const running = (flags & FLAG_RUN) && !state.player.onCart && state.player.stamina > 1;
    let speed = state.player.onCart ? CART.baseSpeed : (running ? PLAYER.runSpeed : PLAYER.footSpeed);
    speed *= speedFactor(state.player.x, state.player.y);
    const p = state.player;
    const prevX = p.x, prevY = p.y;
    const nx = clamp(p.x + mx * speed * dt, 14, WORLD.size - 14);
    if (!isBlocked(nx, p.y)) p.x = nx;
    const ny = clamp(p.y + my * speed * dt, 14, WORLD.size - 14);
    if (!isBlocked(p.x, ny)) p.y = ny;
    if (p.x !== prevX || p.y !== prevY) {
      state.distance += Math.hypot(p.x - prevX, p.y - prevY);
      if (mx !== 0) p.facing = mx > 0 ? 1 : -1;
      if (p.onCart) { state.cart.x = p.x; state.cart.y = p.y; }
    }
    if (running && (mx || my)) state.player.stamina = Math.max(0, state.player.stamina - PLAYER.staminaDrain * dt);
    else state.player.stamina = Math.min(PLAYER.staminaMax, state.player.stamina + PLAYER.staminaRegen * dt);
    if (flags & FLAG_INTERACT) events |= interact();

    // Healing at landmarks (not the Beacon while escaping).
    if (!state.escaping && state.player.hp < PLAYER.hpMax) {
      for (const lm of state.landmarks) if (near(lm.x, lm.y, GAME.landmarkHealRadius)) { state.player.hp = Math.min(PLAYER.hpMax, state.player.hp + PLAYER.healPerSecond * dt); break; }
    }

    // Hounds: wander during exploration; hunt during escape.
    if (state.escaping) {
      state.houndTimer -= dt;
      if (state.houndTimer <= 0) {
        state.houndTimer = GAME.houndSpawnInterval;
        const a = random() * Math.PI * 2, d = 420 + random() * 120;
        state.hounds.push({ x: clamp(p.x + Math.cos(a) * d, 20, WORLD.size - 20), y: clamp(p.y + Math.sin(a) * d, 20, WORLD.size - 20), cd: 0, wobble: random() * Math.PI * 2 });
      }
      state.escapeLeft -= dt;
      if (state.escapeLeft <= 0) { state.won = true; events |= EVENT_WIN; }
    }
    for (let i = state.hounds.length - 1; i >= 0; i--) {
      const h = state.hounds[i];
      h.wobble += dt * 3;
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1;
      const hx = clamp(h.x + (dx / d * GAME.houndSpeed + Math.cos(h.wobble) * 30) * dt, 14, WORLD.size - 14);
      if (!isBlocked(hx, h.y)) h.x = hx;
      const hy = clamp(h.y + (dy / d * GAME.houndSpeed + Math.sin(h.wobble) * 30) * dt, 14, WORLD.size - 14);
      if (!isBlocked(h.x, hy)) h.y = hy;
      h.cd = Math.max(0, h.cd - dt);
      if (d < 30 && h.cd === 0) { p.hp -= PLAYER.houndDamage; h.cd = GAME.houndTouchCd; events |= EVENT_HOUND; if (p.hp <= 0) { p.hp = 0; state.over = true; events |= EVENT_OVER; } }
    }
    // NPCs drift a little around their spot.
    for (const n of state.npcs) {
      const tx = n.x + Math.cos(state.elapsed * 0.3 + n.phase) * 40, ty = n.y + Math.sin(state.elapsed * 0.23 + n.phase) * 40;
      if (!isBlocked(tx, n.y)) n.x += (tx - n.x) * dt * 0.5;
      if (!isBlocked(n.x, ty)) n.y += (ty - n.y) * dt * 0.5;
    }
    // Fog-of-war: mark visited tiles around the player.
    const cx = Math.floor(p.x / WORLD.tile), cy = Math.floor(p.y / WORLD.tile);
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const tx = cx + x, ty = cy + y;
      if (tx >= 0 && ty >= 0 && tx < WORLD.grid && ty < WORLD.grid) state.visited[ty * WORLD.grid + tx] = 1;
    }
    return events;
  }

  // Test / screenshot helpers (not used by gameplay input).
  const teleport = (x, y) => { state.player.x = x; state.player.y = y; if (state.player.onCart) { state.cart.x = x; state.cart.y = y; } };
  const winNow = () => { state.won = true; state.relics = GAME.relicCount; for (const s of state.shrines) s.taken = true; };

  // --- Post-open helpers: guidance queries the HUD and NPC rumours use ---
  // Distance from a point to the Beacon Tower (the return objective).
  const distanceToBeacon = (x, y) => Math.hypot(beacon.x - x, beacon.y - y);
  // Nearest landmark (tower, shrine, road junction) to a point, with its
  // bearing, so rumours and the objective cue can name a real place instead
  // of a bare coordinate.
  function nearestLandmark(x, y) {
    let best = null;
    for (const landmark of landmarks) {
      const d = Math.hypot(landmark.x - x, landmark.y - y);
      if (!best || d < best.distance) best = { ...landmark, distance: d, bearing: Math.atan2(landmark.y - y, landmark.x - x) };
    }
    return best;
  }
  // Nearest untaken shrine to the player, or null when all relics are held.
  // The HUD uses it to decide whether a direction cue is worth showing.
  function nearestUntakenShrine() {
    let best = null;
    for (const shrine of shrines) {
      if (shrine.taken) continue;
      const d = Math.hypot(shrine.x - state.player.x, shrine.y - state.player.y);
      if (!best || d < best.distance) best = { ...shrine, distance: d, bearing: Math.atan2(shrine.y - state.player.y, shrine.x - state.player.x) };
    }
    return best;
  }
  // Rumour text for an NPC at (npcX, npcY): names a direction only when the
  // player is close enough to the nearest unrevealed relic (see
  // ATMOSPHERE.rumourDirectionRadius); otherwise it stays deliberately vague,
  // so talking to NPCs rewards travel instead of giving the map away.
  function rumourFor(npcX, npcY) {
    const target = nearestUntakenShrine();
    if (!target) return 'You have every relic, friend. The Beacon waits.';
    if (target.distance <= ATMOSPHERE.rumourDirectionRadius) {
      return `I saw a shrine ${compassWord(target.bearing)} of here, not far. Follow the road.`;
    }
    return ATMOSPHERE.rumourVagueText;
  }
  // One-line world summary for debugging and for the win screen: how far
  // the player has travelled, what fraction of the map is visited, and what
  // remains. Purely read-only; never mutates state.
  function worldSummary() {
    let visited = 0;
    for (let i = 0; i < state.visited.length; i++) if (state.visited[i]) visited++;
    return {
      relics: state.relics,
      relicCount: GAME.relicCount,
      distance: Math.round(state.distance),
      elapsedSeconds: Math.floor(state.elapsed),
      visitedFraction: visited / state.visited.length,
      distanceToBeacon: Math.round(distanceToBeacon(state.player.x, state.player.y)),
      nearestShrineDistance: nearestUntakenShrine()?.distance ?? 0,
    };
  }

  // Structured expedition guide: one object describing what the player
  // should do next, in terms the HUD (and a future text mode) can render
  // without re-deriving the rules. Phases, in order: find a revealed
  // shrine, ask NPCs for a rumour when none is revealed, return every
  // relic to the Beacon, then survive the escape. Each phase carries the
  // target position and a human sentence, so callers never guess.
  function expeditionGuide() {
    if (state.won) return { phase: 'won', target: null, text: 'Frontier saved. Thank you for playing.' };
    if (state.over) return { phase: 'over', target: null, text: 'Lost to the ash. Set out again when ready.' };
    if (state.escaping) {
      return { phase: 'escape', target: null, text: `Survive ${Math.ceil(state.escapeLeft)}s — outrun the hound pack!` };
    }
    if (state.relics >= GAME.relicCount) {
      return { phase: 'return', target: { x: beacon.x, y: beacon.y }, distance: Math.round(distanceToBeacon(state.player.x, state.player.y)), text: 'All relics held. Return to the Beacon Tower and press E.' };
    }
    const revealed = nearestUntakenShrine();
    if (revealed && revealed.revealed) {
      return { phase: 'shrine', target: { x: revealed.x, y: revealed.y }, distance: Math.round(revealed.distance), text: `A revealed shrine lies ${compassWord(revealed.bearing)} (${Math.round(revealed.distance)}m). Follow the road.` };
    }
    const nearestNpc = state.npcs
      .map((npc) => ({ ...npc, distance: Math.hypot(npc.x - state.player.x, npc.y - state.player.y) }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (nearestNpc) {
      return { phase: 'rumour', target: { x: nearestNpc.x, y: nearestNpc.y }, distance: Math.round(nearestNpc.distance), text: `No shrine revealed yet. Talk to ${nearestNpc.name} (${Math.round(nearestNpc.distance)}m) for a rumour.` };
    }
    return { phase: 'explore', target: null, text: 'Explore the roads. Landmarks and NPCs reveal shrines.' };
  }

  reset();
  return { state, reset, step, teleport, winNow, tileAt, isBlocked, beacon, landmarks, shrines, distanceToBeacon, nearestLandmark, nearestUntakenShrine, rumourFor, worldSummary, expeditionGuide };
}

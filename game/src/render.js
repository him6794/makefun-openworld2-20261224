// Drawing only: world state + screen in, pixels out. Camera follows the player
// into the 6000x6000 world; only visible tiles are drawn. Minimap is a cached
// fog-of-war render, refreshed only when new tiles are visited.
import { VIEW, WORLD, TILE, PALETTE, FONT, GAME, ATMOSPHERE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_OVER = 'over';

function tileHash(tx, ty) {
  let h = (tx * 374761393 + ty * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const TILE_COLORS = {
  [TILE.GRASS]: [PALETTE.grass, PALETTE.grassAlt],
  [TILE.FOREST]: [PALETTE.forest, PALETTE.forestAlt],
  [TILE.WATER]: [PALETTE.water, PALETTE.waterAlt],
  [TILE.ROCK]: [PALETTE.rock, PALETTE.rockAlt],
  [TILE.DESERT]: [PALETTE.desert, PALETTE.desertAlt],
  [TILE.ROAD]: [PALETTE.road, PALETTE.roadAlt],
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let minimapCache = null;      // offscreen canvas, WORLD.grid x WORLD.grid
  let minimapStamp = -1;        // visited-count when cache was built
  let lastVisitedCount = -1;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function text(value, x, y, size, color, align = 'left', baseline = 'alphabetic') {
    ctx.font = `${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(value, x, y);
  }

  function drawTerrain(state, camX, camY) {
    const t0x = Math.max(0, Math.floor(camX / WORLD.tile));
    const t0y = Math.max(0, Math.floor(camY / WORLD.tile));
    const t1x = Math.min(WORLD.grid - 1, Math.ceil((camX + VIEW.width) / WORLD.tile));
    const t1y = Math.min(WORLD.grid - 1, Math.ceil((camY + VIEW.height) / WORLD.tile));
    for (let ty = t0y; ty <= t1y; ty++) {
      for (let tx = t0x; tx <= t1x; tx++) {
        const colors = TILE_COLORS[state.grid[ty * WORLD.grid + tx]];
        ctx.fillStyle = colors[tileHash(tx, ty) > 0.5 ? 1 : 0];
        ctx.fillRect(tx * WORLD.tile - camX, ty * WORLD.tile - camY, WORLD.tile, WORLD.tile);
      }
    }
    // World border
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.strokeRect(-camX, -camY, WORLD.size, WORLD.size);
  }

  function drawLandmark(lm, camX, camY) {
    const x = lm.x - camX, y = lm.y - camY;
    if (x < -120 || y < -120 || x > VIEW.width + 120 || y > VIEW.height + 120) return;
    ctx.fillStyle = PALETTE.landmark;
    ctx.fillRect(x - 34, y - 10, 68, 22); // base
    ctx.fillStyle = '#5d6b7d';
    ctx.fillRect(x - 12, y - 52, 24, 44); // tower/body
    if (lm.kind === 'beacon') {
      ctx.fillStyle = PALETTE.beacon;
      ctx.beginPath(); ctx.arc(x, y - 60, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.beacon; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, y - 52); ctx.lineTo(x, y - 24); ctx.stroke();
    } else if (lm.kind === 'mine') {
      ctx.fillStyle = '#3a3230'; ctx.fillRect(x - 30, y - 30, 60, 28);
      ctx.fillStyle = PALETTE.beacon; ctx.fillRect(x - 20, y - 22, 40, 8);
    } else if (lm.kind === 'chapel') {
      ctx.fillStyle = '#6d5a7a'; ctx.fillRect(x - 18, y - 44, 36, 42);
      ctx.fillStyle = '#e8d9a0'; ctx.fillRect(x - 3, y - 58, 6, 16); // cross
      ctx.fillRect(x - 8, y - 52, 16, 6);
    } else if (lm.kind === 'ferry') {
      ctx.fillStyle = '#8a6a42'; ctx.fillRect(x - 42, y - 8, 84, 14);
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x - 30, y - 8); ctx.lineTo(x - 30, y - 40); ctx.moveTo(x + 30, y - 8); ctx.lineTo(x + 30, y - 40); ctx.stroke();
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = `13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(lm.name, x, y - 66);
  }

  function drawShrine(s, camX, camY) {
    const x = s.x - camX, y = s.y - camY;
    if (x < -80 || y < -80 || x > VIEW.width + 80 || y > VIEW.height + 80) return;
    ctx.strokeStyle = PALETTE.shrine; ctx.lineWidth = 3;
    ctx.strokeRect(x - 16, y - 16, 32, 32);
    if (!s.taken) {
      ctx.fillStyle = PALETTE.relic;
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - 3, y - 3, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = PALETTE.shrine;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    }
    if (s.revealed) {
      ctx.fillStyle = PALETTE.text; ctx.font = `13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(s.name, x, y + 22);
    }
  }

  function drawEntities(state, camX, camY) {
    for (const lm of state.landmarks) drawLandmark(lm, camX, camY);
    for (const s of state.shrines) drawShrine(s, camX, camY);
    for (const n of state.npcs) {
      const x = n.x - camX, y = n.y - camY;
      if (x < -40 || y < -40 || x > VIEW.width + 40 || y > VIEW.height + 40) continue;
      ctx.fillStyle = PALETTE.npc;
      ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.text; ctx.font = `12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(n.name, x, y - 14);
    }
    for (const h of state.hounds) {
      const x = h.x - camX, y = h.y - camY;
      if (x < -40 || y < -40 || x > VIEW.width + 40 || y > VIEW.height + 40) continue;
      ctx.fillStyle = PALETTE.hound;
      ctx.beginPath(); ctx.ellipse(x, y, 16, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 14, y - 6, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(x + 16, y - 9, 4, 4);
    }
    if (!state.player.onCart) {
      const x = state.cart.x - camX, y = state.cart.y - camY;
      if (x > -60 && y > -60 && x < VIEW.width + 60 && y < VIEW.height + 60) {
        ctx.fillStyle = PALETTE.cart; ctx.fillRect(x - 22, y - 10, 44, 20);
        ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x - 13, y + 11, 6, 0, Math.PI * 2); ctx.arc(x + 13, y + 11, 6, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Player
    const px = state.player.x - camX, py = state.player.y - camY;
    if (state.player.onCart) {
      ctx.fillStyle = PALETTE.cart; ctx.fillRect(px - 24, py - 12, 48, 24);
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(px - 14, py + 13, 7, 0, Math.PI * 2); ctx.arc(px + 14, py + 13, 7, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = state.player.stamina <= 1 ? PALETTE.bad : PALETTE.player;
      ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(px + state.player.facing * 6, py - 3, 4, 0, Math.PI * 2); ctx.fill(); // face
    }
  }

  function visitedCount(state) {
    let n = 0; for (const v of state.visited) n += v; return n;
  }

  function buildMinimap(state) {
    if (!minimapCache) {
      minimapCache = document.createElement('canvas');
      minimapCache.width = WORLD.grid; minimapCache.height = WORLD.grid;
    }
    const mctx = minimapCache.getContext('2d');
    const img = mctx.createImageData(WORLD.grid, WORLD.grid);
    for (let i = 0; i < WORLD.grid * WORLD.grid; i++) {
      const d = i * 4;
      if (!state.visited[i]) { img.data[d] = 18; img.data[d + 1] = 20; img.data[d + 2] = 26; img.data[d + 3] = 255; continue; }
      const colors = TILE_COLORS[state.grid[i]];
      const hex = colors[0];
      img.data[d] = parseInt(hex.slice(1, 3), 16); img.data[d + 1] = parseInt(hex.slice(3, 5), 16); img.data[d + 2] = parseInt(hex.slice(5, 7), 16); img.data[d + 3] = 255;
    }
    mctx.putImageData(img, 0, 0);
    minimapStamp = visitedCount(state);
  }

  function drawMinimap(state) {
    const vc = visitedCount(state);
    if (minimapStamp !== vc) buildMinimap(state);
    const size = GAME.minimapSize, x0 = VIEW.width - size - 16, y0 = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x0 - 4, y0 - 4, size + 8, size + 8);
    ctx.drawImage(minimapCache, x0, y0, size, size);
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, size, size);
    const scale = size / WORLD.size;
    for (const lm of state.landmarks) {
      ctx.fillStyle = lm.kind === 'beacon' ? PALETTE.beacon : '#a8c8e8';
      ctx.fillRect(x0 + lm.x * scale - 2, y0 + lm.y * scale - 2, 4, 4);
    }
    for (const s of state.shrines) {
      if (s.revealed && !s.taken) {
        ctx.fillStyle = PALETTE.shrine;
        ctx.beginPath(); ctx.arc(x0 + s.x * scale, y0 + s.y * scale, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.fillStyle = PALETTE.player;
    ctx.beginPath(); ctx.arc(x0 + state.player.x * scale, y0 + state.player.y * scale, 4, 0, Math.PI * 2); ctx.fill();
    text('MINIMAP', x0, y0 + size + 16, 12, PALETTE.muted, 'left', 'top');
  }

  function bar(x, y, w, frac, fill, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, 14);
    ctx.fillStyle = fill; ctx.fillRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, frac)), 10);
    text(label, x + w + 8, y + 13, 14, PALETTE.text, 'left');
  }

  // Ambient ashfall: drifting particles derived purely from game elapsed
  // time (no stored particle array), so the same run always looks the same
  // and the screenshot helpers stay deterministic. Particles wrap across
  // the screen; alpha and size come from ATMOSPHERE in config.js.
  // Edge objective arrow: when the current objective (nearest revealed
  // untaken shrine, or the Beacon Tower once all relics are held) is off
  // screen, draw a pulsing arrow at the screen edge in its direction with
  // the remaining distance, so the player always knows where to head.
  // On-screen objectives get no arrow (drawShrine / drawLandmark already
  // label them), keeping the frame uncluttered when the goal is in view.
  function drawObjectiveArrow(state, camX, camY) {
    let target = null;
    let label = '';
    for (const shrine of state.shrines) {
      if (shrine.taken || !shrine.revealed) continue;
      const d = Math.hypot(shrine.x - state.player.x, shrine.y - state.player.y);
      if (!target || d < target.distance) target = { x: shrine.x, y: shrine.y, distance: d, name: shrine.name };
    }
    if (!target) {
      const beacon = state.landmarks.find((lm) => lm.kind === 'beacon');
      if (!beacon) return;
      target = { x: beacon.x, y: beacon.y, distance: Math.hypot(beacon.x - state.player.x, beacon.y - state.player.y), name: beacon.name };
      label = 'RETURN';
    }
    const sx = target.x - camX;
    const sy = target.y - camY;
    if (sx > -40 && sx < VIEW.width + 40 && sy > -40 && sy < VIEW.height + 40) return; // on screen already
    const angle = Math.atan2(target.y - state.player.y, target.x - state.player.x);
    const margin = 56;
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    // Clamp the arrow position to a rectangle inset by the margin, along
    // the ray from the screen centre toward the objective.
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let scale = Infinity;
    if (cos > 1e-6) scale = Math.min(scale, (VIEW.width / 2 - margin) / cos);
    if (cos < -1e-6) scale = Math.min(scale, (-VIEW.width / 2 + margin) / cos);
    if (sin > 1e-6) scale = Math.min(scale, (VIEW.height / 2 - margin) / sin);
    if (sin < -1e-6) scale = Math.min(scale, (-VIEW.height / 2 + margin) / sin);
    if (!Number.isFinite(scale)) return;
    const ax = cx + cos * scale;
    const ay = cy + sin * scale;
    const pulse = 0.6 + 0.4 * Math.sin(state.elapsed * 4);
    ctx.save();
    ctx.globalAlpha = 0.65 + 0.35 * pulse;
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = label ? PALETTE.beacon : PALETTE.shrine;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-14, -12);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-14, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = PALETTE.text;
    const caption = `${label ? label + ' — ' : ''}${target.name} · ${Math.round(target.distance)}m`;
    const labelY = ay > VIEW.height / 2 ? ay - 34 : ay + 18;
    ctx.fillText(caption, ax, labelY);
    ctx.restore();
  }

  // Landmark labels: name every landmark currently in view with its
  // distance from the player, so roads and ruins read as a route network
  // instead of anonymous icons. Shrines are labelled by drawShrine when
  // revealed; this covers the fixed landmarks (Beacon, Mine, Chapel,
  // Ferry, Watchtower) that anchor the world.
  function drawLandmarkLabels(state, camX, camY) {
    for (const lm of state.landmarks) {
      const x = lm.x - camX;
      const y = lm.y - camY;
      if (x < -120 || y < -60 || x > VIEW.width + 120 || y > VIEW.height + 60) continue;
      const distance = Math.round(Math.hypot(lm.x - state.player.x, lm.y - state.player.y));
      const caption = `${lm.name} · ${distance}m`;
      ctx.save();
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const width = ctx.measureText(caption).width + 12;
      ctx.fillStyle = 'rgba(10,12,16,0.65)';
      ctx.fillRect(x - width / 2, y - 34, width, 18);
      ctx.fillStyle = lm.kind === 'beacon' ? PALETTE.beacon : PALETTE.landmark;
      ctx.fillText(caption, x, y - 18);
      ctx.restore();
    }
  }

  function drawAshfall(state) {
    const cfg = ATMOSPHERE;
    const count = cfg.ashMaxParticles;
    const elapsed = state.elapsed;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const seedHash = tileHash(i * 7919 + 13, i * 104729 + 7);
      const life = cfg.ashMaxLifeSeconds;
      const age = ((elapsed * cfg.ashSpawnPerSecond + seedHash * life) % life) / life;
      const x = (((seedHash * VIEW.width + cfg.ashDriftX * elapsed) % VIEW.width) + VIEW.width) % VIEW.width;
      const y = (((seedHash * 977 + cfg.ashDriftY * elapsed * (0.6 + seedHash * 0.8)) % VIEW.height) + VIEW.height) % VIEW.height;
      const size = cfg.ashSizeMin + seedHash * (cfg.ashSizeMax - cfg.ashSizeMin);
      const alpha = cfg.ashAlphaMin + (1 - age) * (cfg.ashAlphaMax - cfg.ashAlphaMin);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(x, y, size, size);
    }
    ctx.restore();
  }

  // Hound warning cue: when a hound is close but not yet on the player, show
  // a short amber line under the HUD so danger is readable before contact.
  // Returns true when a cue was drawn (the caller may suppress duplicates).
  function drawHoundWarning(state) {
    if (!state.hounds) return false;
    let nearest = Infinity;
    for (const hound of state.hounds) {
      nearest = Math.min(nearest, Math.hypot(hound.x - state.player.x, hound.y - state.player.y));
    }
    if (nearest > ATMOSPHERE.houndWarningRange || nearest < 24) return false;
    text(ATMOSPHERE.houndWarningText, 24, 128, 13, PALETTE.beacon, 'left', 'top');
    return true;
  }

  function drawHud(state) {
    // Pulsing objective/danger vignette: red while HP is low, beacon-gold once
    // all relics are held (return to the Beacon Tower). Uses game elapsed
    // time so the pulse is deterministic within a run.
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 4);
    if (state.player.hp < 30 || state.relics >= GAME.relicCount) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      ctx.strokeStyle = state.player.hp < 30 ? PALETTE.bad : PALETTE.beacon;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIEW.width - 6, VIEW.height - 6);
      ctx.restore();
    }
    ctx.fillStyle = PALETTE.hudBg; ctx.fillRect(12, 12, 430, 112);
    text(`Ashfall Frontier — relics ${state.relics}/${GAME.relicCount}  revealed ${state.revealed}/${GAME.relicCount}`, 24, 32, 16, PALETTE.text, 'left', 'top');
    bar(24, 56, 180, state.player.hp / 100, state.player.hp < 30 ? PALETTE.bad : PALETTE.good, `HP ${Math.ceil(state.player.hp)}`);
    bar(24, 76, 180, state.player.stamina / 100, PALETTE.beacon, `Stamina ${Math.ceil(state.player.stamina)}`);
    if (state.escaping) text(`ESCAPE! Survive ${Math.ceil(state.escapeLeft)}s`, 24, 96, 18, PALETTE.bad, 'left', 'top');
    else if (state.relics >= GAME.relicCount) text('All relics! Return to Beacon Tower, press E.', 24, 96, 15, PALETTE.good, 'left', 'top');
    else text('Find relic shrines (minimap). Talk to NPCs for rumours. E = interact / cart.', 24, 96, 13, PALETTE.muted, 'left', 'top');
    if (state.player.onCart) text('ON CART — E to dismount', 24, 112, 14, PALETTE.cart, 'left', 'top');
    if (state.messageTimer > 0 && state.message) {
      ctx.fillStyle = PALETTE.hudBg; ctx.fillRect(VIEW.width / 2 - 460, VIEW.height - 64, 920, 34);
      text(state.message, VIEW.width / 2, VIEW.height - 47, 16, PALETTE.text, 'center', 'alphabetic');
    }
    text(`Time ${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}  Distance ${Math.round(state.distance)}m`, 16, VIEW.height - 14, 13, PALETTE.muted, 'left', 'alphabetic');
    drawAshfall(state);
    drawHoundWarning(state);
    drawMinimap(state);
  }

  function drawPanel(title, lines, prompt) {
    const width = 680, lineH = 32;
    const height = 150 + lines.length * lineH + 60;
    const x = (VIEW.width - width) / 2, y = (VIEW.height - height) / 2;
    ctx.fillStyle = 'rgba(10,12,16,0.88)'; ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = PALETTE.beacon; ctx.lineWidth = 2; ctx.strokeRect(x, y, width, height);
    text(title, VIEW.width / 2, y + 64, 40, PALETTE.beacon, 'center', 'alphabetic');
    lines.forEach((line, i) => text(line, VIEW.width / 2, y + 110 + i * lineH, 17, PALETTE.text, 'center', 'alphabetic'));
    if (prompt) text(prompt, VIEW.width / 2, y + height - 28, 20, PALETTE.good, 'center', 'alphabetic');
  }

  function draw(state, screen, best) {
    const ratio = window.devicePixelRatio || 1;
    const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    const ox = (canvas.width - VIEW.width * scale) / 2, oy = (canvas.height - VIEW.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    const camX = Math.max(0, Math.min(WORLD.size - VIEW.width, state.player.x - VIEW.width / 2));
    const camY = Math.max(0, Math.min(WORLD.size - VIEW.height, state.player.y - VIEW.height / 2));
    drawTerrain(state, camX, camY);
    drawEntities(state, camX, camY);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawLandmarkLabels(state, camX, camY);
      drawObjectiveArrow(state, camX, camY);
    }
    if (screen === SCREEN_TITLE) {
      drawPanel('ASHFALL FRONTIER', [
        'A 6000x6000 open world ash-covered and dangerous.',
        'Recover 3 relics from shrines, carry them back to the Beacon Tower,',
        'then survive the hound escape. On foot (WASD / arrows, Shift to run)',
        'or by cart (E to mount — fast on roads, slow off them).',
        'NPCs share rumours that reveal shrines on your minimap.',
        `Best run: ${best ? `${Math.round(best.distance)}m in ${Math.floor(best.elapsed / 60)}:${String(Math.floor(best.elapsed % 60)).padStart(2, '0')}` : 'none yet'}`,
      ], 'Press Space or click to set out');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', ['The ash waits for no one.'], 'Press P to resume');
    else if (screen === SCREEN_WIN) drawPanel('FRONTIER SAVED!', [
      `All 3 relics returned and the escape survived.`,
      `Time ${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}  Distance ${Math.round(state.distance)}m`,
      `Rumours heard: ${state.rumoursHeard}  Hounds faced: ${state.hounds.length}`,
    ], 'Press Space or click to play again');
    else if (screen === SCREEN_OVER) drawPanel('LOST TO THE ASH', [
      `You found ${state.relics}/${GAME.relicCount} relics in ${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}.`,
      `Distance ${Math.round(state.distance)}m. The Beacon still needs its relics.`,
    ], 'Press Space or click to try again');
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

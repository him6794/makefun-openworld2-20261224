// Ashfall Frontier tuning and colours. The logical view is a fixed 1280x720
// viewport into a 6000x6000 world; the renderer scales it to the window.
export const VIEW = { width: 1280, height: 720 };
export const WORLD = { size: 6000, tile: 30, grid: 200 }; // 200x200 tiles of 30px
export const STEP = 1 / 60;

export const TILE = { GRASS: 0, FOREST: 1, WATER: 2, ROCK: 3, DESERT: 4, ROAD: 5 };

export const PLAYER = {
  radius: 14,
  footSpeed: 230,        // px/s on grass
  runSpeed: 350,         // shift, drains stamina
  forestFactor: 0.65,    // on foot in forest
  desertFactor: 0.85,
  staminaMax: 100, staminaDrain: 28, staminaRegen: 18,
  hpMax: 100, houndDamage: 12, healPerSecond: 6, // at landmarks
};

export const CART = {
  radius: 20,
  baseSpeed: 330,        // off-road
  roadSpeed: 580,        // on road tiles
  forestFactor: 0.5,
  desertFactor: 0.8,
  mountRadius: 48,
};

export const GAME = {
  relicCount: 3,
  escapeSeconds: 20,     // survive after depositing all relics at the Beacon
  houndSpawnInterval: 2.2, houndSpeed: 165, houndTouchCd: 0.8,
  rumorRadius: 90, // travellers' rumours reveal relic sightings on the minimap sooner
  shrineRadius: 44,
  beaconRadius: 70,
  landmarkHealRadius: 90,
  minimapSize: 208,
};

export const PALETTE = {
  backdrop: '#0d0f14',
  grass: '#4a6b3a', grassAlt: '#446233', forest: '#2e4d28', forestAlt: '#274221',
  water: '#2f5d8a', waterAlt: '#2a5580', rock: '#7d7d85', rockAlt: '#74747c',
  desert: '#b89a5e', desertAlt: '#ac8e55', road: '#8a7a5e', roadAlt: '#837356',
  player: '#ffd23f', cart: '#e07b39', hound: '#c94f4f', npc: '#7fd4c1',
  shrine: '#b678e8', beacon: '#ffd23f', landmark: '#a8b8c8', relic: '#ffe98a',
  hudBg: 'rgba(10,12,16,0.72)', text: '#eef1f5', muted: '#aab3c0', good: '#7fe08a', bad: '#ff8a7a',
};
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'ashfall-frontier.best';

// Ambient atmosphere tuning (post-open addition): a slow ashfall drift that
// sells the "Ashfall" setting without hiding terrain. Kept in config so the
// renderer and the world agree on rates and the values can be tuned in one
// place. Particles are purely visual; they never affect gameplay state.
export const ATMOSPHERE = {
  // Ash particles: cap and spawn rate per second on a 1280x720 canvas.
  ashMaxParticles: 90,
  ashSpawnPerSecond: 22,
  ashDriftX: -14, // px/s horizontal drift (wind from the east)
  ashDriftY: 26, // px/s fall speed
  ashMaxLifeSeconds: 9,
  ashSizeMin: 1,
  ashSizeMax: 3,
  ashAlphaMin: 0.12,
  ashAlphaMax: 0.4,
  // Low-HP / all-relics vignette pulse (see render.js drawHud): the pulse
  // frequency in radians per game-second and the border thickness.
  vignettePulseRate: 4,
  vignetteBorderWidth: 6,
  vignetteAlphaMin: 0.35,
  vignetteAlphaMax: 0.8,
  // Hound pack pressure: how close a hound must be before its warning bark
  // (a short on-screen cue) shows, so the player reads danger before contact.
  houndWarningRange: 220,
  houndWarningText: 'Hounds closing in — run, or mount the cart.',
  // Rumour quality: NPC rumours name a cardinal direction only when the
  // player is inside this radius of the rumoured relic; farther away the
  // rumour stays vague ("somewhere in the ash"), rewarding travel.
  rumourDirectionRadius: 1200,
  rumourVagueText: 'Somewhere in the ash, friend. The roads know more than I do.',
};

// Direction words for rumours, shared by world.js (which picks the word from
// the bearing) and render.js (which shows it). Kept here so both files agree
// on the compass vocabulary instead of duplicating string literals.
export const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export function compassWord(angleRadians) {
  const sector = Math.floor((((angleRadians % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4) + 0.5) % 8;
  return COMPASS[sector];
}

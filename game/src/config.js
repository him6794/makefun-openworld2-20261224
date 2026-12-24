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

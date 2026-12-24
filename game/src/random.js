// Mulberry32 seeded RNG: same seed, same world.
//
// The helpers below build on the same generator so any consumer (world gen,
// rumour placement, ashfall staging) stays reproducible from one seed.
// `shuffle` is Fisher-Yates on a copy, `pick` returns one element, and
// `range` returns a float in [min, max). All three are pure in the RNG
// stream: calling them advances the generator exactly as a raw call would.
export function shuffleWith(random, items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export function pickWith(random, items) {
  if (!items.length) return undefined;
  return items[Math.floor(random() * items.length)];
}
export function rangeWith(random, min, max) {
  return min + random() * (max - min);
}
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

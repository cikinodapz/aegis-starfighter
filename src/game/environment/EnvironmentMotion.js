export function wrap(value, min, max) {
  const span = max - min;
  return min + ((value - min) % span + span) % span;
}

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

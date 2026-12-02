// A tiny seeded random source, so screenshot runs and replays can be
// reproduced exactly from a number in the URL. Mulberry32: small, fast,
// and good enough for spawn patterns and particle spray.

export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick one entry from a weighted table: [[weight, value], ...].
export function weighted(rng, table) {
  let total = 0;
  for (const [w] of table) total += w;
  let roll = rng() * total;
  for (const [w, value] of table) {
    roll -= w;
    if (roll <= 0) return value;
  }
  return table[table.length - 1][1];
}

export function range(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

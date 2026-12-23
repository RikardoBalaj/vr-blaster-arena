// Pure game rules: no Babylon, no DOM. Everything here is covered by `npm test`.
import { ELITE, WAVES } from "../config.js";

export const isBossWave = (wave) => wave > 0 && wave % WAVES.bossEvery === 0;

/** How many of each enemy a wave holds. One new threat is introduced per wave until wave 6. */
export function waveCounts(wave) {
  if (isBossWave(wave)) {
    const tier = wave / WAVES.bossEvery;
    return { boss: 1, rusher: 2 + tier, shooter: tier, stalker: tier - 1, sniper: 0, walker: 0 };
  }
  return {
    boss: 0,
    rusher: 3 + Math.round(wave * 0.9),
    shooter: wave >= 2 ? 1 + Math.floor((wave - 2) * 0.5) : 0,
    stalker: wave >= 3 ? 1 + Math.floor((wave - 3) * 0.6) : 0,
    sniper: wave >= 4 ? Math.min(3, 1 + Math.floor((wave - 4) / 3)) : 0,
    walker: wave >= 6 ? Math.min(4, Math.floor((wave - 4) / 2)) : 0,
  };
}

export function shuffle(list, random = Math.random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Spawn order for a wave: shuffled, but a boss always leads. Returns [{ kind, elite }]. */
export function composeWave(wave, random = Math.random) {
  const { boss, ...rest } = waveCounts(wave);
  const kinds = Object.entries(rest).flatMap(([kind, count]) => Array(count).fill(kind));
  const queue = shuffle(kinds, random).map((kind) => ({
    kind,
    elite: wave >= ELITE.fromWave && random() < ELITE.chance,
  }));
  if (boss) queue.unshift({ kind: "boss", elite: false });
  return queue;
}

export function rank(wave, accuracy) {
  const value = wave + (accuracy >= 0.6 ? 1 : 0);
  if (value >= 15) return "S";
  if (value >= 10) return "A";
  if (value >= 7) return "B";
  if (value >= 4) return "C";
  return "D";
}

/** Inserts a run into the top-five table. `place` is its 0-based position, or -1 if it didn't make it. */
export function insertScore(table, entry, size = 5) {
  const list = [...table, entry].sort((a, b) => b.score - a.score).slice(0, size);
  return { list, place: list.indexOf(entry) };
}

/** Distance along a ray (unit direction) to a sphere, or null if it misses. Starts inside count as 0. */
export function raySphere(o, d, c, r) {
  const x = c.x - o.x;
  const y = c.y - o.y;
  const z = c.z - o.z;
  const along = x * d.x + y * d.y + z * d.z;
  const distSq = x * x + y * y + z * z;
  const missSq = distSq - along * along;
  if (distSq <= r * r) return 0;
  if (along < 0 || missSq > r * r) return null;
  return along - Math.sqrt(r * r - missSq);
}

/** Shortest distance from point p to the segment a-b. */
export function distanceToSegment(p, a, b) {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const z = b.z - a.z;
  const lengthSq = Math.max(x * x + y * y + z * z, 1e-9);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / lengthSq));
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t, p.z - a.z - z * t);
}

/** Wraps an angle to -PI..PI. */
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

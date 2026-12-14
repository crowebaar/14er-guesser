import type { Peak } from '../types';

/** Day 0 of the rotation. Changing this reshuffles every future puzzle. */
export const EPOCH = '2025-01-01';
const MS_PER_DAY = 86_400_000;

/** Local calendar date as YYYY-MM-DD (not UTC, so the puzzle flips at the player's midnight). */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Whole days between EPOCH and a YYYY-MM-DD key (DST-safe: both sides are UTC midnights). */
export function dayIndex(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  const [ey, em, ed] = EPOCH.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ey, em - 1, ed)) / MS_PER_DAY);
}

export function addDays(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + delta * MS_PER_DAY);
  return t.toISOString().slice(0, 10);
}

/** mulberry32 — small, fast, well-distributed 32-bit PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle driven by a seeded PRNG (returns a new array). */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const rand = mulberry32(seed);
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const SALT = 0x14e7;

/**
 * Permutation for one full cycle. Every peak appears exactly once per cycle;
 * if a new cycle would open with the peak that closed the previous one, the
 * first two entries are swapped so no peak repeats on consecutive days.
 */
function cycleOrder(peaks: readonly Peak[], cycle: number): Peak[] {
  const base = peaks.slice().sort((a, b) => a.id.localeCompare(b.id));
  const order = seededShuffle(base, (cycle * 0x9e3779b1) ^ SALT);
  if (cycle > 0 && order.length > 1) {
    const prevLast = seededShuffle(base, ((cycle - 1) * 0x9e3779b1) ^ SALT).at(-1)!;
    if (order[0].id === prevLast.id) [order[0], order[1]] = [order[1], order[0]];
  }
  return order;
}

export function dailyPeak(peaks: readonly Peak[], key: string): Peak {
  const idx = dayIndex(key);
  const n = peaks.length;
  const cycle = Math.floor(idx / n);
  const pos = ((idx % n) + n) % n;
  return cycleOrder(peaks, cycle)[pos];
}

export function randomPeak(peaks: readonly Peak[], excludeId?: string): Peak {
  const pool = peaks.filter((p) => p.id !== excludeId);
  return pool[Math.floor(Math.random() * pool.length)];
}

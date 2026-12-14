import type { GameStatus } from '../types';
import { addDays, dayIndex } from './daily';
import { MAX_GUESSES } from './game';

const KEY = '14er-guesser:v1';
const KEEP_DAYS = 90;

export interface DailyRecord {
  peakId: string;
  guesses: string[];
  status: GameStatus;
}

export interface Stats {
  played: number;
  wins: number;
  currentStreak: number;
  maxStreak: number;
  /** Date of the last *completed* daily round; guards against double counting. */
  lastCompletedDate: string | null;
  lastWinDate: string | null;
  /** distribution[i] = wins in i+1 guesses. */
  distribution: number[];
}

export interface Persisted {
  version: 1;
  daily: Record<string, DailyRecord>;
  stats: Stats;
}

export const emptyStats = (): Stats => ({
  played: 0, wins: 0, currentStreak: 0, maxStreak: 0,
  lastCompletedDate: null, lastWinDate: null,
  distribution: Array(MAX_GUESSES).fill(0),
});

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // e.g. Safari private mode / disabled cookies
  }
}

export function load(): Persisted {
  const raw = storage()?.getItem(KEY);
  if (raw) {
    try {
      const p = JSON.parse(raw) as Persisted;
      if (p.version === 1 && p.daily && p.stats) {
        p.stats = { ...emptyStats(), ...p.stats };
        return p;
      }
    } catch { /* fall through to fresh state */ }
  }
  return { version: 1, daily: {}, stats: emptyStats() };
}

export function save(p: Persisted, today: string): void {
  const cutoff = dayIndex(today) - KEEP_DAYS;
  for (const k of Object.keys(p.daily)) if (dayIndex(k) < cutoff) delete p.daily[k];
  try {
    storage()?.setItem(KEY, JSON.stringify(p));
  } catch { /* quota / disabled: play continues without persistence */ }
}

/** Pure stats update for a finished daily round. Idempotent per date. */
export function recordCompletion(stats: Stats, date: string, won: boolean, guessCount: number): Stats {
  if (stats.lastCompletedDate === date) return stats;
  const s: Stats = { ...stats, distribution: stats.distribution.slice() };
  s.played += 1;
  s.lastCompletedDate = date;
  if (won) {
    s.wins += 1;
    s.distribution[guessCount - 1] += 1;
    s.currentStreak = s.lastWinDate === addDays(date, -1) ? s.currentStreak + 1 : 1;
    s.lastWinDate = date;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
  } else {
    s.currentStreak = 0;
  }
  return s;
}

/** A streak survives only if the last win was today or yesterday. */
export function effectiveStreak(stats: Stats, today: string): number {
  if (!stats.lastWinDate) return 0;
  return stats.lastWinDate === today || stats.lastWinDate === addDays(today, -1) ? stats.currentStreak : 0;
}

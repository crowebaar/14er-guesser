import type { Peak } from '../types';
import { normalize } from './search';

/** Words that don't identify a peak on their own ("Mount", "Peak", "North"…). */
const GENERIC = new Set(['mount', 'mountain', 'peak', 'point', 'the', 'of', 'north', 'south', 'n', 's']);

/** Distinctive phrases for a peak: its name and aliases with generic words removed. */
export function spoilerPhrases(peak: Peak): string[] {
  const out = new Set<string>();
  for (const n of [peak.name, ...peak.aliases]) {
    const phrase = normalize(n).split(' ').filter((w) => w && !GENERIC.has(w)).join(' ');
    if (phrase) out.add(phrase);
  }
  return [...out];
}

/**
 * True if a trail/road name would name the answer ("Longs Peak Trail", "Mount Elbert
 * Trail"). Whole-word match, so "Longmont Dam Road" is not a spoiler for Longs Peak.
 * It can't catch route nicknames that don't contain the peak's name (e.g. "Keyhole").
 */
export function isSpoilerName(name: string, peak: Peak, phrases = spoilerPhrases(peak)): boolean {
  const n = ` ${normalize(name)} `;
  return phrases.some((p) => n.includes(` ${p} `));
}

const KEEP_UPPER = new Set(['SWA', 'FS', 'NF', 'CR', 'US', 'CO', 'BLM', 'OHV', 'ATV', '4WD', 'II', 'III', 'IV', 'NFSR', 'FSR']);

/** USGS stores many names in ALL CAPS ("MT. ELBERT"); show them in title case ("Mt. Elbert"). */
export function displayName(name: string): string {
  if (name !== name.toUpperCase()) return name.replace(/\s+/g, ' ').trim();
  return name
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[a-z0-9]+/g, (w) => (KEEP_UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
}

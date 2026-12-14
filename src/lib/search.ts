import type { Peak } from '../types';

/** Lower-case, strip diacritics/punctuation, expand "mt" → "mount". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bmt\b/g, 'mount')
    .replace(/\bpk\b/g, 'peak')
    .trim();
}

export interface SearchHit {
  peak: Peak;
  /** The alias that matched, when the hit didn't come from the canonical name. */
  via?: string;
  score: number;
}

/** Rank: exact > prefix of full string > prefix of any word > substring. Name beats alias on ties. */
function scoreTerm(term: string, q: string): number {
  if (term === q) return 100;
  if (term.startsWith(q)) return 80;
  if (term.split(' ').some((w) => w.startsWith(q))) return 60;
  if (term.includes(q)) return 40;
  return 0;
}

export function searchPeaks(peaks: readonly Peak[], query: string, limit = 8): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const peak of peaks) {
    let best: SearchHit | null = null;
    const nameScore = scoreTerm(normalize(peak.name), q);
    if (nameScore) best = { peak, score: nameScore + 1 };
    for (const alias of peak.aliases) {
      const s = scoreTerm(normalize(alias), q);
      if (s && (!best || s > best.score)) best = { peak, via: alias, score: s };
    }
    if (best) hits.push(best);
  }
  return hits
    .sort((a, b) => b.score - a.score || a.peak.name.localeCompare(b.peak.name))
    .slice(0, limit);
}

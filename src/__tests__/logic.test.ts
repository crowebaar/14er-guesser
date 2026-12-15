import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import labelsRaw from '../data/labels.geojson?raw';
import { REVEAL, STAGES } from '../map/stages';
import { PEAKS, getPeak } from '../lib/peaks';
import { haversineMi, initialBearingDeg, toCompass, boundsAround } from '../lib/geo';
import { addDays, dailyPeak, dayIndex, seededShuffle, EPOCH } from '../lib/daily';
import { evaluateGuesses, stageFor } from '../lib/game';
import { searchPeaks, normalize } from '../lib/search';
import { emptyStats, recordCompletion, effectiveStreak } from '../lib/storage';
import { buildShareText } from '../lib/share';
import { displayName, isSpoilerName, spoilerPhrases } from '../lib/spoilers';

describe('data', () => {
  it('has all 58 Colorado 14ers with 53 ranked', () => {
    expect(PEAKS).toHaveLength(58);
    expect(PEAKS.filter((p) => p.ranked)).toHaveLength(53);
    expect(new Set(PEAKS.map((p) => p.id)).size).toBe(58);
    for (const p of PEAKS) {
      expect(p.coordinates.lat).toBeGreaterThan(37);
      expect(p.coordinates.lat).toBeLessThan(41);
      expect(p.coordinates.lon).toBeGreaterThan(-109.05);
      expect(p.coordinates.lon).toBeLessThan(-102.05);
    }
  });
  it('labels include every 14er with matching ids and coordinates', () => {
    const fc = JSON.parse(labelsRaw);
    const byId = new Map(fc.features.map((f: any) => [f.properties.id, f]));
    for (const p of PEAKS) {
      const f: any = byId.get(p.id);
      expect(f?.properties.category).toBe('14er');
      expect(f.geometry.coordinates).toEqual([p.coordinates.lon, p.coordinates.lat]);
    }
    const cats = new Set(fc.features.map((f: any) => f.properties.category));
    expect([...cats].sort()).toEqual(['13er', '14er', 'pass', 'town']);
  });
});

describe('stages', () => {
  it('3D unlocks at stage 2 and stays on through stage 5 and the reveal', () => {
    expect(Object.entries(STAGES).filter(([, c]) => c.terrain3d).map(([k]) => k)).toEqual(['2', '3', '4', '5']);
    expect(REVEAL.terrain3d).toBe(true);
  });
  it('stages are cumulative: nothing unlocked earlier is removed later', () => {
    const order = [1, 2, 3, 4, 5] as const;
    for (let i = 1; i < order.length; i++) {
      const a = STAGES[order[i - 1]], b = STAGES[order[i]];
      expect(b.radiusMi).toBeGreaterThanOrEqual(a.radiusMi);
      expect(b.minZoom).toBeLessThanOrEqual(a.minZoom);
      if (a.terrain3d) expect(b.terrain3d).toBe(true);
      if (a.overlays) expect(b.overlays).toBe(true);
      if (a.imagery.visible) expect(b.imagery.visible).toBe(true);
      for (const c of a.labels) expect(b.labels.has(c)).toBe(true);
    }
  });
  it('labels go from least to most revealing: 13ers & passes at stage 4; towns & 14ers only at stage 5', () => {
    for (const s of [1, 2, 3] as const) expect(STAGES[s].labels.size).toBe(0);
    expect([...STAGES[4].labels].sort()).toEqual(['13er', 'pass']);
    expect([...STAGES[5].labels].sort()).toEqual(['13er', '14er', 'pass', 'town', 'trail']);
  });
  it('every peak has a pre-built trail/road file; lines carry no names, names live only on label points', () => {
    for (const p of PEAKS) {
      const file = new URL(`../../public/trails/${p.id}.json`, import.meta.url);
      expect(fs.existsSync(file), p.id).toBe(true);
      const fc = JSON.parse(fs.readFileSync(file, 'utf8'));
      expect(fc.type).toBe('FeatureCollection');
      for (const f of fc.features) {
        if (f.properties.kind === 'label') {
          expect(f.geometry.type).toBe('Point');
          expect(typeof f.properties.name).toBe('string');
        } else {
          expect(Object.keys(f.properties)).toEqual(['kind']);
        }
      }
    }
  });
});

describe('geo', () => {
  it('haversine: 1° of longitude on the equator ≈ 69.09 mi', () => {
    expect(haversineMi({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(69.093, 2);
  });
  it('haversine is symmetric and zero for identical points', () => {
    const a = getPeak('longs-peak').coordinates, b = getPeak('pikes-peak').coordinates;
    expect(haversineMi(a, b)).toBeCloseTo(haversineMi(b, a), 9);
    expect(haversineMi(a, a)).toBe(0);
    // Longs → Pikes: Δlat 1.414° ≈ 97.7 mi, Δlon 0.572° ≈ 30.5 mi → ≈ 102.3 mi.
    expect(haversineMi(a, b)).toBeGreaterThan(101.5);
    expect(haversineMi(a, b)).toBeLessThan(103);
  });
  it('bearing cardinal directions', () => {
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(0, 6);
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90, 6);
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: -1, lon: 0 })).toBeCloseTo(180, 6);
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: -1 })).toBeCloseTo(270, 6);
  });
  it('8-point compass sector edges', () => {
    expect(toCompass(0)).toBe('N');
    expect(toCompass(22.4)).toBe('N');
    expect(toCompass(22.6)).toBe('NE');
    expect(toCompass(225)).toBe('SW');
    expect(toCompass(337.4)).toBe('NW');
    expect(toCompass(337.6)).toBe('N');
    expect(toCompass(359.9)).toBe('N');
  });
  it('Pikes Peak lies SE of Longs Peak', () => {
    const r = evaluateGuesses([getPeak('longs-peak')], getPeak('pikes-peak'))[0];
    expect(r.compass).toBe('S'); // ~170°: Pikes is nearly due south of Longs
    expect(r.bearingDeg).toBeGreaterThan(160);
    expect(r.bearingDeg).toBeLessThan(180);
  });
  it('boundsAround spans the requested radius', () => {
    const c = { lat: 39, lon: -106 };
    const [w, s, e, n] = boundsAround(c, 4);
    expect(haversineMi(c, { lat: n, lon: -106 })).toBeCloseTo(4, 6);
    expect(haversineMi(c, { lat: 39, lon: e })).toBeCloseTo(4, 2);
    expect(s).toBeLessThan(39);
    expect(w).toBeLessThan(-106);
  });
});

describe('daily rotation', () => {
  it('is deterministic', () => {
    expect(dailyPeak(PEAKS, '2026-12-14').id).toBe(dailyPeak(PEAKS, '2026-12-14').id);
  });
  it('every 58-day cycle contains each peak exactly once, for 20 cycles', () => {
    for (let c = 0; c < 20; c++) {
      const ids = new Set<string>();
      for (let d = 0; d < 58; d++) ids.add(dailyPeak(PEAKS, addDays(EPOCH, c * 58 + d)).id);
      expect(ids.size).toBe(58);
    }
  });
  it('never repeats a peak on consecutive days (incl. cycle seams)', () => {
    for (let d = 0; d < 58 * 50; d++) {
      expect(dailyPeak(PEAKS, addDays(EPOCH, d)).id).not.toBe(dailyPeak(PEAKS, addDays(EPOCH, d + 1)).id);
    }
  });
  it('dayIndex is DST-safe and handles dates before the epoch', () => {
    expect(dayIndex('2025-03-10') - dayIndex('2025-03-08')).toBe(2); // spans US DST start
    expect(dayIndex('2024-12-31')).toBe(-1);
    expect(dailyPeak(PEAKS, '2024-12-31')).toBeDefined();
  });
  it('seededShuffle is a permutation', () => {
    const a = Array.from({ length: 100 }, (_, i) => i);
    expect(seededShuffle(a, 42).slice().sort((x, y) => x - y)).toEqual(a);
  });
});

describe('game', () => {
  const mystery = getPeak('mount-elbert');
  it('warmer/colder compares with the immediately preceding guess', () => {
    const r = evaluateGuesses([getPeak('longs-peak'), getPeak('mount-sherman'), getPeak('pikes-peak'), mystery], mystery);
    expect(r[0].trend).toBeNull();
    expect(r[1].trend).toBe('warmer');
    expect(r[2].trend).toBe('colder');
    expect(r[3].correct).toBe(true);
    expect(r[3].distanceMi).toBe(0);
    expect(r[3].trend).toBe('warmer');
  });
  it('distance is rounded to 1 dp', () => {
    const d = evaluateGuesses([getPeak('mount-massive')], mystery)[0].distanceMi;
    expect(Math.round(d * 10) / 10).toBe(d);
  });
  it('stage advances with wrong guesses and caps at 5', () => {
    expect([0, 1, 2, 3, 4, 5].map(stageFor)).toEqual([1, 2, 3, 4, 5, 5]);
  });
});

describe('search', () => {
  it('normalizes "Mt." and punctuation', () => {
    expect(normalize("Mt. Elbert")).toBe('mount elbert');
    expect(normalize("Long's Peak")).toBe('longs peak');
  });
  it('matches aliases (Mount Evans → Mount Blue Sky)', () => {
    const hits = searchPeaks(PEAKS, 'evans');
    expect(hits[0].peak.id).toBe('mount-blue-sky');
    expect(hits[0].via).toMatch(/Evans/);
  });
  it('ranks prefix matches first', () => {
    expect(searchPeaks(PEAKS, 'mt elb')[0].peak.id).toBe('mount-elbert');
    expect(searchPeaks(PEAKS, 'holy')[0].peak.id).toBe('mount-of-the-holy-cross');
  });
});

describe('stats', () => {
  it('streak increments on consecutive wins, resets on loss and gaps', () => {
    let s = emptyStats();
    s = recordCompletion(s, '2026-12-01', true, 2);
    s = recordCompletion(s, '2026-12-02', true, 3);
    expect(s.currentStreak).toBe(2);
    s = recordCompletion(s, '2026-12-02', true, 3); // idempotent
    expect(s.played).toBe(2);
    s = recordCompletion(s, '2026-12-03', false, 5);
    expect(s.currentStreak).toBe(0);
    s = recordCompletion(s, '2026-12-05', true, 1);
    expect(s.currentStreak).toBe(1);
    expect(s.maxStreak).toBe(2);
    expect(s.distribution).toEqual([1, 1, 1, 0, 0]);
    expect(effectiveStreak(s, '2026-12-06')).toBe(1);
    expect(effectiveStreak(s, '2026-12-07')).toBe(0);
  });
});

describe('share', () => {
  it('is spoiler-free', () => {
    const mystery = getPeak('capitol-peak');
    const results = evaluateGuesses([getPeak('mount-elbert'), getPeak('snowmass-mountain'), mystery], mystery);
    const text = buildShareText({ mode: 'daily', date: '2026-12-14', status: 'won', results });
    expect(text).toContain('3/5');
    expect(text).toContain('2026-12-14');
    expect(text).not.toMatch(/Capitol|Elbert|Snowmass|mi\b/);
    expect(text.split('\n')).toHaveLength(4);
  });
});

describe('trail-name spoilers', () => {
  const longs = getPeak('longs-peak');
  it('hides names that contain the peak name, whole words only', () => {
    expect(isSpoilerName('Longs Peak Ranger Station - Jims Grove Trail', longs)).toBe(true);
    expect(isSpoilerName('North Longs Peak - Upper', longs)).toBe(true);
    expect(isSpoilerName("Long's Peak Trail", longs)).toBe(true);
    expect(isSpoilerName('Longmont Dam Road', longs)).toBe(false);
    expect(isSpoilerName('Long Meadows Trail', longs)).toBe(false);
  });
  it('uses aliases and multi-word names', () => {
    expect(isSpoilerName('Mount Evans Road', getPeak('mount-blue-sky'))).toBe(true);
    expect(isSpoilerName('Holy Cross Wilderness Trail', getPeak('mount-of-the-holy-cross'))).toBe(true);
    expect(isSpoilerName('Cross Creek Trail', getPeak('mount-of-the-holy-cross'))).toBe(false);
    expect(isSpoilerName('Mt. Elbert Trail', getPeak('mount-elbert'))).toBe(true);
  });
  it('never produces an empty phrase (which would match everything)', () => {
    for (const p of PEAKS) for (const ph of spoilerPhrases(p)) expect(ph.length).toBeGreaterThan(1);
  });
});

describe('displayName', () => {
  it('title-cases ALL-CAPS USGS names but keeps abbreviations and mixed case', () => {
    expect(displayName('MT. ELBERT')).toBe('Mt. Elbert');
    expect(displayName('HARVARD  COLUMBIA SCRAMBLE')).toBe('Harvard Columbia Scramble');
    expect(displayName('MOUNT SHAVANO SWA TRAIL')).toBe('Mount Shavano SWA Trail');
    expect(displayName('Peak to Peak Scenic Byway')).toBe('Peak to Peak Scenic Byway');
  });
});

describe('peak facts', () => {
  const facts = JSON.parse(fs.readFileSync(new URL('../data/facts.json', import.meta.url), 'utf8'));
  it('every peak has a story, a source article and a credited Wikimedia photo', () => {
    for (const p of PEAKS) {
      const f = facts[p.id];
      expect(f, p.id).toBeTruthy();
      expect(f.story.length, p.id).toBeGreaterThan(80);
      expect(f.url, p.id).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\//);
      expect(f.photo, p.id).toBeTruthy();
      expect(f.photo.license, p.id).toBeTruthy();
      expect(f.photo.src, p.id).toMatch(/^https:\/\/(thumb|upload)\.wikimedia\.org\/.+\.(jpe?g|png)$/i);
      expect(f.photo.page, p.id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });
  it('ranked 14ers carry their own stats; sub-peaks sharing a parent article carry none', () => {
    for (const p of PEAKS) {
      const f = facts[p.id];
      if (f.aboutParent) {
        expect(p.ranked, p.id).toBe(false);
        expect(f.elevationFt, p.id).toBeNull();
      } else {
        expect(f.elevationFt, p.id).toBeGreaterThan(14000);
        expect(f.elevationFt, p.id).toBeLessThan(14450);
      }
    }
  });
});

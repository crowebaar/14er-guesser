export interface LatLon {
  lat: number;
  lon: number;
}

export interface Peak {
  id: string;
  name: string;
  aliases: string[];
  /** true if the peak has ≥300 ft of topographic prominence (53 ranked + 5 unranked = 58). */
  ranked: boolean;
  range: string;
  coordinates: LatLon;
}

/** 'trail' labels come from the per-peak trail files, not labels.geojson. */
export type LabelCategory = '14er' | '13er' | 'town' | 'pass' | 'trail';

export interface LabelProperties {
  id: string;
  name: string;
  category: LabelCategory;
}

export type Stage = 1 | 2 | 3 | 4 | 5;

export type GameStatus = 'playing' | 'won' | 'lost';

export type GameMode = 'daily' | 'practice';

export interface GuessResult {
  peakId: string;
  name: string;
  correct: boolean;
  distanceMi: number;
  bearingDeg: number;
  compass: Compass;
  /** Comparison with the immediately preceding guess; null on the first guess. */
  trend: 'warmer' | 'colder' | 'same' | null;
}

export type Compass = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

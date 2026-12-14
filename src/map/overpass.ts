import type { FeatureCollection, LineString } from 'geojson';
import { OVERPASS_ENDPOINTS } from './sources';

export type WayKind = 'road' | 'track' | 'trail';
export type WayCollection = FeatureCollection<LineString, { kind: WayKind }>;

const ROAD = /^(motorway|trunk|primary|secondary|tertiary|unclassified)(_link)?$/;

interface OverpassWay {
  type: 'way';
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}

const cache = new Map<string, Promise<WayCollection>>();

/**
 * Roads, 4WD tracks and trails inside a bbox, as label-free GeoJSON lines.
 * Names are deliberately dropped: trail names like "<Peak> Trail" would leak the answer.
 */
export function fetchWays(bbox: [number, number, number, number]): Promise<WayCollection> {
  const key = bbox.map((n) => n.toFixed(3)).join(',');
  const hit = cache.get(key);
  if (hit) return hit;
  const [w, s, e, n] = bbox;
  const query =
    `[out:json][timeout:25];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|track|path|bridleway)(_link)?$"]` +
    `(${s},${w},${n},${e});out geom qt;`;
  const p = (async () => {
    let lastErr: unknown;
    for (const url of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new Error(`Overpass ${res.status}`);
        // Some mirrors report server faults as HTTP 200 + an HTML page; treat that as a failure.
        if (!res.headers.get('content-type')?.includes('json')) throw new Error('Overpass returned non-JSON');
        const json = (await res.json()) as { elements: OverpassWay[] };
        return toGeoJSON(json.elements);
      } catch (err) {
        lastErr = err;
      }
    }
    cache.delete(key);
    throw lastErr;
  })();
  cache.set(key, p);
  return p;
}

function toGeoJSON(elements: OverpassWay[]): WayCollection {
  const features: WayCollection['features'] = [];
  for (const el of elements) {
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    const hw = el.tags?.highway ?? '';
    const kind: WayKind = ROAD.test(hw) ? 'road' : hw === 'track' ? 'track' : 'trail';
    features.push({
      type: 'Feature',
      properties: { kind },
      geometry: { type: 'LineString', coordinates: el.geometry.map((g) => [g.lon, g.lat]) },
    });
  }
  return { type: 'FeatureCollection', features };
}

import type { FeatureCollection, MultiLineString } from 'geojson';

export type WayKind = 'road' | 'track' | 'trail';
export type WayCollection = FeatureCollection<MultiLineString, { kind: WayKind }>;

const cache = new Map<string, Promise<WayCollection>>();

/**
 * Pre-built, label-free roads/4WD/trails around a peak (scripts/build-trails.mjs,
 * from the USGS National Map). Served with the site, so there is no runtime API.
 */
export function fetchTrails(peakId: string): Promise<WayCollection> {
  const hit = cache.get(peakId);
  if (hit) return hit;
  const p = fetch(`${import.meta.env.BASE_URL}trails/${peakId}.json`).then((res) => {
    if (!res.ok) throw new Error(`trails ${res.status}`);
    return res.json() as Promise<WayCollection>;
  });
  p.catch(() => cache.delete(peakId)); // allow a retry on the next stage change
  cache.set(peakId, p);
  return p;
}

#!/usr/bin/env node
/**
 * Pre-builds the stage-5 trail/road overlay: one label-free GeoJSON per peak in
 * public/trails/<peakId>.json, from the USGS National Map transportation service
 * (public domain). Run once after editing peaks.json:  npm run build:trails
 *
 * Names are deliberately not kept: "<Peak> Trail" would give the answer away.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SERVICE = 'https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer';
const RADIUS_MI = 14; // matches STAGES[4|5].radiusMi in src/map/stages.ts
const EARTH_MI = 3958.7613;
const LAYERS = [
  { id: 37, kind: 'trail' }, // Trails
  { id: 35, kind: 'track' }, // 4WD Roads
  { id: 29, kind: 'road' },  // Controlled-access Highways
  { id: 30, kind: 'road' },  // Secondary Highways
  { id: 31, kind: 'road' },  // Local Connecting Roads
];
const PAGE = 2000;

function bbox({ lat, lon }) {
  const dLat = (RADIUS_MI / EARTH_MI) * (180 / Math.PI);
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}

async function query(layer, box, offset) {
  const params = new URLSearchParams({
    geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'objectid', returnGeometry: 'true',
    outSR: '4326', geometryPrecision: '5', maxAllowableOffset: '0.0001', // ≈8–11 m generalisation (≈1 px at stage zooms)
    resultOffset: String(offset), resultRecordCount: String(PAGE), f: 'geojson',
  });
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${SERVICE}/${layer}/query?${params}`, { signal: AbortSignal.timeout(90_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(JSON.stringify(json.error));
      return json;
    } catch (err) {
      if (attempt >= 4) throw err;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
    }
  }
}

function lines(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [geom.coordinates];
  if (geom.type === 'MultiLineString') return geom.coordinates;
  return [];
}

const peaks = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/peaks.json'), 'utf8'));
const only = process.argv.slice(2);
const outDir = path.join(ROOT, 'public/trails');
fs.mkdirSync(outDir, { recursive: true });

for (const peak of peaks) {
  if (only.length && !only.includes(peak.id)) continue;
  const box = bbox(peak.coordinates);
  const byKind = { trail: [], track: [], road: [] };
  for (const { id, kind } of LAYERS) {
    for (let offset = 0; ; offset += PAGE) {
      const page = await query(id, box, offset);
      for (const f of page.features ?? []) {
        for (const c of lines(f.geometry)) if (c.length >= 2) byKind[kind].push(c);
      }
      if (!page.properties?.exceededTransferLimit && (page.features?.length ?? 0) < PAGE) break;
    }
  }
  // One MultiLineString per kind keeps the file small and the client code trivial.
  const fc = {
    type: 'FeatureCollection',
    features: Object.entries(byKind)
      .filter(([, c]) => c.length)
      .map(([kind, coordinates]) => ({ type: 'Feature', properties: { kind }, geometry: { type: 'MultiLineString', coordinates } })),
  };
  const file = path.join(outDir, `${peak.id}.json`);
  fs.writeFileSync(file, JSON.stringify(fc));
  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  console.log(`${peak.id.padEnd(26)} trails=${byKind.trail.length} tracks=${byKind.track.length} roads=${byKind.road.length} ${kb} KB`);
}

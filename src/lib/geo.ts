import type { Compass, LatLon } from '../types';

/** IUGG mean Earth radius in statute miles (6371.0088 km). */
export const EARTH_RADIUS_MI = 3958.7613;
const RAD = Math.PI / 180;

/** Great-circle (Haversine) distance in statute miles. */
export function haversineMi(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle bearing from `from` toward `to`, degrees clockwise from true north [0, 360). */
export function initialBearingDeg(from: LatLon, to: LatLon): number {
  const φ1 = from.lat * RAD;
  const φ2 = to.lat * RAD;
  const Δλ = (to.lon - from.lon) * RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

const COMPASS: Compass[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const COMPASS_ARROW: Record<Compass, string> = {
  N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖',
};
export const COMPASS_EMOJI: Record<Compass, string> = {
  N: '⬆️', NE: '↗️', E: '➡️', SE: '↘️', S: '⬇️', SW: '↙️', W: '⬅️', NW: '↖️',
};

/** 8-point compass sector; each sector spans 45° centred on its heading. */
export function toCompass(bearingDeg: number): Compass {
  return COMPASS[Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8];
}

/**
 * Axis-aligned [west, south, east, north] box enclosing a circle of `radiusMi`
 * around `center` (spherical approximation; fine at these scales and latitudes).
 */
export function boundsAround(center: LatLon, radiusMi: number): [number, number, number, number] {
  const dLat = (radiusMi / EARTH_RADIUS_MI) / RAD;
  const dLon = dLat / Math.cos(center.lat * RAD);
  return [center.lon - dLon, center.lat - dLat, center.lon + dLon, center.lat + dLat];
}

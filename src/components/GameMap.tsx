import { useEffect, useRef, useState } from 'react';
import {
  Map as MlMap, Marker, NavigationControl, ScaleControl,
  type GeoJSONSource, type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../map/worker';
import type { Peak, Stage } from '../types';
import { boundsAround } from '../lib/geo';
import { LabelOverlay } from '../map/labels';
import { fetchWays } from '../map/overpass';
import { MAX_ZOOM, REVEAL, STAGES, START_ZOOM, type StageConfig } from '../map/stages';
import {
  ATTRIBUTION, ESRI_IMAGERY, TERRARIUM_DEM, USGS_CONTOURS, USGS_HILLSHADE,
} from '../map/sources';

interface Props {
  peak: Peak;
  stage: Stage;
  revealed: boolean;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
/** After this many failed USGS hillshade tiles, switch to the client-rendered DEM hillshade. */
const HILLSHADE_FAILOVER = 3;
/** Camera zoom when stage 4 unlocks the wide view (= stage-4 minZoom; ~±8 km across a phone-width map). */
const WIDE_ZOOM = STAGES[4].minZoom;

function buildStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      'usgs-hillshade': { type: 'raster', tiles: [USGS_HILLSHADE], tileSize: 256, maxzoom: 16, attribution: ATTRIBUTION.usgs },
      'dem': { type: 'raster-dem', tiles: [TERRARIUM_DEM], tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: ATTRIBUTION.terrarium },
      'imagery': { type: 'raster', tiles: [ESRI_IMAGERY], tileSize: 256, maxzoom: 19, attribution: ATTRIBUTION.esri },
      'contours': { type: 'raster', tiles: [USGS_CONTOURS], tileSize: 256, maxzoom: 16, attribution: ATTRIBUTION.usgs },
      'ways': { type: 'geojson', data: EMPTY, attribution: ATTRIBUTION.osm },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#c9c9c9' } },
      {
        id: 'dem-hillshade', type: 'hillshade', source: 'dem', layout: { visibility: 'none' },
        paint: { 'hillshade-shadow-color': '#3a3a3a', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5a5a5a', 'hillshade-exaggeration': 0.6 },
      },
      { id: 'usgs-hillshade', type: 'raster', source: 'usgs-hillshade', paint: { 'raster-saturation': -1, 'raster-fade-duration': 150 } },
      { id: 'imagery', type: 'raster', source: 'imagery', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 250 } },
      { id: 'contours', type: 'raster', source: 'contours', paint: { 'raster-fade-duration': 150, 'raster-saturation': -1, 'raster-opacity': 0.9 } },
      {
        id: 'ways-casing', type: 'line', source: 'ways', filter: ['==', ['get', 'kind'], 'road'],
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
        paint: { 'line-color': '#3b2f1e', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 6], 'line-opacity': 0.6 },
      },
      {
        id: 'ways-road', type: 'line', source: 'ways', filter: ['==', ['get', 'kind'], 'road'],
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
        paint: { 'line-color': '#ffd166', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3.5] },
      },
      {
        id: 'ways-track', type: 'line', source: 'ways', filter: ['==', ['get', 'kind'], 'track'],
        layout: { 'line-join': 'round', visibility: 'none' },
        paint: { 'line-color': '#f3e3c3', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 2.5], 'line-dasharray': [3, 1.5] },
      },
      {
        id: 'ways-trail', type: 'line', source: 'ways', filter: ['==', ['get', 'kind'], 'trail'],
        layout: { 'line-join': 'round', visibility: 'none' },
        paint: { 'line-color': '#ff5a4e', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 2.5], 'line-dasharray': [2, 1.2] },
      },
    ],
  };
}

const WAY_LAYERS = ['ways-casing', 'ways-road', 'ways-track', 'ways-trail'];

function applyConfig(map: MlMap, cfg: StageConfig) {
  map.setLayoutProperty('imagery', 'visibility', cfg.imagery.visible ? 'visible' : 'none');
  map.setPaintProperty('imagery', 'raster-opacity', cfg.imagery.opacity);
  map.setPaintProperty('imagery', 'raster-saturation', cfg.imagery.saturation);
  map.setPaintProperty('contours', 'raster-opacity', cfg.contours.opacity);
  map.setPaintProperty('contours', 'raster-saturation', cfg.contours.saturation);
  for (const id of WAY_LAYERS) map.setLayoutProperty(id, 'visibility', cfg.overlays ? 'visible' : 'none');
}

export function GameMap({ peak, stage, revealed }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const labelsRef = useRef<LabelOverlay | null>(null);
  const revealMarkerRef = useRef<Marker | null>(null);
  const shownPeakRef = useRef<string | null>(null);
  const shownStageRef = useRef<Stage>(1);
  const [ready, setReady] = useState(false);
  const [waysError, setWaysError] = useState(false);

  // Create the map once.
  useEffect(() => {
    const b = boundsAround(peak.coordinates, STAGES[1].radiusMi);
    const map = new MlMap({
      container: containerRef.current!,
      style: buildStyle(),
      center: [peak.coordinates.lon, peak.coordinates.lat],
      zoom: START_ZOOM,
      minZoom: STAGES[1].minZoom,
      maxZoom: MAX_ZOOM,
      maxBounds: [[b[0], b[1]], [b[2], b[3]]],
      pitch: 0,
      maxPitch: 0,
      bearing: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      // Always-visible, non-collapsing credit line (Esri requires its attribution on the map).
      attributionControl: { compact: false },
      renderWorldCopies: false,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 110 }), 'top-left');

    let usgsFailures = 0;
    map.on('error', (e) => {
      const sourceId = (e as unknown as { sourceId?: string }).sourceId;
      if (sourceId === 'usgs-hillshade' && ++usgsFailures === HILLSHADE_FAILOVER) {
        map.setLayoutProperty('usgs-hillshade', 'visibility', 'none');
        map.setLayoutProperty('dem-hillshade', 'visibility', 'visible');
      }
    });

    // 'style.load', not 'load': 'load' waits for the first full set of tiles, and the USGS
    // dynamic services can take many seconds, which would delay every stage change.
    map.once('style.load', () => {
      labelsRef.current = new LabelOverlay(map);
      setReady(true);
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __map: MlMap }).__map = map;
    return () => {
      labelsRef.current?.destroy();
      revealMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      labelsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stage / peak / reveal transitions.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const cfg = revealed ? REVEAL : STAGES[stage];
    const center: [number, number] = [peak.coordinates.lon, peak.coordinates.lat];
    const b = boundsAround(peak.coordinates, cfg.radiusMi);
    const bounds: [[number, number], [number, number]] = [[b[0], b[1]], [b[2], b[3]]];

    applyConfig(map, cfg);

    if (shownPeakRef.current !== peak.id) {
      // New round: release constraints before moving the camera, then tighten.
      map.setMaxBounds(null);
      map.setMinZoom(0);
      map.jumpTo({ center, zoom: stage >= 4 || revealed ? WIDE_ZOOM : START_ZOOM, bearing: 0, pitch: 0 });
      map.setMinZoom(cfg.minZoom);
      map.setMaxBounds(bounds);
      shownPeakRef.current = peak.id;
      (map.getSource('ways') as GeoJSONSource).setData(EMPTY);
      setWaysError(false);
    } else {
      // Same round, constraints only ever loosen: widen zoom first, then bounds.
      map.setMinZoom(cfg.minZoom);
      map.setMaxBounds(bounds);
      // Entering the wide stage: pull back so the newly unlocked labels are on screen.
      if (!revealed && stage >= 4 && shownStageRef.current < 4) {
        map.easeTo({ center, zoom: Math.min(map.getZoom(), WIDE_ZOOM), duration: 1200 });
      }
    }
    shownStageRef.current = stage;

    // The mystery summit never gets a regular label; on reveal the marker below names it.
    labelsRef.current?.set(cfg.labels, peak.id);

    revealMarkerRef.current?.remove();
    revealMarkerRef.current = null;
    if (revealed) {
      const el = document.createElement('div');
      el.className = 'reveal-marker';
      el.innerHTML = '<span class="reveal-marker__pin" aria-hidden="true"></span><span class="reveal-marker__name"></span>';
      (el.lastElementChild as HTMLSpanElement).textContent = peak.name;
      revealMarkerRef.current = new Marker({ element: el, anchor: 'bottom' }).setLngLat(center).addTo(map);
      map.flyTo({ center, zoom: Math.min(map.getZoom(), 11.5) - 0.75, duration: 1600, essential: true });
    }

    // Prefetch roads/trails one stage early so stage 5 paints immediately.
    if (stage >= 4 || revealed) {
      const wide = boundsAround(peak.coordinates, STAGES[5].radiusMi);
      const peakId = peak.id;
      fetchWays(wide).then(
        (fc) => {
          if (shownPeakRef.current !== peakId) return;
          (map.getSource('ways') as GeoJSONSource).setData(fc);
          setWaysError(false); // a retry at stage 5 may succeed after the stage-4 prefetch failed
        },
        () => { if (shownPeakRef.current === peakId) setWaysError(true); },
      );
    }
  }, [peak, stage, revealed, ready]);

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map" role="region" aria-label="Terrain map around the mystery summit" />
      {waysError && (stage === 5 || revealed) && (
        <div className="map-toast" role="status">Trail/road overlay unavailable right now</div>
      )}
    </div>
  );
}

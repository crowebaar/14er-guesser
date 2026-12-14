import { useEffect, useRef, useState } from 'react';
import {
  Map as MlMap, Marker, NavigationControl, ScaleControl,
  type GeoJSONSource, type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../map/worker';
import type { GameStatus, Peak, Stage } from '../types';
import { boundsAround } from '../lib/geo';
import { LabelOverlay } from '../map/labels';
import { fetchTrails, nameFeatures, type WayCollection } from '../map/trails';
import { displayName, isSpoilerName, spoilerPhrases } from '../lib/spoilers';
import {
  BEARING_3D, MAX_ZOOM, PITCH_3D, REVEAL, STAGES, START_ZOOM, TERRAIN_EXAGGERATION, type StageConfig,
} from '../map/stages';
import {
  ATTRIBUTION, ESRI_IMAGERY, TERRARIUM_DEM, USGS_CONTOURS, USGS_HILLSHADE,
} from '../map/sources';

interface Props {
  peak: Peak;
  stage: Stage;
  status: GameStatus;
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
      // Separate source for 3D terrain: MapLibre warns when one DEM source feeds both.
      'terrain': { type: 'raster-dem', tiles: [TERRARIUM_DEM], tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: ATTRIBUTION.terrarium },
      'imagery': { type: 'raster', tiles: [ESRI_IMAGERY], tileSize: 256, maxzoom: 19, attribution: ATTRIBUTION.esri },
      'contours': { type: 'raster', tiles: [USGS_CONTOURS], tileSize: 256, maxzoom: 16, attribution: ATTRIBUTION.usgs },
      'ways': { type: 'geojson', data: EMPTY, attribution: ATTRIBUTION.usgsTransport },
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
  map.setTerrain(cfg.terrain3d ? { source: 'terrain', exaggeration: TERRAIN_EXAGGERATION } : null);
}

/** Orbiting is only offered in the 3D stage; every other stage stays north-up and flat. */
function setOrbit(map: MlMap, on: boolean) {
  if (on) {
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();
    map.keyboard.enableRotation();
  } else {
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
    map.keyboard.disableRotation();
  }
}

/** Summit pin: "Mystery peak" while playing, the real name once the round ends. */
function markerElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'summit-marker summit-marker--mystery';
  el.innerHTML = '<span class="summit-marker__name"></span><span class="summit-marker__pin" aria-hidden="true"></span>';
  return el;
}

export function GameMap({ peak, stage, status }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const labelsRef = useRef<LabelOverlay | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const shownPeakRef = useRef<string | null>(null);
  const shownStageRef = useRef<Stage>(1);
  const shownRevealRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [waysError, setWaysError] = useState(false);
  const [ways, setWays] = useState<WayCollection | null>(null);
  const revealed = status !== 'playing';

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
      maxPitch: 70, // only reachable in the 3D stage: gestures that tilt are disabled elsewhere
      bearing: 0,
      dragRotate: false,
      pitchWithRotate: true,
      touchPitch: false,
      // Always-visible, non-collapsing credit line (Esri requires its attribution on the map).
      attributionControl: { compact: false },
      renderWorldCopies: false,
    });
    setOrbit(map, false);
    map.addControl(new NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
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
      labelsRef.current.setAvoid([peak.coordinates.lon, peak.coordinates.lat]);
      markerRef.current = new Marker({ element: markerElement(), anchor: 'bottom' })
        .setLngLat([peak.coordinates.lon, peak.coordinates.lat])
        .addTo(map);
      setReady(true);
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __map: MlMap }).__map = map;
    return () => {
      labelsRef.current?.destroy();
      markerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      labelsRef.current = null;
      markerRef.current = null;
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
    const camera3d = { pitch: cfg.terrain3d ? PITCH_3D : 0, bearing: cfg.terrain3d ? BEARING_3D : 0 };

    applyConfig(map, cfg);
    setOrbit(map, cfg.terrain3d);

    const newRound = shownPeakRef.current !== peak.id;
    if (newRound) {
      // New round: release constraints before moving the camera, then tighten.
      map.setMaxBounds(null);
      map.setMinZoom(0);
      map.jumpTo({ center, zoom: stage >= 4 || revealed ? WIDE_ZOOM : START_ZOOM, ...camera3d });
      map.setMinZoom(cfg.minZoom);
      map.setMaxBounds(bounds);
      shownPeakRef.current = peak.id;
      shownRevealRef.current = false;
      markerRef.current?.setLngLat(center);
      labelsRef.current?.setAvoid(center);
      (map.getSource('ways') as GeoJSONSource).setData(EMPTY);
      setWays(null);
      setWaysError(false);
    } else {
      // Same round, constraints only ever loosen: widen zoom first, then bounds.
      map.setMinZoom(cfg.minZoom);
      map.setMaxBounds(bounds);
      if (!revealed && stage !== shownStageRef.current) {
        // Entering the wide stage pulls back so the newly unlocked labels are on screen.
        // The camera tilts once, when 3D first unlocks; after that the player's own
        // tilt/rotation is kept, because each stage only adds to the previous one.
        const zoom = stage >= 4 && shownStageRef.current < 4 ? Math.min(map.getZoom(), WIDE_ZOOM) : map.getZoom();
        const first3d = cfg.terrain3d && !STAGES[shownStageRef.current].terrain3d;
        map.easeTo({ center, zoom, ...(first3d ? camera3d : {}), duration: 1400 });
      }
    }
    shownStageRef.current = stage;

    // The mystery summit never gets a regular label: the summit marker stands in for it.
    labelsRef.current?.set(cfg.labels, peak.id);

    const el = markerRef.current?.getElement();
    if (el) {
      el.classList.toggle('summit-marker--mystery', !revealed);
      el.classList.toggle('summit-marker--won', status === 'won');
      el.classList.toggle('summit-marker--lost', status === 'lost');
      el.querySelector('.summit-marker__name')!.textContent = revealed ? peak.name : 'Mystery peak';
      el.setAttribute('aria-label', revealed ? `Summit of ${peak.name}` : 'Mystery summit');
    }
    if (revealed && !shownRevealRef.current) {
      shownRevealRef.current = true;
      // Keep the player's view (3D stays on); only a still-flat map (won on guess 1) gets a gentle tilt.
      const tilt = map.getPitch() < 5 ? { pitch: 45, bearing: BEARING_3D } : {};
      map.flyTo({ center, zoom: Math.min(map.getZoom(), 11.5) - 0.75, ...tilt, duration: 1600, essential: true });
    }

    // Prefetch roads/trails one stage early so stage 5 paints immediately.
    if (stage >= 4 || revealed) {
      const peakId = peak.id;
      fetchTrails(peakId).then(
        (fc) => {
          if (shownPeakRef.current !== peakId) return;
          (map.getSource('ways') as GeoJSONSource).setData(fc as GeoJSON.FeatureCollection);
          setWays(fc);
          setWaysError(false);
        },
        () => { if (shownPeakRef.current === peakId) setWaysError(true); },
      );
    }
  }, [peak, stage, status, revealed, ready]);

  // Trail/road names: while playing, drop any that would name the answer.
  useEffect(() => {
    const overlay = labelsRef.current;
    if (!overlay) return;
    if (!ways) { overlay.setExtra([]); return; }
    const phrases = spoilerPhrases(peak);
    overlay.setExtra(
      nameFeatures(ways)
        .filter((f) => revealed || !isSpoilerName(f.properties.name, peak, phrases))
        .map((f, i) => ({
          type: 'Feature',
          geometry: f.geometry,
          properties: { id: `trail-${i}`, name: displayName(f.properties.name), category: 'trail' },
        })),
    );
  }, [ways, revealed, peak, ready]);

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map" role="region" aria-label="Terrain map around the mystery summit" />
      {waysError && (stage === 5 || revealed) && (
        <div className="map-toast" role="status">Trail/road overlay unavailable right now</div>
      )}
    </div>
  );
}

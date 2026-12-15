import { useEffect, useRef, useState } from 'react';
import {
  LngLatBounds, Map as MlMap, Marker, NavigationControl, ScaleControl,
  type GeoJSONSource, type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../map/worker';
import type { GameStatus, Peak, Stage } from '../types';
import { boundsAround } from '../lib/geo';
import { LabelOverlay, type AvoidBox } from '../map/labels';
import { fetchTrails, nameFeatures, type WayCollection } from '../map/trails';
import { displayName, isSpoilerName, spoilerPhrases } from '../lib/spoilers';
import {
  BEARING_3D, MAX_ZOOM, PITCH_3D, REVEAL, STAGES, START_ZOOM, TERRAIN_EXAGGERATION, type StageConfig,
} from '../map/stages';
import {
  ATTRIBUTION, ESRI_IMAGERY, TERRARIUM_DEM, USGS_CONTOURS, USGS_HILLSHADE,
} from '../map/sources';

/** A wrong guess, drawn on the map with a line to the answer once the round ends. */
export interface GuessPin {
  peak: Peak;
  distanceMi: number;
}

interface Props {
  peak: Peak;
  stage: Stage;
  status: GameStatus;
  /** Wrong guesses in order. Only drawn after the round ends, so they never act as a clue. */
  guesses: readonly GuessPin[];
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
      'guesses': { type: 'geojson', data: EMPTY },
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
      // Post-round: each guess joined to the answer.
      {
        id: 'guess-line-casing', type: 'line', source: 'guesses', filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round' }, paint: { 'line-color': '#0f1a23', 'line-width': 5, 'line-opacity': 0.55 },
      },
      {
        id: 'guess-line', type: 'line', source: 'guesses', filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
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
/** Straight segment, densified so it drapes cleanly over 3D terrain. */
function guessLine(from: Peak, to: Peak): GeoJSON.Feature<GeoJSON.LineString> {
  const n = 64;
  const a = from.coordinates, b = to.coordinates;
  const coordinates = Array.from({ length: n + 1 }, (_, i) => [a.lon + ((b.lon - a.lon) * i) / n, a.lat + ((b.lat - a.lat) * i) / n]);
  return { type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: { id: from.id } };
}

function guessPinElement(n: number, g: GuessPin): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'guess-pin';
  // Number + name only: the guess list under the map has the same numbers with distances.
  el.innerHTML = '<span class="guess-pin__tag"><b></b> <span class="guess-pin__name"></span></span><span class="guess-pin__dot" aria-hidden="true"></span>';
  el.querySelector('b')!.textContent = String(n);
  el.querySelector('.guess-pin__name')!.textContent = g.peak.name;
  el.setAttribute('aria-label', `Guess ${n}: ${g.peak.name}, ${g.distanceMi.toFixed(1)} miles away`);
  return el;
}

function markerElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'summit-marker summit-marker--mystery';
  el.innerHTML = '<span class="summit-marker__name"></span><span class="summit-marker__pin" aria-hidden="true"></span>';
  return el;
}

export function GameMap({ peak, stage, status, guesses }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const labelsRef = useRef<LabelOverlay | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const guessMarkersRef = useRef<Marker[]>([]);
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
      labelsRef.current.setAvoid([{ lngLat: [peak.coordinates.lon, peak.coordinates.lat] }]);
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
      for (const m of guessMarkersRef.current) m.remove();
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
    // After the round, guessed peaks are labelled by their guess pins instead.
    labelsRef.current?.set(cfg.labels, [peak.id, ...(revealed ? guesses.map((g) => g.peak.id) : [])]);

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
      if (guesses.length) {
        // Frame the answer and every guess, with room for the pins' tags.
        const box = new LngLatBounds(center, center);
        for (const g of guesses) box.extend([g.peak.coordinates.lon, g.peak.coordinates.lat]);
        // The round is over: lift the bounds so every pin (and its tag) can be framed.
        map.setMaxBounds(null);
        map.setMinZoom(5);
        const pitch = Math.min(map.getPitch(), 40);
        const cam = map.cameraForBounds(box, { padding: { top: 80, bottom: 40, left: 95, right: 95 }, maxZoom: 12, bearing: map.getBearing(), pitch });
        map.flyTo({ ...(cam ?? { center }), pitch, duration: 1800, essential: true });
      } else {
        // Won on guess 1: keep the view (3D stays on); a still-flat map gets a gentle tilt.
        const tilt = map.getPitch() < 5 ? { pitch: 45, bearing: BEARING_3D } : {};
        map.flyTo({ center, zoom: Math.min(map.getZoom(), 11.5) - 0.75, ...tilt, duration: 1600, essential: true });
      }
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
  }, [peak, stage, status, revealed, ready, guesses]);

  // Guess pins and lines: only once the round is over.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const m of guessMarkersRef.current) m.remove();
    guessMarkersRef.current = [];
    const shown = revealed ? guesses : [];
    (map.getSource('guesses') as GeoJSONSource).setData({
      type: 'FeatureCollection', features: shown.map((g) => guessLine(g.peak, peak)),
    });
    guessMarkersRef.current = shown.map((g, i) =>
      new Marker({ element: guessPinElement(i + 1, g), anchor: 'bottom' })
        .setLngLat([g.peak.coordinates.lon, g.peak.coordinates.lat])
        .addTo(map),
    );
    const avoid: AvoidBox[] = [
      { lngLat: [peak.coordinates.lon, peak.coordinates.lat] },
      ...shown.map((g): AvoidBox => ({ lngLat: [g.peak.coordinates.lon, g.peak.coordinates.lat], halfWidth: 70, height: 34 })),
    ];
    labelsRef.current?.setAvoid(avoid);
  }, [revealed, guesses, peak, ready]);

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

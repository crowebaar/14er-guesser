/**
 * All raster/DEM endpoints are keyless. Swap any URL here without touching map logic.
 *
 * - USGS 3DEP hillshade: dynamic ImageServer render (public domain).
 * - USGS contours: National Map contour MapServer export (public domain).
 * - Esri World Imagery: free with attribution; check Esri's terms before commercial use.
 *   A public-domain alternative is USGS_IMAGERY (NAIP-based) below.
 * - AWS Terrain Tiles (terrarium): 3DEP-derived DEM, used as an automatic hillshade
 *   fallback if the USGS ImageServer is unreachable.
 */
const HILLSHADE_RULE = encodeURIComponent(JSON.stringify({ rasterFunction: 'Hillshade Gray' }));

export const USGS_HILLSHADE =
  'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage' +
  `?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng&renderingRule=${HILLSHADE_RULE}&f=image`;

export const USGS_CONTOURS =
  'https://carto.nationalmap.gov/arcgis/rest/services/contours/MapServer/export' +
  '?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&dpi=96&f=image' +
  // Index contours only (no elevation labels): the full 40 ft set renders as a solid sheet on 14er faces.
  '&layers=show:2,11,16,25,33';

export const ESRI_IMAGERY =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const USGS_IMAGERY =
  'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';

export const TERRARIUM_DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** Public Overpass instances, tried in order. OSM data © OpenStreetMap contributors (ODbL). */
export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export const ATTRIBUTION = {
  usgs: '<a href="https://www.usgs.gov/3d-elevation-program" target="_blank" rel="noopener">USGS 3DEP</a> / The National Map',
  esri: 'Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community',
  terrarium: 'Terrain Tiles: AWS Open Data / USGS 3DEP',
  osm: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
};

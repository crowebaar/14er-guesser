# 14er Guesser

A daily Colorado 14er terrain-guessing game. Vite + React + TypeScript + MapLibre GL JS. No backend, no API keys.

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests (geo, rotation, streaks, search, share)
npm run build     # static site in dist/ (relative base: host anywhere)
npm run build:trails   # re-download stage-5 trails/roads into public/trails/ (only after editing peaks.json)
```

## How it works
- **Daily peak:** local `YYYY-MM-DD` → day index from `2025-01-01` → seeded (mulberry32) Fisher–Yates
  permutation per 58-day cycle. Every peak appears once per cycle, and no peak repeats on consecutive days across cycle seams.
- **Stages:** `src/map/stages.ts` (one table: bounds radius, minZoom, imagery/contour paint, label categories, overlays).
- **Feedback:** Haversine distance (mean Earth radius 3958.76 mi), initial great-circle bearing from guess → answer,
  8-point compass. Warmer/colder compares the rounded (displayed) distances.
- **Persistence:** `localStorage` key `14er-guesser:v1` (daily progress, streaks, 1–5 distribution). Practice rounds are not recorded.

## Map sources (`src/map/sources.ts`)
| Layer | Source | Notes |
|---|---|---|
| Hillshade | USGS 3DEP ImageServer (`Hillshade Gray`) | Auto-fails over to a MapLibre hillshade from AWS Terrain Tiles (3DEP-derived) after 3 tile errors |
| Contours | USGS National Map contours MapServer | |
| Imagery | Esri World Imagery | Attribution required; check Esri terms before commercial use. `USGS_IMAGERY` (public domain) is provided as a drop-in alternative |
| 3D terrain (stage 2) | AWS Terrain Tiles (terrarium, 3DEP-derived) | MapLibre terrain, 1.3× exaggeration; stage-1 layers draped on top |
| Roads/trails | USGS National Map transportation (public domain), pre-built per peak by `scripts/build-trails.mjs` into `public/trails/` | Static files, no runtime API. Lines are unnamed; names are separate label points, and `src/lib/spoilers.ts` hides any containing the mystery peak's name or an alias (whole words, "Mount"/"Peak" ignored) until the round ends. It cannot catch route nicknames that omit the peak's name (e.g. "Keyhole") |
| Labels | `src/data/labels.geojson` | Drawn as a DOM overlay (no glyph server needed); the mystery peak id is never rendered as a label |

## Data provenance
- `peaks.json`: 58 peaks (53 ranked + 5 unranked: Cameron, Conundrum, El Diente, North Eolus, North Maroon).
  Coordinates were snapped to the highest DEM cell within 280 m of reference coordinates, using AWS Terrain Tiles z14
  (~7 m pixels, 3DEP source). Expect ≲30 m uncertainty on broad, flat summits.
- `labels.geojson`: 58 14ers, 25 13ers, 29 passes, 62 towns. 13ers were kept only when exactly one DEM summit matched the
  published elevation near the reference point. Passes were kept only when DEM elevation at the point was within 120 ft of
  the published pass elevation. Town points are approximate town centers.

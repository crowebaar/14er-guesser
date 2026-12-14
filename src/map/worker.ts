import { setWorkerUrl } from 'maplibre-gl';
// MapLibre v6 resolves its worker relative to its own module URL, which breaks once
// Vite bundles it. Emit the (self-contained) worker as a hashed asset and point at it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(workerUrl);

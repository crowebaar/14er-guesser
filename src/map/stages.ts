import type { LabelCategory, Stage } from '../types';

export interface StageConfig {
  /** maxBounds half-width around the summit, statute miles. */
  radiusMi: number;
  minZoom: number;
  imagery: { visible: boolean; opacity: number; saturation: number };
  contours: { opacity: number; saturation: number };
  labels: ReadonlySet<LabelCategory>;
  overlays: boolean;
  /** Drape the 2D layers over 3D terrain and tilt the camera (player may orbit). */
  terrain3d: boolean;
}

const NONE = new Set<LabelCategory>();

export const STAGES: Record<Stage, StageConfig> = {
  1: {
    radiusMi: 4, minZoom: 12.5,
    imagery: { visible: false, opacity: 0, saturation: 0 },
    contours: { opacity: 0.9, saturation: -1 }, // strictly monochrome
    labels: NONE, overlays: false, terrain3d: false,
  },
  2: {
    // 3D terrain: the stage-1 hillshade + contours draped over the AWS/3DEP DEM, camera tilted.
    radiusMi: 4, minZoom: 12.5,
    imagery: { visible: false, opacity: 0, saturation: 0 },
    contours: { opacity: 0.75, saturation: -1 },
    labels: NONE, overlays: false, terrain3d: true,
  },
  3: {
    radiusMi: 4, minZoom: 12.5,
    imagery: { visible: true, opacity: 1, saturation: 0 },
    contours: { opacity: 0.35, saturation: 0 },
    labels: NONE, overlays: false, terrain3d: false,
  },
  4: {
    radiusMi: 14, minZoom: 10.5,
    imagery: { visible: true, opacity: 1, saturation: 0 },
    contours: { opacity: 0.35, saturation: 0 },
    labels: new Set<LabelCategory>(['town', 'pass', '14er']),
    overlays: false, terrain3d: false,
  },
  5: {
    radiusMi: 14, minZoom: 10.5,
    imagery: { visible: true, opacity: 1, saturation: 0 },
    contours: { opacity: 0.45, saturation: 0 },
    labels: new Set<LabelCategory>(['town', 'pass', '14er', '13er', 'trail']),
    overlays: true, terrain3d: false,
  },
};

/** Post-round view: stage 5 content, looser bounds for regional context. */
export const REVEAL: StageConfig = { ...STAGES[5], radiusMi: 25, minZoom: 9 };

export const MAX_ZOOM = 16;
/** Camera for the 3D stage. */
export const PITCH_3D = 60;
export const BEARING_3D = -25;
export const TERRAIN_EXAGGERATION = 1.3;
export const START_ZOOM = 13;

export const STAGE_BLURB: Record<Stage, string> = {
  1: 'Hillshade + contours',
  2: '3D terrain — drag to orbit',
  3: 'Full-color satellite',
  4: 'Wider view + place labels',
  5: 'Roads, trails + names',
};

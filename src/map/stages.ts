import type { LabelCategory, Stage } from '../types';

export interface StageConfig {
  /** maxBounds half-width around the summit, statute miles. */
  radiusMi: number;
  minZoom: number;
  imagery: { visible: boolean; opacity: number; saturation: number };
  contours: { opacity: number; saturation: number };
  labels: ReadonlySet<LabelCategory>;
  overlays: boolean;
}

const NONE = new Set<LabelCategory>();

export const STAGES: Record<Stage, StageConfig> = {
  1: {
    radiusMi: 4, minZoom: 12.5,
    imagery: { visible: false, opacity: 0, saturation: 0 },
    contours: { opacity: 0.9, saturation: -1 }, // strictly monochrome
    labels: NONE, overlays: false,
  },
  2: {
    radiusMi: 4, minZoom: 12.5,
    imagery: { visible: true, opacity: 0.85, saturation: -0.75 },
    contours: { opacity: 0.85, saturation: -0.5 },
    labels: NONE, overlays: false,
  },
  3: {
    radiusMi: 4, minZoom: 12.5,
    imagery: { visible: true, opacity: 1, saturation: 0 },
    contours: { opacity: 0.35, saturation: 0 },
    labels: NONE, overlays: false,
  },
  4: {
    radiusMi: 14, minZoom: 10.5,
    imagery: { visible: true, opacity: 1, saturation: 0 },
    contours: { opacity: 0.35, saturation: 0 },
    labels: new Set<LabelCategory>(['town', 'pass', '14er']),
    overlays: false,
  },
  5: {
    radiusMi: 14, minZoom: 10.5,
    imagery: { visible: true, opacity: 1, saturation: 0 },
    contours: { opacity: 0.45, saturation: 0 },
    labels: new Set<LabelCategory>(['town', 'pass', '14er', '13er']),
    overlays: true,
  },
};

/** Post-round view: stage 5 content, looser bounds for regional context. */
export const REVEAL: StageConfig = { ...STAGES[5], radiusMi: 25, minZoom: 9 };

export const MAX_ZOOM = 16;
export const START_ZOOM = 13;

export const STAGE_BLURB: Record<Stage, string> = {
  1: 'Hillshade + contours',
  2: 'Muted satellite',
  3: 'Full-color satellite',
  4: 'Wider view + place labels',
  5: 'Roads, trails + all labels',
};

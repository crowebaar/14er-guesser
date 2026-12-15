import type { Map as MlMap } from 'maplibre-gl';
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { LabelCategory, LabelProperties } from '../types';
import labelsRaw from '../data/labels.geojson?raw';

export const LABELS = JSON.parse(labelsRaw) as FeatureCollection<Point, LabelProperties>;

/** Lower = placed first when labels collide. */
const PRIORITY: Record<LabelCategory, number> = { town: 1, '14er': 2, pass: 3, '13er': 4, trail: 5 };
const ICON: Record<LabelCategory, string> = { town: '●', '14er': '▲', '13er': '▴', pass: '⌒', trail: '┄' };

interface Item {
  f: Feature<Point, LabelProperties>;
  el: HTMLDivElement;
  w: number;
  h: number;
  extraItem: boolean;
}

export interface AvoidBox {
  lngLat: [number, number];
  halfWidth?: number;
  height?: number;
}

/**
 * DOM label layer with greedy collision culling. Keeps the game free of a glyph
 * server dependency (MapLibre symbol layers need one) and lets us guarantee the
 * mystery peak is never rendered: masked labels are not just hidden, they are
 * skipped entirely.
 */
export class LabelOverlay {
  private root: HTMLDivElement;
  private items: Item[];
  private extra: Item[] = [];
  /** Marker positions: labels keep clear of the tag drawn above each one. */
  private avoid: AvoidBox[] = [];
  private categories: ReadonlySet<LabelCategory> = new Set();
  private masked: ReadonlySet<string> = new Set();
  private frame = 0;

  constructor(private map: MlMap) {
    this.root = document.createElement('div');
    this.root.className = 'label-overlay';
    map.getContainer().appendChild(this.root);
    this.items = LABELS.features.map((f) => this.makeItem(f));
    this.sort();
    map.on('move', this.schedule);
    map.on('resize', this.schedule);
  }

  /** Replace the per-round labels (trail/road names), e.g. when a new peak's file loads. */
  setExtra(features: Feature<Point, LabelProperties>[]) {
    for (const it of this.extra) it.el.remove();
    this.extra = features.map((f) => this.makeItem(f));
    this.items = [...this.items.filter((it) => !it.extraItem), ...this.extra];
    this.sort();
    this.schedule();
  }

  private makeItem(f: Feature<Point, LabelProperties>, extraItem = f.properties.category === 'trail'): Item {
    const el = document.createElement('div');
    el.className = `map-label map-label--${f.properties.category}`;
    el.innerHTML = `<span class="map-label__icon" aria-hidden="true">${ICON[f.properties.category]}</span><span class="map-label__text"></span>`;
    (el.lastElementChild as HTMLSpanElement).textContent = f.properties.name;
    el.style.display = 'none';
    this.root.appendChild(el);
    // Width estimate avoids layout thrash; refined after first measure.
    return { f, el, w: f.properties.name.length * 6.6 + 18, h: 18, extraItem };
  }

  private sort() {
    this.items.sort((a, b) => PRIORITY[a.f.properties.category] - PRIORITY[b.f.properties.category]);
  }

  /**
   * Keep labels off marker tags anchored at their bottom on these points. The default box
   * (≈150×56 px, generous on purpose) fits the summit marker; guess pins pass smaller ones.
   */
  setAvoid(boxes: AvoidBox[]) {
    this.avoid = boxes;
    this.schedule();
  }

  /** Screen boxes labels must not cover: map controls and the summit marker. */
  private obstacles(W: number): [number, number, number, number][] {
    const boxes: [number, number, number, number][] = [];
    const c = this.map.getContainer();
    for (const ctrl of c.querySelectorAll<HTMLElement>('.maplibregl-ctrl-top-left .maplibregl-ctrl, .maplibregl-ctrl-top-right .maplibregl-ctrl, .maplibregl-ctrl-bottom-right .maplibregl-ctrl')) {
      const r = ctrl.getBoundingClientRect(), o = c.getBoundingClientRect();
      boxes.push([r.left - o.left - 2, r.top - o.top - 2, r.right - o.left + 2, r.bottom - o.top + 2]);
    }
    for (const { lngLat, halfWidth = 80, height = 60 } of this.avoid) {
      const { x, y } = this.map.project(lngLat);
      boxes.push([x - halfWidth, y - height, x + halfWidth, y + 4]);
    }
    return boxes.filter((b) => b[2] > 0 && b[0] < W);
  }

  /** Show these categories, skipping the masked feature ids (the mystery peak, guess pins). */
  set(categories: ReadonlySet<LabelCategory>, masked: Iterable<string>) {
    this.categories = categories;
    this.masked = new Set(masked);
    this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.map.off('move', this.schedule);
    this.map.off('resize', this.schedule);
    this.root.remove();
  }

  private schedule = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  };

  private render = () => {
    this.frame = 0;
    const { clientWidth: W, clientHeight: H } = this.map.getContainer();
    const placed: [number, number, number, number][] = this.obstacles(W);
    for (const it of this.items) {
      const { id, category } = it.f.properties;
      let show = this.categories.has(category) && !this.masked.has(id);
      let x = 0, y = 0;
      if (show) {
        const [lon, lat] = it.f.geometry.coordinates;
        ({ x, y } = this.map.project([lon, lat]));
        // Anchor: icon centred on the point, text to the right.
        const box: [number, number, number, number] = [x - 7, y - it.h / 2, x - 7 + it.w, y + it.h / 2];
        if (box[2] < 0 || box[0] > W || box[3] < 0 || box[1] > H) show = false;
        else if (placed.some((b) => box[0] < b[2] + 2 && box[2] + 2 > b[0] && box[1] < b[3] && box[3] > b[1])) show = false;
        else placed.push(box);
      }
      if (show) {
        it.el.style.display = '';
        it.el.style.transform = `translate(${Math.round(x - 7)}px, ${Math.round(y - it.h / 2)}px)`;
        if (!it.el.dataset.measured) {
          it.w = it.el.offsetWidth || it.w;
          it.el.dataset.measured = '1';
        }
      } else if (it.el.style.display !== 'none') {
        it.el.style.display = 'none';
      }
    }
  };
}

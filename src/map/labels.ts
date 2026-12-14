import type { Map as MlMap } from 'maplibre-gl';
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { LabelCategory, LabelProperties } from '../types';
import labelsRaw from '../data/labels.geojson?raw';

export const LABELS = JSON.parse(labelsRaw) as FeatureCollection<Point, LabelProperties>;

/** Lower = placed first when labels collide. */
const PRIORITY: Record<LabelCategory, number> = { town: 1, '14er': 2, pass: 3, '13er': 4 };
const ICON: Record<LabelCategory, string> = { town: '●', '14er': '▲', '13er': '▴', pass: '⌒' };

interface Item {
  f: Feature<Point, LabelProperties>;
  el: HTMLDivElement;
  w: number;
  h: number;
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
  private categories: ReadonlySet<LabelCategory> = new Set();
  private maskId: string | null = null;
  private frame = 0;

  constructor(private map: MlMap) {
    this.root = document.createElement('div');
    this.root.className = 'label-overlay';
    map.getContainer().appendChild(this.root);
    this.items = LABELS.features.map((f) => {
      const el = document.createElement('div');
      el.className = `map-label map-label--${f.properties.category}`;
      el.innerHTML = `<span class="map-label__icon" aria-hidden="true">${ICON[f.properties.category]}</span><span class="map-label__text"></span>`;
      (el.lastElementChild as HTMLSpanElement).textContent = f.properties.name;
      el.style.display = 'none';
      this.root.appendChild(el);
      // Width estimate avoids layout thrash; refined after first measure.
      return { f, el, w: f.properties.name.length * 6.6 + 18, h: 18 };
    });
    this.items.sort((a, b) => PRIORITY[a.f.properties.category] - PRIORITY[b.f.properties.category]);
    map.on('move', this.schedule);
    map.on('resize', this.schedule);
  }

  set(categories: ReadonlySet<LabelCategory>, maskId: string | null) {
    this.categories = categories;
    this.maskId = maskId;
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
    const placed: [number, number, number, number][] = [];
    for (const it of this.items) {
      const { id, category } = it.f.properties;
      let show = this.categories.has(category) && id !== this.maskId;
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

import peaksJson from '../data/peaks.json';
import type { Peak } from '../types';

export const PEAKS: readonly Peak[] = peaksJson as Peak[];
export const PEAKS_BY_ID: ReadonlyMap<string, Peak> = new Map(PEAKS.map((p) => [p.id, p]));

export function getPeak(id: string): Peak {
  const p = PEAKS_BY_ID.get(id);
  if (!p) throw new Error(`Unknown peak id: ${id}`);
  return p;
}

// Træk i et håndtag i 3D → ny værdi i modellen: afrundes til håndtagets trin og begrænses til dets grænser. Ren funktion (muterer modellen).
import { saetSti } from '../core/sti';
import type { Del } from './model3d';

type Model = Record<string, any>;
export function anvendHaandtag(m: Model, felt: string, ny: number, h: Pick<Extract<Del, { type: 'haandtag' }>, 'min' | 'max' | 'trin'>): boolean {
  if (!Number.isFinite(ny)) return false;
  saetSti(m, felt, Math.min(h.max, Math.max(h.min, Math.round(ny / h.trin) * h.trin)));
  return true;
}

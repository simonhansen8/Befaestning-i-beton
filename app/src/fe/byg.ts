// Bygger FE-inddata (fe/kerne.ts) af projektmodellen og en lastkombination. Geometrien (blok, ankre, stænger) hentes fra
// 3D-beskrivelsen (ui/model3d.ts), så FE-modellen altid er den samme armering, som tegnes og regnes med i håndberegningen.
import { fctk005 } from '../core/concrete';
import type { KombinationsResultat } from '../core/kombination';
import { byg3d } from '../ui/model3d';
import type { FeAnker, FeInput, FeMateriale, FeStang, P3 } from './kerne';

type Model = Record<string, any>;

export type Netfinhed = 'grov' | 'normal' | 'fin';
export type Styrker = 'karakteristisk' | 'middel';
export interface FeIndstilling { net: Netfinhed; styrker: Styrker; maxSekunder: number }
export const STANDARD_FE: FeIndstilling = { net: 'normal', styrker: 'karakteristisk', maxSekunder: 240 };
/** Fin celle i forhold til største hef: grov ≈ hef/3,5, normal ≈ hef/4,5, fin ≈ hef/6 (mindst 8 mm). */
export const NETDELER: Record<Netfinhed, number> = { grov: 3.5, normal: 4.5, fin: 6 };

/** Løsermiljø pr. netfinhed: grov = få, grove trin (hurtig overblik), fin = små trin og flere tænder (langsom, mere nøjagtig). */
export const SOLVER_VALG: Record<Netfinhed, { tolerance: number; tandAntal: number; cgTol: number }> = {
  grov: { tolerance: 0.1, tandAntal: 3, cgTol: 1e-3 },
  normal: { tolerance: 0.05, tandAntal: 4, cgTol: 1e-3 },
  fin: { tolerance: 0.03, tandAntal: 5, cgTol: 1e-4 },
};

export interface FeBygning { input: FeInput; hefMax: number; stangAntal: number; kombination: string; advarsler: string[]; gammaMc: number; ankerNavne: number[]; materiale: FeMateriale; ind: FeIndstilling }

export function feMateriale(fck: number, Ec: number, styrker: Styrker, fyk: number, eta1 = 1): FeMateriale {
  const fcm = fck + 8, mid = styrker === 'middel';
  const ft = mid ? 0.3 * fck ** (2 / 3) : fctk005(fck);
  return { Ec, fc: mid ? fcm : fck, ft, Gf: 0.073 * fcm ** 0.18, nu: 0.2, fy: fyk, Es: 200000, tauBar: 2.25 * eta1 * ft, slipBar: 1 };
}

export function byggFe(m: Model, k: KombinationsResultat, fck: number, Ec: number, ind: FeIndstilling, navn = ''): FeBygning {
  const advarsler: string[] = [];
  const scene = byg3d(m, k, null, false, false, false, null, true, null);
  if (!scene.dele.some((d) => d.type === 'boks' && d.rolle === 'beton')) throw new Error('Ingen betonblok i modellen');
  const a = m.anker, pl = m.plade, be = m.beton;
  const ankre: { id: number; x: number; y: number }[] = m.opstilling.anker ?? [];
  const indstoebt = a.type !== 'indlimet';
  const e = pl.afstandTilBeton ?? 0;
  const lastHoejde = pl.lasthoejde ?? e + pl.t / 2;
  const zTop = e > 0 ? Math.max(0, lastHoejde) : 0;
  const tau = a.type === 'indlimet' ? (be.revnet ? a.tauRkCr : a.tauRkUcr) ?? null : null;
  const hr = indstoebt ? (a.hovedForm === 'firkant' ? (a.hovedSide ?? a.dh) : a.dh) / 2 : 0;
  const A0 = a.As ?? (Math.PI * a.d * a.d) / 4;
  const fordeling = k.fordeling, fors = k.forskydning;
  const feAnkre: FeAnker[] = ankre.map((q, i) => ({
    id: q.id, x: q.x, y: q.y, zBund: -a.hef, zTop, As: A0, d: a.d,
    hoved: indstoebt && hr > 0 ? { r: hr, t: a.th ?? 10 } : null, tauMax: tau, slipAnker: 0.5,
    last: [fors?.Vx?.[i] ?? 0, fors?.Vy?.[i] ?? 0, fordeling?.F?.[i] ?? 0] as P3,
    indspaendt: e > 0 && pl.indspaending === 'fuld',
  }));
  if (e > 0 && feAnkre.some((x) => Math.hypot(x.last[0], x.last[1]) > 0)) advarsler.push('Pladen med afstand til betonen er ikke modelleret; forskydningen påføres i lastens højde direkte på boltene, og pladen antages stiv.');
  const stang: FeStang[] = [];
  for (const d of scene.dele) {
    if (d.type !== 'stang' || d.inaktiv) continue;
    stang.push({ fra: d.fra as P3, til: d.til as P3, d: 2 * d.r, gruppe: d.variant === 'tilbehoer' ? 1 : 0 });
  }
  const frie = { xNeg: be.kanter?.xNeg != null, xPos: be.kanter?.xPos != null, yNeg: be.kanter?.yNeg != null, yPos: be.kanter?.yPos != null };
  const hefMax = a.hef;
  const maal = Math.max(8, hefMax / NETDELER[ind.net]);
  const ar = be.armering ?? {};
  const fyk = ar.ankerarmeringTraek?.fyk ?? ar.ankerarmeringForskydning?.fyk ?? 500;
  const eta1 = ar.ankerarmeringTraek?.eta1 ?? 1;
  const mat = feMateriale(fck, Ec, ind.styrker, fyk, eta1);
  const tryk = fordeling && fordeling.C > 0 && fordeling.polygon.length >= 3 ? { C: fordeling.C, polygon: fordeling.polygon as [number, number][] } : null;
  // FE-blokken er større end 3D-visningens: mindst 2,5·hef uden for ankre og plade, så brudkeglen ikke påvirkes af de afskårne sider
  const ring = 2.5 * hefMax;
  const xmin = Math.min(-pl.bx / 2, ...ankre.map((q) => q.x)), xmax = Math.max(pl.bx / 2, ...ankre.map((q) => q.x));
  const ymin = Math.min(-pl.by / 2, ...ankre.map((q) => q.y)), ymax = Math.max(pl.by / 2, ...ankre.map((q) => q.y));
  const dybde = Math.min(be.h, 2 * hefMax + 100);
  const nettoOp = feAnkre.reduce((s, q) => s + q.last[2], 0) - (tryk?.C ?? 0);
  const stoette = nettoOp > 0.05 * Math.max(1, feAnkre.reduce((s, q) => s + Math.abs(q.last[2]), 0)) ? 'top' as const : 'bund' as const;
  // vandret reaktion: på den afskårne side, forskydningen peger mod (trykreaktion); peger den mod en fri kant, tages reaktionen på modsatte side
  const sumVx = feAnkre.reduce((t, q) => t + q.last[0], 0), sumVy = feAnkre.reduce((t, q) => t + q.last[1], 0);
  let lateral: FeInput['lateral'] = null;
  if (Math.hypot(sumVx, sumVy) > 1e-3 * Math.max(1, feAnkre.reduce((t, q) => t + Math.hypot(q.last[0], q.last[1]), 0))) {
    const akseX = Math.abs(sumVx) >= Math.abs(sumVy);
    const pos = (akseX ? sumVx : sumVy) > 0;
    const fri = akseX ? (pos ? frie.xPos : frie.xNeg) : (pos ? frie.yPos : frie.yNeg), friModsat = akseX ? (pos ? frie.xNeg : frie.xPos) : (pos ? frie.yNeg : frie.yPos);
    const side = (p: boolean) => (akseX ? (p ? 'x+' : 'x-') : (p ? 'y+' : 'y-')) as NonNullable<FeInput['lateral']>;
    lateral = !fri ? side(pos) : !friModsat ? side(!pos) : null;
  }
  const input: FeInput = {
    blok: {
      x0: frie.xNeg ? -be.kanter.xNeg : xmin - ring, x1: frie.xPos ? be.kanter.xPos : xmax + ring,
      y0: frie.yNeg ? -be.kanter.yNeg : ymin - ring, y1: frie.yPos ? be.kanter.yPos : ymax + ring, z0: -dybde,
    },
    frie, ankre: feAnkre, stang, tryk, mat, maal, stoette, ringR: 2 * hefMax, lateral,
  };
  if (be.h > dybde) advarsler.push(`Betonen er ${be.h} mm tyk, men modellen afskæres ${dybde.toFixed(0)} mm under overfladen${stoette === 'bund' ? '; undersiden er lejet lodret' : ''}.`);
  if (stoette === 'top') advarsler.push('Nettolasten er træk: modellen understøttes på overfladen uden for en ring med radius 2·hef om ankrene (som i en prøvningsramme), så brudkeglen er fri.');
  return { input, hefMax, stangAntal: stang.length, kombination: navn, advarsler, gammaMc: k.detaljer.gamma.Mc, ankerNavne: ankre.map((q) => q.id), materiale: mat, ind };
}

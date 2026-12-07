// Udmattelse (EN 1992-4, kap. 8) med DK NA 4.4.1(2) og 4.4.2.3. Lasten i lastkombinationen er den karakteristiske øvre værdi Ek,max;
// nedre værdi er R·Ek,max (R = Fmin/Fmax: 0 = pulserende, −1 = vekslende forskydning). Amplituden ΔEk = Ek,max − Ek,min.
import type { Last } from './loads';
import type { Indstillinger } from './settings';
import type { Partialkoefficienter } from './partials';
import type { AnkerStaal } from './steel';
import { beregnKombination, type Brudform, type Kernemodel, type KombinationsResultat } from './kombination';

export interface UdmattelseModel {
  /** R = Fmin/Fmax for hele lastspektret (−1 ≤ R < 1). */
  R: number;
  /** γF,fat (DS/EN 1990 DK NA: 1,0 ved variationskoefficient ≤ 10 %, 1,3 ved 30 %, lineær interpolation). */
  gammaF: number;
  /** γMc,fat for betonbrudformer; tom = γC·1,1 (udmattelsesstyrke af beton, DK NA 4.4.2.3). */
  gammaMcFat: number | null;
  /** ETA: udmattelsesresistenser ΔNRk,s, ΔNRk,p, ΔVRk,s for 2·10⁶ lastcyklusser [N]. */
  dNRks: number | null; dNRkp: number | null; dVRks: number | null;
  /** ETA: ψF,N, ψF,V (≤ 1) og eksponenterne αs, αc. */
  psiFN: number; psiFV: number; alphaS: number; alphaC: number;
  /** Bekræftelse af 8.1(6): ingen ringspalte, permanent forspænding på ankeret. */
  forspaendt: boolean;
}
export const STANDARD_UDMATTELSE: UdmattelseModel = {
  R: 0, gammaF: 1, gammaMcFat: null, dNRks: null, dNRkp: null, dVRks: null, psiFN: 1, psiFV: 1, alphaS: 1, alphaC: 1, forspaendt: false,
};

/** DK NA tabel 4.4.2.3: γMs,fat efter konsekvensklasse. */
export const GAMMA_MS_FAT = { CC1: 1.26, CC2: 1.54, CC3: 1.88 } as const;
/** Faktor på γC for udmattelsesstyrke af beton (DK NA til DS/EN 1992-1-1). */
export const GAMMA_C_FAT_FAKTOR = 1.1;

const TRAEK = ['N_s', 'N_p', 'N_c', 'N_sp', 'N_cb'];
const FORSK = ['V_s', 'V_cp', 'V_c'];

export interface UdmattelseResultat extends KombinationsResultat {
  udmattelse: { R: number; gammaF: number; gammaMsFat: number; gammaMcFat: number; dEk: Record<string, number>; etaMangler: string[]; betaN: number; betaV: number; betaNs: number; betaVs: number };
}

export function beregnUdmattelse(
  m: Kernemodel, st: AnkerStaal, p: Partialkoefficienter, ind: Indstillinger, lk: Last, Ec: number, alphaSus: number, u: UdmattelseModel,
): UdmattelseResultat {
  const skal = (l: Last, k: number): Last => ({ ...l, N: l.N * k, Vx: l.Vx * k, Vy: l.Vy * k, Mx: l.Mx * k, My: l.My * k, T: l.T * k });
  const hoj = beregnKombination(m, st, p, ind, lk, Ec, alphaSus);
  const lav = beregnKombination(m, st, p, ind, skal(lk, u.R), Ec, alphaSus);
  const n = m.opstilling.anker.length;
  const gMs = GAMMA_MS_FAT[ind.konsekvensklasse] ?? GAMMA_MS_FAT.CC2;
  const gMc = u.gammaMcFat ?? p.gammaC * GAMMA_C_FAT_FAKTOR;
  const psiN = n > 1 ? u.psiFN : 1, psiV = n > 1 ? u.psiFV : 1;
  const finder = (r: KombinationsResultat, id: string) => r.brudformer.find((b) => b.id === id);
  const dMaksAnker = Math.max(0, ...hoj.fordeling.F.map((f, i) => Math.max(0, f) - Math.max(0, lav.fordeling.F[i] ?? 0)));
  const dEk: Record<string, number> = {};
  const etaMangler: string[] = [];
  const brudformer: Brudform[] = hoj.brudformer.filter((b) => TRAEK.concat(FORSK).includes(b.id)).map((b) => {
    const a = finder(lav, b.id);
    if (!b.relevant) return b;
    let d: number;
    if (b.id === 'N_s' || b.id === 'N_p') d = dMaksAnker;
    else if (TRAEK.includes(b.id)) d = Math.abs(b.Ed - (a?.Ed ?? 0));
    else d = (1 - u.R) * Math.max(b.Ed, u.R < 0 ? (a?.Ed ?? 0) / Math.abs(u.R) : 0);
    const Ed = u.gammaF * d;
    dEk[b.id] = d;
    let Rd: number, Rk: number;
    const beton = ['N_c', 'N_sp', 'N_cb', 'V_cp', 'V_c'].includes(b.id);
    if (beton) {
      const rk = b.id === 'V_c' && a?.relevant && a.Rk > 0 && (b.Rk <= 0 || a.Rk < b.Rk) ? a.Rk : b.Rk;
      Rk = 0.5 * rk; Rd = Rk / gMc;
    } else {
      const eta = b.id === 'N_s' ? u.dNRks : b.id === 'N_p' ? u.dNRkp : u.dVRks;
      if (eta == null) { if (d > 0) etaMangler.push(b.id); Rk = 0; Rd = 0; } else { Rk = eta; Rd = ((b.id === 'V_s' ? psiV : psiN) * eta) / (b.id === 'N_p' ? gMc : gMs); }
    }
    return { ...b, Ed, Rd, Rk, udnyttelse: d === 0 ? 0 : Rd > 0 ? Ed / Rd : Infinity };
  });
  const ud = (id: string) => brudformer.find((b) => b.id === id && b.relevant)?.udnyttelse ?? 0;
  const betaNs = ud('N_s'), betaVs = ud('V_s');
  const betaN = Math.max(ud('N_p'), ud('N_c'), ud('N_sp'), ud('N_cb')), betaV = Math.max(ud('V_cp'), ud('V_c'));
  const kombi = (id: string, bn: number, bv: number, alpha: number): Brudform => ({
    id, relevant: bn > 0 && bv > 0, Ed: 0, Rd: 0, Rk: 0, styrendeAnker: null,
    udnyttelse: bn > 0 && bv > 0 ? bn ** alpha + bv ** alpha : 0,
  });
  const udenNV = brudformer.filter((b) => b.id !== 'NV_s' && b.id !== 'NV_c');
  const alle = [...udenNV, kombi('NV_s', betaNs, betaVs, u.alphaS), kombi('NV_c', betaN, betaV, u.alphaC)];
  let maks = 0; let styrende: string | null = null;
  for (const b of alle) if (b.relevant && b.udnyttelse != null && (b.udnyttelse > maks || styrende === null)) { maks = b.udnyttelse; styrende = b.id; }
  return {
    ...hoj, brudformer: alle, maksUdnyttelse: maks, styrendeBrudform: styrende,
    udmattelse: { R: u.R, gammaF: u.gammaF, gammaMsFat: gMs, gammaMcFat: gMc, dEk, etaMangler, betaN, betaV, betaNs, betaVs },
  };
}

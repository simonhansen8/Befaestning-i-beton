// Brand (EN 1992-4, Anneks D – informativ): konservative karakteristiske resistenser under brandpåvirkning, når ETA mangler.
// Gyldigt for indstøbte bolte med hoved og indlimede anker, brandpåvirkning fra én side (standardbrandkurven), op til 120 min.
// Rene tal; ingen tekst.
import type { Partialkoefficienter } from './partials';

export type Brandminutter = 30 | 60 | 90 | 120;
export const BRANDKLASSER: readonly Brandminutter[] = [30, 60, 90, 120];

/** Brandvarighed → søjle i tabel D.1/D.2 (30 = R15–R30, 60 = R45–R60, 90 = R90, 120 = op til R120). */
const soejle = (min: number): number => (min <= 30 ? 0 : min <= 60 ? 1 : min <= 90 ? 2 : 3);

/** Tabel D.1: σRk,s,fi [MPa] for kulstofstål, og mindste hef [mm]. */
const KULSTOF: Record<number, { hefMin: number; v: readonly number[] }> = {
  6: { hefMin: 30, v: [10, 9, 7, 5] }, 8: { hefMin: 30, v: [10, 9, 7, 5] }, 10: { hefMin: 40, v: [15, 13, 10, 8] }, 12: { hefMin: 50, v: [20, 15, 13, 10] },
};
/** Tabel D.2: σRk,s,fi [MPa] for rustfrit stål (mindst A4). */
const RUSTFRI: Record<number, { hefMin: number; v: readonly number[] }> = {
  6: { hefMin: 30, v: [10, 9, 7, 5] }, 8: { hefMin: 30, v: [20, 16, 12, 10] }, 10: { hefMin: 40, v: [25, 20, 16, 14] }, 12: { hefMin: 50, v: [30, 25, 20, 16] },
};

export const erRustfri = (staalklasse: string): boolean => /^A4/i.test(staalklasse);

export interface SigmaFi { sigma: number; kilde: 'tabel' | 'eta'; rustfri: boolean; raekke: 6 | 8 | 10 | 12; hefMin: number; hefOk: boolean; dUnder6: boolean }

/** σRk,s,fi (D.4.2.1). `sigmaEta` (fra ETA for den valgte brandvarighed) har forrang. Rækken vælges efter nærmeste mindre diameter. */
export function sigmaRkSFi(p: { staalklasse: string; d: number; hef: number; minutter: number; sigmaEta?: number | null }): SigmaFi {
  const rustfri = erRustfri(p.staalklasse);
  const raekke = (p.d <= 6 ? 6 : p.d <= 8 ? 8 : p.d <= 10 ? 10 : 12) as 6 | 8 | 10 | 12;
  const t = (rustfri ? RUSTFRI : KULSTOF)[raekke]!;
  const eta = p.sigmaEta != null && p.sigmaEta > 0;
  return { sigma: eta ? p.sigmaEta! : t.v[soejle(p.minutter)]!, kilde: eta ? 'eta' : 'tabel', rustfri, raekke, hefMin: t.hefMin, hefOk: p.hef >= t.hefMin, dUnder6: p.d < 6 };
}

/** Faktor på N⁰Rk,c (D.2/D.3): (hef/200)·N⁰Rk,c, 0,8 gange så meget mellem 90 og 120 min, højst N⁰Rk,c. */
export const brandKeglefaktor = (hef: number, minutter: number): number => Math.min(1, ((minutter <= 90 ? 1 : 0.8) * hef) / 200);
/** Faktor på NRk,p (D.4/D.5) og V⁰Rk,c (D.10/D.11): 0,25 op til 90 min, 0,20 derover. */
export const brandFaktor25 = (minutter: number): number => (minutter <= 90 ? 0.25 : 0.2);

/** Partialkoefficienter under brand (D.2): γM,fi = 1,0; for beton i træk γM,fi·γinst. */
export function brandPartialer(p: Partialkoefficienter): Partialkoefficienter {
  return { ...p, gammaMs: 1, gammaMsV: 1, gammaMcV: 1, gammaMc: p.gammaInst, gammaMp: p.gammaInst, gammaMsp: p.gammaInst, gammaMsRe: 1 };
}

/** Brandvalg til beregningen af én lastkombination. */
export interface BrandValg {
  minutter: Brandminutter;
  /** σRk,s,fi [MPa] og As → NRk,s,fi = VRk,s,fi = σ·As (D.1, D.6); M⁰Rk,s,fi = 1,2·Wel·σ (D.7). */
  sigma: number;
  /** Bindingsstyrke under brand (ETA) for indlimede anker; null = mangler (kan ikke eftervises). */
  tauFi: number | null;
}

/** Brandparametre i modellen (gælder alle brandlastkombinationer). */
export interface BrandModel {
  /** Brandpåvirkning fra 'en' eller 'flere' sider (D.1(5)). */
  sider: 'en' | 'flere';
  /** σRk,s,fi fra ETA [MPa] (overstyrer tabel D.1/D.2) for den længste brandvarighed i brug; null = tabelværdi. */
  sigmaRkSFi: number | null;
  /** τRk,fi fra ETA [MPa] for indlimede anker (ingen konservativ nedre grænse i normen, D.4.2.3). */
  tauRkFi: number | null;
}
export const STANDARD_BRAND: BrandModel = { sider: 'en', sigmaRkSFi: null, tauRkFi: null };

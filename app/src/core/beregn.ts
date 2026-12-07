// Samlet beregning af et projekt: validering, alle lastkombinationer, valg af armeringskant og strukturerede resultater.
// Rene tal og kodede diagnoser; ingen tekst. Laster er altid designværdier (inkl. K_FI).
import { fckAf } from './concrete';
import { diagnostikArmering, diagnostikArmeringsDaeklag, diagnostikKombination, diagnostikValgtArmeringskant } from './diagnostik-kombination';
import type { Diagnostik } from './diagnostik';
import { beregnKombination, vaelgArmeringsKant, type KombinationsResultat } from './kombination';
import { BRANDKLASSER, sigmaRkSFi, STANDARD_BRAND, type BrandModel, type Brandminutter } from './brand';
import { diagnostikBrand, diagnostikSeismik, diagnostikUdmattelse, diagnostikGenerelt } from './diagnostik-tilfaelde';
import { STANDARD_SEISMIK, type SeismikModel } from './seismik';
import { beregnUdmattelse, STANDARD_UDMATTELSE, type UdmattelseModel } from './udmattelse';
import type { Last } from './loads';
import { partialkoefficienter, type Partialkoefficienter } from './partials';
import { indstillingerForSituation, parseIndstillinger, youngBeton, type IndstillingerInput, type Indstillinger, type Tilfaelde } from './settings';
import { afledStaal, type AnkerStaal, type AnkerStaalInput } from './steel';
import { afvigelserFraDkNa, validerModel, type ValideringsModel } from './validering';

export type Projektlast = Last & {
  alphaSus?: number | null;
  /** Dimensioneringstilfælde; udeladt = vedvarende/midlertidig (eller den globale `indstillinger.situation`). */
  tilfaelde?: Tilfaelde;
  /** Brandvarighed [min] for tilfældet 'brand' (30, 60, 90 eller 120; standard 60). */
  brandMin?: Brandminutter;
};

export interface Projektmodel extends ValideringsModel {
  anker: ValideringsModel['anker'] & AnkerStaalInput & { staalklasse: string; gammaInst?: number };
  laster: Projektlast[];
  indstillinger?: IndstillingerInput & { sigmaAdm?: number };
  /** Brandparametre (Anneks D); kun brugt af lastkombinationer med tilfældet 'brand'. */
  brand?: Partial<BrandModel>;
  /** Seismiske parametre (kap. 9, Anneks C); kun brugt af lastkombinationer med tilfældet 'jordskaelv'. */
  seismik?: Partial<SeismikModel>;
  /** Udmattelse (kap. 8); kun brugt af lastkombinationer med tilfældet 'udmattelse'. */
  udmattelse?: Partial<UdmattelseModel>;
}

export interface KombinationsOutput {
  index: number; navn: string; last: Last; alphaSus: number;
  tilfaelde: Tilfaelde; brandMin: Brandminutter | null;
  resultat: KombinationsResultat; diagnostik: Diagnostik[];
  maksUdnyttelse: number; styrendeBrudform: string | null;
  /** Udnyttelse ≤ 1 og ingen fejl i kombinationen. */
  ok: boolean;
}

export interface ProjektResultat {
  /** 'fejl' hvis modellen eller en kombination har en diagnose med niveau 'fejl'. */
  tilstand: 'ok' | 'fejl';
  /** Tilstand ok og alle kombinationer ok. */
  ok: boolean;
  diagnostik: Diagnostik[];
  indstillinger: Indstillinger;
  partialkoefficienter: Partialkoefficienter;
  staal: AnkerStaal;
  fck: number; Ec: number;
  armeringskant: { kant: string; udnyttelse: number; kombinationIndex: number } | null;
  kombinationer: KombinationsOutput[];
  /** Første kombination med største udnyttelse. */
  styrendeKombination: number | null;
  maksUdnyttelse: number | null;
  styrendeBrudform: string | null;
}

export function beregnProjekt(m: Projektmodel): ProjektResultat {
  const { indstillinger: ind, bemaerkninger } = parseIndstillinger(m.indstillinger ?? {});
  const fck = fckAf(m.beton);
  const Ec = youngBeton(ind, fck);
  const st = afledStaal({ staalklasse: m.anker.staalklasse, fuk: m.anker.fuk, fyk: m.anker.fyk, duktil: m.anker.duktil, d: m.anker.d, gevind: m.anker.gevind, As: m.anker.As });
  const p = partialkoefficienter(ind, { type: m.anker.type, fuk: st.fuk, fyk: st.fyk, gammaInstIndlimet: m.anker.gammaInst });
  const modelDiag: Diagnostik[] = [
    ...bemaerkninger.map((b): Diagnostik => ({ niveau: b.niveau, kode: 'indstilling-justeret', felt: b.felt, paragraf: '', data: { tekst: b.tekst } })),
    ...validerModel(m, ind, fck, m.indstillinger?.sigmaAdm ?? 0),
    ...afvigelserFraDkNa(ind, p.gamma3),
    ...diagnostikArmeringsDaeklag(m as never),
    ...diagnostikGenerelt(m as never),
  ];
  const base = { indstillinger: ind, partialkoefficienter: p, staal: st, fck, Ec };
  if (modelDiag.some((d) => d.niveau === 'fejl')) {
    return { tilstand: 'fejl', ok: false, diagnostik: modelDiag, ...base, armeringskant: null, kombinationer: [], styrendeKombination: null, maksUdnyttelse: null, styrendeBrudform: null };
  }
  const global: Tilfaelde = ind.situation === 'ulykke' ? 'ulykke' : 'varig';
  const lk = m.laster.map((l) => ({ last: l as Last, alphaSus: l.alphaSus ?? m.anker.alphaSus, tilfaelde: l.tilfaelde ?? global, brandMin: (l.tilfaelde === 'brand' ? (BRANDKLASSER.includes(l.brandMin as Brandminutter) ? l.brandMin : 60) : null) as Brandminutter | null }));
  // Partialkoefficienter pr. dimensioneringstilfælde (ulykke og brand: DK NA Tabel 4.1, højre kolonne – DK NA D.2(2) henviser dertil; seismik: som vedvarende, 4.4.2.2(2)).
  const indVarig = indstillingerForSituation(m.indstillinger ?? {}, 'varig');
  const indUlykke = indstillingerForSituation(m.indstillinger ?? {}, 'ulykke');
  const ankerPartial = { type: m.anker.type, fuk: st.fuk, fyk: st.fyk, gammaInstIndlimet: m.anker.gammaInst };
  const pVarig = partialkoefficienter(indVarig, ankerPartial);
  const pTilfaelde = (t: Tilfaelde): { ind: Indstillinger; p: Partialkoefficienter } =>
    t === 'ulykke' ? { ind: indUlykke, p: partialkoefficienter(indUlykke, ankerPartial) }
      : t === 'brand' ? { ind: indUlykke, p: partialkoefficienter(indUlykke, ankerPartial) } : { ind: indVarig, p: pVarig };
  const brand: BrandModel = { ...STANDARD_BRAND, ...(m.brand ?? {}) };
  const seismik: SeismikModel = { ...STANDARD_SEISMIK, ...(m.seismik ?? {}) };
  const udmattelse: UdmattelseModel = { ...STANDARD_UDMATTELSE, ...(m.udmattelse ?? {}) };
  // Forskydningsarmeringens kant vælges ud fra de kombinationer, hvor armeringen kan indgå (ikke brand).
  const kandidater = lk.map((k, i) => ({ k, i })).filter((x) => x.k.tilfaelde !== 'brand' && x.k.tilfaelde !== 'udmattelse');
  const valgt0 = vaelgArmeringsKant(m, st, p, ind, kandidater.map((x) => x.k), Ec);
  const valgt = valgt0 ? { ...valgt0, kombinationIndex: kandidater[valgt0.kombinationIndex]?.i ?? valgt0.kombinationIndex } : null;
  const mm = valgt
    ? { ...m, beton: { ...m.beton, armering: { ...m.beton.armering, ankerarmeringForskydning: { ...m.beton.armering.ankerarmeringForskydning, kant: valgt.kant } } } }
    : m;
  if (valgt) modelDiag.push(diagnostikValgtArmeringskant(valgt));
  const kombinationer: KombinationsOutput[] = lk.map((k, index) => {
    const tp = pTilfaelde(k.tilfaelde);
    const bv = k.tilfaelde === 'brand' ? { minutter: k.brandMin!, sigma: sigmaRkSFi({ staalklasse: m.anker.staalklasse, d: m.anker.d, hef: m.anker.hef, minutter: k.brandMin!, sigmaEta: brand.sigmaRkSFi, brugTabel: brand.brugTabel }).sigma, tauFi: brand.tauRkFi ?? null } : null;
    const r = k.tilfaelde === 'udmattelse' ? beregnUdmattelse(mm, st, tp.p, tp.ind, k.last, Ec, k.alphaSus, udmattelse) : beregnKombination(mm, st, tp.p, tp.ind, k.last, Ec, k.alphaSus, bv ? { brand: bv } : k.tilfaelde === 'jordskaelv' ? { seismik } : {});
    const diagnostik = [
      ...diagnostikKombination(mm, tp.ind, r, fck, k.alphaSus), ...diagnostikArmering(mm, r),
      ...(bv ? diagnostikBrand(mm as never, brand, k.brandMin!, fck) : []),
      ...(k.tilfaelde === 'udmattelse' ? diagnostikUdmattelse(mm as never, udmattelse, r as never, tp.ind) : []),
      ...(k.tilfaelde === 'jordskaelv' ? diagnostikSeismik(mm as never, seismik, r, st.fuk, st.fyk, m.beton.revnet) : []),
    ];
    return {
      index, navn: k.last.navn ?? `LK${index + 1}`, last: k.last, alphaSus: k.alphaSus, tilfaelde: k.tilfaelde, brandMin: k.brandMin,
      resultat: r, diagnostik,
      maksUdnyttelse: r.maksUdnyttelse, styrendeBrudform: r.styrendeBrudform,
      ok: r.maksUdnyttelse <= 1 && !diagnostik.some((d) => d.niveau === 'fejl'),
    };
  });
  let styrende: number | null = null;
  kombinationer.forEach((k, i) => { if (styrende === null || k.maksUdnyttelse > kombinationer[styrende]!.maksUdnyttelse) styrende = i; });
  const tilstand = modelDiag.some((d) => d.niveau === 'fejl') || kombinationer.some((k) => k.diagnostik.some((d) => d.niveau === 'fejl')) ? 'fejl' : 'ok';
  const s = styrende === null ? null : kombinationer[styrende]!;
  return {
    tilstand, ok: tilstand === 'ok' && kombinationer.every((k) => k.ok), diagnostik: modelDiag, ...base,
    armeringskant: valgt, kombinationer, styrendeKombination: styrende, maksUdnyttelse: s?.maksUdnyttelse ?? null, styrendeBrudform: s?.styrendeBrudform ?? null,
  };
}

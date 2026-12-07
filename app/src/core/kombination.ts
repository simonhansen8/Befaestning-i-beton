// Samlet eftervisning af én lastkombination: alle brudformer og interaktion. Rene tal; ingen tekst.
import { eftervisBond, type BondResultat } from './bond';
import { brandFaktor25, brandKeglefaktor, type BrandValg } from './brand';
import { alphaEq, alphaGap, flytningsfaktor, type SeismikModel } from './seismik';
import { eftervisBetonkegle, type KegleResultat } from './cone';
import { fckAf } from './concrete';
import { kantbrud, type KantbrudResultat } from './edgebreakout';
import { interaktionBeton, interaktionBetonSeismisk, interaktionStaal, interaktionStaalSeismisk, type ArmeringsTilfaelde } from './interaction';
import { fordelForskydning, fordelTraek, slidsStivhed, type Anker, type ForskydningsFordeling, type Last, type TraekFordeling } from './loads';
import { minKantafstand, type Kanter, type KantNavn } from './geometry';
import type { Partialkoefficienter } from './partials';
import {
  armeringForskydningVirkning, armeringTraekVirkning, armeringsKant, forankringsLaengde, type ForankringsLaengde, eftervisForskydningsArmering, eftervisTraekArmering, vaelgArmKant,
  traekForankring, type ArmeringT, type ArmeringV, type ForskydningsArmering, type ForskydningsArmeringResultat, type TraekArmering, type TraekForankring,
} from './reinforcement';
import { sideblowout, type SideblowoutGruppe } from './sideblowout';
import { harLoeftestang, pryout, staalbrudForskydning } from './shear';
import type { Indstillinger } from './settings';
import { spaltning, type SpaltningMellem } from './splitting';
import type { AnkerStaal } from './steel';
import { hovedareal, staalbrudTraek, traekOversigt, udnyttelse, udtraekning, type TraekOversigt } from './tension';

export interface KernemodelAnker {
  type: 'indstoebt' | 'indlimet'; d: number; dnom?: number | null; hef: number;
  dh: number; th: number; hovedForm?: 'rund' | 'firkant'; hovedSide?: number | null;
  NRksEta?: number | null; VRksEta?: number | null; M0RksEta?: number | null; k7?: number | null; k8?: number | null; k11: number;
  tauRkCr: number | null; tauRkUcr: number | null; psiC: number; psi0Sus: number; alphaSus: number;
  kcrN: number | null; kucrN: number | null; ccrN: number | null; scrN: number | null; ccrSp: number | null; scrSp: number | null;
  hmin: number | null; d0: number;
}
export interface KernemodelBeton {
  klasse?: string | null; fck?: number | null; revnet: boolean; h: number; cnom: number; kanter: Partial<Kanter>;
  armering: {
    afskalning: string; kantarmering: string; kantarmeringAfstand: number | null; kantarmeringDiameter: number | null; splitArmering: boolean;
    ankerarmeringTraek: TraekArmering; ankerarmeringForskydning: ForskydningsArmering;
  };
}
export interface Kernemodel {
  beton: KernemodelBeton; anker: KernemodelAnker;
  plade: { bx: number; by: number; t: number; hulfrigang: string; afstandTilBeton?: number; lasthoejde?: number | null; mellemlaeg: string; indspaending: string };
  opstilling: { anker: Anker[] };
}

/** Ensartet resultat for én brudform. Ed/Rd/Rk er last/kapacitet i N. */
export interface Brudform {
  id: string; relevant: boolean; Ed: number; Rd: number; Rk: number; udnyttelse: number | null;
  styrendeAnker: number | number[] | null;
}

/** Mellemresultater til visning af beregningen og brudlegemerne pr. brudform (ingen ny beregning). */
export interface Detaljer {
  gamma: { Ms: number; Mp: number; Mc: number; Msp: number; McV: number; MsV: number; MsRe: number };
  N_s?: { As: number; fuk: number; eta: number | null };
  N_p?: { ah?: number; k2?: number; bond?: BondResultat };
  N_c?: KegleResultat;
  N_sp?: SpaltningMellem;
  N_cb?: SideblowoutGruppe;
  V_s?: { As: number; fuk: number; loeftestang: boolean; duktil: boolean };
  V_cp?: { kegle?: KegleResultat; k8?: number; enkeltStyrer?: boolean };
  /** Forreste række og excentricitet er i kantbrud.styrende / kanterPr. */
  NV_s?: { betaN: number; betaV: number };
  NV?: { betaN: number; betaV: number; styrendeTraek: string | null; styrendeForskydning: string | null; ligning: string; I755?: number; I756?: number; k11: number; valg: string };
  /** Ankerarmering: fbd og α for N_a; es, z, fbd og α for V_re/V_a. */
  N_a?: { fbd: number; alpha: number; NRdBen: number };
  V_re?: ForskydningsArmeringResultat['mellem'];
  stor: boolean;
}

export interface KombinationsResultat {
  detaljer: Detaljer;
  brudformer: Brudform[];
  maksUdnyttelse: number; styrendeBrudform: string | null;
  fordeling: TraekFordeling; traek: TraekOversigt; forskydning: ForskydningsFordeling;
  armT: ArmeringT; armV: ArmeringV; tilfaelde: ArmeringsTilfaelde; kantbrud: KantbrudResultat;
  /** Forankringslængde lbd uden for brudlegemet for ankerarmeringen (kun hvis aktiv). */
  forank: { T: ForankringsLaengde | null; V: ForankringsLaengde | null };
  /** Trækarmeringens ben: forankring uden for brudkeglen sammenholdt med lbd (kun hvis aktiv). */
  forankT: TraekForankring | null;
  /** Hvorfor spaltning/stålbrud er irrelevant (til diagnostik). */
  spaltningAarsag: string | null; staalForskydningAarsag: string | null; loeftestang: boolean;
  /** Valgt armeringskant (forreste række) og om forskydningsarmeringen dækker en kant. */
  armKant: { kant: KantNavn } | null;
}

const trad = (b: { id: string; relevant: boolean; udnyttelse: number | null; styrendeAnker: number | number[] | null }, Ed: number, Rd: number, Rk: number): Brudform =>
  ({ id: b.id, relevant: b.relevant, Ed, Rd, Rk, udnyttelse: b.udnyttelse, styrendeAnker: b.styrendeAnker });
const fraTraek = (e: { id: string; relevant: boolean; NEd: number; NRd: number; NRk: number; udnyttelse: number | null; styrendeAnker: number | number[] | null }) =>
  trad(e, e.NEd, e.NRd, e.NRk);

export interface KombinationsValg {
  /** Brand (EN 1992-4, Anneks D): konservative brandresistenser; ankerarmering og kantarmering medregnes ikke. */
  brand?: BrandValg;
  /** Seismik (EN 1992-4, kap. 9 og Anneks C): Rk,eq = αgap·αeq·R⁰k,eq; betonen regnes revnet; interaktion efter (C.9). */
  seismik?: SeismikModel;
}

export function beregnKombination(
  m0: Kernemodel, st0: AnkerStaal, p: Partialkoefficienter, ind: Indstillinger, lk: Last, Ec: number, alphaSus: number, valg: KombinationsValg = {},
): KombinationsResultat {
  const brand = valg.brand, seis = valg.seismik;
  // Brand: ankerarmering og kantarmering medregnes ikke (Anneks D dækker dem ikke); stålstyrker følger tabel D.1/D.2 (se nedenfor).
  const m: Kernemodel = brand
    ? { ...m0, beton: { ...m0.beton, armering: { ...m0.beton.armering, kantarmering: 'ingen', splitArmering: false, ankerarmeringTraek: { ...m0.beton.armering.ankerarmeringTraek, aktiv: false }, ankerarmeringForskydning: { ...m0.beton.armering.ankerarmeringForskydning, aktiv: false } } } }
    : m0;
  const st = st0;
  const ankre = m.opstilling.anker, ar = m.beton.armering;
  const indl = m.anker.type === 'indlimet';
  const fckRaa = fckAf(m.beton);
  // Brand: alle betonbrudformer regnes for revnet C20/25 (D.4.2.2, D.4.2.3, D.4.3.3).
  const fck = brand ? 20 : Math.min(fckRaa, 60);
  const revnet = brand || seis ? true : m.beton.revnet;
  const NRksFi = brand ? (brand.sigma ?? 0) * st.As : null;
  const Wel0 = (Math.PI * Math.sqrt((4 * st.As) / Math.PI) ** 3) / 32;
  const hefB = m.anker.hef;
  const n0Faktor = brand ? brandKeglefaktor(hefB, brand.minutter) : undefined;
  const stor = m.plade.hulfrigang === 'stor';
  const f = fordelTraek(ankre, st.As, m.plade, lk, { Es: ind.Es, Ec, kanter: m.beton.kanter });
  const t = traekOversigt(ankre, f.F, f);
  const { kx, ky } = slidsStivhed(ankre);
  const v = fordelForskydning(ankre, kx, ky, lk);
  const cMinAlle = minKantafstand(ankre, m.beton.kanter);
  const armT = armeringTraekVirkning(ar.ankerarmeringTraek, m.anker.hef, m.anker.d);
  const out: Brudform[] = [];
  // Seismik: reduktionsfaktorer (C.8, Tabel C.3, C.11). Gruppe = flere ankre i brudformen (også hvis kun ét i gruppen er trukket/forskydningsbelastet: se Tabel C.3 note a).
  const nT = t.traekAnkre.length, nVa = v.V.filter((x) => x > 0.001 * Math.max(0, ...v.V) && x > 1).length;
  const aGap = seis ? alphaGap(m.plade.hulfrigang === 'normal', seis.hulFyldt) : 1;
  const fN = seis ? flytningsfaktor(seis.deltaNreq, seis.deltaNeq) : 1, fVd = seis ? flytningsfaktor(seis.deltaVreq, seis.deltaVeq) : 1;
  const seisFaktor = (id: string): number => (!seis ? 1 : id.startsWith('V_') ? alphaEq(id, nVa > 1, !indl) * aGap * fVd : alphaEq(id, nT > 1, !indl) * fN);
  const skalEft = <T extends { NRk: number; NRd: number; udnyttelse: number | null }>(e: T, id: string): T => { const k = seisFaktor(id); return k === 1 ? e : { ...e, NRk: e.NRk * k, NRd: e.NRd * k, udnyttelse: e.udnyttelse == null ? null : e.udnyttelse / k }; };

  // ---- træk
  const N_s = skalEft(staalbrudTraek({ As: st.As, fuk: st.fuk, NRksEta: brand ? NRksFi : seis?.NRksEq ?? m.anker.NRksEta, gammaMs: p.gammaMs }, t), 'N_s');
  out.push(fraTraek(N_s));
  const kegle = { hef: m.anker.hef, fck, revnet, indlimet: indl, kcrN: m.anker.kcrN, kucrN: m.anker.kucrN, ccrN: brand ? 2 * hefB : m.anker.ccrN, scrN: brand ? 4 * hefB : m.anker.scrN, kanter: m.beton.kanter, afskalning: ar.afskalning, n0Faktor };
  const bondProdukt = { d: m.anker.d, tauRkCr: seis?.tauRkEq ?? m.anker.tauRkCr, tauRkUcr: m.anker.tauRkUcr, psiC: m.anker.psiC, kcrN: m.anker.kcrN, kucrN: m.anker.kucrN };
  const N_p0 = indl
    ? eftervisBond(brand
      ? { produkt: { ...bondProdukt, tauRkCr: brand.tauFi, tauRkUcr: brand.tauFi, psiC: 1 }, hef: m.anker.hef, fck, revnet, kanter: m.beton.kanter, afskalning: ar.afskalning, alphaSus: 0, psi0Sus: 1, gammaMp: p.gammaMp }
      : { produkt: bondProdukt, hef: m.anker.hef, fck, revnet, kanter: m.beton.kanter, afskalning: ar.afskalning, alphaSus, psi0Sus: m.anker.psi0Sus, gammaMp: p.gammaMp }, t)
    : udtraekning({ fck, revnet, ah: hovedareal(m.anker), gammaMp: p.gammaMp }, t);
  // Brand: udtrækning af indstøbt anker = 0,25·NRk,p (≤ 90 min) / 0,20·NRk,p (D.4.2.3); indlimet: τRk,fi fra ETA (mangler den, kan brudformen ikke eftervises).
  const N_p = brand && !indl
    ? { ...N_p0, NRk: N_p0.NRk * brandFaktor25(brand.minutter), NRd: N_p0.NRd * brandFaktor25(brand.minutter), udnyttelse: N_p0.relevant ? udnyttelse(N_p0.NEd, N_p0.NRd * brandFaktor25(brand.minutter)) : null }
    : brand && indl && brand.tauFi == null
      ? { ...N_p0, relevant: t.NEd_g > 0, NRk: 0, NRd: 0, udnyttelse: t.NEd_g > 0 ? Infinity : null }
      : N_p0;
  out.push(fraTraek(N_p));
  const N_c = eftervisBetonkegle({ ...kegle, ankre: t.traekAnkre, e1: t.eN1, e2: t.eN2, momentfaktor: { C: f.C, NEd_g: t.NEd_g, z: t.z, cMinAlle } }, p.gammaMc, t, armT.virksom);
  out.push(fraTraek(N_c));
  const N_sp = spaltning({
    produkt: { indlimet: indl, ccrSp: m.anker.ccrSp, scrSp: m.anker.scrSp, hmin: m.anker.hmin, d: m.anker.d, d0: m.anker.d0, th: m.anker.th },
    hef: m.anker.hef, h: m.beton.h, cnom: m.beton.cnom, fck, revnet, kanter: m.beton.kanter, afskalning: ar.afskalning, splitArmering: ar.splitArmering,
    kcrN: m.anker.kcrN, kucrN: m.anker.kucrN, tauRkCr: m.anker.tauRkCr, tauRkUcr: m.anker.tauRkUcr, psiC: m.anker.psiC, psi0Sus: m.anker.psi0Sus,
    alphaSus, NRkp: indl ? undefined : (N_p as { NRk: number }).NRk, gammaMsp: p.gammaMsp, gammaMsRe: p.gammaMsRe,
  }, t);
  // Brand: spaltning og sidebrud kræves ikke eftervist (D.4.2.4, D.4.2.5).
  out.push(brand ? { id: 'N_sp', relevant: false, Ed: 0, Rd: 0, Rk: 0, udnyttelse: null, styrendeAnker: null } : fraTraek(N_sp));
  const N_cb = brand || indl ? { id: 'N_cb', relevant: false, NEd: 0, NRd: 0, NRk: 0, udnyttelse: null, styrendeAnker: null }
    : sideblowout({ fck, revnet, ah: hovedareal(m.anker), hef: m.anker.hef, h: m.beton.h, kanter: m.beton.kanter, gammaMc: p.gammaMc }, t);
  out.push(fraTraek(N_cb));
  const tr = eftervisTraekArmering({
    ar: ar.ankerarmeringTraek, virkning: armT, hef: m.anker.hef, fck, gammaMsRe: p.gammaMsRe, gammaMc: p.gammaMc, gammaCt: p.gammaCt, alphaCt: p.alphaCt, kegle,
  }, t);
  if (armT.aktiv) out.push(fraTraek(tr.N_re), fraTraek(tr.N_a), fraTraek(tr.N_cre));

  // ---- forskydning
  const lof = harLoeftestang(m.plade, m.anker.d);
  const V_s0 = staalbrudForskydning({
    ankre, V: v.V, mulig: v.mulig, F: f.F, NRd_s: N_s.NRd, stor, fuk: st.fuk, As: st.As, duktil: st.duktil, d: m.anker.d, dnom: m.anker.dnom ?? m.anker.d,
    hef: m.anker.hef, fckRaw: fckRaa, k7: brand ? 1 : m.anker.k7, VRksEta: brand ? NRksFi : seis?.VRksEq ?? m.anker.VRksEta, M0RksEta: brand ? 1.2 * Wel0 * (brand.sigma ?? 0) : m.anker.M0RksEta, gammaMsV: p.gammaMsV,
    loeftestang: lof.medLoeftestang, afstandTilBeton: m.plade.afstandTilBeton || 0, pladeT: m.plade.t, lastHoejde: m.plade.lasthoejde ?? null, indspaending: m.plade.indspaending,
  });
  const kVs = seisFaktor('V_s');
  const V_s = kVs === 1 ? V_s0 : { ...V_s0, VRd: V_s0.VRd * kVs, VRk: V_s0.VRk * kVs, VRd_i: V_s0.VRd_i.map((x) => x * kVs), udnyttelse: V_s0.udnyttelse == null ? null : V_s0.udnyttelse / kVs };
  out.push(trad(V_s, V_s.VEd, V_s.VRd, V_s.VRk));

  const kantInput = {
    ankre, kanter: m.beton.kanter, fck, revnet, hef: m.anker.hef, dnom: m.anker.dnom ?? m.anker.d, h: m.beton.h, last: lk, fordeling: v, stor, v0Faktor: brand ? brandFaktor25(brand.minutter) : undefined,
    forresteRaekkeTol: ind.forresteRaekkeTol, gammaMcV: p.gammaMcV, cnom: m.beton.cnom,
    kantarmering: ar.kantarmering, kantarmeringAfstand: ar.kantarmeringAfstand, kantarmeringDiameter: ar.kantarmeringDiameter,
  };
  let V_c = kantbrud(kantInput);
  const forste = V_c;
  const armKant = vaelgArmKant(ar.ankerarmeringForskydning, forste.kanterPr, forste.forreste, forste.styrende?.kant ?? null);
  const armV = armeringForskydningVirkning({
    ar: ar.ankerarmeringForskydning, h: m.beton.h, cnom: m.beton.cnom, ankerD: m.anker.d, ankre, kanter: m.beton.kanter, forresteRaekkeTol: ind.forresteRaekkeTol, armKant,
  });
  if (armV.virksom && armKant) V_c = kantbrud({ ...kantInput, daekket: { kant: armKant.kant, ids: armKant.ankre } });

  const V_cp = pryout({
    ankre, V: v.V, Vx: v.Vx, Vy: v.Vy, mulig: v.mulig, k8: m.anker.k8, hef: m.anker.hef, indlimet: indl, bond: indl && !brand ? { produkt: bondProdukt } : undefined,
    kegle, gammaMcV: p.gammaMcV, pryoutEnkeltanker: ind.pryoutEnkeltanker, armeringsFaktor: armV.virksom || armT.virksom ? 0.75 : 1,
  });
  out.push(trad(V_cp, V_cp.VEd, V_cp.VRd, V_cp.VRk));
  out.push({ id: 'V_c', relevant: V_c.relevant, Ed: V_c.VEd, Rd: V_c.VRd, Rk: V_c.VRk, udnyttelse: V_c.udnyttelse, styrendeAnker: V_c.styrendeAnker });
  let vMellem: ForskydningsArmeringResultat['mellem'] | undefined;
  if (armV.aktiv) {
    if (armV.virksom && armKant) {
      const r = eftervisForskydningsArmering({
        ar: ar.ankerarmeringForskydning, virkning: armV, armKant, kantKandidat: forste.kanterPr[armKant.kant], pladeAfstandTilBeton: m.plade.afstandTilBeton || 0, pladeT: m.plade.t, lastHoejde: m.plade.lasthoejde ?? null,
        h: m.beton.h, cnom: m.beton.cnom, hef: m.anker.hef, fck, gammaMsRe: p.gammaMsRe, gammaCt: p.gammaCt, alphaCt: p.alphaCt, fordeling: v, ankre,
      });
      out.push(fraTraek(r.V_re), fraTraek(r.V_a));
      if (r.V_ek) out.push(fraTraek(r.V_ek));
      vMellem = r.mellem;
    }
  }

  // ---- seismik: reduktion af betonrelaterede resistenser og ETA-værdi for udtrækning af indstøbt anker
  let seisB: { udnyttelse: number | null; relevant: boolean } | null = null;
  if (seis) {
    const udenSkalering = new Map(out.map((b) => [b.id, { Rk: b.Rk }]));
    for (const b of out) {
      if (b.id === 'N_s' || b.id === 'V_s') continue;
      let k = seisFaktor(b.id);
      if (b.id === 'N_p' && !indl && seis.NRkpEq != null && b.Rk > 0) k *= seis.NRkpEq / b.Rk;
      if (k !== 1) { b.Rk *= k; b.Rd *= k; b.udnyttelse = b.udnyttelse == null ? null : b.udnyttelse / k; }
    }
    // Option b: duktilitet (C.1)–(C.2), (C.3)b3: stål skal flyde før betonrelaterede brud
    if (seis.option === 'b' && nT > 0) {
      const get = (id: string) => out.find((b) => b.id === id);
      const betonIds = armT.virksom ? ['N_re', 'N_a', 'N_p', 'N_sp', 'N_cb', 'N_cre'] : ['N_c', 'N_p', 'N_sp', 'N_cb'];
      const Rconc = Math.min(...betonIds.map((id) => get(id)).filter((b): b is Brudform => !!b && b.relevant && b.Rk > 0).map((b) => b.Rk));
      const grenseFaktor = nT > 1 && t.NEd_g > 0 ? t.NEd_h / t.NEd_g : 1;
      const gI = p.gammaInst;
      let u = Number.isFinite(Rconc) && Rconc > 0 ? (N_s.NRk * gI) / (0.7 * Rconc * grenseFaktor) : Infinity;
      if (nT > 1 && !indl) { // (C.3)b3: det mest belastede anker kontrolleres for udtrækning som enkeltanker
        const Rp = seis.NRkpEq ?? udenSkalering.get('N_p')?.Rk ?? 0;
        if (Rp > 0) u = Math.max(u, (N_s.NRk * gI) / (0.7 * Rp));
      }
      seisB = { udnyttelse: u, relevant: true };
      out.push({ id: 'S_b', relevant: true, Ed: 0, Rd: 0, Rk: 0, udnyttelse: u, styrendeAnker: null });
    }
  }

  // ---- interaktion
  const undtag = !seis && ind.staalInteraktionVedLoeftestang === 'undtag' && lof.medLoeftestang;
  const NV_s = (seis ? interaktionStaalSeismisk : interaktionStaal)({ ankreIds: ankre.map((a) => a.id), F: f.F, Veff: V_s.Veff, VRd_i: V_s.VRd_i, NRd_s: N_s.NRd });
  out.push({ id: 'NV_s', relevant: undtag ? false : NV_s.relevant, Ed: 0, Rd: 0, Rk: 0, udnyttelse: undtag ? null : NV_s.udnyttelse, styrendeAnker: NV_s.styrendeAnker });
  // lbd for den lige del uden for brudlegemet (α1 = 1). η1 som i N_a/V_a: for forskydningsarmering den automatiske værdi efter h (armV.eta1).
  const fl = (a: { aktiv: boolean; diameter: number; fyk: number }, eta1: number, id: string): ForankringsLaengde | null =>
    a.aktiv ? forankringsLaengde({ fck, eta1, ds: a.diameter, fyk: a.fyk, gammaS: p.gammaMsRe, krog: false, cd: null, alphaCt: p.alphaCt, gammaCt: p.gammaCt, udnyttelse: out.find((b) => b.id === id)?.udnyttelse ?? 1 }) : null;
  const forank = { T: fl(ar.ankerarmeringTraek, ar.ankerarmeringTraek.eta1 ?? 1, 'N_re'), V: fl(ar.ankerarmeringForskydning, armV.aktiv ? armV.eta1 : (ar.ankerarmeringForskydning.eta1 ?? 1), 'V_re') };
  const forankT = forank.T ? traekForankring(ar.ankerarmeringTraek, armT, m.anker.hef, forank.T.lbd) : null;
  const tilfaelde: ArmeringsTilfaelde = armT.virksom && armV.virksom ? 'begge' : armT.virksom ? 'traek' : armV.virksom ? 'forskydning' : 'ingen';
  const poster = out.map((b) => ({ id: b.id, relevant: b.relevant, udnyttelse: b.udnyttelse }));
  const NV = seis ? interaktionBetonSeismisk(poster, tilfaelde) : interaktionBeton(poster, tilfaelde, ind.interaktion, m.anker.k11);
  out.push({ id: NV.id, relevant: NV.relevant, Ed: 0, Rd: 0, Rk: 0, udnyttelse: NV.udnyttelse, styrendeAnker: null });

  let maks = 0, styrende: string | null = null;
  for (const b of out) {
    if (!b.relevant) continue;
    const u = b.udnyttelse == null || Number.isNaN(b.udnyttelse) ? Infinity : b.udnyttelse;
    if (u > maks || (styrende == null && u >= maks)) { maks = u; styrende = b.id; }
  }
  const detaljer: Detaljer = {
    gamma: { Ms: p.gammaMs, Mp: p.gammaMp, Mc: p.gammaMc, Msp: p.gammaMsp, McV: p.gammaMcV, MsV: p.gammaMsV, MsRe: p.gammaMsRe }, stor,
    N_s: { As: st.As, fuk: st.fuk, eta: m.anker.NRksEta ?? null },
    N_p: indl ? { bond: (N_p as { mellem?: BondResultat }).mellem } : { ah: hovedareal(m.anker), k2: revnet ? 7.5 : 10.5 },
    N_c: (N_c as { mellem?: KegleResultat }).mellem, N_sp: (N_sp as { mellem?: SpaltningMellem }).mellem, N_cb: (N_cb as { styrende?: SideblowoutGruppe }).styrende,
    V_s: { As: st.As, fuk: st.fuk, loeftestang: lof.medLoeftestang, duktil: st.duktil },
    V_cp: { kegle: V_cp.kegle, k8: V_cp.k8, enkeltStyrer: V_cp.enkeltStyrer },
    NV_s: { betaN: NV_s.betaN, betaV: NV_s.betaV },
    NV: { betaN: NV.betaN, betaV: NV.betaV, styrendeTraek: NV.styrendeTraek, styrendeForskydning: NV.styrendeForskydning, ligning: NV.ligning, I755: NV.I755, I756: NV.I756, k11: m.anker.k11, valg: ind.interaktion },
    ...(tr.mellem && tr.N_a.relevant ? { N_a: tr.mellem } : {}),
    ...(vMellem ? { V_re: vMellem } : {}),
  };
  return { detaljer, brudformer: out, maksUdnyttelse: maks, styrendeBrudform: styrende, fordeling: f, traek: t, forskydning: v, armT, armV, tilfaelde, forank, forankT, kantbrud: forste, spaltningAarsag: N_sp.aarsag, staalForskydningAarsag: V_s.aarsag ?? null, loeftestang: lof.medLoeftestang, armKant: armKant ? { kant: armKant.kant } : null };
}

/**
 * Forskydningsarmeringens kant (7.2.2.6) vælges ÉN gang for alle lastkombinationer: den mest udnyttede kant
 * for betonkantbrud uden armering. Kanten gælder derefter i alle kombinationer (som den gamle kerne gør).
 */
export function vaelgArmeringsKant(
  m: Kernemodel, st: AnkerStaal, p: Partialkoefficienter, ind: Indstillinger, kombinationer: { last: Last; alphaSus: number }[], Ec: number,
): { kant: KantNavn; udnyttelse: number; kombinationIndex: number } | null {
  const a = m.beton.armering.ankerarmeringForskydning;
  if (!a.aktiv || a.kant) return null;
  const uden: Kernemodel = { ...m, beton: { ...m.beton, armering: { ...m.beton.armering, ankerarmeringForskydning: { ...a, aktiv: false } } } };
  let bedst: { kant: KantNavn; udnyttelse: number; kombinationIndex: number } | null = null;
  kombinationer.forEach((k, i) => {
    let r: KombinationsResultat;
    try { r = beregnKombination(uden, st, p, ind, k.last, Ec, k.alphaSus); } catch { return; }
    for (const e of r.kantbrud.kanterOversigt) {
      if (e.udnyttelse != null && (!bedst || e.udnyttelse > bedst.udnyttelse)) bedst = { kant: e.kant, udnyttelse: e.udnyttelse, kombinationIndex: i };
    }
  });
  return bedst;
}

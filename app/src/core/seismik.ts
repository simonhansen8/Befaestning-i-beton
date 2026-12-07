// Seismisk dimensionering (EN 1992-4, kapitel 9 og Anneks C). Rene tal; ingen tekst.
// Rk,eq = αgap·αeq·R⁰k,eq (C.8); γM,eq som for vedvarende/midlertidige tilfælde (4.4.2.2(2)).

export type SeismikOption = 'a1' | 'a2' | 'b';
export type Ydeevnekategori = 'C1' | 'C2' | 'ingen';
export type Vigtighedsklasse = 'I' | 'II' | 'III' | 'IV';

export interface SeismikModel {
  /** 9.2(3): a1 kapacitetsdimensionering, a2 elastisk dimensionering, b dimensionering med duktilitetskrav (kun træk). */
  option: SeismikOption;
  /** Produktets ydeevnekategori efter ETA (C.2). */
  kategori: Ydeevnekategori;
  /** Forbindelsestype: A = mellem bærende elementer, B = ikke-bærende elementer (C.1(2)). */
  forbindelse: 'A' | 'B';
  vigtighed: Vigtighedsklasse;
  /** ag·S / g (dimensionerende grundacceleration × jordfaktor, som andel af g) – bestemmer seismicitetsniveau (Tabel C.1). */
  agS: number | null;
  /** ETA-værdier (seismiske grundresistenser R⁰k,eq). Tom: den statiske værdi bruges, og det meldes. */
  NRksEq: number | null; NRkpEq: number | null; VRksEq: number | null; tauRkEq: number | null;
  /** Hullet mellem anker og fodplade er fyldt/eliminereret (mørtel ≥ 40 MPa, svejst): αgap = 1,0 (Tabel 6.1 note 1). */
  hulFyldt: boolean;
  /** Forskydningsforskydning/forskydning ved DLS: krævet og ETA-værdi [mm] (C.6, C.11). */
  deltaNreq: number | null; deltaNeq: number | null; deltaVreq: number | null; deltaVeq: number | null;
  /** Option b: bekræftelse af brudforlængelse A5 ≥ 12 % og strækningslængde ≥ 8d (C.3(3)c). */
  forlaengelse12: boolean; straek8d: boolean;
}

export const STANDARD_SEISMIK: SeismikModel = {
  option: 'a2', kategori: 'C2', forbindelse: 'B', vigtighed: 'II', agS: null,
  NRksEq: null, NRkpEq: null, VRksEq: null, tauRkEq: null, hulFyldt: false,
  deltaNreq: null, deltaNeq: null, deltaVreq: null, deltaVeq: null, forlaengelse12: false, straek8d: false,
};

/** Seismicitetsniveau efter Tabel C.1 (anbefalede grænser 0,05 g og 0,1 g). */
export type Seismicitet = 'meget-lav' | 'lav' | 'hoej';
export const seismicitet = (agS: number): Seismicitet => (agS <= 0.05 ? 'meget-lav' : agS <= 0.1 ? 'lav' : 'hoej');

/** Anbefalet ydeevnekategori efter Tabel C.1 (null = ingen krav). */
export function kraevetKategori(agS: number, klasse: Vigtighedsklasse, forbindelse: 'A' | 'B'): 'C1' | 'C2' | null {
  const s = seismicitet(agS);
  if (s === 'meget-lav') return null;
  if (s === 'lav') return klasse === 'I' || klasse === 'II' ? 'C1' : klasse === 'III' ? (forbindelse === 'B' ? 'C1' : 'C2') : 'C2';
  return klasse === 'I' ? 'C1' : 'C2';
}

/** Reduktionsfaktor αeq (Tabel C.3). `gruppe`: flere end ét anker i brudformen; `indstoebt`: hovedanker (k1 som hovedanker). */
export function alphaEq(id: string, gruppe: boolean, indstoebt: boolean): number {
  switch (id) {
    case 'N_s': case 'N_re': case 'V_re': case 'V_ek': return 1;
    case 'V_s': return gruppe ? 0.85 : 1;
    case 'N_c': case 'N_cre': case 'V_cp': return indstoebt ? (gruppe ? 0.85 : 1) : gruppe ? 0.75 : 0.85;
    case 'N_a': case 'V_a': return gruppe ? 0.75 : 0.85;
    case 'N_p': case 'N_sp': case 'N_cb': case 'V_c': return gruppe ? 0.85 : 1;
    default: return 1;
  }
}

/** αgap (C.5(2)): 1,0 uden hulfrigang, ellers 0,5 for forskydning. */
export const alphaGap = (hulfrigangNormal: boolean, hulFyldt: boolean): number => (hulFyldt || !hulfrigangNormal ? 1 : 0.5);

/** Reduktion for forskydning ved DLS (C.11): min(1; δreq/δeq). */
export const flytningsfaktor = (req: number | null, eq: number | null): number => (req != null && eq != null && eq > 0 && req < eq ? req / eq : 1);

// ---- Anneks C.4: seismisk last på ikke-bærende elementer (type B)

export interface IkkeBaerende { navn: string; qa: number; Aa: number }
/** Tabel C.2. */
export const TABEL_C2: readonly IkkeBaerende[] = [
  { navn: 'Fritstående brystværn og ornamenter (udkragede)', qa: 1.0, Aa: 3.0 },
  { navn: 'Skilte og reklametavler', qa: 1.0, Aa: 3.0 },
  { navn: 'Skorstene, master og tanke på ben (udkragede over mere end halvdelen af højden)', qa: 1.0, Aa: 3.0 },
  { navn: 'Opbevaring af farlige materialer, farlige væskerør', qa: 1.0, Aa: 3.0 },
  { navn: 'Ydervægge og indervægge', qa: 2.0, Aa: 1.5 },
  { navn: 'Skillevægge og facader', qa: 2.0, Aa: 1.5 },
  { navn: 'Skorstene, master og tanke på ben (udkragede over mindre end halvdelen af højden, eller afstivede)', qa: 2.0, Aa: 1.5 },
  { navn: 'Elevatorer', qa: 2.0, Aa: 1.5 },
  { navn: 'Computergulve, el- og kommunikationsudstyr', qa: 2.0, Aa: 3.0 },
  { navn: 'Transportbånd', qa: 2.0, Aa: 3.0 },
  { navn: 'Forankring af faste skabe og reoler på gulv', qa: 2.0, Aa: 1.5 },
  { navn: 'Forankring af nedhængte lofter og lamper', qa: 2.0, Aa: 1.5 },
  { navn: 'Højtryksrør, sprinklerrør', qa: 2.0, Aa: 3.0 },
  { navn: 'Væskerør (ikke farlige)', qa: 2.0, Aa: 3.0 },
  { navn: 'Computer-, kommunikations- og lagerreoler', qa: 2.0, Aa: 3.0 },
];

export interface SeismiskKraftInput {
  /** Elementets vægt Wa [N], faktor γa (vigtighed), behaviour factor qa. */
  Wa: number; gammaA: number; qa: number;
  /** ag·S / g og højde-forhold z/H (z = niveau, H = bygningens højde). */
  agS: number; zOverH: number;
  /** Seismisk amplifikationsfaktor Aa (C.4 eller Tabel C.2). */
  Aa: number;
  /** Lodret designacceleration avg [m/s²] og jordfaktor S (til (C.6)). */
  avg: number; S: number;
}

/** Amplifikationsfaktor Aa (C.4) af elementets og bygningens grundperioder Ta og T1. */
export const amplifikation = (Ta: number, T1: number): number => 3 / (1 + (1 - Ta / T1) ** 2);

/** Horisontal seismisk kraft Fa = Sa·Wa·γa/qa med Sa efter (C.3), og lodret Fva efter (C.5)/(C.6). */
export function seismiskKraft(p: SeismiskKraftInput): { Sa: number; Fa: number; SVa: number; Fva: number; lodretIgnorerbar: boolean } {
  const alfa = p.agS;
  const Sa = Math.max(alfa * (p.Aa * (1 + p.zOverH) - 0.5), alfa); // (C.3), S indgår i agS (= α·S)
  const Fa = (Sa * p.Wa * p.gammaA) / p.qa;
  const SVa = (p.avg / 9.81) * p.S * p.Aa; // (C.6): SVa = αv·S·Aa med αv = avg/g
  const Fva = (SVa * p.Wa * p.gammaA) / p.qa;
  return { Sa, Fa, SVa, Fva, lodretIgnorerbar: p.avg <= 2.5 };
}

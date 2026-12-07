// Diagnostik for dimensioneringstilfælde ud over vedvarende/midlertidig: brand (EN 1992-4, Anneks D). Ingen tekst.
import { diag, EN, type Diagnostik } from './diagnostik';
import { sigmaRkSFi, type BrandModel, type Brandminutter } from './brand';
import type { KombinationsResultat, Kernemodel } from './kombination';
import type { Indstillinger } from './settings';
import type { UdmattelseModel, UdmattelseResultat } from './udmattelse';
import { alphaGap, flytningsfaktor, kraevetKategori, seismicitet, type SeismikModel } from './seismik';

const D = (p: string) => EN(`Anneks D, ${p}`);

export function diagnostikBrand(m: Kernemodel & { anker: { staalklasse?: string } }, brand: BrandModel, minutter: Brandminutter, fck: number): Diagnostik[] {
  const e: Diagnostik[] = [];
  const A = m.anker;
  const indl = A.type === 'indlimet';
  const s = sigmaRkSFi({ staalklasse: A.staalklasse ?? '', d: A.d, hef: A.hef, minutter, sigmaEta: brand.sigmaRkSFi, brugTabel: brand.brugTabel });
  e.push(diag('info', 'brand-forudsaetninger', D('D.1–D.4'), null, { minutter, sigma: s.sigma, kilde: s.kilde ?? '' }));
  if (s.sigma == null) e.push(diag('fejl', 'brand-sigma-mangler', 'DK NA, D.4.2.1', 'brand.sigmaRkSFi'));
  if (s.kilde === 'tabel') e.push(diag('advarsel', 'brand-tabel-ikke-dk-na', 'DK NA, D.4.2.1', 'brand.brugTabel'));
  if (s.kilde === 'tabel' && s.dUnder6) e.push(diag('advarsel', 'brand-d-under-6', D('D.4.2.1'), 'anker.d', { d: A.d }));
  if (s.kilde === 'tabel' && !s.hefOk) e.push(diag('advarsel', 'brand-hef-for-lille', D('D.4.2.1'), 'anker.hef', { hef: A.hef, hefMin: s.hefMin, raekke: s.raekke }));
  if (indl && brand.tauRkFi == null) e.push(diag('fejl', 'brand-bond-tau-mangler', D('D.4.2.3'), 'brand.tauRkFi'));
  if (fck < 20 || fck > 50) e.push(diag('advarsel', 'brand-beton-uden-for-interval', D('D.4.2.2'), 'beton.klasse', { fck }));
  if (brand.sider === 'flere') {
    // DK NA D.1(5): hef ≥ 2,5·a, hvor a er den skadede randzones udbredelse (DS/EN 1992-1-2).
    if (brand.a == null) e.push(diag('fejl', 'brand-flere-sider-a-mangler', 'DK NA, D.1(5)', 'brand.a'));
    else if (!(A.hef >= 2.5 * brand.a)) e.push(diag('fejl', 'brand-flere-sider-hef-for-lille', 'DK NA, D.1(5)', 'brand.a', { hef: A.hef, kraev: 2.5 * brand.a, a: brand.a }));
  }
  const ar = m.beton.armering;
  if (ar.ankerarmeringTraek.aktiv || ar.ankerarmeringForskydning.aktiv || ar.kantarmering !== 'ingen' || ar.splitArmering) e.push(diag('info', 'brand-armering-ignoreres', D('D.4'), null));
  e.push(diag('info', 'brand-afskalning-ikke-eftervist', D('D.1(7)'), null));
  return e;
}

const C = (p: string) => EN(`Anneks C, ${p}`);

/** Diagnostik for en seismisk lastkombination (kap. 9 og Anneks C). */
export function diagnostikSeismik(
  m: Kernemodel & { anker: { fuk?: number; fyk?: number } }, s: SeismikModel, r: KombinationsResultat, fuk: number, fyk: number, revnet: boolean,
): Diagnostik[] {
  const e: Diagnostik[] = [];
  const indl = m.anker.type === 'indlimet';
  const gap = alphaGap(m.plade.hulfrigang === 'normal', s.hulFyldt);
  e.push(diag('info', 'seismik-forudsaetninger', C('C.5'), null, { option: s.option, kategori: s.kategori, alphaGap: gap }));
  const mangler: string[] = [];
  if (s.NRksEq == null) mangler.push('NRk,s,eq');
  if (indl ? s.tauRkEq == null : s.NRkpEq == null) mangler.push(indl ? 'τRk,eq' : 'NRk,p,eq');
  if (s.VRksEq == null) mangler.push('VRk,s,eq');
  if (mangler.length) e.push(diag('advarsel', 'seismik-eta-mangler', C('C.5(2)'), 'seismik.NRksEq', { mangler: mangler.join(', ') }));
  e.push(diag('info', 'seismik-na-meget-lav', 'DK NA, C.2(2)', null));
  const over = s.agS != null && s.agS > 0.05;
  if (s.kategori === 'ingen') e.push(diag(over ? 'fejl' : 'advarsel', 'seismik-kategori-mangler', EN('9.2(2)'), 'seismik.kategori'));
  if (s.agS != null) {
    const k = kraevetKategori(s.agS, s.vigtighed, s.forbindelse);
    const niv = seismicitet(s.agS);
    if (k == null) e.push(diag('info', 'seismik-meget-lav', EN('9.1(2)'), 'seismik.agS'));
    else if (s.kategori === 'ingen' || (k === 'C2' && s.kategori !== 'C2')) e.push(diag('advarsel', 'seismik-kategori-utilstraekkelig', C('Tabel C.1'), 'seismik.kategori', { kraevet: k, produkt: s.kategori, niveau: niv }));
    else e.push(diag('info', 'seismik-kategori-ok', C('Tabel C.1'), 'seismik.kategori', { kraevet: k, produkt: s.kategori, niveau: niv }));
  }
  if (r.loeftestang) e.push(diag('fejl', 'seismik-loeftestang', EN('9.1(5)'), 'plade.afstandTilBeton'));
  if (!revnet) e.push(diag('info', 'seismik-urevnet-ignoreres', EN('9.2(4)'), 'beton.revnet'));
  if (m.plade.hulfrigang === 'normal' && !s.hulFyldt) e.push(diag('info', 'seismik-hulrum', EN('9.2(7)') + ' / ' + C('C.5(2)'), 'seismik.hulFyldt', { alphaGap: gap }));
  const fN = flytningsfaktor(s.deltaNreq, s.deltaNeq), fV = flytningsfaktor(s.deltaVreq, s.deltaVeq);
  if (fN < 1 || fV < 1) e.push(diag('info', 'seismik-flytning-reduktion', C('C.6(3)'), null, { fN, fV }));
  if (s.option === 'b') {
    if (s.kategori !== 'C2') e.push(diag('fejl', 'seismik-b-kraever-c2', C('C.3(3)a'), 'seismik.kategori'));
    if (!(fuk <= 800 && fyk / fuk <= 0.8)) e.push(diag('fejl', 'seismik-b-ikke-duktilt', C('C.3(3)c'), 'anker.staalklasse', { fuk, forhold: fyk / fuk }));
    const m2: string[] = [];
    if (!s.forlaengelse12) m2.push('brudforlængelse A5 ≥ 12 %');
    if (!s.straek8d) m2.push('strækningslængde ≥ 8d');
    if (m2.length) e.push(diag('advarsel', 'seismik-b-ubekraeftet', C('C.3(3)c'), 'seismik.forlaengelse12', { mangler: m2.join(' og ') }));
    e.push(diag('info', 'seismik-b-forskydning', EN('9.2(3)'), null));
  } else if (s.option === 'a2') e.push(diag('info', 'seismik-a2-forstaerkning', C('C.3(2)'), 'seismik.option'));
  e.push(diag('info', 'seismik-kritiske-zoner', EN('9.2(5)'), null));
  return e;
}

const U = (p: string) => EN(p);

/** Udmattelse (kap. 8): forudsætninger, krævede ETA-værdier og partialkoefficienter (DK NA 4.4.1(2), 4.4.2.3). */
export function diagnostikUdmattelse(m: Kernemodel, u: UdmattelseModel, r: UdmattelseResultat, ind: Indstillinger): Diagnostik[] {
  const e: Diagnostik[] = [];
  const x = r.udmattelse;
  e.push(diag('info', 'udm-forudsaetninger', U('8.1, 8.3'), null, { R: u.R, gammaF: x.gammaF, gammaMs: x.gammaMsFat, gammaMc: x.gammaMcFat, cc: ind.konsekvensklasse }));
  e.push(diag('info', 'udm-statisk-eftervisning', U('8.1(7)'), null));
  if (u.gammaMcFat == null) e.push(diag('info', 'udm-gamma-mc-antaget', 'DK NA, 4.4.2.3', 'udmattelse.gammaMcFat', { gamma: x.gammaMcFat }));
  if (m.plade.hulfrigang === 'stor') e.push(diag('fejl', 'udm-ringspalte', U('8.1(6)'), 'plade.hulfrigang'));
  if (m.plade.mellemlaeg !== 'ingen') e.push(diag('fejl', 'udm-loeftestang', U('8.1(2)'), 'plade.mellemlaeg'));
  if (!u.forspaendt) e.push(diag('advarsel', 'udm-forspaending', U('8.1(6)'), 'udmattelse.forspaendt'));
  for (const id of x.etaMangler) e.push(diag('fejl', 'udm-eta-mangler', U('8.3'), id === 'N_s' ? 'udmattelse.dNRks' : id === 'N_p' ? 'udmattelse.dNRkp' : 'udmattelse.dVRks', { id }));
  if (m.opstilling.anker.length > 1) e.push(diag('advarsel', 'udm-gruppe-psi', U('Tabel 8.1, 8.2'), 'udmattelse.psiFN'));
  if (x.betaN > 0 && x.betaV > 0) e.push(diag('advarsel', 'udm-alpha-eta', U('8.3.3'), 'udmattelse.alphaS'));
  e.push(diag('info', 'udm-prekvalifikation', U('8.1(5)'), null));
  return e;
}

/** Generelle forudsætninger i 7.1 som programmet ikke kan kontrollere: vises som oplysninger. */
export function diagnostikGenerelt(m: Kernemodel): Diagnostik[] {
  const e: Diagnostik[] = [];
  const k = m.beton.kanter;
  if (m.opstilling.anker.length > 1 || [k.xNeg, k.xPos, k.yNeg, k.yPos].some((v) => v != null)) e.push(diag('info', 'norm-71-tolerancer', EN('7.1(6)'), null));
  if (m.opstilling.anker.length > 1) e.push(diag('info', 'norm-71-gruppeafstand', EN('7.1(7)'), null));
  if (m.anker.type === 'indlimet') e.push(diag('info', 'norm-71-opgivne-huller', EN('7.1(8)'), null));
  return e;
}

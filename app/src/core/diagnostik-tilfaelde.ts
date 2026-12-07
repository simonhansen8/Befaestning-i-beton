// Diagnostik for dimensioneringstilfælde ud over vedvarende/midlertidig: brand (EN 1992-4, Anneks D). Ingen tekst.
import { diag, EN, type Diagnostik } from './diagnostik';
import { sigmaRkSFi, type BrandModel, type Brandminutter } from './brand';
import { minKantafstand } from './geometry';
import type { Kernemodel } from './kombination';

const D = (p: string) => EN(`Anneks D, ${p}`);

export function diagnostikBrand(m: Kernemodel & { anker: { staalklasse?: string } }, brand: BrandModel, minutter: Brandminutter, fck: number): Diagnostik[] {
  const e: Diagnostik[] = [];
  const A = m.anker;
  const indl = A.type === 'indlimet';
  const s = sigmaRkSFi({ staalklasse: A.staalklasse ?? '', d: A.d, hef: A.hef, minutter, sigmaEta: brand.sigmaRkSFi });
  e.push(diag('info', 'brand-forudsaetninger', D('D.1–D.4'), null, { minutter, sigma: s.sigma, kilde: s.kilde, rustfri: s.rustfri }));
  if (s.kilde === 'tabel' && s.dUnder6) e.push(diag('advarsel', 'brand-d-under-6', D('D.4.2.1'), 'anker.d', { d: A.d }));
  if (s.kilde === 'tabel' && !s.hefOk) e.push(diag('advarsel', 'brand-hef-for-lille', D('D.4.2.1'), 'anker.hef', { hef: A.hef, hefMin: s.hefMin, raekke: s.raekke }));
  if (indl && brand.tauRkFi == null) e.push(diag('fejl', 'brand-bond-tau-mangler', D('D.4.2.3'), 'brand.tauRkFi'));
  if (fck < 20 || fck > 50) e.push(diag('advarsel', 'brand-beton-uden-for-interval', D('D.4.2.2'), 'beton.klasse', { fck }));
  if (brand.sider === 'flere') {
    const c = minKantafstand(m.opstilling.anker, m.beton.kanter);
    const kraev = Math.max(300, 2 * A.hef);
    if (!(c >= kraev)) e.push(diag('fejl', 'brand-flere-sider-kant-for-lille', D('D.1(5)'), 'brand.sider', { c, kraev }));
  }
  const ar = m.beton.armering;
  if (ar.ankerarmeringTraek.aktiv || ar.ankerarmeringForskydning.aktiv || ar.kantarmering !== 'ingen' || ar.splitArmering) e.push(diag('info', 'brand-armering-ignoreres', D('D.4'), null));
  e.push(diag('info', 'brand-afskalning-ikke-eftervist', D('D.1(7)'), null));
  return e;
}

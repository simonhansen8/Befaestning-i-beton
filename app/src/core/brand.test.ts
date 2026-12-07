// Brand (EN 1992-4, Anneks D) og dimensioneringstilfælde pr. lastkombination: håndregnede kontroller mod kernen.
import { describe, expect, it } from 'vitest';
import { standardModel } from './indlaes';
import { indlaesProjekt } from './inddata';
import { beregnProjekt } from './beregn';
import { brandKeglefaktor, sigmaRkSFi } from './brand';

const model = (mod?: (m: any) => void) => {
  const m: any = structuredClone(standardModel('2026-01-01'));
  m.opstilling.anker = [{ id: 1, x: 0, y: 0, slids: null }]; m.opstilling.type = '1';
  m.beton.kanter = { xNeg: null, xPos: null, yNeg: null, yPos: null }; m.beton.h = 1000; m.beton.klasse = 'C20/25'; m.beton.revnet = true;
  m.plade.bx = 300; m.plade.by = 300;
  m.brand = { sider: 'en', sigmaRkSFi: null, brugTabel: true, a: null, tauRkFi: null };
  m.laster = [{ navn: 'B', N: 3000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null, tilfaelde: 'brand', brandMin: 60 }];
  mod?.(m);
  return m;
};
const kor = (mod?: (m: any) => void) => beregnProjekt(indlaesProjekt(model(mod)).model as never);
const b = (r: ReturnType<typeof kor>, id: string, k = 0) => r.kombinationer[k]!.resultat.brudformer.find((x) => x.id === id)!;

describe('tabel D.1/D.2 og faktorer', () => {
  it('σRk,s,fi: kulstofstål M20 hhv. rustfrit M8', () => {
    expect(sigmaRkSFi({ staalklasse: '8.8', d: 20, hef: 180, minutter: 60, brugTabel: true }).sigma).toBe(15);
    expect(sigmaRkSFi({ staalklasse: '8.8', d: 20, hef: 180, minutter: 30, brugTabel: true }).sigma).toBe(20);
    expect(sigmaRkSFi({ staalklasse: '8.8', d: 20, hef: 180, minutter: 120, brugTabel: true }).sigma).toBe(10);
    expect(sigmaRkSFi({ staalklasse: 'A4-70', d: 8, hef: 80, minutter: 90, brugTabel: true }).sigma).toBe(12);
    expect(sigmaRkSFi({ staalklasse: 'A4-70', d: 10, hef: 80, minutter: 120, brugTabel: true }).sigma).toBe(14);
    expect(sigmaRkSFi({ staalklasse: '8.8', d: 10, hef: 35, minutter: 30, brugTabel: true }).hefOk).toBe(false);
    expect(sigmaRkSFi({ staalklasse: '8.8', d: 20, hef: 180, minutter: 60, sigmaEta: 22 })).toMatchObject({ sigma: 22, kilde: 'eta' });
  });
  it('kegle- og 0,25/0,20-faktorer', () => {
    expect(brandKeglefaktor(180, 60)).toBeCloseTo(0.9, 12);
    expect(brandKeglefaktor(180, 120)).toBeCloseTo(0.72, 12);
    expect(brandKeglefaktor(300, 60)).toBe(1);
  });
  it('DK NA: uden ETA-værdi og uden tabelvalg gives ingen σ', () => {
    expect(sigmaRkSFi({ staalklasse: '8.8', d: 20, hef: 180, minutter: 60 }).sigma).toBeNull();
  });
});

describe('brand: indstøbt M20 8.8, hef 180, C20/25, uendelig beton', () => {
  const As = 245, hef = 180;
  it('træk, 60 min: stål, kegle og udtrækning efter Anneks D', () => {
    const r = kor();
    const k = r.kombinationer[0]!;
    expect(k.tilfaelde).toBe('brand'); expect(k.brandMin).toBe(60);
    expect(b(r, 'N_s').Rd).toBeCloseTo(15 * As / 1.35, 6);
    const N0 = 8.9 * Math.sqrt(20) * hef ** 1.5;
    expect(b(r, 'N_c').Rd).toBeCloseTo(0.9 * N0, 4); // (D.2), γM,fi·γinst = 1,0
    const Ah = (Math.PI / 4) * (40 ** 2 - 20 ** 2);
    expect(b(r, 'N_p').Rd).toBeCloseTo(0.25 * 7.5 * Ah * 20, 4); // (D.4)
    expect(b(r, 'N_sp').relevant).toBe(false); expect(b(r, 'N_cb').relevant).toBe(false);
    expect(k.diagnostik.some((d) => d.kode === 'brand-forudsaetninger')).toBe(true);
  });
  it('120 min: σ = 10, faktor 0,8·hef/200 og 0,20', () => {
    const r = kor((m) => { m.laster[0].brandMin = 120; });
    expect(b(r, 'N_s').Rd).toBeCloseTo(10 * As / 1.35, 6);
    expect(b(r, 'N_c').Rd).toBeCloseTo(0.72 * 8.9 * Math.sqrt(20) * hef ** 1.5, 4);
    const Ah = (Math.PI / 4) * (40 ** 2 - 20 ** 2);
    expect(b(r, 'N_p').Rd).toBeCloseTo(0.2 * 7.5 * Ah * 20, 4);
  });
  it('forskydning: VRk,s,fi = σ·As, pry-out = k8·NRk,c,fi', () => {
    const r = kor((m) => { m.laster[0].N = 0; m.laster[0].Vx = 2000; });
    expect(b(r, 'V_s').Rd).toBeCloseTo(15 * As / 1.35, 6);
    expect(b(r, 'V_cp').Rd).toBeCloseTo(2 * 0.9 * 8.9 * Math.sqrt(20) * hef ** 1.5, 3); // k8 = 2 (hef ≥ 60), D.8
  });
  it('kantbrud: VRk,c,fi = 0,25·VRk,c (C20/25, revnet), ellers uændret geometri (D.10)', () => {
    const koldt = kor((m) => { m.beton.kanter.xNeg = 300; m.laster[0] = { navn: 'K', N: 0, Vx: -2000, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null }; });
    const varmt = kor((m) => { m.beton.kanter.xNeg = 300; m.laster[0] = { navn: 'B', N: 0, Vx: -2000, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null, tilfaelde: 'brand', brandMin: 60 }; });
    expect(b(koldt, 'V_c').Rk).toBeGreaterThan(0);
    expect(b(varmt, 'V_c').Rk / b(koldt, 'V_c').Rk).toBeCloseTo(0.25, 10);
    expect(b(varmt, 'V_c').Rd).toBeCloseTo(b(varmt, 'V_c').Rk / 1, 6); // γM,fi = 1,0
  });
  it('brand ignorerer ankerarmering og kantarmering, og vedvarende kombinationer i samme projekt er uændrede', () => {
    const kun = kor((m) => { m.laster[0].tilfaelde = undefined; m.laster[0].brandMin = undefined; });
    const begge = kor((m) => { m.laster.push({ navn: 'B', N: 3000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null, tilfaelde: 'brand', brandMin: 60 }); m.laster[0].tilfaelde = undefined; m.laster[0].brandMin = undefined; });
    expect(begge.kombinationer[0]!.resultat.brudformer).toEqual(kun.kombinationer[0]!.resultat.brudformer);
    expect(begge.kombinationer[1]!.tilfaelde).toBe('brand');
  });
});

describe('brand: diagnostik', () => {
  it('indlimet uden τRk,fi kan ikke eftervises', () => {
    const r = kor((m) => { m.anker.type = 'indlimet'; });
    const k = r.kombinationer[0]!;
    expect(k.diagnostik.some((d) => d.kode === 'brand-bond-tau-mangler' && d.niveau === 'fejl')).toBe(true);
    expect(b(r, 'N_p').udnyttelse).toBe(Infinity);
    expect(r.ok).toBe(false);
  });
  it('indlimet med τRk,fi regner kombineret udtræk/betonbrud med den', () => {
    const lav = kor((m) => { m.anker.type = 'indlimet'; m.brand = { sider: 'en', sigmaRkSFi: null, brugTabel: true, a: null, tauRkFi: 1 }; });
    const hoj = kor((m) => { m.anker.type = 'indlimet'; m.brand = { sider: 'en', sigmaRkSFi: null, brugTabel: true, a: null, tauRkFi: 2 }; });
    expect(b(hoj, 'N_p').Rk).toBeGreaterThan(b(lav, 'N_p').Rk);
    expect(lav.kombinationer[0]!.diagnostik.some((d) => d.kode === 'brand-bond-tau-mangler')).toBe(false);
  });
  it('DK NA: standard giver fejl uden σ, tabelvalg giver advarsel', () => {
    const f = kor((m) => { m.brand.brugTabel = false; });
    expect(f.kombinationer[0]!.diagnostik.some((d) => d.kode === 'brand-sigma-mangler' && d.niveau === 'fejl')).toBe(true);
    expect(kor().kombinationer[0]!.diagnostik.some((d) => d.kode === 'brand-tabel-ikke-dk-na')).toBe(true);
  });
  it('brand fra flere sider kræver a og hef ≥ 2,5a', () => {
    const k = (a: number | null) => kor((m) => { m.brand.sider = 'flere'; m.brand.a = a; }).kombinationer[0]!.diagnostik.map((d) => d.kode);
    expect(k(null)).toContain('brand-flere-sider-a-mangler');
    expect(k(100)).toContain('brand-flere-sider-hef-for-lille');
    const ok = k(50);
    expect(ok).not.toContain('brand-flere-sider-hef-for-lille'); expect(ok).not.toContain('brand-flere-sider-a-mangler');
  });
  it('σ fra ETA overstyrer tabellen, og små hef og betonklasser udenfor C20–C50 giver advarsel', () => {
    const r = kor((m) => { m.brand = { sider: 'en', sigmaRkSFi: 30, brugTabel: false, a: null, tauRkFi: null }; m.anker.d = 12; m.anker.As = null; m.anker.hef = 45; m.beton.klasse = 'C60/75'; });
    expect(b(r, 'N_s').Rd).toBeCloseTo(30 * 84.3 / 1.35, 3);
    const k = r.kombinationer[0]!.diagnostik.map((d) => d.kode);
    expect(k).toContain('brand-beton-uden-for-interval');
    expect(k).not.toContain('brand-hef-for-lille'); // ETA-værdi bruges, ikke tabellen
  });
});

describe('ulykke pr. lastkombination', () => {
  it('kun ulykkeskombinationen får γc = 1,00 og DK NA-ulykkesfaktorer', () => {
    const r = kor((m) => { m.laster = [{ navn: 'V', N: 30000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null }, { navn: 'U', N: 30000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null, tilfaelde: 'ulykke' }]; });
    expect(b(r, 'N_c', 0).Rd).toBeCloseTo(b(r, 'N_c', 0).Rk / 1.45, 6);
    expect(b(r, 'N_c', 1).Rd).toBeCloseTo(b(r, 'N_c', 1).Rk / 1.0, 6);
    expect(b(r, 'N_s', 1).Rd).toBeGreaterThan(b(r, 'N_s', 0).Rd);
    expect(r.kombinationer.map((k) => k.tilfaelde)).toEqual(['varig', 'ulykke']);
    expect(r.diagnostik.filter((d) => d.kode === 'national-parameter-aendret')).toEqual([]);
  });
  it('indlæsning bevarer tilfælde og brandvarighed; ugyldigt tilfælde afvises', () => {
    const n = indlaesProjekt(model((m) => { m.laster.push({ navn: 'X', N: 1, tilfaelde: 'blabla' }); m.laster[0].brandMin = 45; }));
    expect(n.model.laster[0]).toMatchObject({ tilfaelde: 'brand', brandMin: 60 });
    expect(n.model.laster[1]!.tilfaelde).toBeUndefined();
    expect(n.diagnostik.some((d) => d.kode === 'last-ugyldigt-felt')).toBe(true);
  });
});

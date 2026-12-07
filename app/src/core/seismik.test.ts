// Seismik (EN 1992-4, kap. 9 og Anneks C): reduktionsfaktorer, interaktion (C.9), option b og Tabel C.1 – kontrolleret mod håndregning.
import { describe, expect, it } from 'vitest';
import { standardModel } from './indlaes';
import { indlaesProjekt } from './inddata';
import { beregnProjekt } from './beregn';
import { alphaEq, alphaGap, amplifikation, flytningsfaktor, kraevetKategori, seismiskKraft } from './seismik';

const last = (o: Record<string, unknown>) => ({ navn: 'L', N: 0, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null, ...o });
const kor = (mod: (m: any) => void, laster: any[]) => {
  const m: any = structuredClone(standardModel('2026-01-01'));
  m.beton.klasse = 'C25/30'; m.beton.revnet = true;
  m.laster = laster; mod(m);
  return beregnProjekt(indlaesProjekt(m).model as never);
};
const b = (r: ReturnType<typeof kor>, id: string, k: number) => r.kombinationer[k]!.resultat.brudformer.find((x) => x.id === id)!;

describe('tabeller', () => {
  it('αeq efter Tabel C.3', () => {
    expect(alphaEq('N_c', false, true)).toBe(1); expect(alphaEq('N_c', true, true)).toBe(0.85);
    expect(alphaEq('N_c', false, false)).toBe(0.85); expect(alphaEq('N_c', true, false)).toBe(0.75);
    expect(alphaEq('N_s', true, true)).toBe(1); expect(alphaEq('V_s', true, true)).toBe(0.85); expect(alphaEq('V_s', false, true)).toBe(1);
    expect(alphaEq('N_a', true, true)).toBe(0.75); expect(alphaEq('V_c', true, false)).toBe(0.85); expect(alphaEq('V_re', true, true)).toBe(1);
  });
  it('αgap og flytningsreduktion (C.11)', () => {
    expect(alphaGap(true, false)).toBe(0.5); expect(alphaGap(true, true)).toBe(1); expect(alphaGap(false, false)).toBe(1);
    expect(flytningsfaktor(3, 4.5)).toBeCloseTo(2 / 3, 12); expect(flytningsfaktor(5, 4)).toBe(1); expect(flytningsfaktor(null, 4)).toBe(1);
  });
  it('Tabel C.1', () => {
    expect(kraevetKategori(0.04, 'IV', 'A')).toBeNull();
    expect(kraevetKategori(0.08, 'I', 'A')).toBe('C1'); expect(kraevetKategori(0.08, 'III', 'B')).toBe('C1'); expect(kraevetKategori(0.08, 'III', 'A')).toBe('C2'); expect(kraevetKategori(0.08, 'IV', 'B')).toBe('C2');
    expect(kraevetKategori(0.2, 'I', 'B')).toBe('C1'); expect(kraevetKategori(0.2, 'II', 'B')).toBe('C2');
  });
  it('Anneks C.4: Sa, Fa og Aa', () => {
    expect(amplifikation(1, 1)).toBe(3);
    const r = seismiskKraft({ Wa: 10000, gammaA: 1, qa: 2, agS: 0.2, zOverH: 0.5, Aa: 3, avg: 2, S: 1.2 });
    expect(r.Sa).toBeCloseTo(0.2 * (3 * 1.5 - 0.5), 12); expect(r.Fa).toBeCloseTo((0.8 * 10000) / 2, 8);
    expect(r.lodretIgnorerbar).toBe(true);
    expect(seismiskKraft({ Wa: 1, gammaA: 1, qa: 1, agS: 0.2, zOverH: 0, Aa: 1.5, avg: 3, S: 1 }).lodretIgnorerbar).toBe(false);
    expect(seismiskKraft({ Wa: 1, gammaA: 1, qa: 1, agS: 0.1, zOverH: 0, Aa: 1, avg: 0, S: 1 }).Sa).toBeCloseTo(0.1 * 1, 12); // Sa ≥ α·S
  });
});

describe('seismisk kombination mod vedvarende', () => {
  const N = last({ N: 100e3 });
  const V = last({ Vx: -20e3 });
  const sammen = last({ N: 60e3, Vx: -12e3 });
  const par = (tilf: string, extra: any = {}) => kor((m) => { Object.assign(m.seismik ?? (m.seismik = {}), extra); },
    [{ ...N }, { ...N, tilfaelde: tilf }, { ...V }, { ...V, tilfaelde: tilf }, { ...sammen }, { ...sammen, tilfaelde: tilf }]);
  it('gruppe af hovedanker i træk: kegle, udtræk og sidebrud ×0,85; stål ×1,0', () => {
    const r = par('jordskaelv');
    expect(b(r, 'N_c', 1).Rk / b(r, 'N_c', 0).Rk).toBeCloseTo(0.85, 10);
    expect(b(r, 'N_p', 1).Rk / b(r, 'N_p', 0).Rk).toBeCloseTo(0.85, 10);
    expect(b(r, 'N_s', 1).Rk / b(r, 'N_s', 0).Rk).toBeCloseTo(1, 10);
    expect(b(r, 'N_s', 1).Rd).toBeCloseTo(b(r, 'N_s', 0).Rd, 8); // samme partialkoefficient (4.4.2.2(2))
  });
  it('forskydning med hulfrigang: αgap = 0,5; stål og kantbrud ×0,85·0,5, pry-out ×0,85·0,5', () => {
    const r = par('jordskaelv');
    const f = 0.85 * 0.5;
    expect(b(r, 'V_s', 3).Rk / b(r, 'V_s', 2).Rk).toBeCloseTo(f, 10);
    expect(b(r, 'V_cp', 3).Rk / b(r, 'V_cp', 2).Rk).toBeCloseTo(f, 10);
    expect(b(r, 'V_c', 3).Rk / b(r, 'V_c', 2).Rk).toBeCloseTo(f, 10);
  });
  it('fyldt hul giver αgap = 1,0', () => {
    const r = par('jordskaelv', { hulFyldt: true });
    expect(b(r, 'V_s', 3).Rk / b(r, 'V_s', 2).Rk).toBeCloseTo(0.85, 10);
  });
  it('ETA-værdier erstatter de statiske grundresistenser', () => {
    const r = par('jordskaelv', { NRksEq: 100000, VRksEq: 80000 });
    expect(b(r, 'N_s', 1).Rk).toBeCloseTo(100000, 6);
    expect(b(r, 'V_s', 3).Rk).toBeCloseTo(80000 * 0.85 * 0.5 * (b(r, 'V_s', 2).Rk / b(r, 'V_s', 2).Rk), 4); // k7 = 1 (duktilt), red = 1
  });
  it('interaktion efter (C.9): stål βN + βV, beton (βN)¹ + (βV)¹', () => {
    const r = par('jordskaelv');
    const k = r.kombinationer[5]!.resultat, k0 = r.kombinationer[4]!.resultat;
    const nvs = k.brudformer.find((x) => x.id === 'NV_s')!;
    expect(nvs.udnyttelse).toBeCloseTo(k.detaljer.NV_s!.betaN + k.detaljer.NV_s!.betaV, 10);
    const nv = k.detaljer.NV!;
    expect(nv.ligning).toBe('(C.9)');
    expect(k.brudformer.find((x) => x.id === 'NV_c')!.udnyttelse).toBeCloseTo(nv.betaN + nv.betaV, 10);
    expect(k0.detaljer.NV!.ligning).not.toBe('(C.9)');
  });
  it('seismik regner revnet beton og vedvarende partialkoefficienter', () => {
    const r = kor((m) => { m.beton.revnet = false; m.beton.urevnet = { sigmaL: -3, sigmaR: 0 }; }, [{ ...N, tilfaelde: 'jordskaelv' }, { ...N }]);
    expect(b(r, 'N_c', 0).Rk).toBeLessThan(b(r, 'N_c', 1).Rk);
    expect(r.kombinationer[0]!.diagnostik.some((d) => d.kode === 'seismik-urevnet-ignoreres')).toBe(true);
  });
  it('flytningsreduktion (C.11) skalerer alle trækresistenser', () => {
    const r = par('jordskaelv', { deltaNreq: 2, deltaNeq: 4 });
    expect(b(r, 'N_s', 1).Rk / b(r, 'N_s', 0).Rk).toBeCloseTo(0.5, 10);
    expect(b(r, 'N_c', 1).Rk / b(r, 'N_c', 0).Rk).toBeCloseTo(0.85 * 0.5, 10);
  });
});

describe('seismisk diagnostik og option b', () => {
  it('manglende ETA-værdier, kategori og løftestang', () => {
    const r = kor((m) => { m.seismik = { kategori: 'ingen', agS: 0.12, vigtighed: 'III' }; m.plade.afstandTilBeton = 30; m.plade.mellemlaeg = 'aaben'; }, [last({ N: 10e3, Vx: 2e3, tilfaelde: 'jordskaelv' })]);
    const koder = r.kombinationer[0]!.diagnostik.map((d) => d.kode);
    expect(koder).toEqual(expect.arrayContaining(['seismik-eta-mangler', 'seismik-kategori-mangler', 'seismik-loeftestang', 'seismik-kategori-utilstraekkelig', 'seismik-kritiske-zoner']));
    expect(r.ok).toBe(false);
  });
  it('kategori C2 opfylder Tabel C.1 for klasse III, type A', () => {
    const r = kor((m) => { m.seismik = { kategori: 'C2', agS: 0.08, vigtighed: 'III', forbindelse: 'A' }; }, [last({ N: 10e3, tilfaelde: 'jordskaelv' })]);
    expect(r.kombinationer[0]!.diagnostik.some((d) => d.kode === 'seismik-kategori-ok')).toBe(true);
  });
  it('option b: stål skal flyde før beton (C.1/C.2), pr. håndregning', () => {
    const r = kor((m) => { m.seismik = { option: 'b', kategori: 'C2' }; }, [last({ N: 100e3, tilfaelde: 'jordskaelv' })]);
    const k = r.kombinationer[0]!.resultat;
    const s = k.brudformer.find((x) => x.id === 'S_b')!;
    expect(s.relevant).toBe(true);
    const Rconc = Math.min(...['N_c', 'N_p', 'N_sp', 'N_cb'].map((id) => k.brudformer.find((x) => x.id === id)!).filter((x) => x.relevant && x.Rk > 0).map((x) => x.Rk));
    const Rs = k.brudformer.find((x) => x.id === 'N_s')!.Rk;
    expect(s.udnyttelse).toBeCloseTo((Rs * r.partialkoefficienter.gammaInst) / (0.7 * Rconc * 0.25), 8); // fire ens belastede ankre: NEd,h/NEd,g = 1/4 (C.2)
    expect(r.kombinationer[0]!.diagnostik.some((d) => d.kode === 'seismik-b-ubekraeftet')).toBe(true);
  });
  it('option b kræver duktilt stål og C2', () => {
    const r = kor((m) => { m.seismik = { option: 'b', kategori: 'C1' }; m.anker.staalklasse = '10.9'; m.anker.fuk = 1000; m.anker.fyk = 900; }, [last({ N: 10e3, tilfaelde: 'jordskaelv' })]);
    const koder = r.kombinationer[0]!.diagnostik.map((d) => d.kode);
    expect(koder).toContain('seismik-b-kraever-c2'); expect(koder).toContain('seismik-b-ikke-duktilt');
  });
  it('option a bruger ikke S_b', () => {
    const r = kor(() => {}, [last({ N: 10e3, tilfaelde: 'jordskaelv' })]);
    expect(r.kombinationer[0]!.resultat.brudformer.some((x) => x.id === 'S_b')).toBe(false);
  });
});

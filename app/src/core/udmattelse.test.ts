// Udmattelse (EN 1992-4, kap. 8) med DK NA-partialkoefficienter: håndregnede kontroller.
import { describe, expect, it } from 'vitest';
import { standardModel } from './indlaes';
import { indlaesProjekt } from './inddata';
import { beregnProjekt } from './beregn';

const model = (mod?: (m: any) => void) => {
  const m: any = structuredClone(standardModel('2026-01-01'));
  m.opstilling.anker = [{ id: 1, x: 0, y: 0, slids: null }]; m.opstilling.type = '1';
  m.beton.kanter = { xNeg: null, xPos: null, yNeg: null, yPos: null }; m.beton.h = 1000; m.beton.klasse = 'C30/37'; m.beton.revnet = true;
  m.plade.bx = 300; m.plade.by = 300; m.anker.As = null;
  m.udmattelse = { R: 0, gammaF: 1, gammaMcFat: null, dNRks: 40000, dNRkp: 30000, dVRks: 30000, psiFN: 1, psiFV: 1, alphaS: 1, alphaC: 1, forspaendt: true };
  m.laster = [{ navn: 'U', N: 60000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null, tilfaelde: 'udmattelse' }];
  mod?.(m);
  return m;
};
const kor = (mod?: (m: any) => void) => beregnProjekt(indlaesProjekt(model(mod)).model as never);
const b = (r: ReturnType<typeof kor>, id: string) => r.kombinationer[0]!.resultat.brudformer.find((x) => x.id === id)!;
const statisk = (id: string) => kor((m) => { m.laster[0].tilfaelde = undefined; }).kombinationer[0]!.resultat.brudformer.find((x) => x.id === id)!;

describe('udmattelse, træk', () => {
  it('stål: γF·ΔN / (ΔNRk,s/γMs,fat) med γMs,fat = 1,54 (CC2)', () => {
    const r = kor();
    expect(b(r, 'N_s').Ed).toBeCloseTo(60000, 2);
    expect(b(r, 'N_s').Rd).toBeCloseTo(40000 / 1.54, 6);
    expect(b(r, 'N_s').udnyttelse).toBeCloseTo(60000 / (40000 / 1.54), 5);
  });
  it('beton: ΔRk = 0,5·Rk og γMc,fat = γC·1,1', () => {
    const r = kor();
    expect(b(r, 'N_c').Rd).toBeCloseTo((0.5 * statisk('N_c').Rk) / (1.45 * 1.1), 6);
    expect(kor((m) => { m.udmattelse.gammaMcFat = 1.8; }).kombinationer[0]!.resultat.brudformer.find((x) => x.id === 'N_c')!.Rd).toBeCloseTo((0.5 * statisk('N_c').Rk) / 1.8, 6);
  });
  it('konsekvensklasse styrer γMs,fat (1,26 / 1,88)', () => {
    expect(b(kor((m) => { m.indstillinger.konsekvensklasse = 'CC1'; }), 'N_s').Rd).toBeCloseTo(40000 / 1.26, 6);
    expect(b(kor((m) => { m.indstillinger.konsekvensklasse = 'CC3'; }), 'N_s').Rd).toBeCloseTo(40000 / 1.88, 6);
  });
  it('γF,fat skalerer amplituden', () => {
    expect(b(kor((m) => { m.udmattelse.gammaF = 1.3; }), 'N_s').Ed).toBeCloseTo(78000, 2);
  });
  it('R = 0,5 giver halv amplitude', () => {
    expect(b(kor((m) => { m.udmattelse.R = 0.5; }), 'N_s').Ed).toBeCloseTo(30000, 2);
  });
});

describe('udmattelse, forskydning og interaktion', () => {
  it('vekslende forskydning (R = −1) giver peak-to-peak 2V', () => {
    const r = kor((m) => { m.laster[0].N = 0; m.laster[0].Vx = 10000; m.udmattelse.R = -1; });
    expect(b(r, 'V_s').Ed).toBeCloseTo(20000, 6);
    expect(b(r, 'V_s').Rd).toBeCloseTo(30000 / 1.54, 6);
  });
  it('interaktion (8.1) med α = 1: βN + βV for stål', () => {
    const r = kor((m) => { m.laster[0].N = 10000; m.laster[0].Vx = 8000; });
    const bn = 10000 / (40000 / 1.54), bv = 8000 / (30000 / 1.54);
    expect(b(r, 'NV_s').udnyttelse).toBeCloseTo(bn + bv, 8);
    const r2 = kor((m) => { m.laster[0].N = 10000; m.laster[0].Vx = 8000; m.udmattelse.alphaS = 2; });
    expect(b(r2, 'NV_s').udnyttelse).toBeCloseTo(bn ** 2 + bv ** 2, 8);
  });
});

describe('udmattelse, diagnostik og omfang', () => {
  it('mangler ETA-resistens, ringspalte og løftestang giver fejl', () => {
    const k = (mod: (m: any) => void) => kor(mod).kombinationer[0]!.diagnostik.filter((d) => d.niveau === 'fejl').map((d) => d.kode);
    expect(k((m) => { m.udmattelse.dNRks = null; })).toContain('udm-eta-mangler');
    expect(k((m) => { m.plade.hulfrigang = 'stor'; })).toContain('udm-ringspalte');
    expect(k((m) => { m.plade.mellemlaeg = 'aaben'; })).toContain('udm-loeftestang');
    expect(k(() => {})).toEqual([]);
  });
  it('vedvarende kombinationer i samme projekt er uændrede', () => {
    const kun = kor((m) => { m.laster[0].tilfaelde = undefined; });
    const begge = kor((m) => { m.laster.push({ ...m.laster[0], tilfaelde: undefined }); m.laster[0].tilfaelde = 'udmattelse'; });
    expect(begge.kombinationer[1]!.resultat.brudformer).toEqual(kun.kombinationer[0]!.resultat.brudformer);
    expect(begge.kombinationer[0]!.tilfaelde).toBe('udmattelse');
  });
});

describe('generelle forudsætninger (7.1)', () => {
  it('gruppeafstand og tolerancer meldes som oplysninger ved flere ankre', () => {
    const m: any = model((x) => { x.laster[0].tilfaelde = undefined; x.opstilling.anker.push({ id: 2, x: 200, y: 0, slids: null }); x.opstilling.type = 'fri'; });
    const r = beregnProjekt(indlaesProjekt(m).model as never);
    const koder = r.diagnostik.map((d) => d.kode);
    expect(koder).toContain('norm-71-tolerancer'); expect(koder).toContain('norm-71-gruppeafstand');
  });
});

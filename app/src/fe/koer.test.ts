import { describe, expect, it } from 'vitest';
import { standardModel } from '../core/indlaes';
import { beregnTilstand } from '../ui/state';
import { rapportHtml } from '../ui/rapport';
import { byggFe, STANDARD_FE } from './byg';
import { feNoegle, koerFeProjekt } from './koer';
import { snitFeSvg, planFeSvg, kurveSvg } from './visning';

describe('FE-beregning af projektmodellen (grov net, hurtig)', () => {
  // et enkelt anker i træk i en stor betonblok (hurtigt at beregne); testen af blokstørrelse bruger kantmodellen nedenfor
  const lav = (raa: (x: any) => void) => {
    const x: any = standardModel('2026-01-01');
    x.opstilling.anker = [{ id: 1, x: 0, y: 0, slids: null }]; x.plade.bx = 200; x.plade.by = 200; x.anker.hef = 100;
    x.beton.kanter = { xNeg: null, xPos: null, yNeg: null, yPos: null }; x.beton.h = 500;
    x.laster = [{ navn: 'T', N: 40000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: 0 }];
    raa(x); return x;
  };
  const m: any = lav(() => undefined);
  const t = beregnTilstand(m), r = t.resultat!;
  it('bygger inddata af den samme geometri som 3D-visningen (blok, ankre, stænger, laster)', () => {
    const k = r.kombinationer[0]!;
    const b = byggFe(m, k.resultat, r.fck, r.Ec, { ...STANDARD_FE, net: 'grov' }, k.navn);
    expect(b.input.ankre).toHaveLength(m.opstilling.anker.length);
    expect(b.input.ankre[0]!.zBund).toBe(-m.anker.hef);
    expect(b.input.frie.xNeg).toBe(m.beton.kanter.xNeg != null);
    expect(b.input.stoette).toBe('top');
    const sumF = b.input.ankre.reduce((s, a) => s + a.last[2], 0), sumV = b.input.ankre.reduce((s, a) => s + a.last[0], 0);
    expect(sumF).toBeCloseTo(k.resultat.fordeling.F.reduce((s: number, v: number) => s + v, 0), 6);
    expect(sumV).toBeCloseTo(k.resultat.forskydning.Vx.reduce((s: number, v: number) => s + v, 0), 6);
    // blokken er større end 2,5·hef uden for ankrene på sider uden fri kant
    const xmax = Math.max(...m.opstilling.anker.map((a: any) => a.x));
    expect(b.input.blok.x1).toBeGreaterThanOrEqual(xmax + 2.5 * m.anker.hef - 1e-6);
  });
  it('kører, giver endelig kapacitet, tegninger og rapportafsnit; nøglen ændres med modellen', async () => {
    const fe = await koerFeProjekt(m, r, r.styrendeKombination ?? 0, { ...STANDARD_FE, net: 'grov', maxSekunder: 90 });
    // enkelt anker i træk, hef 100: håndformlen giver N_Rk,c ≈ 49 kN; FE (karakteristiske styrker) skal ligge i samme størrelsesorden
    const kn = (fe.resultat.lambda * 40000) / 1000;
    expect(kn).toBeGreaterThan(30); expect(kn).toBeLessThan(110);
    expect(fe.resultat.paalidelig).toBe(true);
    expect(Number.isFinite(fe.sammenligning.etaFe)).toBe(true);
    expect(fe.resultat.kurve.length).toBeGreaterThan(3);
    expect(kurveSvg(fe.resultat)).toContain('<svg');
    expect(snitFeSvg(fe.resultat, fe.bygning.input, 'x', 0)).toContain('<svg');
    expect(planFeSvg(fe.resultat, fe.bygning.input, -50)).toContain('<svg');
    const html = rapportHtml(m, r, 'test', '2026-01-01', { fe });
    expect(html).toContain('FE-beregning (supplerende, ikke en normmetode)');
    expect(html).toContain('Begrænsninger');
    expect(rapportHtml(m, r, 'test', '2026-01-01')).not.toContain('FE-beregning (supplerende');
    const m2 = structuredClone(m); m2.laster[0].N += 1;
    expect(feNoegle(m2, 0, STANDARD_FE)).not.toBe(feNoegle(m, 0, STANDARD_FE));
  }, 180000);
});

describe('FE-beregning: kantforskydning bygges med vandret reaktion på modsat side', () => {
  it('forskydning mod fri kant giver reaktion på den afskårne side', () => {
    const x: any = standardModel('2026-01-01');
    x.opstilling.anker = [{ id: 1, x: 0, y: 0, slids: null }]; x.plade.bx = 200; x.plade.by = 200; x.anker.hef = 150;
    x.beton.kanter = { xNeg: 150, xPos: null, yNeg: null, yPos: null };
    x.laster = [{ navn: 'V', N: 0, Vx: -20000, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: 0 }];
    const r2 = beregnTilstand(x).resultat!;
    const b = byggFe(x, r2.kombinationer[0]!.resultat, r2.fck, r2.Ec, { ...STANDARD_FE, net: 'grov' });
    expect(b.input.frie.xNeg).toBe(true);
    expect(b.input.lateral).toBe('x+');
    expect(b.input.stoette).toBe('bund');
    expect(b.input.blok.x0).toBe(-150);
  });
});

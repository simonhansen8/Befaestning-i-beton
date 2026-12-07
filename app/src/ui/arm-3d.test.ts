import { describe, expect, it } from 'vitest';
import { standardModel } from '../core/indlaes';
import { beregnTilstand } from './state';
import { armValgAf, byg3d } from './model3d';
import { armFelter, armKontrol, armTilstede } from './arm-kontrol';
import { anvendHaandtag } from './arm-haandtag';

const kopi = () => structuredClone(standardModel('2026-01-01')) as any;
const res = (m: any) => beregnTilstand(m).resultat!.kombinationer[0]!;
const scene = (m: any, valg: any) => { const kom = res(m); return byg3d(m, kom.resultat, { ...kom.last } as any, false, true, false, null, true, valg); };
const traek = (over: any = {}) => { const m = kopi(); m.beton.armering.ankerarmeringTraek = { ...m.beton.armering.ankerarmeringTraek, aktiv: true, antalBoejler: 1, diameter: 12, afstand: 50, daeklagTop: 40, krog: true, foering: 'stoed', ...over }; return m; };

describe('modellering af armering i 3D', () => {
  it('uden valg tegnes hverken håndtag, zone eller dæmpning (som før)', () => {
    const s = scene(traek(), null);
    expect(s.dele.some((x) => x.type === 'haandtag' || x.type === 'cirkel')).toBe(false);
    expect(s.dele.filter((x) => x.type === 'stang').every((x: any) => !x.daempet && !x.markeret && x.valg)).toBe(true);
  });
  it('valgt trækarmering: zone 0,75·hef om hvert anker, brudkegler, håndtag og dæmpet resten', () => {
    const m = traek(), s = scene(m, 'traek'), n = m.opstilling.anker.length;
    const z = s.dele.filter((x) => x.type === 'cirkel') as any[];
    expect(z).toHaveLength(n);
    expect(z.every((c) => Math.abs(c.radius - 0.75 * m.anker.hef) < 1e-9)).toBe(true);
    expect(s.dele.filter((x) => x.type === 'kegle')).toHaveLength(n);
    const h = s.dele.filter((x) => x.type === 'haandtag') as any[];
    expect(h.map((x) => x.felt)).toEqual(expect.arrayContaining(['beton.armering.ankerarmeringTraek.afstand', 'beton.armering.ankerarmeringTraek.daeklagTop']));
    expect(h.find((x) => x.felt.endsWith('forankringsdybde'))).toBeUndefined(); // kun med "kegle ved armeringens ende"
    expect(h.find((x) => x.felt.endsWith('.afstand')).vaerdi).toBe(50);
    expect(s.dele.filter((x) => x.type === 'stang').every((x: any) => x.markeret === (x.valg === 'traek') && x.daempet === !x.markeret)).toBe(true);
    expect(traek({ foering: 'ingen', forankringsdybde: 200 }) && (scene(traek({ foering: 'ingen', forankringsdybde: 200 }), 'traek').dele as any[]).some((x) => x.type === 'haandtag' && x.felt.endsWith('forankringsdybde'))).toBe(true);
  });
  it('håndtaget står, hvor modellen siger: x-håndtaget ved benets top og dybde-håndtaget i −c_top', () => {
    const m = traek(), h = (scene(m, 'traek').dele as any[]).filter((x) => x.type === 'haandtag');
    const x = h.find((a) => a.felt.endsWith('.afstand')), c = h.find((a) => a.felt.endsWith('daeklagTop'));
    expect(x.pos[2]).toBe(-40);
    expect(c.pos[2]).toBe(-40);
    expect(c.akse).toEqual([0, 0, -1]); // dybden vokser nedad
    expect(c.vaerdi).toBe(40);
  });
  it('håndtag-træk anvendes som feltændring med grænser og afrunding', () => {
    const m = traek(), h = (scene(m, 'traek').dele as any[]).find((a) => a.type === 'haandtag' && a.felt.endsWith('.afstand'));
    expect(anvendHaandtag(m, h.felt, 63.4, h)).toBe(true);
    expect(m.beton.armering.ankerarmeringTraek.afstand).toBe(63);
    expect(anvendHaandtag(m, h.felt, -5, h)).toBe(true);
    expect(m.beton.armering.ankerarmeringTraek.afstand).toBe(h.min);
    expect(anvendHaandtag(m, h.felt, NaN, h)).toBe(false);
  });
  it('kontrollisten følger beregningen: afstand uden for 0,75·hef og for kort l1 vises som ✗', () => {
    const ok = traek({ foering: 'ingen', forankringsdybde: 180 });
    const kOk = armKontrol(ok, res(ok).resultat, 'traek');
    expect(kOk.find((p) => p.tekst.includes('effektiv zone'))!.status).toBe('ok');
    const daarlig = traek({ afstand: 0.75 * ok.anker.hef + 50 });
    const kD = armKontrol(daarlig, res(daarlig).resultat, 'traek');
    expect(kD.find((p) => p.tekst.includes('effektiv zone'))!.status).toBe('fejl');
    const dyb = traek({ daeklagTop: ok.anker.hef - 5 });
    expect(armKontrol(dyb, res(dyb).resultat, 'traek').find((p) => p.tekst.startsWith('Forankring inde i brudlegemet'))!.status).toBe('fejl');
    const kort = traek({ foering: 'ingen', forankringsdybde: 60 });
    expect(armKontrol(kort, res(kort).resultat, 'traek').find((p) => p.tekst.startsWith('Forankring uden for brudkeglen'))!.status).toBe('fejl');
  });
  it('forskydning og kantarmering: krav fra beregningen, felter og håndtag', () => {
    const m = kopi(); m.beton.kanter.xNeg = 200;
    m.beton.armering.ankerarmeringForskydning = { ...m.beton.armering.ankerarmeringForskydning, aktiv: true, type: 'overflade', diameter: 10, daekToAkse: 40, krog: true, kantstangDiameter: null };
    m.beton.armering.kantarmering = 'boejler'; m.beton.armering.kantarmeringAfstand = 150; m.beton.armering.kantarmeringDiameter = 10;
    const k = res(m).resultat;
    expect(armTilstede(m, 'forskydning') && armTilstede(m, 'kant') && !armTilstede(m, 'traek')).toBe(true);
    const fv = armKontrol(m, k, 'forskydning');
    expect(fv.find((p) => p.tekst.startsWith('Kantstang langs kanten mangler'))!.status).toBe('fejl');
    const kv = armKontrol(m, k, 'kant');
    expect(kv.find((p) => p.tekst.startsWith('a = 150'))!.status).toBe('fejl');
    expect(kv.find((p) => p.tekst.startsWith('Kantstang ⌀10'))!.status).toBe('fejl');
    expect(kv.find((p) => p.tekst.startsWith('ψre,V = 1,0'))).toBeTruthy();
    m.beton.armering.kantarmeringAfstand = 100; m.beton.armering.kantarmeringDiameter = 12;
    expect(armKontrol(m, res(m).resultat, 'kant').find((p) => p.tekst.startsWith('ψre,V'))!.tekst).toContain('1,4');
    const sf = scene(m, 'forskydning').dele as any[], sk = scene(m, 'kant').dele as any[];
    expect(sf.filter((x) => x.type === 'haandtag').map((x) => x.felt)).toEqual(expect.arrayContaining(['beton.armering.ankerarmeringForskydning.daekToAkse', 'beton.armering.ankerarmeringForskydning.afstand']));
    expect(sk.filter((x) => x.type === 'haandtag').map((x) => x.felt)).toEqual(['beton.armering.kantarmeringAfstand', 'beton.armering.kantarmeringBredde']);
    expect(sk.filter((x) => x.type === 'stang').every((x) => x.markeret === (x.valg === 'kant'))).toBe(true);
    for (const g of ['traek', 'forskydning', 'kant'] as const) for (const f of armFelter(m, g)) expect(f.min).toBeLessThan(f.max);
  });
  it('armValgAf samler familierne i tre grupper', () => {
    expect(['traek', 'traekFlade', 'forskydning', 'forskydningKant', 'kantBoejle', 'kantStang'].map(armValgAf)).toEqual(['traek', 'traek', 'forskydning', 'forskydning', 'kant', 'kant']);
  });
});

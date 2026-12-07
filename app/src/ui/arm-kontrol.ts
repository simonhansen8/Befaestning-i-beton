// Kontrolliste og redigerbare parametre for den armering, der er valgt i 3D-visningen. Ren funktion af model og beregningsresultat;
// al beregning ligger i kernen (reinforcement.ts, edgebreakout.ts) – her samles kun de krav, som 3D-visningen skal vise som ✓/✗.
import { dornDiameter } from '../core/reinforcement';
import { psiReVMangler } from '../core/edgebreakout';
import type { ArmValg } from './model3d';

type Model = Record<string, any>;
export interface KontrolPost { status: 'ok' | 'fejl' | 'info'; tekst: string; ref: string }
export interface ArmFelt { sti: string; navn: string; enhed: string; min: number; max: number; hjaelp?: string }

export const ARM_NAVN: Record<ArmValg, string> = { traek: 'Ankerarmering for træk (bøjler)', forskydning: 'Ankerarmering for forskydning', kant: 'Kantarmering (ψre,V)' };
const P = 'beton.armering.';
const dk = (v: number, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−');

/** Er gruppen slået til i modellen (og dermed tegnet)? */
export function armTilstede(m: Model, valg: ArmValg): boolean {
  const a = m.beton.armering;
  return valg === 'traek' ? !!a.ankerarmeringTraek?.aktiv : valg === 'forskydning' ? !!a.ankerarmeringForskydning?.aktiv : a.kantarmering === 'boejler';
}

/** Parametre, der kan rettes direkte for gruppen (samme stier som formularens felter). */
export function armFelter(m: Model, valg: ArmValg): ArmFelt[] {
  if (valg === 'traek') {
    const t = m.beton.armering.ankerarmeringTraek, f: ArmFelt[] = [
      { sti: P + 'ankerarmeringTraek.diameter', navn: 'Diameter ⌀', enhed: 'mm', min: 6, max: 32 },
      { sti: P + 'ankerarmeringTraek.afstand', navn: 'Afstand x (benets afstand fra planets midte)', enhed: 'mm', min: 5, max: Math.round(m.anker.hef) },
      { sti: P + 'ankerarmeringTraek.daeklagTop', navn: 'Dæklag c_top (til benets top)', enhed: 'mm', min: 10, max: Math.round(m.anker.hef) },
      { sti: P + 'ankerarmeringTraek.antalBoejler', navn: 'Antal bøjler pr. anker', enhed: 'stk', min: 1, max: 6 },
    ];
    if (t.foering === 'ingen') f.push({ sti: P + 'ankerarmeringTraek.forankringsdybde', navn: 'Forankringsdybde (benets ende)', enhed: 'mm', min: 20, max: Math.round(m.beton.h) });
    return f;
  }
  if (valg === 'forskydning') {
    const v = m.beton.armering.ankerarmeringForskydning, f: ArmFelt[] = [
      { sti: P + 'ankerarmeringForskydning.diameter', navn: 'Diameter ⌀', enhed: 'mm', min: 6, max: 32 },
      { sti: P + 'ankerarmeringForskydning.daekToAkse', navn: 'Dæklag til armeringens akse', enhed: 'mm', min: 10, max: Math.round(m.beton.h / 2) },
    ];
    if (v.type === 'overflade') f.push({ sti: P + 'ankerarmeringForskydning.afstand', navn: 'Afstand v fra ankeret', enhed: 'mm', min: 10, max: 400 }, { sti: P + 'ankerarmeringForskydning.kantstangDiameter', navn: 'Kantstang ⌀ (fig. 7.10 a)', enhed: 'mm', min: 6, max: 32 });
    return f;
  }
  return [
    { sti: P + 'kantarmeringDiameter', navn: 'Diameter ⌀', enhed: 'mm', min: 6, max: 32 },
    { sti: P + 'kantarmeringAfstand', navn: 'Bøjleafstand a', enhed: 'mm', min: 20, max: 400 },
    { sti: P + 'kantarmeringBredde', navn: 'Ben ind i elementet', enhed: 'mm', min: 40, max: Math.round(m.beton.h) },
  ];
}

const u = (k: any, id: string): number | null => (k?.brudformer?.find((x: { id: string }) => x.id === id)?.udnyttelse as number | null | undefined) ?? null;
const udn = (k: any, id: string, navn: string, ref: string): KontrolPost | null => {
  const x = u(k, id);
  return x == null ? null : { status: x <= 1 + 1e-9 ? 'ok' : 'fejl', tekst: `${navn} (${id}): udnyttelse ${dk(x * 100)} %`, ref };
};

/** De normkrav, som den valgte armering skal opfylde, med status. Kun krav, kernen eller tegningen faktisk kontrollerer. */
export function armKontrol(m: Model, k: any, valg: ArmValg): KontrolPost[] {
  const out: KontrolPost[] = [], be = m.beton, hef = m.anker.hef;
  const push = (status: KontrolPost['status'], tekst: string, ref: string) => out.push({ status, tekst, ref });
  const kunMed = (p: KontrolPost | null) => { if (p) out.push(p); };
  if (!armTilstede(m, valg)) return [{ status: 'info', tekst: 'Gruppen er ikke slået til i modellen.', ref: '' }];

  if (valg === 'traek') {
    const t = be.armering.ankerarmeringTraek, a = k?.armT, p = t.diameter || 12;
    push(p <= 16 ? 'ok' : 'fejl', `Diameter ⌀${dk(p)} ≤ 16 mm`, 'EN 1992-4, 7.2.1.2(2)a');
    push(t.fyk <= 600 ? 'ok' : 'fejl', `f_yk,re = ${dk(t.fyk)} MPa ≤ 600 MPa`, 'EN 1992-4, 7.2.1.2(2)a');
    if (a?.aktiv) {
      push(a.rad <= 0.75 * hef ? 'ok' : 'fejl', `Benene ligger ${dk(a.rad)} mm fra ankeret – inden for effektiv zone 0,75·hef = ${dk(0.75 * hef)} mm`, 'EN 1992-4, 7.2.1.2(2)c');
      push(a.mangler.includes('skaerer-skaft') ? 'fejl' : 'ok', 'Bøjleplanet ligger frit af ankerets skaft', 'EN 1992-4, 7.2.1.2(2)c');
      const l1 = a.l1Liste?.length ? Math.min(...a.l1Liste) : a.l1;
      push(a.mangler.includes('l1-for-kort') ? 'fejl' : 'ok', `Forankring inde i brudlegemet: l₁ = ${dk(l1)} mm ≥ ${dk(a.l1min)} mm (${t.krog ? '4⌀ med bøjning' : '10⌀ lige stænger'})`, 'EN 1992-4, 7.2.1.2(2)d');
      if (a.ikkeVirksomme > 0) push('fejl', `${a.ikkeVirksomme} af ${a.antalBoejler} bøjler pr. anker regnes ikke med (l₁ for kort)`, 'EN 1992-4, 7.2.1.2(2)d');
    }
    const f = k?.forankT, l = k?.forank?.T;
    if (f && l) {
      const ok = f.udenForKeglen >= l.lbd - 0.5;
      push(ok ? 'ok' : 'fejl', `Forankring uden for brudkeglen: ${dk(f.udenForKeglen)} mm ≥ l_bd = ${dk(l.lbd)} mm${f.foering === 'stoed' ? ' (føres forbi keglen og stødes)' : f.antaget ? ' (ender i h_ef – ikke angivet)' : ''}`, 'EN 1992-4, 7.2.1.2(2)e (l_bd efter EN 1992-1-1, 8.4.4)');
      push(f.endeDybde <= be.h - (be.cnom ?? 30) + 1e-9 ? 'ok' : 'fejl', `Benenes ende (${dk(f.endeDybde)} mm) ligger inden for elementet, h = ${dk(be.h)} mm minus dæklag`, 'EN 1992-1-1, 4.4.1');
    }
    push('info', `Bukkediameter ≥ ${dk(dornDiameter(p))} mm (${p <= 16 ? '4' : '7'}⌀) – tegnet med denne dorn`, 'EN 1992-1-1, Tabel 8.1N');
    kunMed(udn(k, 'N_re', 'Armeringens flydning', 'EN 1992-4, 7.2.1.9.1, (7.31)'));
    kunMed(udn(k, 'N_a', 'Forankring i brudlegemet', 'EN 1992-4, 7.2.1.9.2, (7.32)-(7.33)'));
    kunMed(udn(k, 'N_cre', 'Betonkegle ved armeringens ende', 'EN 1992-4, 7.2.1.2(2)e'));
    return out;
  }

  if (valg === 'forskydning') {
    const v = be.armering.ankerarmeringForskydning, a = k?.armV, p = v.diameter || 10;
    push(p <= 16 ? 'ok' : 'fejl', `Diameter ⌀${dk(p)} ≤ 16 mm`, 'EN 1992-4, 7.2.2.2(3)b');
    push(v.fyk <= 600 ? 'ok' : 'fejl', `f_yk,re = ${dk(v.fyk)} MPa ≤ 600 MPa`, 'EN 1992-4, 7.2.2.2(3)b og 7.2.2.6.2');
    if (!k?.armKant) { push('fejl', 'Ingen fri kant med forreste række – forskydningsarmeringen vender mod en fri kant og kan ikke regnes uden den', 'EN 1992-4, 7.2.2.2(3)e, fig. 7.10'); return out; }
    const c1 = k.kantbrud?.forreste?.[k.armKant.kant]?.c1 as number | undefined;
    if (a?.form === 'overflade' && a.alle) {
      for (const b of a.alle as { pos: number; l1: number; virksom: boolean; konflikt: boolean; v: number }[]) {
        const ref = 'EN 1992-4, 7.2.2.2(3)c-d, fig. 7.10 a';
        if (b.konflikt) push('fejl', `Stang ved ${dk(b.pos)} mm går gennem et anker og kan ikke udføres`, ref);
        else if (c1 != null && Math.abs(b.v) > 0.75 * c1 + 1e-9) push('fejl', `Stang ved ${dk(b.pos)} mm ligger ${dk(Math.abs(b.v))} mm fra ankeret – uden for 0,75·c₁ = ${dk(0.75 * c1)} mm`, ref);
        else if (a.l1min != null && b.l1 < a.l1min - 1e-9) push('fejl', `Stang ved ${dk(b.pos)} mm: l₁ = ${dk(b.l1)} mm < ${dk(a.l1min)} mm (${v.krog ? '4⌀' : '10⌀'})`, ref);
        else push('ok', `Stang ved ${dk(b.pos)} mm: inden for 0,75·c₁ og l₁ = ${dk(b.l1)} mm ≥ ${dk(a.l1min ?? 0)} mm`, ref);
      }
    } else if (a?.boejler) {
      for (const [i, b] of (a.boejler as { pos: number; virksom: boolean }[]).entries()) push(b.virksom ? 'ok' : 'fejl', `${v.type === 'boejle' ? 'Bøjle' : 'Løkke'} ${i + 1} (${dk(b.pos)} mm fra ankeret) inden for 0,5·c₁ = ${dk(a.zone ?? 0)} mm`, 'programmets fortolkning – ikke et eksplicit normkrav (7.2.2.2(4): ingen forankringsdokumentation, kontakt til skaftet)');
    } else if (a) {
      push(a.virksom ? 'ok' : 'fejl', `${dk(a.antalVirksomme)} virksomme ben pr. anker`, 'EN 1992-4, 7.2.2.2(4), 7.2.2.6.2');
    }
    const l = k?.forank?.V;
    if (l) push('info', `Forankring uden for brudlegemet: l_bd = ${dk(l.lbd)} mm (σ_sd = ${dk(l.sigmaSd)} MPa) – tegnet som gul forlængelse`, 'EN 1992-4, 7.2.2.2(2) (l_bd efter EN 1992-1-1, 8.4.4)');
    push('info', `Bukkediameter ≥ ${dk(dornDiameter(p))} mm (${p <= 16 ? '4' : '7'}⌀) – tegnet med denne dorn`, 'EN 1992-1-1, Tabel 8.1N');
    if (v.type === 'overflade') {
      const dia = v.kantstangDiameter;
      push(dia != null && dia > 0 ? 'ok' : 'fejl', dia != null && dia > 0 ? `Kantstang ⌀${dk(dia)} langs kanten er angivet` : 'Kantstang langs kanten mangler (skal altid forefindes ved overfladearmering)', 'EN 1992-4, 7.2.2.2(3)f');
      push(v.bekraeftKantstang || (dia != null && dia > 0) ? 'ok' : 'info', 'Kantstangen eftervises med trykstivere (V_ek)', 'EN 1992-4, 7.2.2.2(3)f');
    }
    kunMed(udn(k, 'V_re', 'Armeringens flydning', 'EN 1992-4, 7.2.2.6.2, (7.51)'));
    kunMed(udn(k, 'V_a', 'Forankring i brudlegemet', 'EN 1992-4, 7.2.2.6.3(2), (7.52)-(7.53)'));
    kunMed(udn(k, 'V_ek', 'Kantstang (trykstivere)', 'EN 1992-4, 7.2.2.2(3)f'));
    return out;
  }

  // kantarmering (ψre,V): samme krav som beregningen (psiReVMangler) – én post pr. krav
  const a = be.armering, c1 = Math.min(...Object.values((k?.kantbrud?.kanterPr ?? {}) as Record<string, { R: { c1: number } }>).map((x) => x.R.c1), Infinity);
  const mangler = psiReVMangler({ revnet: !!be.revnet, kantarmering: 'boejler', hef, cnom: be.cnom ?? 30, afstand: a.kantarmeringAfstand, diameter: a.kantarmeringDiameter, c1: Number.isFinite(c1) ? c1 : Infinity });
  const ref = 'EN 1992-4, 7.2.2.5(13)', progRef = 'programmets krav – ikke angivet i 7.2.2.5(13)';
  const krav: [string, string][] = [
    ['urevnet', 'Betonen er revnet'], ['hef', `h_ef = ${dk(hef)} mm ≥ 2,5·c_nom = ${dk(2.5 * (be.cnom ?? 30))} mm`], ['a-mangler', 'Bøjleafstand a er angivet'],
    ['a>100', `a = ${a.kantarmeringAfstand != null ? dk(a.kantarmeringAfstand) : '–'} mm ≤ 100 mm`], ['a>2c1', Number.isFinite(c1) ? `a ≤ 2·c₁ = ${dk(2 * c1)} mm` : 'a ≤ 2·c₁'], ['dia<12', `Kantstang ⌀${a.kantarmeringDiameter != null ? dk(a.kantarmeringDiameter) : '–'} ≥ 12 mm`],
  ];
  for (const [kode, tekst] of krav) if (kode !== 'a>2c1' || Number.isFinite(c1)) push(mangler.includes(kode as never) ? 'fejl' : 'ok', tekst, kode === 'dia<12' ? progRef : kode === 'hef' ? ref + ' (h_ef ≥ 2,5 × dæklaget)' : ref);
  push(mangler.length ? 'info' : 'ok', mangler.length ? 'ψre,V = 1,0 (kravene er ikke alle opfyldt)' : 'ψre,V = 1,4 (alle krav opfyldt)', ref);
  const bs = a.kantarmeringBredde ?? 150, dkb = a.kantarmeringDiameter;
  if (dkb) push(bs >= 10 * dkb ? 'info' : 'fejl', `Ben ind i elementet ${dk(bs)} mm ${bs >= 10 * dkb ? '≥' : '<'} 10⌀ = ${dk(10 * dkb)} mm`, 'programmets tegnekrav – ikke et normkrav');
  return out;
}

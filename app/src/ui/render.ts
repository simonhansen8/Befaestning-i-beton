// Præsentationslag: tegner formular, resultater og diagnoser ud fra Store. Ingen beregning her.
import type { Brudform } from '../core/kombination';
import type { Diagnostik } from '../core/diagnostik';
import { standardModel } from '../core/indlaes';
import { KANTFELTER, SEKTIONER } from './felter';
import type { FeltDef, Felt, Model, Sektion } from './skema-typer';
import { beregnTilstand, type Store } from './state';
import { plantegningSvg, PLAN_FORKLARING } from './plantegning';
import { byg3d, type ArmValg } from './model3d';
import { anvendHaandtag } from './arm-haandtag';
import { ARM_NAVN, armFelter, armKontrol, armTilstede } from './arm-kontrol';
import { armUdvid, saetArmUdvid } from './skema-hjaelp';
import { beregningsdetalje } from './brud-detaljer';
import { IDEALISERET } from './brudlegemer';
import { kantvalg, oversigtForskydning, oversigtTraek } from './arm-oversigt';
import { anvendHilti as anvendHiltiModel, STOERRELSER, type Borehul, type Stoerrelse, type Temperaturomraade } from '../core/produkter';
import { produktFraAnker, produktOpdateringer } from '../core/produkter';
import { gemEgetProdukt, laesEgneProdukter, sletEgetProdukt } from './egne-produkter';
import { snitSvg, type SnitAkse } from './snit';
import { anvendMaal, maalRedigerbarhed } from './maal-redigering';
import { opret3D, type Kamera, type Scene3D } from './scene3d';
import { rapportHtml, rapportTekst } from './rapport';
import { hulfrigangsDiameter } from '../core/validering';
import { drejOpstilling90, genererAnkre, tilpasPlade, MOENSTRE, type MoensterParam } from '../core/opstilling';
import { BRUDFORM, MOENSTER_NAVN, PARAM_NAVN } from './render-tekster';
import { seismiskKraft, TABEL_C2 } from '../core/seismik';
import { beregnForslag, type ForslagResultat, type SpecResultat } from '../core/forslag';
import { saetSti } from '../core/sti';
import { REPO, danskTid, hentSeneste, vurderVersion, type AjourStatus } from './ajour';
import { laesTema, naesteTema, saetTema, type Tema } from './autogem';
import { aendringTekst, etiket, forudsaetning, hvorforTekst } from './forslag-tekster';
import { tekst } from './tekster';
import { FEJLTEKST, laesSti, visFelt } from './vaerdi';
import { STANDARD_FE, type FeIndstilling } from '../fe/byg';
import { feNoegle, koerFeProjekt, type FeKoersel } from '../fe/koer';
import { FE_BEGRAENSNINGER, FE_FORKLARING_UI, FE_INTRO, STOP_TEKST, styrendeAnker } from '../fe/tekster';
import { kurveSvg, planFeSvg, snitFeSvg, FE_FORKLARING } from '../fe/visning';


type Barn = (Node | string | null | false | undefined)[];
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attr: Record<string, unknown> = {}, ...barn: Barn): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (v == null || v === false) continue;
    if (k === 'html') e.innerHTML = String(v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, String(v));
  }
  for (const b of barn) if (b) e.append(b);
  return e;
}

const proc = (u: number | null | undefined) => (u == null ? '–' : Number.isFinite(u) ? `${(u * 100).toFixed(u < 0.995 ? 0 : 1).replace('.', ',')} %` : '∞');
const kN = (n: number) => (Number.isFinite(n) ? (n / 1000).toFixed(1).replace('.', ',').replace('-', '−') : '∞');

export function opsaet(rod: HTMLElement, store: Store, build: string): void {
  let medLigninger = (() => { try { return localStorage.getItem('rapport.ligninger') !== '0'; } catch { return true; } })();
  let avanceret = false;
  // Justeringsforslag beregnes først, når brugeren beder om det, og gælder kun for den model, de blev beregnet for.
  let forslag: { sig: string; res: ForslagResultat } | null = null;
  let forslagBeregner = false;
  let ajour: AjourStatus = { tilstand: 'check', etiket: 'Tjekker version …', seneste: null, prs: [], commit: null, prsUkendt: false };
  let tema: Tema = laesTema();
  const tjekVersion = async () => {
    ajour = { ...ajour, tilstand: 'check', etiket: 'Tjekker version …' }; draw();
    const hentet = await hentSeneste();
    ajour = { ...vurderVersion(build, hentet), versionTid: hentet?.versionTid ?? null, tjekket: new Date().toISOString() }; draw();
  };
  const TEMA_NAVN: Record<Tema, string> = { system: 'Tema: system', moerk: 'Tema: mørk', lys: 'Tema: lys' };
  const dialog = (titel: string, indhold: (Node | false | null)[], knapper: Node[] = []) => {
    const d = h('dialog', {}, h('h3', {}, titel), ...indhold, h('menu', {}, ...knapper, h('button', { onclick: () => { d.close(); d.remove(); } }, 'Luk')));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  };
  const omDialog = () => dialog('Om programmet', [
    h('p', {}, `Ankerberegning efter DS/EN 1992-4. Version ${build}.`),
    h('p', {}, 'Programmet er et beregningsværktøj og ikke certificeret. Resultater skal kontrolleres af en ingeniør, og de nationale parametre (DK NA) skal verificeres mod gældende dokumenter før brug til projekter.'),
    h('p', {}, 'Kontrol: kernen er testet mod den gamle version, mod en uafhængig Python-reference og mod håndskrevne normformler. Se docs/sporbarhed.md og docs/verifikation.md i kodelageret.'),
    h('p', {}, h('a', { href: `https://github.com/${REPO}`, target: '_blank', rel: 'noopener' }, 'Kodelager på GitHub'))]);
  const indsaetDialog = () => {
    const felt = h('textarea', { placeholder: 'Indsæt projekt-JSON her …' });
    const fejl = h('p', { class: 'note', role: 'alert' });
    dialog('Indsæt JSON', [felt, fejl], [h('button', { class: 'primaer', onclick: () => {
      try { JSON.parse(felt.value); } catch (e) { fejl.textContent = `Ugyldig JSON: ${(e as Error).message}`; return; }
      store.indlaesTekst(felt.value); (felt.closest('dialog') as HTMLDialogElement).close();
    } }, 'Indlæs')]);
  };
  const ajourDialog = () => dialog('Versionstjek', [
    h('p', {}, h('b', {}, 'Din version: '), build),
    h('p', {}, h('b', {}, 'Seneste på main: '), ajour.seneste ?? 'ukendt', ajour.versionTid ? ` (udgivet ${danskTid(ajour.versionTid)})` : ''),
    ajour.tilstand !== 'old' && ajour.versionTid ? h('p', { class: 'note' }, `Din version er udgivet ${danskTid(ajour.versionTid)}.`) : null,
    ajour.commit && h('p', { class: 'note' }, `Seneste commit: ${ajour.commit.tekst} (${ajour.commit.tid ? danskTid(ajour.commit.tid) : ajour.commit.dato})`),
    ajour.tjekket ? h('p', { class: 'note' }, `Sidst tjekket: ${danskTid(ajour.tjekket)}`) : null,
    ajour.tilstand === 'old' && h('p', {}, h('b', {}, 'Der findes en nyere version. '), 'Genindlæs siden (Ctrl/Cmd+Shift+R) eller hent den nyeste index.html.'),
    ajour.tilstand === 'off' && h('p', { class: 'note' }, 'Kunne ikke kontakte GitHub (offline eller blokeret), så det kan ikke ses, om der er en nyere version.'),
    ajour.prsUkendt && ajour.tilstand !== 'off' && h('p', { class: 'note' }, "Listen over åbne PR'er kunne ikke hentes."),
    ajour.prs.length > 0 && h('div', {}, h('b', {}, `Under udvikling (${ajour.prs.length} åbne PR):`),
      h('ul', {}, ...ajour.prs.map((p) => h('li', {}, h('a', { href: p.html_url, target: '_blank', rel: 'noopener' }, `#${p.number} ${p.title}`), p.draft ? ' (kladde)' : ''))))],
  [h('button', { onclick: () => { void tjekVersion(); } }, 'Tjek igen')]);
  const kopierRapport = async () => {
    const t = rapportTekst(store.tilstand.model, store.tilstand.resultat, build);
    try { await navigator.clipboard.writeText(t); dialog('Rapport kopieret', [h('p', {}, 'Tekstrapporten er kopieret til udklipsholderen.')], []); }
    catch { dialog('Kopiér rapport', [h('p', {}, 'Kopiering blev afvist af browseren. Markér og kopiér teksten her:'), h('textarea', { readonly: true, rows: 14, style: 'width:100%' }, t)], []); }
  };
  // Anker for rulleposition: det betjente element (fokus eller sidste tryk). Efter gentegning rulles siden, så netop det element står samme sted på skærmen – også når indhold over det skifter højde.
  const ANKER = 'input, select, textarea, button, summary';
  let sidsteTryk: HTMLElement | null = null;
  document.addEventListener('pointerdown', (e) => { sidsteTryk = (e.target as HTMLElement | null)?.closest?.(ANKER) as HTMLElement | null; }, true);
  const ankerNoegle = (n: HTMLElement): string | null => n.dataset.felt ? 'f:' + n.dataset.felt : n.dataset.armvis ? 'a:' + n.dataset.armvis : null;
  const draw = () => {
    let ankerN = (document.activeElement as HTMLElement | null);
    if (!ankerN || !rod.contains(ankerN) || !ankerN.matches?.(ANKER)) ankerN = sidsteTryk && rod.contains(sidsteTryk) ? sidsteTryk : null;
    const ankerKey = ankerN ? ankerNoegle(ankerN) : null, ankerTop = ankerN && ankerKey ? ankerN.getBoundingClientRect().top : null;
    const aktivt = document.activeElement as HTMLElement | null;
    const fokus = aktivt?.dataset?.felt;
    const faelles = 'input, select, textarea, button, summary';
    const fokusIdx = !fokus && aktivt && rod.contains(aktivt) ? Array.from(rod.querySelectorAll(faelles)).indexOf(aktivt) : -1;
    const sel = aktivt instanceof HTMLInputElement ? [aktivt.selectionStart, aktivt.selectionEnd] : null;
    // Bevar rulleposition (side og resultatpanel), så en rettelse ikke hopper til toppen
    const sideX = window.scrollX, sideY = window.scrollY;
    const outputTop = rod.querySelector('.output')?.scrollTop ?? 0;
    rod.replaceChildren(topbar(), trinlinje(), h('main', { class: 'layout' }, h('div', { class: 'input', 'data-trinpanel': trin }, ...trinPanel()), h('div', { class: 'output' }, resultatStribe(), tegning())));
    const nyOutput = rod.querySelector('.output');
    if (nyOutput) nyOutput.scrollTop = outputTop;
    window.scrollTo(sideX, sideY);
    if (ankerKey && ankerTop != null) {
      const [t, k] = [ankerKey[0], ankerKey.slice(2)];
      const ny = rod.querySelector<HTMLElement>(t === 'f' ? `[data-felt="${CSS.escape(k)}"]` : `[data-armvis="${CSS.escape(k)}"]`);
      if (ny) { const d = ny.getBoundingClientRect().top - ankerTop; if (Math.abs(d) > 0.5) window.scrollBy(0, d); }
    }
    if (fokusIdx >= 0) Array.from(rod.querySelectorAll<HTMLElement>(faelles))[fokusIdx]?.focus({ preventScroll: true });
    if (fokus) {
      const n = rod.querySelector<HTMLElement>(`[data-felt="${CSS.escape(fokus)}"]`);
      n?.focus({ preventScroll: true });
      if (n instanceof HTMLInputElement && sel && sel[0] != null) n.setSelectionRange(sel[0], sel[1] ?? sel[0]);
    }
  };

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.tagName === 'TEXTAREA' || t?.classList?.contains('maalinput')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { if (store.fortryd()) e.preventDefault(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { if (store.gentag()) e.preventDefault(); }
  });

  setTimeout(() => { void tjekVersion(); }, 0);
  setInterval(() => { void tjekVersion(); }, 600000);

  function aabnRapport(): void {
    const html = rapportHtml(store.tilstand.model, store.tilstand.resultat, build, undefined, { ligninger: medLigninger, detalje: beregningsdetalje, fe: feResultatNu() });
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    if (!w) { const a = h('a', { href: url, download: 'anker-rapport.html' }); a.click(); }
  }

  function topbar(): HTMLElement {
    const fil = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) store.indlaesTekst(await f.text());
    } });
    return h('header', { class: 'top' },
      h('h1', {}, 'Ankerberegning ', h('small', {}, 'Betonmodul · EN 1992-4')),
      h('div', { class: 'knapper' },
        h('button', { onclick: () => store.indlaesTekst(JSON.stringify(standardModel(new Date().toISOString().slice(0, 10)))) }, 'Eksempel'),
        h('button', { onclick: () => fil.click() }, 'Åbn …'), fil,
        h('button', { title: 'Fortryd (Ctrl+Z)', 'data-fortryd': '1', disabled: !store.kanFortryde, onclick: () => { store.fortryd(); } }, '↶ Fortryd'),
        h('button', { title: 'Gentag (Ctrl+Y)', 'data-gentag': '1', disabled: !store.kanGentage, onclick: () => { store.gentag(); } }, '↷ Gentag'),
        h('button', { onclick: () => {
          const a = h('a', { href: URL.createObjectURL(new Blob([store.tilJson()], { type: 'application/json' })), download: 'anker-projekt.json' });
          a.click(); URL.revokeObjectURL(a.href);
        } }, 'Gem'),
        h('button', { class: 'primaer', onclick: aabnRapport }, 'Rapport'),
        h('label', { class: 'adv', title: 'Tag ligninger med i rapporten: formler, normhenvisninger og indsatte værdier pr. brudform' }, h('input', { type: 'checkbox', 'data-rapport-ligninger': '1', checked: medLigninger, onchange: (e: Event) => { medLigninger = (e.target as HTMLInputElement).checked; try { localStorage.setItem('rapport.ligninger', medLigninger ? '1' : '0'); } catch { /* ingen lagring */ } } }), ' Med ligninger'),
        h('button', { title: 'Kopiér en kort tekstrapport til udklipsholderen', onclick: () => { void kopierRapport(); } }, 'Kopiér rapport'),
        h('button', { onclick: indsaetDialog }, 'Indsæt JSON'),
        h('button', { title: 'Skift mellem system, mørkt og lyst tema', onclick: () => { tema = naesteTema(tema); saetTema(tema); draw(); } }, TEMA_NAVN[tema]),
        h('button', { onclick: omDialog }, 'Om'),
        h('button', { class: 'ajour', 'data-state': ajour.tilstand, onclick: ajourDialog }, ajour.etiket),
        h('label', { class: 'adv' }, h('input', { type: 'checkbox', checked: avanceret, onchange: (e: Event) => { avanceret = (e.target as HTMLInputElement).checked; draw(); } }), ' Avanceret'),
        h('span', { class: 'build' }, `build ${build}`)),
      store.tilstand.fejl && h('div', { class: 'fejlbanner', role: 'alert' }, store.tilstand.fejl),
      store.tilstand.afvist.length > 0 && h('div', { class: 'advarselbanner' }, `${store.tilstand.afvist.length} værdier blev afvist ved indlæsning (standardværdi brugt): ${store.tilstand.afvist.map((a) => a.felt).join(', ')}`));
  }

  const ETA_FELTER = new Set(['anker.cmin', 'anker.smin', 'anker.hmin', 'anker.dnom', 'anker.ccrN', 'anker.ccrSp', 'anker.k7', 'anker.k8']);
  const erEtaProdukt = (m: Model) => typeof m.anker.produkt === 'string' && m.anker.produkt.includes('ETA');
  function felt(f: FeltDef, m: Model): HTMLElement | null {
    if (f.show && !f.show(m)) return null;
    if (f.adv && !avanceret) return null;
    const v = laesSti(m, f.k);
    const fejl = store.tilstand.feltfejl[f.k];
    const dis = f.disabled?.(m) ?? null;
    let std = f.std && (v == null || v === '') ? f.std(m) : '';
    if (std && erEtaProdukt(m) && ETA_FELTER.has(f.k)) std = std.replace(/^std\./, 'ETA');
    let ind: HTMLElement;
    if (f.type === 'switch') {
      ind = h('input', { type: 'checkbox', 'data-felt': f.k, checked: v === true, disabled: !!dis, onchange: (e: Event) => store.saetFelt(f, (e.target as HTMLInputElement).checked) });
    } else if (f.type === 'seg') {
      ind = h('div', { class: 'seg' }, ...f.options!.map(([ov, tx]) => h('button', { type: 'button', class: String(ov) === String(v) ? 'valgt' : '', onclick: () => store.saetFelt(f, String(ov)) }, tx)));
    } else if (f.type === 'select') {
      ind = h('select', { 'data-felt': f.k, disabled: !!dis, onchange: (e: Event) => store.saetFelt(f, (e.target as HTMLSelectElement).value) },
        ...f.options!.map(([ov, tx]) => h('option', { value: String(ov), selected: String(ov) === String(v ?? '') }, tx)));
    } else {
      ind = h('input', { type: 'text', inputmode: f.type === 'num' ? 'decimal' : 'text', 'data-felt': f.k, value: fejl ? '' : visFelt(f, v), placeholder: std.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<'),
        disabled: !!dis || f.readonly, class: fejl ? 'ugyldig' : '', onchange: (e: Event) => store.saetFelt(f, (e.target as HTMLInputElement).value) });
    }
    return h('div', { class: 'felt', title: f.tip.replace(/<[^>]+>/g, '') },
      h('label', {}, h('span', { class: 'sym', html: f.sym }), ' ', h('span', { html: f.lbl })),
      h('div', { class: 'ind' }, ind, f.unit && h('span', { class: 'enhed', html: f.unit })),
      fejl && h('div', { class: 'feltfejl' }, FEJLTEKST[fejl.kode]!(fejl.grænse)),
      dis && h('div', { class: 'note', html: dis }),
      h('div', { class: 'ref' }, f.ref));
  }

  function fraSkema(s: Sektion, m: Model, filter?: (f: Felt) => boolean): Node[] {
    const ud: Node[] = [];
    // ankerarmeringens indstillinger ligger i en gruppe, der kan foldes ud/ind uden at armeringen slås til eller fra
    let grp: 'T' | 'V' | null = null, grpNoder: Node[] = [];
    const luk = () => {
      if (grp && grpNoder.length) ud.push(h('div', { class: `armgruppe ${m.beton.armering[grp === 'T' ? 'ankerarmeringTraek' : 'ankerarmeringForskydning'].aktiv ? '' : 'dimmet'}` }, ...grpNoder));
      grp = null; grpNoder = [];
    };
    for (const f of s.fields ?? ([] as Felt[])) {
      if (filter && !filter(f)) continue;
      if ('sub' in f && (f.sub === 'Ankerarmering for forskydning' || f.sub === 'Ankerarmering for træk')) { luk(); }
      if ('k' in f && (f.k === 'beton.armering.ankerarmeringTraek.aktiv' || f.k === 'beton.armering.ankerarmeringForskydning.aktiv')) {
        const g = f.k.includes('Traek') ? 'T' : 'V';
        const n = felt(f, m); if (n) ud.push(n);
        ud.push(h('button', { type: 'button', class: 'armvis', 'data-armvis': g, 'aria-expanded': String(armUdvid[g]), onclick: () => { saetArmUdvid(g, !armUdvid[g]); draw(); } }, armUdvid[g] ? '▾ Skjul indstillinger' : '▸ Vis indstillinger'));
        grp = g; continue;
      }
      if (grp && !('k' in f) && 'sub' in f && f.sub && !f.sub.startsWith('Forudsætninger')) luk();
      const mal: Node[] = grp ? grpNoder : ud;
      if ('k' in f && grp) { const n = felt(f, m); if (n) mal.push(n); continue; }
      if ('k' in f) { const n = felt(f, m); if (n) ud.push(n); }
      else if ('custom' in f) {
        if (f.show && !f.show(m)) continue;
        if (f.custom === 'edges') ud.push(betonBlok(m), h('details', { class: 'gruppe' }, h('summary', {}, 'Kantafstande c (udledt af sidelængderne – kan også rettes her)'), ...KANTFELTER.map((k) => felt(k, m))));
        else if (f.custom === 'layout') ud.push(opstilling(m));
        else if (f.custom === 'kantvalg') {
          const kr = store.tilstand.resultat?.kombinationer[store.tilstand.valgtKombination ?? 0]?.resultat;
          mal.push(h('div', { class: 'kantvalg' }, ...kantvalg(m, kr).map((x) => h('div', { class: `kv ${x.advarsel ? 'advarsel' : x.aktiv ? 'aktiv' : 'inaktiv'}` }, h('b', {}, x.advarsel ? 'ADVARSEL · ' : x.aktiv ? 'AKTIV I BEREGNINGEN · ' : 'IKKE I BRUG · '), x.tekst))));
        }
        else if (f.custom === 'armsum') {
          const kr = store.tilstand.resultat?.kombinationer[store.tilstand.valgtKombination ?? 0]?.resultat;
          const lin = f.which === 'T' ? oversigtTraek(m, kr?.armT ?? null) : oversigtForskydning(m, kr?.armV ?? null);
          if (lin.length) mal.push(h('div', { class: 'note armsum' }, ...lin.map((x) => h('div', {}, x))));
        }
        else if (f.custom === 'pladeTilpas') {
          const t = tilpasPlade(m.opstilling.anker, hulfrigangsDiameter(m.anker.d), m.plade.bx, m.plade.by);
          ud.push(h('div', { class: 'note' }, 'Boltene har for lidt kant til fodpladen. ', h('button', { type: 'button', title: 'Forstørrer pladen, så alle bolte har mindst 1,2·d0 fra hulkant til pladekant', onclick: () => store.aendr((mm) => { const n = tilpasPlade(mm.opstilling.anker, hulfrigangsDiameter(mm.anker.d), mm.plade.bx, mm.plade.by); mm.plade.bx = n.bx; mm.plade.by = n.by; }) }, `Tilpas plade til boltene (${t.bx} × ${t.by} mm)`)));
        }
        else if (f.custom === 'seismikKraft') ud.push(seismikKraft());
        else if (f.custom === 'naReset') ud.push(h('button', { onclick: () => store.aendr((mm) => { mm.indstillinger = standardModel().indstillinger; }) }, 'Nulstil til DK NA-standard'));
      } else if ('sub' in f || 'note' in f) {
        if (f.show && !f.show(m)) continue;
        if (f.adv && !avanceret) continue;
        mal.push(f.sub ? h('h4', {}, f.sub) : h('p', { class: 'note' }, f.note));
      }
    }
    luk();
    return ud;
  }

  /** Betonens sidelængder som primær indtastning. Programmet udleder de fire kantafstande (c) af sidelængderne og boltgruppens placering (forskydning fra midten); kantafstandsfelterne ligger sammenfoldet nedenunder og er den samme model, så de to visninger ikke kan modsige hinanden. Beregningerne bruger fortsat kun kantafstandene. */
  function betonBlok(m: Model): HTMLElement {
    const kt = m.beton.kanter as Record<string, number | null>;
    const tal = (t: string) => { const x = Number(t.replace(',', '.')); return t.trim() !== '' && Number.isFinite(x) ? x : null; };
    const vis = (v: number | null) => (v == null ? '' : String(Math.round(v * 10) / 10).replace('.', ','));
    const rund = (v: number) => Math.round(v * 10) / 10;
    const akse = (a: 'x' | 'y') => {
      const n = kt[a + 'Neg'] ?? null, p = kt[a + 'Pos'] ?? null, begge = n != null && p != null;
      const B = begge ? n! + p! : null, sh = begge ? (n! - p!) / 2 : 0;
      const saet = (nyB: number | null, nyS: number) => store.aendr((mm) => {
        const k = mm.beton.kanter as Record<string, number | null>;
        if (nyB == null || nyB <= 0) { k[a + 'Neg'] = null; k[a + 'Pos'] = null; return; }
        k[a + 'Neg'] = rund(nyB / 2 + nyS); k[a + 'Pos'] = rund(nyB / 2 - nyS);
      });
      // Kun én kant angivet: sidelængden fastlægges ved at beholde den kendte kantafstand og placere den modsatte kant.
      const saetB = (nyB: number | null) => {
        if (!begge && nyB != null && nyB > 0 && (n != null) !== (p != null)) {
          store.aendr((mm) => { const k = mm.beton.kanter as Record<string, number | null>; if (n != null) k[a + 'Pos'] = rund(nyB - n); else k[a + 'Neg'] = rund(nyB - p!); });
        } else saet(nyB, sh);
      };
      return [
        h('label', { class: 'felt' }, h('span', {}, `Sidelængde i ${a}-retning`), h('input', { type: 'text', inputmode: 'decimal', placeholder: begge ? '' : 'ubegrænset', value: vis(B), onchange: (e: Event) => saetB(tal((e.target as HTMLInputElement).value)) }), h('span', { class: 'enhed' }, 'mm')),
        h('label', { class: 'felt' }, h('span', {}, `Boltgruppens (0,0) fra midten, ${a}`), h('input', { type: 'text', inputmode: 'decimal', disabled: !begge, value: vis(sh), onchange: (e: Event) => { const v = tal((e.target as HTMLInputElement).value); if (v != null && B != null) saet(B, v); } }), h('span', { class: 'enhed' }, 'mm')),
      ];
    };
    return h('div', { class: 'gruppe' }, h('h4', {}, 'Betonens sidelængder'),
      h('p', { class: 'note' }, 'Angiv betonens længde og bredde; kantafstandene c fra boltene til kanterne udledes automatisk. Boltgruppens placering: 0 = midt i betonen, positiv værdi = nærmere +kanten. Tom sidelængde = ingen kant (ubegrænset). Tykkelsen h angives herunder.'),
      ...akse('x'), ...akse('y'));
  }

  function opstilling(m: Model): HTMLElement {
    const num = (v: number, set: (x: number) => void) => h('input', { type: 'text', inputmode: 'decimal', value: String(v).replace('.', ','), onchange: (e: Event) => {
      const x = Number(String((e.target as HTMLInputElement).value).replace(',', '.'));
      if (Number.isFinite(x)) store.aendr(() => set(x));
    } });
    const regen = (mm: Model) => { if (mm.opstilling.type !== 'fri') mm.opstilling.anker = genererAnkre(mm.opstilling); };
    const param = (k: MoensterParam) => h('label', { class: 'felt' }, h('span', {}, PARAM_NAVN[k]),
      h('input', { type: 'text', inputmode: 'decimal', value: String(m.opstilling[k] ?? '').replace('.', ','), onchange: (e: Event) => {
        const x = Number(String((e.target as HTMLInputElement).value).replace(',', '.'));
        if (Number.isFinite(x) && x >= 0) store.aendr((mm) => { mm.opstilling[k] = x; regen(mm); });
      } }));
    const moenster = MOENSTRE.find((q) => q.id === m.opstilling.type);
    return h('div', { class: 'tabel' },
      h('div', { class: 'gruppe' },
        h('label', { class: 'felt' }, h('span', {}, 'Opstilling'),
          h('select', { onchange: (e: Event) => store.aendr((mm) => { mm.opstilling.type = (e.target as HTMLSelectElement).value; regen(mm); }) },
            ...MOENSTRE.map((q) => h('option', { value: q.id, selected: q.id === m.opstilling.type }, MOENSTER_NAVN[q.id])))),
        ...(moenster?.params ?? []).map(param)),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Bolt'), h('th', {}, 'x [mm]'), h('th', {}, 'y [mm]'), h('th', {}, 'Slids'), h('th', {}, ''))),
        h('tbody', {}, ...m.opstilling.anker.map((a: any, i: number) => h('tr', {},
          h('td', {}, String(a.id)),
          h('td', {}, num(a.x, (x) => { store.tilstand.model.opstilling.anker[i].x = x; store.tilstand.model.opstilling.type = 'fri'; })),
          h('td', {}, num(a.y, (y) => { store.tilstand.model.opstilling.anker[i].y = y; store.tilstand.model.opstilling.type = 'fri'; })),
          h('td', {}, h('select', { onchange: (e: Event) => store.aendr((mm) => { mm.opstilling.anker[i].slids = (e.target as HTMLSelectElement).value || null; }) },
            ...[['', 'ingen'], ['x', 'i x'], ['y', 'i y']].map(([v, t]) => h('option', { value: v, selected: (a.slids ?? '') === v }, t)))),
          h('td', {}, m.opstilling.anker.length > 1 && h('button', { title: 'Fjern bolt', onclick: () => store.aendr((mm) => { mm.opstilling.anker.splice(i, 1); mm.opstilling.anker.forEach((q: any, j: number) => { q.id = j + 1; }); mm.opstilling.type = 'fri'; }) }, '×')))))),
      h('button', { type: 'button', title: 'Drejer bolte og fodplade 90° mod uret om referencepunktet (lasterne er globale og drejes ikke)', onclick: () => store.aendr((mm) => { mm.opstilling = drejOpstilling90(mm.opstilling); const bx = mm.plade.bx; mm.plade.bx = mm.plade.by; mm.plade.by = bx; }) }, '⟲ Drej opstilling 90°'),
      h('button', { onclick: () => store.aendr((mm) => { const n = mm.opstilling.anker.length; mm.opstilling.anker.push({ id: n + 1, x: 0, y: 0, slids: null }); mm.opstilling.type = 'fri'; }) }, '+ Tilføj bolt'));
  }

  const TILFAELDE_VALG: [string, string][] = [['varig', 'Vedvarende/midl.'], ['ulykke', 'Ulykke'], ['brand', 'Brand'], ['jordskaelv', 'Jordskælv'], ['udmattelse', 'Udmattelse']];
  // Hjælper til Anneks C.4: seismisk kraft på ikke-bærende elementer (type B). Rent regneværktøj; resultatet indtastes som last.
  const sk = { Wa: 1, gammaA: 1, agS: 0.1, zH: 1, type: 5, avg: 0, S: 1 };
  function seismikKraft(): HTMLElement {
    const ud = h('div', { class: 'note' });
    const tal = (v: string) => { const x = Number(v.replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
    const opdater = () => {
      const el = { qa: 1.0, Aa: 3.0 }; // DK NA, C.4.4(1): q_a = 1,0 og A_a = 3,0 (erstatter tabel C.3)
      const r = seismiskKraft({ Wa: sk.Wa * 1e3, gammaA: sk.gammaA, qa: el.qa, agS: sk.agS, zOverH: sk.zH, Aa: el.Aa, avg: sk.avg, S: sk.S });
      const f = (x: number) => (x / 1e3).toFixed(2).replace('.', ',');
      ud.textContent = `F_a = S_a·W_a·γ_a/q_a = ${f(r.Fa)} kN (S_a = ${r.Sa.toFixed(2).replace('.', ',')}, q_a = ${el.qa}, A_a = ${el.Aa}, DK NA C.4.4(1)); lodret F_va = ${f(r.Fva)} kN${r.lodretIgnorerbar ? ' – kan ses bort fra, når a_vg ≤ 2,5 m/s² og tyngden bæres af direkte anlæg (C.4.4(3))' : ''}. Gunstig friktion ignoreres (C.4.3).`;
    };
    const felt = (lbl: string, v: number, saet: (x: number) => void, tip: string) =>
      h('label', { title: tip }, lbl, ' ', h('input', { type: 'text', inputmode: 'decimal', value: String(v).replace('.', ','), style: 'width:5em', onchange: (e: Event) => { const x = tal((e.target as HTMLInputElement).value); if (Number.isFinite(x)) { saet(x); opdater(); } } }));
    opdater();
    return h('details', { class: 'gruppe' }, h('summary', {}, 'Hjælp: seismisk last på ikke-bærende element (Anneks C.4)'),
      h('p', { class: 'note' }, 'Beregner F_a = S_a·W_a·γ_a/q_a efter (C.3) med q_a og A_a fra Tabel C.2 (anbefalet metode). Lasten fordeles på elementets tyngdepunkt og indtastes derefter som designlast i en kombination med tilfældet Jordskælv. Nationale regler i EN 1998-1 NA kan afvige.'),
      h('label', {}, 'Element ', h('select', { onchange: (e: Event) => { sk.type = Number((e.target as HTMLSelectElement).value); opdater(); } }, ...TABEL_C2.map((x, i) => h('option', { value: String(i), selected: i === sk.type }, x.navn)))),
      felt('W_a [kN]', sk.Wa, (x) => { sk.Wa = x; }, 'Elementets vægt'), felt('γ_a', sk.gammaA, (x) => { sk.gammaA = x; }, 'Vigtighedsfaktor for elementet'),
      felt('α·S', sk.agS, (x) => { sk.agS = x; }, 'ag·S/g'), felt('z/H', sk.zH, (x) => { sk.zH = x; }, 'Niveau over fundament / bygningshøjde (0–1)'),
      felt('a_vg [m/s²]', sk.avg, (x) => { sk.avg = x; }, 'Lodret designgrundacceleration'), felt('S', sk.S, (x) => { sk.S = x; }, 'Jordfaktor'), ud);
  }

  function laster(m: Model): HTMLElement {
    const kol = [['N', 'N [kN]', 1e3], ['Vx', 'Vx [kN]', 1e3], ['Vy', 'Vy [kN]', 1e3], ['Mx', 'Mx [kNm]', 1e6], ['My', 'My [kNm]', 1e6], ['T', 'T [kNm]', 1e6]] as const;
    return h('div', { class: 'tabel' },
      h('p', { class: 'note' }, 'Lasterne er designværdier inklusive KFI (der ganges ikke med KFI i beregningen). N > 0 er træk.'),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Navn'), ...kol.map((k) => h('th', {}, k[1])), h('th', {}, 'αsus'), h('th', {}, 'Tilfælde'), h('th', {}, ''))),
        h('tbody', {}, ...m.laster.map((l: any, i: number) => h('tr', {},
          h('td', {}, h('input', { type: 'text', value: l.navn, onchange: (e: Event) => store.aendr((mm) => { mm.laster[i].navn = (e.target as HTMLInputElement).value; }) })),
          ...kol.map(([k, , f]) => h('td', {}, h('input', { type: 'text', inputmode: 'decimal', value: String(Math.round((l[k] / f) * 1e6) / 1e6).replace('.', ','), onchange: (e: Event) => {
            const x = Number(String((e.target as HTMLInputElement).value).replace(',', '.'));
            if (Number.isFinite(x)) store.aendr((mm) => { mm.laster[i][k] = x * f; });
          } }))),
          h('td', {}, h('input', { type: 'text', inputmode: 'decimal', placeholder: 'std.', value: l.alphaSus == null ? '' : String(l.alphaSus).replace('.', ','), onchange: (e: Event) => {
            const t = (e.target as HTMLInputElement).value.trim(); const x = Number(t.replace(',', '.'));
            store.aendr((mm) => { mm.laster[i].alphaSus = t === '' || !Number.isFinite(x) || x < 0 || x > 1 ? null : x; });
          } })),
          h('td', {}, h('select', { title: 'Dimensioneringstilfælde: ulykke bruger DK NA Tabel 4.1 (højre kolonne); brand bruger Anneks D', onchange: (e: Event) => store.aendr((mm) => {
            const v = (e.target as HTMLSelectElement).value;
            if (v === 'varig') { delete mm.laster[i].tilfaelde; delete mm.laster[i].brandMin; } else { mm.laster[i].tilfaelde = v; if (v === 'brand') mm.laster[i].brandMin = mm.laster[i].brandMin ?? 60; else delete mm.laster[i].brandMin; }
          }) }, ...TILFAELDE_VALG.map(([v, t]) => h('option', { value: v, selected: (l.tilfaelde ?? 'varig') === v }, t))),
            l.tilfaelde === 'brand' && h('select', { title: 'Brandvarighed (standardbrandkurven)', onchange: (e: Event) => store.aendr((mm) => { mm.laster[i].brandMin = Number((e.target as HTMLSelectElement).value); }) }, ...[30, 60, 90, 120].map((x) => h('option', { value: String(x), selected: (l.brandMin ?? 60) === x }, `R${x}`)))),
          h('td', {}, m.laster.length > 1 && h('button', { title: 'Fjern', onclick: () => store.aendr((mm) => { mm.laster.splice(i, 1); }) }, '×')))))),
      h('button', { onclick: () => store.aendr((mm) => { mm.laster.push({ navn: `LK${mm.laster.length + 1}`, N: 0, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: null }); }) }, '+ Tilføj lastkombination'));
  }

  // ── Arbejdsgang i trin: geometri → materialer → armering → laster → kontrol ──────────────────────────
  // Hvert trin viser de felter, der hører til; visningen til højre (3D/plan/snit) og det løbende resultat er altid synlige.
  type TrinId = 'geometri' | 'materialer' | 'armering' | 'laster' | 'kontrol';
  const TRIN: { id: TrinId; no: string; titel: string; tekst: string }[] = [
    { id: 'geometri', no: '1', titel: 'Geometri', tekst: 'Anker, opstilling, fodplade og beton' },
    { id: 'materialer', no: '2', titel: 'Materialer', tekst: 'Beton, ankerstål og produkt (ETA)' },
    { id: 'armering', no: '3', titel: 'Armering', tekst: 'Beregning med eller uden ankerarmering' },
    { id: 'laster', no: '4', titel: 'Laster', tekst: 'Lastkombinationer, tilfælde og nationale parametre' },
    { id: 'kontrol', no: '5', titel: 'Kontrol', tekst: 'Resultater, brudformer og rapport' },
  ];
  let trin: TrinId = (() => { try { const v = sessionStorage.getItem('trin') as TrinId | null; return TRIN.some((t) => t.id === v) ? v! : 'geometri'; } catch { return 'geometri'; } })();
  const saetTrin = (t: TrinId) => { trin = t; try { sessionStorage.setItem('trin', t); } catch { /* ingen lagring */ } draw(); window.scrollTo(0, 0); };

  const ANKER_GEO = new Set(['type', 'd', 'gevind', 'As', 'hef', 'hovedForm', 'dh', 'hovedSide', 'th']);
  /** Hvilket trin et felt (diagnosernes sti) hører til. */
  function trinFor(felt: string | null | undefined): TrinId {
    if (!felt) return 'kontrol';
    if (felt.startsWith('opstilling') || felt.startsWith('plade')) return 'geometri';
    if (felt.startsWith('anker.')) return ANKER_GEO.has(felt.slice(6)) ? 'geometri' : 'materialer';
    if (felt.startsWith('beton.armering')) return 'armering';
    if (felt === 'beton.h' || felt === 'beton.cnom' || felt.startsWith('beton.kanter')) return 'geometri';
    if (felt.startsWith('beton')) return 'materialer';
    if (/^(laster|brand|udmattelse|seismik|indstillinger)/.test(felt)) return 'laster';
    return 'kontrol';
  }

  function trinlinje(): HTMLElement {
    const ds = store.tilstand.diagnostik;
    const antal = (t: TrinId, niv: string) => ds.filter((d) => d.niveau === niv && trinFor(d.felt) === t).length;
    const r = store.tilstand.resultat;
    return h('nav', { class: 'trinlinje', 'aria-label': 'Arbejdsgang' }, ...TRIN.map((t) => {
      const f = antal(t.id, 'fejl'), a = antal(t.id, 'advarsel');
      const ikke = t.id === 'kontrol' && r && !r.ok && r.tilstand !== 'fejl';
      return h('button', { type: 'button', class: `trin ${trin === t.id ? 'aktiv' : ''}`, 'data-trin': t.id, 'aria-current': trin === t.id ? 'step' : null, title: t.tekst, onclick: () => saetTrin(t.id) },
        h('span', { class: 'trinnr' }, t.no), h('span', { class: 'trintekst' }, h('b', {}, t.titel), h('small', {}, t.tekst)),
        f > 0 ? h('span', { class: 'badge fejl', title: `${f} fejl` }, String(f)) : ikke ? h('span', { class: 'badge fejl', title: 'Ikke opfyldt' }, '!') : a > 0 ? h('span', { class: 'badge advarsel', title: `${a} advarsler` }, String(a)) : null);
    }));
  }

  /** Kort (sammenfoldelig gruppe) i et trin. Åben som standard; brugerens valg huskes. */
  const kort = (id: string, titel: string, resume: string, indhold: Node[], aaben = true) =>
    h('details', { class: 'sektion', open: sessionStorageGet(id, aaben), ontoggle: (e: Event) => sessionStorageSet(id, (e.target as HTMLDetailsElement).open) },
      h('summary', {}, h('b', {}, titel), ' ', h('span', { class: 'resume', html: resume })), h('div', { class: 'indhold' }, ...indhold));
  const sekt = (id: string) => SEKTIONER.find((s) => s.id === id)!;
  const erKey = (f: Felt, ...k: string[]) => 'k' in f && k.includes(f.k);

  /** Fejl og advarsler, der hører til det aktuelle trin. */
  function trinNoter(): Node | null {
    const ds = store.tilstand.diagnostik.filter((d) => d.niveau !== 'info' && trinFor(d.felt) === trin);
    if (!ds.length) return null;
    return h('div', { class: 'trinnoter' }, ...ds.map((d) => h('div', { class: `trinnote ${d.niveau}`, onclick: () => d.felt && rod.querySelector<HTMLElement>(`[data-felt="${CSS.escape(d.felt)}"]`)?.focus() },
      h('b', {}, d.niveau === 'fejl' ? 'Fejl' : 'Advarsel'), ' ', tekst(d), d.paragraf && h('span', { class: 'ref' }, ` ${d.paragraf}`))));
  }

  function trinPanel(): Node[] {
    const m = store.tilstand.model;
    const ud: Node[] = [];
    const t = TRIN.find((x) => x.id === trin)!, i = TRIN.indexOf(t);
    ud.push(h('div', { class: 'trinhoved' }, h('h2', {}, `${t.no}. ${t.titel}`), h('span', { class: 'note' }, t.tekst)));
    if (trin === 'armering') ud.push(armeringsvalg(true));
    const noter = trinNoter(); if (noter) ud.push(noter);
    if (trin === 'geometri') {
      const anker = sekt('anker'), staal = anker.fields!.findIndex((f) => erKey(f, 'anker.staalklasse'));
      const geo = (f: Felt) => anker.fields!.indexOf(f) < staal;
      ud.push(
        kort('g-anker', 'Anker', anker.summary(m), fraSkema(anker, m, geo)),
        kort('g-opstilling', 'Opstilling', sekt('opstilling').summary(m), [opstilling(m)]),
        kort('g-plade', 'Fodplade', sekt('plade').summary(m), fraSkema(sekt('plade'), m)),
        kort('g-beton', 'Beton og kanter', `h = ${m.beton.h} mm`, fraSkema(sekt('beton'), m, (f) => erKey(f, 'beton.h', 'beton.cnom') || ('custom' in f && f.custom === 'edges'))));
    } else if (trin === 'materialer') {
      const anker = sekt('anker'), staal = anker.fields!.findIndex((f) => erKey(f, 'anker.staalklasse'));
      const mat = (f: Felt) => anker.fields!.indexOf(f) >= staal;
      ud.push(
        kort('m-beton', 'Beton', String(m.beton.klasse), fraSkema(sekt('beton'), m, (f) => !(erKey(f, 'beton.h', 'beton.cnom') || ('custom' in f && f.custom === 'edges')))),
        kort('m-anker', 'Ankerstål og produkt', `${m.anker.staalklasse}${m.anker.produkt ? ' · ' + m.anker.produkt : ''}`, [produktPraeset(), ...fraSkema(anker, m, mat)]));
    } else if (trin === 'armering') {
      ud.push(kort('a-armering', 'Armering', sekt('armering').summary(m), fraSkema(sekt('armering'), m)));
    } else if (trin === 'laster') {
      ud.push(kort('l-laster', 'Laster', sekt('laster').summary(m), [laster(m)]));
      for (const id of ['brand', 'udmattelse', 'seismik']) { const s = sekt(id); if (!s.show || s.show(m)) ud.push(kort('l-' + id, s.title, s.summary(m), fraSkema(s, m), false)); }
      ud.push(kort('l-na', sekt('na').title, sekt('na').summary(m), fraSkema(sekt('na'), m), false));
    } else {
      ud.push(...kontrolIndhold());
    }
    ud.push(h('div', { class: 'trinnav' },
      h('button', { type: 'button', class: 'forrige', disabled: i === 0, onclick: () => saetTrin(TRIN[i - 1]!.id) }, `← ${TRIN[i - 1]?.titel ?? ''}`),
      h('button', { type: 'button', class: 'naeste', disabled: i === TRIN.length - 1, onclick: () => saetTrin(TRIN[i + 1]!.id) }, `${TRIN[i + 1]?.titel ?? ''} →`)));
    return ud;
  }

  // ── FE-beregning (valgfri, supplerer håndberegningen) ───────────────────────────────────────────────
  const lagerLaes = (k: string): string | null => { try { return sessionStorage.getItem(k); } catch { return null; } };
  const lagerSkriv = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* ingen lagring */ } };
  let feTil = lagerLaes('fe-til') === '1';
  let feInd: FeIndstilling = (() => { try { return { ...STANDARD_FE, ...JSON.parse(lagerLaes('fe-ind') ?? '{}') }; } catch { return { ...STANDARD_FE }; } })();
  let feKomb: number | null = null;
  let feRes: FeKoersel | null = null;
  let feFejl: string | null = null;
  const feStatus = { koerer: false, tekst: '', afbryd: false };
  const feKombNu = () => { const r = store.tilstand.resultat; return feKomb != null && r && feKomb < r.kombinationer.length ? feKomb : (r?.styrendeKombination ?? 0); };
  const feAjour = () => !!feRes && feRes.nogle === feNoegle(store.tilstand.model, feKombNu(), feInd);
  /** Resultatet, hvis FE er slået til og resultatet passer til den nuværende model (bruges af rapporten). */
  function feResultatNu(): FeKoersel | null { return feTil && feRes && feAjour() ? feRes : null; }
  async function startFe() {
    const r = store.tilstand.resultat; if (!r || feStatus.koerer) return;
    feStatus.koerer = true; feStatus.afbryd = false; feStatus.tekst = 'Bygger net …'; feFejl = null; draw();
    try {
      const res = await koerFeProjekt(store.tilstand.model, r, feKombNu(), feInd, {
        fremdrift: (p) => { feStatus.tekst = `Trin ${p.trin}, λ = ${p.lambda.toFixed(2)} (største hidtil ${p.peak.toFixed(2)}), ${p.sekunder.toFixed(0)} s`; const n = rod.querySelector('[data-fe-fremdrift]'); if (n) n.textContent = feStatus.tekst; },
        afbryd: () => feStatus.afbryd,
        pause: () => new Promise<void>((ok) => setTimeout(ok, 0)),
      });
      feRes = res;
    } catch (e) { feFejl = `FE-beregningen fejlede: ${(e as Error).message}`; }
    feStatus.koerer = false; draw();
  }
  function feKort(): Node {
    const r = store.tilstand.resultat, m = store.tilstand.model;
    const felt = (lbl: string, indhold: Node) => h('label', { class: 'fefelt' }, lbl, ' ', indhold);
    const sel = (v: string, valg: [string, string][], saet: (x: string) => void) => h('select', { disabled: feStatus.koerer, onchange: (e: Event) => { saet((e.target as HTMLSelectElement).value); lagerSkriv('fe-ind', JSON.stringify(feInd)); draw(); } },
      ...valg.map(([ov, tx]) => h('option', { value: ov, selected: ov === v }, tx)));
    const ud: Node[] = [
      h('label', { class: 'feswitch' }, h('input', { type: 'checkbox', checked: feTil, 'data-fe-til': '1', onchange: (e: Event) => { feTil = (e.target as HTMLInputElement).checked; lagerSkriv('fe-til', feTil ? '1' : '0'); draw(); } }), ' Slå FE-beregning til'),
      h('p', { class: 'note' }, FE_INTRO),
    ];
    if (feTil) {
      if (!r || !r.kombinationer.length) ud.push(h('p', { class: 'note' }, 'Modellen kan ikke beregnes endnu; ret fejlene først.'));
      else {
        ud.push(
          h('div', { class: 'fefelter' },
            felt('Lastkombination', sel(String(feKombNu()), r.kombinationer.map((k, i) => [String(i), `${k.navn}${i === r.styrendeKombination ? ' (styrende)' : ''}`] as [string, string]), (v) => { feKomb = Number(v); })),
            felt('Net', sel(feInd.net, [['grov', 'Grov (hurtig, overvurderer)'], ['normal', 'Normal'], ['fin', 'Fin (langsom)']], (v) => { feInd = { ...feInd, net: v as FeIndstilling['net'] }; })),
            felt('Materialestyrker', sel(feInd.styrker, [['karakteristisk', 'Karakteristiske (f_ck, f_ctk,0,05)'], ['middel', 'Middelværdier (f_cm, f_ctm)']], (v) => { feInd = { ...feInd, styrker: v as FeIndstilling['styrker'] }; }))),
          h('div', { class: 'ferunde' },
            feStatus.koerer
              ? h('button', { type: 'button', onclick: () => { feStatus.afbryd = true; } }, 'Afbryd')
              : h('button', { type: 'button', class: 'primaer', 'data-fe-koer': '1', onclick: () => { void startFe(); } }, feRes ? 'Kør FE-beregning igen' : 'Kør FE-beregning'),
            h('span', { class: 'note', 'data-fe-fremdrift': '1' }, feStatus.koerer ? feStatus.tekst : 'Kører kun, når du trykker; ændres modellen, skal den køres igen. „Normal“ tager typisk et halvt til ét minut.')));
        if (feFejl) ud.push(h('p', { class: 'note fejl', role: 'alert' }, feFejl));
        if (feRes) ud.push(feResultatVisning(feRes, feAjour()));
      }
    }
    ud.push(h('details', { class: 'febegr' }, h('summary', {}, 'Begrænsninger og validering'), h('ul', {}, ...FE_BEGRAENSNINGER.map((t) => h('li', {}, t))),
      h('p', { class: 'note' }, 'Validering: se docs/verifikation-fe.md. Brug ikke FE-resultatet til at fravige normens håndberegning.')));
    void m;
    return kort('k-fe', 'FE-beregning (valgfri)', feTil ? (feRes ? `λ = ${feRes.resultat.lambda.toFixed(2)}, η<sub>FE</sub> = ${(feRes.sammenligning.etaFe * 100).toFixed(0)} %` : 'slået til') : 'slået fra', ud, feTil);
  }
  function feResultatVisning(fe: FeKoersel, ajour: boolean): Node {
    const r = fe.resultat, s = fe.sammenligning, i = styrendeAnker(fe), A = fe.bygning.input.ankre[i]!;
    const stang = r.stang.length ? Math.max(...r.stang.map((x) => x.udnyttelse)) : null, flyd = r.stang.filter((x) => x.flyder).length;
    const proc0 = (u: number) => `${(u * 100).toFixed(u < 0.995 ? 0 : 1).replace('.', ',')} %`;
    const dk1 = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
    const svg = (html: string) => h('div', { class: 'fesvg', html });
    const zPlan = -Math.max(30, 0.5 * Math.abs(A.zBund));
    return h('div', { class: `feres ${ajour ? '' : 'foraeldet'}`, 'data-fe-res': ajour ? 'ajour' : 'foraeldet' },
      !r.paalidelig && h('p', { class: 'note fejl', role: 'alert' }, 'Resultatet er ikke pålideligt (se advarslen nederst). Prøv et finere net, eller brug kun håndberegningen.'),
      !ajour && h('p', { class: 'note fejl' }, 'Modellen, kombinationen eller FE-indstillingerne er ændret efter beregningen. Resultatet nedenfor hører til den gamle model; kør FE-beregningen igen.'),
      h('table', { class: 'fetabel' }, h('tbody', {},
        h('tr', {}, h('th', {}, `Lastfaktor ved maksimum λ (${fe.kombinationNavn})`), h('td', { class: 'n' }, dk1(s.lambda))),
        h('tr', {}, h('th', {}, h('span', { html: 'FE-udnyttelse η<sub>FE</sub> = γ<sub>Mc</sub>/λ' })), h('td', { class: `n ${!r.paalidelig || s.etaFe > 1 ? 'bad' : ''}` }, r.paalidelig ? proc0(s.etaFe) : 'ikke pålidelig')),
        h('tr', {}, h('th', {}, `Håndberegning η (${s.brudformHaand ? (BRUDFORM[s.brudformHaand] ?? s.brudformHaand) : '–'})`), h('td', { class: 'n' }, proc0(s.etaHaand))),
        s.kapacitetsForhold != null && h('tr', {}, h('th', {}, h('span', { html: 'FE-kapacitet / håndberegnet R<sub>k</sub> (styrende brudform)' })), h('td', { class: 'n' }, dk1(s.kapacitetsForhold))),
        stang != null && h('tr', {}, h('th', {}, h('span', { html: 'Armering: største σ/f<sub>y</sub>' })), h('td', { class: 'n' }, `${proc0(stang)}${flyd ? ` (${flyd} stykker flyder)` : ''}`)),
        h('tr', {}, h('th', {}, 'Net'), h('td', { class: 'n' }, `${r.net.elementer.toLocaleString('da-DK')} elementer, fin celle ${r.net.fin.toFixed(0)} mm`)),
        h('tr', {}, h('th', {}, 'Beregning'), h('td', { class: 'n' }, `${r.trin} trin, ${r.sekunder.toFixed(0)} s, ${STOP_TEKST[r.stop] ?? r.stop}`)))),
      h('div', { class: 'fegrafer' }, svg(kurveSvg(r)), svg(snitFeSvg(r, fe.bygning.input, 'x', i)), svg(snitFeSvg(r, fe.bygning.input, 'y', i)), svg(planFeSvg(r, fe.bygning.input, zPlan))),
      h('p', { class: 'note' }, `Snit gennem anker ${A.id}; plan i dybden ${(-zPlan).toFixed(0)} mm. ${FE_FORKLARING}`),
      h('p', { class: 'note' }, FE_FORKLARING_UI),
      ...[...fe.bygning.advarsler, ...r.advarsler].map((t) => h('p', { class: 'note fejl' }, t)));
  }

  function kontrolIndhold(): Node[] {
    const r = store.tilstand.resultat;
    return [
      brudTabel(),
      feKort(),
      ...(r && !r.ok && r.kombinationer.length ? [forslagSektion()] : []),
      diagnostik(),
      h('section', { class: 'res' }, h('h2', {}, 'Rapport'),
        h('p', { class: 'note' }, 'Rapporten viser inddata, resultater pr. lastkombination og – hvis valgt i værktøjslinjen – ligninger med normhenvisninger.'),
        h('button', { type: 'button', onclick: aabnRapport }, 'Åbn rapport')),
    ];
  }

  // ── Beregning med og uden ankerarmering ────────────────────────────────────────────────────────────
  const huskArm = { T: true, V: true };
  const armAktiv = (m: Model) => ({ T: !!m.beton.armering.ankerarmeringTraek.aktiv, V: !!m.beton.armering.ankerarmeringForskydning.aktiv });
  const medArm = (m: Model) => { const a = armAktiv(m); return a.T || a.V; };
  /** Skifter mellem beregning uden ankerarmering (begge slået fra) og med (de sidst brugte slået til). Parametrene bevares, så skiftet kan fortrydes. */
  function saetArmTilstand(med: boolean): void {
    store.aendr((mm) => {
      const a = mm.beton.armering, T = a.ankerarmeringTraek, V = a.ankerarmeringForskydning;
      if (med) {
        if (!T.aktiv && !V.aktiv) { if (!huskArm.T && !huskArm.V) { huskArm.T = true; huskArm.V = true; } T.aktiv = huskArm.T; V.aktiv = huskArm.V; }
      } else {
        if (T.aktiv || V.aktiv) { huskArm.T = !!T.aktiv; huskArm.V = !!V.aktiv; }
        T.aktiv = false; V.aktiv = false;
      }
    });
  }
  let sammenlign: { sig: string; uden: number | null; med: number | null; udenOk: boolean; medOk: boolean } | null = null;
  function sammenlignArm() {
    const m = store.tilstand.model, sig = JSON.stringify(m);
    if (sammenlign?.sig === sig) return sammenlign;
    const kopi = (med: boolean) => {
      const x = structuredClone(m), a = x.beton.armering;
      if (med) { const nu = armAktiv(m), bruge = nu.T || nu.V ? nu : huskArm.T || huskArm.V ? huskArm : { T: true, V: true }; a.ankerarmeringTraek.aktiv = bruge.T; a.ankerarmeringForskydning.aktiv = bruge.V; }
      else { a.ankerarmeringTraek.aktiv = false; a.ankerarmeringForskydning.aktiv = false; }
      const r = beregnTilstand(x).resultat; return { u: r?.maksUdnyttelse ?? null, ok: !!r?.ok };
    };
    const u = kopi(false), s = kopi(true);
    sammenlign = { sig, uden: u.u, med: s.u, udenOk: u.ok, medOk: s.ok };
    return sammenlign;
  }
  function armeringsvalg(stor: boolean): HTMLElement {
    const m = store.tilstand.model, med = medArm(m), c = sammenlignArm(), a = armAktiv(m);
    const valg = (erMed: boolean, tit: string, u: number | null, ok: boolean) => h('button', { type: 'button', 'data-armvalg': erMed ? 'med' : 'uden', class: `armvalg ${med === erMed ? 'valgt' : ''}`, 'aria-pressed': String(med === erMed), onclick: () => saetArmTilstand(erMed) },
      h('span', { class: 'armtit' }, tit), h('span', { class: `armu ${u == null ? '' : ok ? 'ok' : 'ikke-ok'}` }, u == null ? '–' : `${proc(u)} ${ok ? '✓' : '✗'}`));
    return h('div', { class: `armskift ${stor ? 'armstor' : ''}`, 'data-armskift': med ? 'med' : 'uden' },
      stor && h('p', { class: 'note' }, 'Vælg, om ankrene eftervises uden eller med ankerarmering (EN 1992-4, 7.2.1.2 og 7.2.2.2). Tallene viser største udnyttelse i hvert tilfælde, så de to kan sammenlignes med det samme.'),
      h('div', { class: 'armvalgrække' }, valg(false, 'Uden ankerarmering', c.uden, c.udenOk), valg(true, 'Med ankerarmering', c.med, c.medOk)),
      stor && h('p', { class: 'note' }, med ? `Aktiv: ${[a.T ? 'træk' : '', a.V ? 'forskydning' : ''].filter(Boolean).join(' og ')}. Slå træk og forskydning til/fra under hver ankerarmering nedenfor.` : 'Ankerarmering indgår ikke i beregningen. Indstillingerne nedenfor bevares og tages i brug, når du vælger „Med ankerarmering“.'));
  }

  type Valg = 'ingen' | 'hilti' | 'eget';
  let produktValg: Valg = 'ingen';
  let egneProdukter = laesEgneProdukter();
  let valgtEget = '';
  let praeset: { d: Stoerrelse; t: Temperaturomraade; hul: Borehul } = { d: 12, t: 'I', hul: 'toert-vaadt' };
  let nytNavn = '';
  function produktPraeset(): HTMLElement {
    const vaelg = <T extends string | number>(label: string, vaerdier: [T, string][], aktuel: T, saet: (v: string) => void) =>
      h('label', {}, label, ' ', h('select', { onchange: (e: Event) => saet((e.target as HTMLSelectElement).value) },
        ...vaerdier.map(([v, tekst]) => h('option', { value: String(v), selected: v === aktuel }, tekst))));
    const anvendHilti = () => store.aendr((mm) => {
      anvendHiltiModel(mm, praeset.d, praeset.t, praeset.hul);
    });
    const valgListe: [Valg, string][] = [['ingen', 'Vælg produkt …'], ['hilti', 'Hilti HIT-HY 200 V3 (indlimet, ETA-19/0601)'], ['eget', 'Mine produkter / anden leverandør']];
    const felter: Node[] = [];
    if (produktValg === 'hilti') {
      felter.push(
        vaelg('Gevind', STOERRELSER.map((d) => [d, `M${d}`] as [Stoerrelse, string]), praeset.d, (v) => { praeset.d = Number(v) as Stoerrelse; }),
        vaelg('Temperaturområde', [['I', 'I (24/40 °C)'], ['II', 'II (50/80 °C)'], ['III', 'III (72/120 °C)']] as [Temperaturomraade, string][], praeset.t, (v) => { praeset.t = v as Temperaturomraade; }),
        vaelg('Borehul', [['toert-vaadt', 'Tørt/vådt'], ['vandfyldt', 'Vandfyldt']] as [Borehul, string][], praeset.hul, (v) => { praeset.hul = v as Borehul; }),
        h('button', { onclick: anvendHilti }, 'Anvend'));
    } else if (produktValg === 'eget') {
      if (egneProdukter.length) {
        if (!egneProdukter.some((p) => p.navn === valgtEget)) valgtEget = egneProdukter[0]!.navn;
        felter.push(
          vaelg('Mit produkt', egneProdukter.map((p) => [p.navn, p.navn] as [string, string]), valgtEget, (v) => { valgtEget = v; }),
          h('button', { onclick: () => { const p = egneProdukter.find((x) => x.navn === valgtEget); if (p) store.aendr((mm) => { for (const [sti, v] of produktOpdateringer(p.vaerdier)) saetSti(mm, sti, v); }); } }, 'Anvend'),
          h('button', { onclick: () => { egneProdukter = sletEgetProdukt(valgtEget, egneProdukter); draw(); } }, 'Slet'));
      }
      felter.push(h('label', {}, 'Gem aktuelle produktdata som ', h('input', { type: 'text', value: nytNavn, placeholder: 'fx Leverandør – produkt', oninput: (e: Event) => { nytNavn = (e.target as HTMLInputElement).value; } })),
        h('button', { onclick: () => {
          const navn = nytNavn.trim();
          if (!navn) return;
          egneProdukter = gemEgetProdukt({ navn, vaerdier: produktFraAnker(store.tilstand.model.anker) }, egneProdukter);
          valgtEget = navn; nytNavn = ''; draw();
        } }, 'Gem'));
    }
    return h('div', { class: 'praeset' },
      h('b', {}, 'Produkt og leverandør'),
      h('div', { class: 'praesetvalg' },
        vaelg('Produkt', valgListe, produktValg, (v) => { produktValg = v as Valg; draw(); }), ...felter),
      h('p', { class: 'note' }, produktValg === 'hilti'
        ? 'Sætter d, d0, hef-interval, smin, cmin, τRk,cr/ucr (C20/25), ψ⁰sus, kcr/kucr og γinst fra ETA\'en. ψc beregnes som (fck/20)^0,1 (rundet ned) for den aktuelle betonklasse; tryk Anvend igen, hvis betonklassen ændres. Stålklasse og hef vælges selv.'
        : produktValg === 'eget'
          ? 'Anden leverandør: indtast værdierne fra produktets ETA i felterne nedenfor, og gem dem her som dit eget produkt, så de kan genbruges. Dine produkter gemmes kun i denne browser.'
          : 'Vælg et produkt for at udfylde produktdata fra ETA\'en, eller indtast værdierne selv i felterne nedenfor.'));
  }

  /** Løbende resultat, altid synligt ved siden af visningen: samlet udnyttelse, lastkombination og valg med/uden ankerarmering. */
  function resultatStribe(): HTMLElement {
    const t = store.tilstand, r = t.resultat;
    if (!r || !r.kombinationer[t.valgtKombination ?? 0]) return h('section', { class: 'res stribe' }, h('p', { class: 'note' }, 'Modellen kan ikke beregnes – ret fejlene i trinnene til venstre.'), armeringsvalg(false));
    return h('section', { class: 'res stribe' },
      h('div', { class: `hoved ${r.ok ? 'ok' : 'ikke-ok'}` },
        h('span', { class: 'stor' }, proc(r.maksUdnyttelse)),
        h('span', {}, r.ok ? 'Opfyldt' : r.tilstand === 'fejl' ? 'Ikke eftervist – se fejl' : 'Ikke opfyldt'),
        r.styrendeBrudform && h('span', { class: 'sub' }, `styrende: ${BRUDFORM[r.styrendeBrudform] ?? r.styrendeBrudform} (${r.kombinationer[r.styrendeKombination!]!.navn})`)),
      armeringsvalg(false),
      h('div', { class: 'kombi' }, ...r.kombinationer.map((c, i) => h('button', { class: i === t.valgtKombination ? 'valgt' : '', onclick: () => store.vaelgKombination(i) }, `${c.navn}${c.tilfaelde === 'brand' ? ` (R${c.brandMin})` : c.tilfaelde === 'ulykke' ? ' (ulykke)' : c.tilfaelde === 'jordskaelv' ? ' (jordskælv)' : c.tilfaelde === 'udmattelse' ? ' (udmattelse)' : ''} · ${proc(c.maksUdnyttelse)}`))));
  }

  function brudTabel(): HTMLElement {
    const t = store.tilstand, r = t.resultat;
    const k = r?.kombinationer[t.valgtKombination ?? 0];
    if (!r || !k) return h('section', { class: 'res' }, h('h2', {}, 'Resultat'), h('p', { class: 'note' }, 'Modellen kan ikke beregnes – ret fejlene nedenfor.'));
    const rk: Brudform[] = k.resultat.brudformer.filter((b) => b.relevant && b.udnyttelse != null);
    return h('section', { class: 'res' },
      h('h2', {}, `Brudformer – ${k.navn}`),
      h('p', { class: 'note' }, 'Klik på en brudform for at se den i 3D og følge beregningen trin for trin.'),
      h('table', { class: 'brud' }, h('thead', {}, h('tr', {}, h('th', {}, 'Brudform'), h('th', {}, 'Ed [kN]'), h('th', {}, 'Rd [kN]'), h('th', {}, 'Udnyttelse'))),
        h('tbody', {}, ...rk.map((b) => h('tr', { class: `${b.id === k.styrendeBrudform ? 'styrende' : ''} valgbar ${b.id === valgtBrud ? 'valgt' : ''}`, tabindex: '0', title: 'Klik for at se brudformen i 3D og beregningen', 'data-brud': b.id,
          onclick: () => { valgtBrud = valgtBrud === b.id ? null : b.id; if (valgtBrud) visning = '3d'; draw(); },
          onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); valgtBrud = valgtBrud === b.id ? null : b.id; if (valgtBrud) visning = '3d'; draw(); } } },
          h('td', {}, h('code', {}, b.id), ' ', BRUDFORM[b.id] ?? ''),
          h('td', {}, b.Ed ? kN(b.Ed) : ''), h('td', {}, b.Rd ? kN(b.Rd) : ''),
          h('td', {}, h('div', { class: 'bar' }, h('div', { class: `fyld ${b.udnyttelse! > 1 ? 'over' : ''}`, style: `width:${Math.min(100, b.udnyttelse! * 100)}%` }), h('span', {}, proc(b.udnyttelse)))))))), detaljePanel(k.resultat, rk, k.tilfaelde === 'brand' ? k.brandMin : null, k.tilfaelde === 'jordskaelv', k.tilfaelde === 'udmattelse'));
  }

  function detaljePanel(kr: NonNullable<typeof store.tilstand.resultat>['kombinationer'][number]['resultat'], rk: Brudform[], brandMin: number | null = null, seismisk = false, udmattelse = false): Node | null {
    if (!valgtBrud || !rk.some((b) => b.id === valgtBrud)) return null;
    if (udmattelse) {
      const b = rk.find((x) => x.id === valgtBrud)!;
      const x = (kr as any).udmattelse as { dEk: Record<string, number>; gammaF: number } | undefined;
      return h('div', { class: 'brudpanel' },
        h('h3', {}, `${b.id} ${BRUDFORM[b.id] ?? ''} – udmattelse`.trim()), h('div', { class: 'ref' }, 'EN 1992-4, kap. 8, Tabel 8.1/8.2'),
        h('p', { class: 'note' }, `γF,fat·ΔE_k = ${kN(b.Ed)} kN${x?.dEk[b.id] != null ? ` (ΔE_k = ${kN(x.dEk[b.id]!)} kN)` : ''}, ΔR_k = ${kN(b.Rk)} kN, ΔR_d = ${kN(b.Rd)} kN. Betonbrudformer: ΔR_k = 0,5·R_k (2·10⁶ cyklusser); stål og udtrækning fra ETA.`),
        h('button', { onclick: () => { valgtBrud = null; draw(); } }, 'Fjern valg'));
    }
    if (brandMin != null || seismisk) {
      const b = rk.find((x) => x.id === valgtBrud)!;
      return h('div', { class: 'brudpanel' },
        h('h3', {}, `${b.id} ${BRUDFORM[b.id] ?? ''} – ${seismisk ? 'seismik' : `brand R${brandMin}`}`.trim()), h('div', { class: 'ref' }, seismisk ? 'EN 1992-4, kap. 9 og Anneks C' : 'EN 1992-4, Anneks D'),
        h('p', { class: 'note' }, `E_d = ${kN(b.Ed)} kN, R_k = ${kN(b.Rk)} kN, R_d = R_k/γM = ${kN(b.Rd)} kN. ${seismisk ? 'R_k er den seismiske resistens R_k,eq = α_gap·α_eq·R⁰_k,eq (C.8, Tabel C.3); beregningen af R⁰_k vises under de vedvarende kombinationer.' : 'Resistenserne følger formlerne (D.1)–(D.11); beregningsvisningen for kold tilstand vises ikke for brand.'}`),
        h('button', { onclick: () => { valgtBrud = null; draw(); } }, 'Fjern valg'));
    }
    const dt = beregningsdetalje(valgtBrud, store.tilstand.model, kr);
    if (!dt) return null;
    return h('div', { class: 'brudpanel' },
      h('h3', {}, dt.titel), h('div', { class: 'ref' }, dt.ref),
      h('table', { class: 'trin' }, ...dt.trin.map((x) => h('tr', {}, h('td', { html: x.s }), h('td', { class: 'formel', html: x.f ?? '' }), h('td', { class: 'vaerdi', html: x.v })))),
      ...dt.noter.map((n) => h('p', { class: 'note', html: n })),
      h('p', { class: 'note' }, IDEALISERET),
      h('button', { onclick: () => { valgtBrud = null; draw(); } }, 'Fjern valg'));
  }

  const pct = (u: number) => proc(u);
  function forslagSektion(): HTMLElement {
    const sig = JSON.stringify(store.tilstand.model);
    const sek = h('section', { class: 'res forslag' }, h('h2', {}, 'Justeringer for tilstrækkelig bæreevne'));
    if (!forslag || forslag.sig !== sig) {
      sek.append(h('p', { class: 'note' }, 'Programmet kan prøve hver parameter alene og vise den mindste ændring, der giver udnyttelse ≤ 100 %.'),
        h('button', { disabled: forslagBeregner, onclick: () => {
          forslagBeregner = true; draw();
          setTimeout(() => { forslag = { sig, res: beregnForslag(store.tilstand.model) }; forslagBeregner = false; draw(); }, 30);
        } }, forslagBeregner ? 'Beregner …' : 'Foreslå justeringer'));
      return sek;
    }
    const f = forslag.res;
    if (f.fejl) { sek.append(h('p', { class: 'note' }, 'Forslag kan ikke beregnes, før fejl i input er rettet.')); return sek; }
    const hits = f.forslag.filter((r) => r.hit), dele = f.forslag.filter((r) => !r.hit);
    const g = f.styrende;
    sek.append(h('small', {}, 'hver parameter ændret alene, øvrige uændrede'),
      h('p', {}, 'Styrende brudform', g ? [': ', BRUDFORM[g.id] ?? g.id, ` (${pct(g.u)})`].join('') : '', '. Laveste ændring, der giver maksimal udnyttelse ≤ 100 % for alle lastkombinationer:'));
    if (!hits.length) sek.append(h('p', { class: 'note' }, 'Ingen enkeltparameter kan alene bringe udnyttelsen ned på 100 % inden for rimelige grænser. Kombinér ændringer – de mest virkningsfulde er vist nedenfor.'));
    const raekke = (r: SpecResultat) => {
      const x = (r.hit ?? r.best)!;
      const g2 = x.r.kombinationer[x.r.styrendeKombination ?? 0];
      const nb = g2?.resultat.styrendeBrudform ? ` · styrende derefter: ${BRUDFORM[g2.resultat.styrendeBrudform] ?? g2.resultat.styrendeBrudform}` : '';
      const note = r.hit ? `udnyttelse ${pct(x.u)}${nb}` : `kan højst sænke udnyttelsen til ${pct(x.u)} – ikke nok alene${nb}`;
      const erstat = r.spec.art === 'valg' && !r.spec.premis && /ankerarmering/.test(r.spec.noegle) && r.spec.fra != null ? `Erstatter den indtastede ankerarmering.` : '';
      const prem = r.spec.art === 'valg' && r.spec.premis ? `Forudsætning: ${forudsaetning(r.spec.liste[0]!.beskrivelse)} – programmet kan ikke kontrollere den.` : erstat;
      return h('li', { class: r.hit ? '' : 'delvis' },
        h('div', {}, aendringTekst(r.spec, x), h('small', {}, note), prem && h('small', {}, prem)),
        h('button', { onclick: () => store.aendr((mm) => { for (const [p, v] of x.ops) saetSti(mm, p, v); }) }, 'Anvend'));
    };
    if (hits.length) sek.append(h('ul', { class: 'forslagsliste' }, ...hits.map(raekke)));
    if (dele.length) sek.append(h('h4', {}, 'Hjælper, men er ikke nok alene'), h('ul', { class: 'forslagsliste' }, ...dele.map(raekke)));
    if (f.hvorfor.length) sek.append(h('p', { class: 'note' }, 'Bemærk om indtastet armering: ' + f.hvorfor.map(hvorforTekst).join(' ')));
    if (f.uden.length) sek.append(h('p', { class: 'note' }, 'Uden nævneværdig effekt: ' + f.uden.map((u) => etiket(u.noegle)).join(', ') + '.'));
    return sek;
  }

  let visning: 'plan' | 'snit' | '3d' = '3d';
  let snitAkse: SnitAkse = 'x';
  let scene3d: Scene3D | null = null;
  let visBrud = false;
  let valgtBrud: string | null = null;
  let visMaal = true;
  let visLast = false;
  let valgtArm: ArmValg | null = null; // armeringsgruppe valgt i 3D (klik på armeringen)
  let visTilbehoer = true; // overfladearmering (stænger); kan skjules for overblikket
  const KAMERAER: [Kamera, string][] = [['iso', 'Iso'], ['top', 'Oppefra'], ['front', 'Forfra'], ['side', 'Fra siden']];

  function tegning(): HTMLElement {
    const t = store.tilstand;
    const kom = t.resultat ? t.resultat.kombinationer[t.valgtKombination ?? 0] ?? null : null;
    const k = kom?.resultat ?? null;
    const knap = (v: 'plan' | 'snit' | '3d', txt: string) => h('button', { class: visning === v ? 'aktiv' : '', 'data-view': v, onclick: () => { visning = v; draw(); } }, txt);
    const sek = h('section', { class: 'res' }, h('h2', {}, visning === 'plan' ? 'Plantegning' : visning === 'snit' ? 'Snit' : '3D-model'), h('div', { class: 'visningsvalg' }, knap('plan', 'Plan'), knap('snit', 'Snit'), knap('3d', '3D')));
    if (visning === 'plan') {
      sek.append(h('div', { class: 'planbox', html: plantegningSvg(t.model, k) }), h('p', { class: 'note' }, PLAN_FORKLARING));
      return sek;
    }
    if (visning === 'snit') {
      const ak = (a: SnitAkse) => h('button', { class: snitAkse === a ? 'aktiv' : '', 'data-snit': a, onclick: () => { snitAkse = a; draw(); } }, `Langs ${a}`);
      sek.append(h('div', { class: 'visningsvalg' }, ak('x'), ak('y')), h('div', { class: 'planbox snitbox', html: snitSvg(t.model, snitAkse) }),
        h('p', { class: 'note' }, 'Lodret snit gennem boltene. Bolte uden for snitlinjen er vist svagt. hef, kantafstand c og pladetykkelse h er målsat.'));
      return sek;
    }
    try {
      scene3d ??= opret3D({
        kanRettes: (felt) => { const r = maalRedigerbarhed(store.tilstand.model, felt); return r.ok ? null : r.hvorfor; },
        ret: (felt, v) => {
          const ki = store.tilstand.valgtKombination ?? 0;
          if (!anvendMaal(structuredClone(store.tilstand.model), felt, v, ki)) return false;
          store.aendr((mm) => { anvendMaal(mm, felt, v, ki); });
          return true;
        },
        vaelg: (g) => { valgtArm = g && armTilstede(store.tilstand.model, g) ? g : null; draw(); },
        retHaandtag: (hh, v) => store.aendr((mm) => { anvendHaandtag(mm, hh.felt, v, hh); }, 'hnd:' + hh.felt),
      });
      if (valgtArm && !armTilstede(t.model, valgtArm)) valgtArm = null;
      (window as unknown as { __scene3d?: Scene3D }).__scene3d = scene3d; // til test
      const b = byg3d(t.model, k, kom ? { ...kom.last } as unknown as Record<string, number> : null, visBrud, visMaal, visLast, valgtBrud, visTilbehoer, valgtArm);
      scene3d.opdater(b);
      sek.append(
        h('div', { class: 'visningsvalg' }, ...KAMERAER.map(([id, navn]) => h('button', { 'data-kamera': id, onclick: () => scene3d!.saetKamera(id) }, navn)), h('button', { class: visLast ? 'aktiv' : '', 'data-kraefter': '1', onclick: () => { visLast = !visLast; draw(); } }, 'Kræfter'), h('button', { class: visMaal ? 'aktiv' : '', 'data-maal': '1', onclick: () => { visMaal = !visMaal; draw(); } }, 'Mål'), h('button', { class: visTilbehoer ? 'aktiv' : '', 'data-tilbehoer': '1', title: 'Viser/skjuler overfladearmeringen (stænger) som bøjlerne omslutter', onclick: () => { visTilbehoer = !visTilbehoer; draw(); } }, 'Overfladearm.'), h('button', { class: visBrud ? 'aktiv' : '', 'data-brud': '1', onclick: () => { visBrud = !visBrud; draw(); } }, 'Brudlegeme')),
        scene3d.element,
        h('div', { class: 'forklaring3d' }, ...b.forklaring.map((f) => h('span', {}, h('i', { style: `background:${({ beton: '#aab0ba', staal: '#2c323b', last: '#7c3aed', plade: '#6e7684', armering: '#b45309', inaktiv: '#9ca3af', forankring: '#f59e0b', tilbehoer: '#0f766e', zone: '#b45309', brud: '#dc2626' } as Record<string, string>)[f.farve] ?? '#888'}` }), f.tekst))),
        armInspektor(t.model, k),
        ...(b.noter.length ? [h('ul', { class: 'noter3d' }, ...b.noter.map((n) => h('li', {}, n)))] : []),
        h('p', { class: 'note' }, 'Træk for at dreje, scroll for at zoome. Klik på armeringen for at vælge den og se normkravene; træk i de blå håndtag for at flytte den. Klik på et mål eller en last for at rette den (Enter anvender, Esc fortryder). Betonen er gennemsigtig; lasterne er vist med deres fortegn.'));
    } catch {
      sek.append(h('p', { class: 'note' }, '3D-visning kræver WebGL, som ikke er tilgængelig i denne browser.'));
    }
    return sek;
  }

  /** Panel under 3D: vælg armeringsgruppe, se normkravene som ✓/✗ og ret parametrene (samme felter som håndtagene i 3D). */
  function armInspektor(m: Model, k: unknown): HTMLElement {
    const grupper = (['traek', 'forskydning', 'kant'] as ArmValg[]).filter((g) => armTilstede(m, g));
    const sek = h('section', { class: 'arminsp', 'data-arminsp': valgtArm ?? '' });
    sek.append(h('div', { class: 'armchips' }, h('b', {}, 'Modellér armering:'),
      ...(grupper.length ? grupper.map((g) => h('button', { type: 'button', 'data-armvalg3d': g, class: valgtArm === g ? 'aktiv' : '', onclick: () => { valgtArm = valgtArm === g ? null : g; draw(); } }, ARM_NAVN[g]))
        : [h('span', { class: 'note' }, 'Ingen ankerarmering er slået til – slå den til i trin 3 (Armering).')]),
      valgtArm && h('button', { type: 'button', onclick: () => { valgtArm = null; draw(); } }, 'Fravælg')));
    if (!valgtArm) { if (grupper.length) sek.append(h('p', { class: 'note' }, 'Klik på armering i 3D (eller vælg en gruppe ovenfor) for at se, hvad normen kræver, og flytte den med de blå håndtag.')); return sek; }
    const g = valgtArm;
    sek.append(h('h3', {}, ARM_NAVN[g]),
      h('ul', { class: 'kontrol' }, ...armKontrol(m, k, g).map((p) => h('li', { class: p.status }, h('span', { class: 'status', 'aria-label': p.status === 'ok' ? 'opfyldt' : p.status === 'fejl' ? 'ikke opfyldt' : 'oplysning' }, p.status === 'ok' ? '✓' : p.status === 'fejl' ? '✗' : 'i'), ' ', p.tekst, p.ref && h('span', { class: 'ref' }, ` ${p.ref}`)))),
      h('div', { class: 'armfelter' }, ...armFelter(m, g).map((f) => {
        const v = laesSti(m, f.sti);
        return h('label', { title: `${f.min}–${f.max} ${f.enhed}` }, f.navn, ' ',
          h('input', { type: 'text', inputmode: 'decimal', 'data-armfelt': f.sti, value: v == null ? '' : String(v).replace('.', ','), style: 'width:5em', onchange: (e: Event) => {
            const inp = e.target as HTMLInputElement, x = Number(inp.value.replace(',', '.'));
            if (!(inp.value.trim() !== '' && Number.isFinite(x) && x >= f.min && x <= f.max)) { inp.classList.add('ugyldig'); inp.title = `Skal være mellem ${f.min} og ${f.max} ${f.enhed}`; return; }
            store.aendr((mm) => { saetSti(mm, f.sti, x); });
          } }), ' ', f.enhed);
      })));
    return sek;
  }

  function diagnostik(): HTMLElement {
    const ds: Diagnostik[] = store.tilstand.diagnostik;
    return h('section', { class: 'diag' }, h('h2', {}, `Bemærkninger (${ds.length})`),
      h('ul', {}, ...ds.map((d) => h('li', { class: d.niveau, onclick: () => d.felt && rod.querySelector<HTMLElement>(`[data-felt="${CSS.escape(d.felt)}"]`)?.focus() },
        h('b', {}, d.niveau === 'fejl' ? 'Fejl' : d.niveau === 'advarsel' ? 'Advarsel' : 'Info'), ' ', tekst(d), d.paragraf && h('span', { class: 'ref' }, ` ${d.paragraf}`)))));
  }

  // Tegn efter at fokus er flyttet (Tab): en synkron gentegning midt i blur/change ville smide fokus tilbage på det forrige felt
  let tegnTimer = 0;
  store.subscribe(() => { if (tegnTimer) return; tegnTimer = window.setTimeout(() => { tegnTimer = 0; draw(); }, 0); });
  draw();
}

function sessionStorageGet(id: string, std = false): boolean { try { const v = sessionStorage.getItem('sek-' + id); return v == null ? std : v === '1'; } catch { return std; } }
function sessionStorageSet(id: string, v: boolean): void { try { sessionStorage.setItem('sek-' + id, v ? '1' : '0'); } catch { /* ingen lagring */ } }

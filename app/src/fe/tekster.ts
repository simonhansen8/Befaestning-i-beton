// Tekster og rapportafsnit for den valgfri FE-beregning. Ren funktion; al brugertekst escapes af kalderen.
import type { FeKoersel } from './koer';
import { FE_FORKLARING, kurveSvg, planFeSvg, snitFeSvg } from './visning';

export const FE_OVERSKRIFT = 'FE-beregning (supplerende, ikke en normmetode)';
export const FE_INTRO = 'Finite element-modellen er en valgfri, supplerende kontrol. Normens håndformler (DS/EN 1992-4 med DK NA) er stadig grundlaget for eftervisningen og er uændrede; FE-modellen erstatter dem ikke.';

export const FE_FORKLARING_UI = 'λ er den faktor, lasterne kan ganges med, før FE-modellen når sit maksimum. λ > γMc/η betyder, at FE-modellen har mere kapacitet end påført; η_FE sammenlignes med håndberegningens η, men er ikke en normeftervisning.';
export const FE_BEGRAENSNINGER: string[] = [
  'Det er ikke en normmetode: der findes ingen kalibrerede partialkoefficienter til FE-resultatet. FE-udnyttelsen η_FE = γMc/λ er en indikator og skal vurderes af en ingeniør; den kan ikke bruges til at fravige normens eftervisning.',
  'Betonen er en tredimensional model med hex8-elementer og en sekventielt lineær skadesmodel (saw-tooth): isotrop skade med lineært blødgørende trækarbejdsdiagram (Gf = 0,073·fcm^0,18 N/mm, revnebånd), ikke-lokal trækspænding (ℓ = 50 mm) og et knusningskriterie i tryk (Richart-type indeslutningstillæg). Det er ikke en fuld ikke-lineær Newton-løsning og ikke CSFM; friktion i revner, tilslagsforskydning og retningsbestemte revner er ikke modelleret.',
  'Resultatet afhænger af nettet. På et enkelt indstøbt anker i træk (se docs/verifikation-fe.md) ligger kapaciteten ca. 1,1–1,3 gange håndberegningens karakteristiske værdi, og „Grov“ kan låse sig fast og give urealistisk høje værdier (markeres som ikke pålidelig). Brug „Fin“ ved vigtige beregninger.',
  'Beregningen kan være langsom for flere anker eller kantforskydning og stopper ved tidsgrænsen; resultatet markeres da som ikke pålidelig, hvis maksimum ikke er nået eller toppen er mere end 3,5 gange højere end første revne.',
  'Armeringens gavn er endnu ikke påvist: i de afprøvede tilfælde forbliver stængerne næsten ubelastede, fordi brudkeglen ikke åbner sig fuldt. Armeringens bidrag skal derfor ikke aflæses af FE-resultatet.',
  'Ankrene er Timoshenko-bjælker koblet til betonen. Stål (flydning/brud) er ikke modelleret; stålbrud eftervises kun af håndberegningen. Ankerhovedet bærer mod betonen via fjedre; indlimede anker bærer med en bilineær vedhæftning (τRk fra produktdata).',
  'Armering er stangelementer med bilineær vedhæftning (fbk = 2,25·η1·fctk,0,05, slip 1 mm) og sprød flydning (konservativt): når en stang når fyk regnes den ikke længere med. Kroge og bøjninger er de tegnede stangstykker.',
  'Pladen er stiv og ikke modelleret: ankerkræfterne og trykzonen under pladen er normens fordeling (6.2.1/6.2.2), påført som punktlaster og fladetryk. Ingen friktion mellem plade og beton.',
  'Randbetingelser: undersiden er lejet lodret, afskårne sider glider, frie sider er betonkanterne. Betonen regnes uden forudgående revner og med middelstyrker; revnet beton (kcr) er ikke modelleret, så FE-resultatet svarer nærmere til en middelkapacitet og er optimistisk i forhold til den karakteristiske håndberegning.',
  'Kun statisk og monoton belastning af én lastkombination (alle laster skaleres proportionalt med λ). Brand, jordskælv og udmattelse er ikke omfattet.',
];

const dk = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',').replace('-', '−') : '∞');
const proc = (u: number) => `${(u * 100).toFixed(u < 0.995 ? 0 : 1).replace('.', ',')} %`;

export const STOP_TEKST: Record<string, string> = {
  'maksimum-overskredet': 'maksimum fundet og overskredet',
  'ingen-kapacitet-tilbage': 'ingen kapacitet tilbage',
  'trin-graense': 'trinbegrænsning nået',
  tid: 'tidsgrænse nået',
  afbrudt: 'afbrudt af brugeren',
  mekanisme: 'brudmekanisme dannet',
};

/** Hvilke ankre belastes mest (til snittet). */
export const styrendeAnker = (fe: FeKoersel): number => {
  let b = 0, bf = -1;
  fe.bygning.input.ankre.forEach((a, i) => { const f = Math.hypot(...a.last); if (f > bf) { bf = f; b = i; } });
  return b;
};

/** Resultatet som HTML-fragment (til rapport); `esc` escaper tekst. */
export function feSektionHtml(fe: FeKoersel, esc: (s: unknown) => string): string {
  const r = fe.resultat, b = fe.bygning, s = fe.sammenligning, m = b.materiale, i = styrendeAnker(fe), A = b.input.ankre[i]!;
  const stang = r.stang.length ? Math.max(...r.stang.map((x) => x.udnyttelse)) : null, flyd = r.stang.filter((x) => x.flyder).length;
  const zPlan = -Math.max(30, 0.5 * Math.abs(A.zBund));
  return `<div class="meta2" style="color:var(--ink3);font-size:8.5pt">${esc(FE_INTRO)}</div>
<h3>Resultat for ${esc(fe.kombinationNavn)}</h3>
<table><tbody>
<tr><th>Lastfaktor ved maksimum λ</th><td class="n">${dk(s.lambda, 2)}</td><th>FE-udnyttelse η<sub>FE</sub> = γ<sub>Mc</sub>/λ</th><td class="n">${r.paalidelig ? proc(s.etaFe) : 'ikke pålidelig'}</td></tr>
<tr><th>Håndberegning η<sub>maks</sub> (${esc(s.brudformHaand ?? '–')})</th><td class="n">${proc(s.etaHaand)}</td><th>FE-kapacitet / håndberegnet R<sub>k</sub></th><td class="n">${s.kapacitetsForhold == null ? '–' : dk(s.kapacitetsForhold, 2)}</td></tr>
<tr><th>Net</th><td>${r.net.elementer.toLocaleString('da-DK')} elementer, fin celle ${dk(r.net.fin, 0)} mm</td><th>Styrker</th><td>${fe.ind.styrker === 'middel' ? 'middelværdier' : 'karakteristiske'}: f<sub>c</sub> = ${dk(m.fc, 1)}, f<sub>t</sub> = ${dk(m.ft, 2)} MPa, G<sub>f</sub> = ${dk(m.Gf, 3)} N/mm, E<sub>c</sub> = ${dk(m.Ec, 0)} MPa</td></tr>
<tr><th>Armering</th><td>${stang == null ? 'ingen' : `største σ/f<sub>y</sub> = ${proc(stang)}${flyd ? `, ${flyd} stangstykker flyder` : ''}`}</td><th>Beregning</th><td>${r.trin} trin til maksimum, ${dk(r.sekunder, 0)} s – ${esc(STOP_TEKST[r.stop] ?? r.stop)}</td></tr>
</tbody></table>
<div class="fig"><figure>${kurveSvg(r)}<figcaption>Lastfaktor mod flytning (anker ${A.id}).</figcaption></figure>
<figure>${snitFeSvg(r, b.input, 'x', i)}<figcaption>Snit gennem anker ${A.id} (x-retning).</figcaption></figure>
<figure>${snitFeSvg(r, b.input, 'y', i)}<figcaption>Snit gennem anker ${A.id} (y-retning).</figcaption></figure>
<figure>${planFeSvg(r, b.input, zPlan)}<figcaption>Plan i dybden ${dk(-zPlan, 0)} mm.</figcaption></figure></div>
<div class="meta2" style="color:var(--ink3);font-size:8.5pt">${esc(FE_FORKLARING)}</div>
${r.advarsler.length || b.advarsler.length ? `<ul class="dok">${[...b.advarsler, ...r.advarsler].map((t) => `<li class="advarsel"><b>Advarsel:</b> ${esc(t)}</li>`).join('')}</ul>` : ''}
<h3>Begrænsninger</h3><ul class="dok">${FE_BEGRAENSNINGER.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
}

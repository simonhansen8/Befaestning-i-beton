# Brugsvejledning: Ankerberegning efter DS/EN 1992-4

Programmet eftervise indstøbte bolte og indlimede gevindstænger i beton efter DS/EN 1992-4:2018 med DK NA:2024 (statisk/kvasistatisk last, brudgrænsetilstand). Det er ét HTML-dokument (`index.html` i roden) og kører offline i browseren. Resultaterne skal vurderes af den ansvarlige ingeniør.

## Kom i gang
1. Åbn `index.html`. Knappen **Eksempel** indlæser en komplet sag, så du kan se, hvordan den er bygget op.
2. Programmet er opbygget som en arbejdsgang i fem trin (trinlinjen øverst; Forrige/Næste nederst): **1 Geometri** (anker, opstilling, fodplade, beton og kanter), **2 Materialer** (beton, ankerstål og produkt/ETA), **3 Armering**, **4 Laster** (lastkombinationer, brand/udmattelse/jordskælv og nationale parametre) og **5 Kontrol** (brudformer, justeringsforslag, bemærkninger og rapport). Røde og gule mærker på et trin viser fejl og advarsler, der hører til det. Feltfejl vises ved feltet, og modellen ændres ikke, før værdien er gyldig.
3. 3D-visningen (eller plan/snit) og det løbende resultat står altid til højre: samlet udnyttelse, styrende brudform og lastkombination. Klik på en brudform under trin 5 for at se den i 3D og følge beregningen.
   **Med og uden ankerarmering:** to store knapper (øverst i resultatet og under trin 3) skifter mellem at eftervise ankrene uden ankerarmering og med. Begge tilfælde viser deres største udnyttelse, så de kan sammenlignes med det samme. Indstillingerne for ankerarmering bevares, når du skifter tilbage; træk og forskydning kan slås til/fra hver for sig under trin 3.
4. Er resultatet ikke ok, vises **justeringsforslag** (fx større hef, betonklasse eller armering). **Anvend** ændrer modellen, og forslagene regnes om.

## Indlimede anker
Vælg ankertype *Indlimet*. Blokken **Udfyld fra Hilti HIT-HY 200 V3** sætter d, d0, hef-interval, smin, cmin, τRk, ψ⁰sus, kcr/kucr, γinst og ψc fra ETA-19/0601. Tryk **Anvend** igen, hvis betonklassen ændres (ψc afhænger af den). Stålklasse og hef vælges selv. Værdier for andre produkter indtastes fra deres ETA.

## Visninger
- **Plan**: fodplade, bolte med kraft, trykzone og kanter.
- **Snit**: lodret snit langs x eller y med hef, c og h.
- **3D**: drejes med musen. Knapper: kamera (Iso, Oppefra, Forfra, Fra siden), **Mål** (til/fra), **Brudlegeme** (idealiseret kegle/kantbrudskile for den styrende brudform). Armering vises, når den er slået til i modellen: trækbøjler som åbne hårnåle med dornbøjede hjørner (4⌀ for ⌀ ≤ 16 mm, ellers 7⌀) omsluttende overfladearmeringen, som tegnes som stænger med den angivne diameter og afstand, placeret fri af bolteskafterne (knappen **Overfladearm.** slår dem til/fra). Forskydningsbøjler og -løkker bukkes med samme mindste bukkediameter og ligger an mod skaftet på kantsiden. Armeringens tegning følger inddata, men overfladearmeringens egne forudsætninger kontrolleres ikke af programmet. Skærer stænger hinanden eller et anker (fx træk- og forskydningsarmering i samme lag), vises en OBS-note under 3D-visningen.

## Gem, åbn og rapport
- **Gem** henter projektet som JSON, **Åbn …** og **Indsæt JSON** indlæser det igen. Programmet gemmer også automatisk i browseren.
- **Rapport** åbner en udskrivbar rapport med inddata, resultater, partialkoefficienter og bemærkninger. **Kopiér rapport** lægger en kort tekstudgave i udklipsholderen.
- **Ajour-mærket** øverst viser, om din fil er den nyeste version.

## Laster
Laster indtastes som **designværdier** (inkl. evt. K_FI). Programmet ganger ikke K_FI på. Fortegn: N positiv = træk; Vx, Vy og momenter følger akserne vist i 3D.

### Dimensioneringstilfælde pr. lastkombination
Hver lastkombination har et **tilfælde**:
- **Vedvarende/midlertidig** (standard): partialkoefficienter efter DK NA Tabel 4.1, venstre kolonne.
- **Ulykke**: DK NA Tabel 4.1, højre kolonne (γc = 1,00, γMs træk 1,05·fuk/fyk ≥ 1,35, γMs,re = 1,00; γ3 indgår ikke). Lasten er en ulykkeslast efter EN 1990.
- **Brand** (R30/R60/R90/R120): konservative resistenser efter EN 1992-4 Anneks D (informativ), når ETA mangler. Sektionen **Brand (Anneks D)** vises, når mindst én kombination er brand. Stål: σRk,s,fi skal angives fra ETA (DK NA D.4.2.1: tabel D.1/D.2 gælder ikke; de kan slås til som vejledende skøn med advarsel); betonkegle (D.2/D.3: hef/200, revnet C20/25, scr,N = 4·hef), udtrækning af indstøbt anker (D.4/D.5: 0,25/0,20), pry-out (D.8/D.9) og kantbrud (D.10/D.11: 0,25/0,20); partialkoefficienter som ulykke efter DK NA tabel 4.1; flere sider kræver hef ≥ 2,5·a (DK NA D.1(5)). Spaltning og sidebrud kræves ikke eftervist (D.4.2.4–5). Indlimede anker kræver τRk,fi fra ETA, ellers fejl (D.4.2.3). Ankerarmering og kantarmering medregnes ikke. Afskalning af beton (D.1(7)) er ikke eftervist.
- **Jordskælv** (EN 1992-4, kap. 9 og Anneks C): sektionen **Seismik** vises. Resistenser Rk,eq = αgap·αeq·R⁰k,eq (C.8): αeq efter Tabel C.3 (anker i gruppe: ×0,85/0,75; enkeltanker 1,0/0,85), αgap = 0,5 ved normal hulfrigang (1,0 hvis hullet er fyldt), ETA-værdierne NRk,s,eq, NRk,p,eq (eller τRk,eq) og VRk,s,eq (statiske værdier bruges og meldes, hvis de mangler). Betonen regnes revnet, partialkoefficienterne er de vedvarende, og interaktionen følger (C.9) (lineær for stål og beton; 2/3 når ankerarmering kun tager én lasttype). Option **b** (duktilt anker) tilføjer kontrollen "stål før beton" (C.1–C.2) samt krav om C2, fuk ≤ 800 MPa, fyk/fuk ≤ 0,8, A5 ≥ 12 % og strækningslængde ≥ 8d. Ydeevnekategori kontrolleres mod Tabel C.1, og flytningsreduktion (C.11) kan indtastes. Fastgørelser med løftestang eller mørtellag ≥ 0,5d afvises (9.1(5)). Under sektionen ligger en hjælper til seismisk last på ikke-bærende elementer (C.3–C.6, Tabel C.2).
Hver kombination eftervises med sit eget tilfælde, og resultatknapperne viser tilfældet.

## Grænser og vigtige forbehold
- **Udmattelse** (kap. 8): vælg tilfældet *Udmattelse* på en lastkombination; lasten er den karakteristiske øvre værdi Ek,max, nedre værdi er R·Ek,max (0 = pulserende, −1 = vekslende forskydning). Sektionen **Udmattelse** kræver ETA-værdier ΔNRk,s, ΔNRk,p og ΔVRk,s (2·10⁶ cyklusser); betonbrudformer bruger ΔRk = 0,5·Rk. Partialkoefficienter efter DK NA: γF,fat = 1,0 (variationskoefficient ≤ 10 %, op til 1,3 ved 30 %), γMs,fat = 1,26/1,54/1,88 (CC1/2/3), γMc,fat = γC·1,1 (kan overstyres). Interaktion efter (8.1)–(8.3) med αs/αc fra ETA. Ringspalte og løftestang afvises (8.1(2), (6)); den statiske eftervisning laves særskilt (8.1(7)). Beregningen bruger Ek,max og Ek,min i den lineære fordeling; ΔRk for gruppebrudformer tages ved Ek,max.
- Dækket: træk (stål, udtrækning/vedhæftning, betonkegle, spaltning, sideudsprængning, armering), forskydning (stål, kantbrud, pry-out, armering), interaktion samt ulykke, brand (Anneks D), udmattelse (kap. 8) og jordskælv (kap. 9, Anneks C) pr. lastkombination.
- Ikke dækket: udmattelse, ankerskinner, ekspansions- og skrueanker.
- Indstøbte anker uden produktdata: ccr,sp og hmin er **skøn** og markeres som sådan. Hent dem fra produktets ETA.
- Brudlegemerne i 3D er vejledende idealiseringer, ikke beregningsgrundlag.
- Verifikation: kernen er afprøvet mod den gamle kerne, en uafhængig Python-reference, normens eksempler, DK NA Tabel 4.1 og et offentligt Hilti PROFIS-regneeksempel (enkeltanker). Grupper, momenter, spaltning og armering mangler endnu en uafhængig kilde, se `docs/verifikation.md` og `docs/kritiske-fund.md`.

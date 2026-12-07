# Brugsvejledning: Ankerberegning efter DS/EN 1992-4

Programmet eftervise indstøbte bolte og indlimede gevindstænger i beton efter DS/EN 1992-4:2018 med DK NA:2024 (statisk/kvasistatisk last, brudgrænsetilstand). Det er ét HTML-dokument (`index.html` i roden) og kører offline i browseren. Resultaterne skal vurderes af den ansvarlige ingeniør.

## Kom i gang
1. Åbn `index.html`. Knappen **Eksempel** indlæser en komplet sag, så du kan se, hvordan den er bygget op.
2. Udfyld sektionerne fra top til bund: **Anker**, **Opstilling** (bolte og mønstre), **Beton**, **Plade**, **Laster** og **Nationale parametre**. Feltfejl vises ved feltet, og modellen ændres ikke, før værdien er gyldig.
3. Resultatet opdateres løbende til højre: samlet udnyttelse, styrende brudform og en tabel med alle brudformer. Vælg lastkombination med knapperne over tabellen.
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
- **Brand** (R30/R60/R90/R120): konservative resistenser efter EN 1992-4 Anneks D (informativ), når ETA mangler. Sektionen **Brand (Anneks D)** vises, når mindst én kombination er brand. Stål: σRk,s,fi efter tabel D.1 (kulstofstål) eller D.2 (rustfrit, mindst A4) eller ETA-værdi; betonkegle (D.2/D.3: hef/200, revnet C20/25, scr,N = 4·hef), udtrækning af indstøbt anker (D.4/D.5: 0,25/0,20), pry-out (D.8/D.9) og kantbrud (D.10/D.11: 0,25/0,20); γM,fi = 1,0 (beton i træk γinst). Spaltning og sidebrud kræves ikke eftervist (D.4.2.4–5). Indlimede anker kræver τRk,fi fra ETA, ellers fejl (D.4.2.3). Ankerarmering og kantarmering medregnes ikke. Afskalning af beton (D.1(7)) er ikke eftervist.
Hver kombination eftervises med sit eget tilfælde, og resultatknapperne viser tilfældet.

## Grænser og vigtige forbehold
- Dækket: træk (stål, udtrækning/vedhæftning, betonkegle, spaltning, sideudsprængning, armering), forskydning (stål, kantbrud, pry-out, armering), interaktion samt ulykke og brand (Anneks D) pr. lastkombination.
- Ikke dækket: udmattelse, seismik, ankerskinner, ekspansions- og skrueanker.
- Indstøbte anker uden produktdata: ccr,sp og hmin er **skøn** og markeres som sådan. Hent dem fra produktets ETA.
- Brudlegemerne i 3D er vejledende idealiseringer, ikke beregningsgrundlag.
- Verifikation: kernen er afprøvet mod den gamle kerne, en uafhængig Python-reference, normens eksempler, DK NA Tabel 4.1 og et offentligt Hilti PROFIS-regneeksempel (enkeltanker). Grupper, momenter, spaltning og armering mangler endnu en uafhængig kilde, se `docs/verifikation.md` og `docs/kritiske-fund.md`.

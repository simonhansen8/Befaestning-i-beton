# Verifikation af den valgfrie FE-beregning

FE-beregningen er supplerende og slås til/fra i programmet. Håndberegningen efter DS/EN 1992-4 er uændret standard. FE er **ikke** en normmetode og er ikke CSFM.

## Model (kort)
- 3D hex8-net (gradueret, fint nær ankre). Sekventielt lineær analyse (saw-tooth) med isotrop skade, ikke-lokal trækspænding (50 mm), revnebånd efter Gf.
- Anker: Timoshenko-bjælker med koblinger; hovedlast via duplikerede knuder i hovedplanet.
- Armering: stangelementer med bilineær vedhæftning.
- Understøtning: ring (radius 2·hef) ved træk, ellers bundflade; én lateral reaktion ved forskydning.
- η_FE = γMc/λ er kun en indikator.

## Resultater (enkelt indstøbt anker, træk, net „Normal“)
| hef | materialer | λ·Ed | håndberegning (N_Rk,c) | forhold |
|---|---|---|---|---|
| 100 mm | karakteristisk | 51,8 kN | 48,7 kN | ≈ 1,06 |
| 100 mm | middel | 75,3 kN | 48,7 kN | ≈ 1,5 |
| 150 mm | karakteristisk | 119,8 kN | 89,6 kN | ≈ 1,34 |
| 150 mm | middel | 148,8 kN | 89,6 kN | ≈ 1,66 |
| 150 mm | „Grov“, karakt. | 456 kN | 89,6 kN | låst, ikke pålidelig |

Mekanisme-brudformen (betonkegle) genkendes, og kapaciteten har rigtig størrelsesorden og hef-afhængighed (hand ∝ hef^1,5).

## Kendte afvigelser og begrænsninger
- Netafhængighed på ca. ±15–20 % mellem de fine net; „Grov“ kan låse sig.
- Armeringens gavn er ikke påvist (stængerne forbliver næsten ubelastede, σ/fy ≈ 0,01).
- Kantforskydning og flere anker konvergerer langsomt og kan ramme tidsgrænsen; resultatet flagges da „ikke pålidelig“ (maksimum ikke nået, eller top > 3,5 × første revne).
- Revnet beton (kcr), friktion i revner og stålbrud er ikke modelleret. FE ligger tæt på middelkapacitet og er optimistisk i forhold til den karakteristiske håndværdi.
- Resultatet må ikke bruges til at fravige normens eftervisning.

Enhedstests: `app/src/fe/kerne.test.ts` (elementstivhed, patch-test, bjælke, trækdiagram) og `app/src/fe/koer.test.ts` (kobling, lille kørsel, rapport, kantforskydning).

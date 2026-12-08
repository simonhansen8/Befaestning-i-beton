# Mathcad-ark: ét anker (DS/EN 1992-4 med DK NA)

Simpelt ark for **ét indlimet anker** med centrisk træk N og forskydning V mod én fri kant. Kontakten `med_armering` (1/0) tager ankerarmeringen i regning eller ej (`arm_traek` og `arm_forsk` slår træk- og forskydningsarmering til/fra hver for sig).

Filer (i `udskrift/`):
- `anker-et-anker.mcdx` – Mathcad Prime-arket. Bygget efter en .mcdx gemt fra Prime (`skabelon/` er Primes egne standarddele); alle resultater regnes af Prime ved åbning.
- `anker-et-anker.pdf` – udskrift med formler og taleksempel.
- `taleksempel.json` – alle mellemresultater med armering til/fra.

Kilde og kontrol:
- `ark.py` er arkets ene kilde (formler, inddata, kommentarer). `motor.py` oversætter til HTML og kontrolberegning, `mcdx.py` skriver Prime-filen.
- `python3 mathcad/kontrol.py` (og `... fuzz`) sammenligner arket med programmets kerne (`app/src/core`) – kræver `npm install` i repoets rod.
- `python3 mathcad/build.py` genbygger filerne i `udskrift/`.

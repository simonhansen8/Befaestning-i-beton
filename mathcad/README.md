# Mathcad-ark: ét anker (DS/EN 1992-4 med DK NA)

Simpelt ark for **ét indlimet anker** med centrisk træk N og forskydning V mod én fri kant. Kontakten `med_armering` (1/0) tager ankerarmeringen i regning eller ej (`arm_traek` og `arm_forsk` slår træk- og forskydningsarmering til/fra hver for sig).

Filer (i `udskrift/`):
- `anker-et-anker.xmcd` – Mathcad-arket (Mathcad 15-XML; Mathcad Prime kan åbne/konvertere .xmcd). Ikke prøvet i Mathcad.
- `anker-et-anker.pdf` – udskrift med formler og taleksempel.
- `taleksempel.json` – alle mellemresultater med armering til/fra.

Kilde og kontrol:
- `ark.py` er arkets ene kilde (formler, inddata, kommentarer). `motor.py` oversætter til Mathcad-XML, HTML og kontrolberegning.
- `python3 mathcad/kontrol.py` (og `... fuzz`) sammenligner arket med programmets kerne (`app/src/core`) – kræver `npm install` i repoets rod.
- `python3 mathcad/build.py` genbygger filerne i `udskrift/`.

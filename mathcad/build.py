# -*- coding: utf-8 -*-
"""Bygger Mathcad-filen (.xmcd), PDF-udskriften og sammenligningen med programmet.  Kør: python3 build.py"""
import tempfile, json, subprocess, pathlib, sys, re, html as H
import motor
from ark import ARK, RESULTATER
from kontrol import koer_program

UD = pathlib.Path(__file__).parent / 'udskrift'; UD.mkdir(exist_ok=True)
BASIS = {it.name: float(it.expr) for it in ARK if it.kind == 'i'}

def programtal(over):
    sc = [{**BASIS, **o} for o in over]
    p = pathlib.Path(tempfile.gettempdir()) / 'mathcad-sc.json'; p.write_text(json.dumps(sc))
    return json.loads(koer_program(p))

def side():
    med = motor.beregn({'med_armering': 1}); uden = motor.beregn({'med_armering': 0})
    pm, pu = programtal([{'med_armering': 1}, {'med_armering': 0}])
    rows = []
    ark_id = {'N_s': 'u_Ns', 'N_p': 'u_Np', 'N_c': 'u_Nc', 'N_sp': 'u_Nsp', 'N_re': 'u_Nre', 'N_a': 'u_Na', 'N_cre': 'u_Ncre', 'V_s': 'u_Vs', 'V_cp': 'u_Vcp', 'V_c': 'u_Vc', 'V_re': 'u_Vre', 'NV_s': 'u_NVs'}
    navne = {'N_s': 'N_s Stålbrud, træk', 'N_p': 'N_p Udtrækning/vedhæftning', 'N_c': 'N_c Betonkegle', 'N_sp': 'N_sp Spaltning', 'N_re': 'N_re Armering, flydning', 'N_a': 'N_a Armering, forankring', 'N_cre': 'N_cre Armering, kegle ved enden', 'V_s': 'V_s Stålbrud, forskydning', 'V_cp': 'V_cp Pry-out', 'V_c': 'V_c Kantbrud', 'V_re': 'V_re Armering, bøjler', 'NV_s': 'NV_s Interaktion, stål'}
    f = lambda v: motor.fmt(round(v, 4))
    for k, a in ark_id.items():
        rows.append((navne[k], med[a], pm['u'].get(k, 0), uden[a], pu['u'].get(k, 0)))
    rows.append(('NV Interaktion, beton/armering', med['u_NV'], max(pm['u'].get('NV_c', 0), pm['u'].get('NV_re', 0)), uden['u_NV'], max(pu['u'].get('NV_c', 0), pu['u'].get('NV_re', 0))))
    rows.append(('Største udnyttelse', med['u_max'], pm['max'], uden['u_max'], pu['max']))
    return med, uden, rows

CSS = '''
@page { size: A4; margin: 14mm 12mm }
body { font: 10.5pt/1.35 "DejaVu Sans", Arial, sans-serif; color: #111 }
h1 { font-size: 16pt; margin: 0 0 4px } h2 { font-size: 12.5pt; margin: 16px 0 4px; border-bottom: 1.5px solid #234; padding-bottom: 2px; page-break-after: avoid }
p.t { margin: 6px 0 2px; font-weight: 600; page-break-after: avoid } p.n { margin: 3px 0; color: #333 }
table { border-collapse: collapse; width: 100% } td { padding: 2px 4px; vertical-align: middle; border-bottom: 1px dotted #ccc }
td.n { white-space: nowrap; width: 17% } td.e { width: 42% } tr.i td.e { width: 2% } td.v { white-space: nowrap; width: 11%; text-align: right; font-weight: 600 } td.k { color: #444; font-size: 9pt }
tr.i td.v { background: #dce9ff } tr.i td.n { background: #eef4ff } tr.key td { background: #fff3c4 }
.br { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; margin: 0 2px }
.br > span:first-child { border-bottom: 1px solid #000; padding: 0 2px } .br > span:last-child { padding: 0 2px }
.rod { border-top: 1px solid #000; padding: 0 1px } sub, sup { font-size: 7.5pt; line-height: 0 }
table.s td, table.s th { border: 1px solid #999; padding: 3px 6px; text-align: right } table.s td:first-child, table.s th:first-child { text-align: left }
table.s th { background: #e8edf3 } .ok { color: #0a6b2d; font-weight: 700 } .bad { color: #b00020; font-weight: 700 }
.note { background: #f6f6f6; border-left: 3px solid #567; padding: 4px 8px; margin: 6px 0; font-size: 9.5pt }
'''

def kom(t):
    t = H.escape(t)
    return re.sub(r'(?<![A-Za-z])([A-Za-zγψτσαβη⁰]{1,2})_([A-Za-z0-9,]+)', lambda m: f'{m.group(1)}<sub>{m.group(2)}</sub>', t)

def oversigt(rows, med, uden):
    sam = []
    sam.append('<h2>Oversigt: taleksempel og kontrol mod programmet</h2>')
    sam.append('<p class="n">Inddata som angivet nedenfor (HAS-U 8.8 M16, h<sub>ef</sub> 180, C30/37 revnet, h 300, c 120, N<sub>Ed</sub> 20 kN, V<sub>Ed</sub> 15 kN mod kanten; to trækbøjler ∅10, én forskydningsbøjle ∅10). Tabellen viser udnyttelsen N<sub>Ed</sub>/N<sub>Rd</sub> osv. for hver brudform med kontakten <b>med_armering = 1</b> og <b>= 0</b>, regnet i dette ark og i programmets beregningskerne (app/src/core). Armeringens brudformer (N<sub>re</sub>, N<sub>a</sub>, N<sub>cre</sub>, V<sub>re</sub>) er kun med, når armeringen tages i regning; betonkeglen N<sub>c</sub> og kantbruddet V<sub>c</sub> erstattes så af armeringen.</p>')
    sam.append('<table class="s"><tr><th rowspan="2">Brudform</th><th colspan="2">med_armering = 1</th><th colspan="2">med_armering = 0</th></tr><tr><th>Ark</th><th>Program</th><th>Ark</th><th>Program</th></tr>')
    for n, a, b, c, d in rows:
        w = ' style="font-weight:700;background:#fff3c4"' if n.startswith('Største') else ''
        sam.append(f'<tr{w}><td>{H.escape(n)}</td><td>{motor.fmt(round(a,4)) if a else "–"}</td><td>{motor.fmt(round(b,4)) if b else "–"}</td><td>{motor.fmt(round(c,4)) if c else "–"}</td><td>{motor.fmt(round(d,4)) if d else "–"}</td></tr>')
    ok = lambda v: f'<span class="{"ok" if v <= 1 else "bad"}">{"OK" if v <= 1 else "IKKE OK"}</span>'
    sam.append(f'<tr><td>Resultat</td><td colspan="2">{ok(med["u_max"])}</td><td colspan="2">{ok(uden["u_max"])}</td></tr></table>')
    sam.append('<div class="note"><b>Kontrol:</b> arket er sammenlignet med programmets beregningskerne på 39 udvalgte og 300 tilfældige tilfælde (kant/ingen kant, revnet/urevnet, 1–2 trækbøjler, med/uden træk- og forskydningsarmering, afskalning, spaltning, langtidslast mv.). Alle udnyttelser stemmer (afvigelse &lt; 10<sup>−6</sup>). Se <code>mathcad/kontrol.py</code>.</div>')
    sam.append('<div class="note"><b>Afgrænsning:</b> ét indlimet anker, centrisk træk og forskydning mod én fri kant; ingen moment, vridning, løftestang, kantarmering (ψ<sub>re,V</sub> sættes manuelt), brand, udmattelse eller jordskælv; forskydningsarmering som lukkede bøjler (ikke overfladearmering/løkker). Forskydningsarmering kræver en fri kant. Armeringens øvrige forudsætninger i 7.2.1.2(2) og 7.2.2.2 (fx afstand mellem bøjler og overfladearmering, krav a, e, f) kontrolleres ikke af arket og skal vurderes af ingeniøren. Resultaterne skal vurderes af den ansvarlige ingeniør.</div>')
    return sam

def render(env, rows, med, uden):
    sam = oversigt(rows, med, uden)
    foerste = [True]
    o = [f'<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>']
    for it in ARK:
        if it.kind == 'h':
            if it.note.startswith('Anker i beton'): o.append(f'<h1>{H.escape(it.note)}</h1>')
            else: o.append(f'<h2>{H.escape(it.note)}</h2>')
        elif it.kind == 't':
            o.append(f'<p class="t">{H.escape(it.note)}</p>' if len(it.note) < 120 or it.note.startswith(('5.', '6.')) else f'<p class="n">{H.escape(it.note)}</p>')
            if foerste[0]: o.extend(sam); foerste[0] = False
        elif it.kind == 'i':
            v = env[it.name]
            o.append(f'<table><tr class="i{" key" if it.name == "med_armering" else ""}"><td class="n">{motor.navn_html(it.name)} :=</td><td class="e"></td><td class="v">{motor.fmt(v)}</td><td class="k">{kom(it.note)}</td></tr></table>')
        else:
            v = env[it.name]; e = motor.html(motor.parse(it.expr))
            vv = motor.fmt(v) if not isinstance(v, str) else v
            o.append(f'<table><tr><td class="n">{motor.navn_html(it.name)} =</td><td class="e">{e}</td><td class="v">{vv}</td><td class="k">{kom(it.note)}</td></tr></table>')
    o.append('</body></html>')
    return '\n'.join(o)

if __name__ == '__main__':
    med, uden, rows = side()
    env = motor.beregn({'med_armering': 1})
    htmlfil = UD / 'anker-et-anker.html'
    htmlfil.write_text(render(env, rows, med, uden), encoding='utf-8')
    (UD / 'anker-et-anker.xmcd').write_text(motor.xmcd(env), encoding='utf-8')
    json.dump({'med_armering_1': {k: v for k, v in med.items() if not isinstance(v, str)}, 'med_armering_0': {k: v for k, v in uden.items() if not isinstance(v, str)}, 'sammenligning': rows}, open(UD / 'taleksempel.json', 'w'), ensure_ascii=False, indent=1)
    for r in rows: print(f'{r[0]:36s} {r[1]:9.4f} {r[2]:9.4f} | {r[3]:9.4f} {r[4]:9.4f}')
    # PDF-udskrift via Chromium (Playwright)
    js = "const {chromium}=require('playwright');(async()=>{let b;try{b=await chromium.launch()}catch(e){b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/opt/pw-browsers/chromium'})};const p=await b.newPage();await p.goto('file://'+process.argv[1]);await p.pdf({path:process.argv[2],format:'A4',printBackground:true,margin:{top:'14mm',bottom:'14mm',left:'12mm',right:'12mm'}});await b.close()})()"
    subprocess.run(['node', '-e', js, str(htmlfil), str(UD / 'anker-et-anker.pdf')], check=True)

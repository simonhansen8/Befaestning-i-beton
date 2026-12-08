# -*- coding: utf-8 -*-
"""Sammenligner arket (motor.beregn) med programmets beregningskerne (app/src/core) på mange tilfælde."""
import tempfile, json, subprocess, sys, pathlib
import motor
from ark import ARK
MAP = {'N_s': 'u_Ns', 'N_p': 'u_Np', 'N_c': 'u_Nc', 'N_sp': 'u_Nsp', 'N_re': 'u_Nre', 'N_a': 'u_Na', 'N_cre': 'u_Ncre', 'V_s': 'u_Vs',
       'V_cp': 'u_Vcp', 'V_c': 'u_Vc', 'V_re': 'u_Vre', 'NV_s': 'u_NVs'}
BASIS = {it.name: float(it.expr) for it in ARK if it.kind == 'i'}
TILFAELDE = [
 {}, {'med_armering': 0}, {'arm_traek': 0}, {'arm_forsk': 0}, {'c': 1000000, 'arm_forsk': 0}, {'c': 1000000, 'med_armering': 0}, {'c': 90}, {'c': 90, 'med_armering': 0},
 {'revnet': 0}, {'revnet': 0, 'med_armering': 0}, {'n_bT': 2}, {'n_bT': 2, 'c_top': 30, 'x_T': 40}, {'d_sT': 10, 'n_bT': 2, 'x_T': 30, 'c_top': 30, 'krog_T': 0},
 {'N_Ed': 15, 'V_Ed': 35}, {'N_Ed': 45, 'V_Ed': 5}, {'N_Ed': 0, 'V_Ed': 30}, {'N_Ed': 30, 'V_Ed': 0}, {'h': 200}, {'h': 160, 'c': 120},
 {'f_ck': 20}, {'f_ck': 50, 'h_ef': 200, 'c': 200}, {'f_ck': 70, 'h_ef': 200}, {'afskalning_aaben': 1}, {'split_arm': 1, 'c': 70}, {'alpha_sus': 0.9, 'psi_0_sus': 0.72},
 {'foering_ingen': 0}, {'T_dyb': 120}, {'cd_T': 50}, {'h_ef': 100, 'c': 60, 'h': 150}, {'d': 20, 'd_nom': 20, 'A_s': 245, 'h_ef': 200, 'c': 200, 'N_Ed': 50, 'V_Ed': 30},
 {'f_uk': 400, 'f_yk': 240, 'A_s': 157}, {'f_uk': 1000, 'f_yk': 900}, {'n_bV': 2, 'd_sV': 12}, {'x_T': 120}, {'d_sT': 20}, {'f_yk_sV': 700},
 {'c': 700, 'h_ef': 100, 'N_Ed': 20, 'V_Ed': 20}, {'c': 1100, 'h_ef': 100, 'arm_forsk': 0}, {'gamma_inst': 1.4},
]
def koer_program(p):
    """Bundler programmets kerne med esbuild (npm install i repoets rod) og kører program.mjs."""
    rod = pathlib.Path(__file__).resolve().parent.parent
    ud = pathlib.Path(tempfile.gettempdir()) / 'mathcad-program.mjs'
    subprocess.run([str(rod / 'node_modules/.bin/esbuild'), str(rod / 'mathcad/program.mjs'), '--bundle', '--platform=node', '--format=esm', f'--outfile={ud}', '--log-level=error'], check=True)
    return subprocess.run(['node', str(ud), str(p)], capture_output=True, text=True, check=True).stdout

def kor():
    sc = [{**BASIS, **t} for t in TILFAELDE]
    p = pathlib.Path(tempfile.gettempdir()) / 'mathcad-sc.json'; p.write_text(json.dumps(sc))
    out = koer_program(p)
    mot = json.loads(out)
    daarlig = 0
    for t, s, m in zip(TILFAELDE, sc, mot):
        if m['fejl'] and not m['u']: print('SKIP', t, m['fejl'], '(programmet afviser modellen)'); continue
        e = motor.beregn(s)
        ark = {k: e[v] for k, v in MAP.items()}
        ark['NV'] = e['u_NV']; ark['max'] = e['u_max']
        pr = dict(m['u']); pr['NV'] = max(pr.get('NV_c', 0), pr.get('NV_re', 0)); pr['max'] = m.get('max', float('nan'))
        # programmet har kun N_re/N_a/N_cre/V_re med, når armeringen er aktiv; ellers 0
        diff = []
        for k in list(MAP) + ['NV', 'max']:
            a, b = ark[k], pr.get(k, 0)
            if abs(a - b) > 1e-6 * max(1, abs(b)) and not (a > 1e5 and b > 1e5): diff.append(f'{k}: ark {a:.5f} / program {b:.5f}')
        status = 'OK ' if not diff else 'AFV'
        if diff: daarlig += 1
        print(status, t, '| tilstand', m['tilstand'], m['fejl'], '| max', round(ark['max'], 4))
        for d in diff: print('      ', d)
    print('afvigende tilfælde:', daarlig, 'af', len(TILFAELDE))
    return daarlig
if __name__ == '__main__' and len(sys.argv) == 1: sys.exit(1 if kor() else 0)

def tilfaeldige(n=300, frø=7):
    import random
    r = random.Random(frø); ud = []
    for _ in range(n):
        c = r.choice([60, 80, 100, 150, 200, 300, 600, 1000000])
        t = {'h_ef': r.choice([80, 100, 125, 150, 200, 250]), 'h': r.choice([300, 350, 400]), 'c': c, 'f_ck': r.choice([20, 25, 30, 40, 50, 60]),
             'revnet': r.choice([0, 1]), 'N_Ed': r.choice([0, 10, 25, 40, 60]), 'V_Ed': r.choice([0, 10, 20, 35]), 'med_armering': r.choice([0, 1, 1]),
             'arm_traek': r.choice([0, 1]), 'arm_forsk': 0 if c > 5e5 else r.choice([0, 1]), 'n_bT': r.choice([1, 2]), 'd_sT': r.choice([8, 10, 12, 16]),
             'x_T': r.choice([30, 50, 80, 110]), 'c_top': r.choice([20, 30, 40, 60]), 'krog_T': r.choice([0, 1]), 'cd_T': r.choice([0, 0, 60]),
             'afskalning_aaben': r.choice([0, 1]), 'split_arm': r.choice([0, 1]), 'alpha_sus': r.choice([0, 0.5, 0.9]), 'foering_ingen': r.choice([0, 1]),
             'n_bV': r.choice([1, 2]), 'd_sV': r.choice([8, 10, 12]), 'T_dyb': r.choice([100, 150])}
        ud.append(t)
    return ud
if __name__ == '__main__' and len(sys.argv) > 1 and sys.argv[1] == 'fuzz':
    TILFAELDE[:] = tilfaeldige(); sys.exit(1 if kor() else 0)

// Kører programmets beregningskerne (app/src/core) på arkets inddata. Bruges af kontrol.py og build.py.
import { beregnProjekt } from '../app/src/core/beregn';
import { indlaesProjekt } from '../app/src/core/inddata';
import { standardModel } from '../app/src/core/indlaes';
import fs from 'node:fs';
const sc = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const ud = [];
for (const s of sc) {
  const i = s;
  const m = standardModel('2026-12-08');
  const bruger = true;
  Object.assign(m.anker, { k11: 2 / 3, type: 'indlimet', d: i.d, dnom: i.d_nom, gevind: true, As: i.A_s, hef: i.h_ef, staalklasse: 'bruger', fuk: i.f_uk, fyk: i.f_yk, duktil: true,
    d0: i.d_0, hefMin: i.h_ef_min, hefMax: i.h_ef_max, cmin: i.c_min, tauRkCr: i.tau_Rk_cr, tauRkUcr: i.tau_Rk_ucr, psi0Sus: i.psi_0_sus, kcrN: i.k_cr, kucrN: i.k_ucr,
    gammaInst: i.gamma_inst, psiC: (i.f_ck / 20) ** 0.1, k7: 1, k8: i.k_8, alphaSus: i.alpha_sus });
  Object.assign(m.beton, { klasse: 'C30/37', fck: i.f_ck, revnet: !!i.revnet, h: i.h, cnom: i.c_nom, kanter: { xNeg: i.c < 1e5 ? i.c : null, xPos: null, yNeg: null, yPos: null } });
  Object.assign(m.beton.armering, { afskalning: i.afskalning_aaben ? 'aaben' : 'taet', splitArmering: !!i.split_arm, kantarmering: 'ingen' });
  Object.assign(m.beton.armering.ankerarmeringTraek, { aktiv: !!(i.med_armering * i.arm_traek), diameter: i.d_sT, antalBoejler: i.n_bT, fyk: i.f_yk_sT, afstand: i.x_T, daeklagTop: i.c_top, krog: !!i.krog_T, eta1: i.eta_1, foering: i.foering_ingen ? 'ingen' : 'stoed', forankringsdybde: i.T_dyb, cd: i.cd_T > 0 ? i.cd_T : null });
  Object.assign(m.beton.armering.ankerarmeringForskydning, { aktiv: !!(i.med_armering * i.arm_forsk), type: 'boejle', diameter: i.d_sV, antalBoejler: i.n_bV, fyk: i.f_yk_sV, es: null, daekToAkse: i.c_V, kant: null, krog: true });
  Object.assign(m.plade, { bx: 200, by: 200, t: i.t_pl, hulfrigang: 'normal', afstandTilBeton: 0, mellemlaeg: 'ingen', indspaending: 'fri' });
  m.opstilling = { type: '1', anker: [{ id: 1, x: 0, y: 0, slids: null }] };
  m.laster = [{ navn: 'LK1', N: i.N_Ed * 1e3, Vx: -i.V_Ed * 1e3, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: i.alpha_sus }];
  m.indstillinger.gamma3 = 1; m.anker.k11 = 2 / 3;
  const n = indlaesProjekt(m);
  const r = beregnProjekt(n.model);
  const k = r.kombinationer[0];
  const o = { tilstand: r.tilstand, fejl: [...n.diagnostik, ...r.diagnostik].filter(d => d.niveau === 'fejl').map(d => d.kode + ':' + d.felt), u: {} };
  if (k) { for (const b of k.resultat.brudformer) o.u[b.id] = b.relevant && b.udnyttelse != null ? b.udnyttelse : 0; o.max = k.maksUdnyttelse; }
  ud.push(o);
}
console.log(JSON.stringify(ud));

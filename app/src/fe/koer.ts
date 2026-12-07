// Samler FE-beregningen for en lastkombination: bygger inddata, kører kernen og sammenligner med håndberegningen.
import type { ProjektResultat } from '../core/beregn';
import { byggFe, SOLVER_VALG, type FeBygning, type FeIndstilling } from './byg';
import { koerFE, type FeResultat, type FeValg } from './kerne';

type Model = Record<string, any>;

export interface FeSammenligning {
  /** FE-udnyttelse = γMc/λ (λ er beregnet med de valgte materialestyrker uden partialkoefficient). */
  etaFe: number; lambda: number; gammaMc: number;
  /** Håndberegningens største udnyttelse og styrende brudform for samme kombination. */
  etaHaand: number; brudformHaand: string | null;
  /** Forhold FE-kapacitet / håndberegnet karakteristisk kapacitet for den styrende betonbrudform (hvis relevant). */
  kapacitetsForhold: number | null;
}
export interface FeKoersel {
  nogle: string; kombinationIndex: number; kombinationNavn: string;
  bygning: FeBygning; resultat: FeResultat; sammenligning: FeSammenligning; ind: FeIndstilling; tidspunkt: string;
}

/** Nøgle, der ændres, når modellen, kombinationen eller indstillingerne ændres (så et gammelt FE-resultat kan genkendes som forældet). */
export const feNoegle = (m: Model, kombinationIndex: number, ind: FeIndstilling): string => JSON.stringify([m, kombinationIndex, ind]);

export async function koerFeProjekt(m: Model, r: ProjektResultat, kombinationIndex: number, ind: FeIndstilling, valg: FeValg = {}): Promise<FeKoersel> {
  const k = r.kombinationer[kombinationIndex];
  if (!k) throw new Error('Ingen lastkombination at beregne');
  const bygning = byggFe(m, k.resultat, r.fck, r.Ec, ind, k.navn);
  const resultat = await koerFE(bygning.input, { maxSekunder: ind.maxSekunder, ...SOLVER_VALG[ind.net], ...valg });
  const eta = bygning.gammaMc / resultat.lambda;
  const styr = k.resultat.brudformer.find((b) => b.id === k.styrendeBrudform && b.relevant);
  const betonId = ['N_c', 'N_sp', 'N_cb', 'V_cb', 'V_cp', 'V_c', 'N_p', 'N_re', 'N_a', 'N_cre', 'V_re', 'V_a'];
  const ref = styr && betonId.includes(styr.id) && styr.Rk > 0 && styr.Ed > 0 ? styr : null;
  return {
    nogle: feNoegle(m, kombinationIndex, ind), kombinationIndex, kombinationNavn: k.navn, bygning, resultat,
    sammenligning: {
      etaFe: eta, lambda: resultat.lambda, gammaMc: bygning.gammaMc, etaHaand: k.maksUdnyttelse, brudformHaand: k.styrendeBrudform,
      kapacitetsForhold: ref ? (resultat.lambda * ref.Ed) / ref.Rk : null,
    },
    ind, tidspunkt: new Date().toISOString(),
  };
}

// Valgfri FE-beregning af ankre i beton (ikke en normmetode; normens håndformler er stadig standard).
// Model: 3D-net af hex8-elementer (beton), ankre som bjælkeelementer, armering som stangelementer, begge koblet til betonen
// med fjedre (vedhæftning i aksen, stiv på tværs), og et revnemateriale efter "sekventielt lineær analyse" (saw-tooth, Rots):
// i hvert trin løses ét lineært problem, det kritiske element (eller de nærmeste) får en ny, lavere sekant-stivhed
// efter et blødgørende arbejdsdiagram, og lastfaktoren λ, der netop bringer det til brud, registreres. Kapaciteten er maksimum af λ.
// Enheder: N, mm, MPa. z er opad; betonoverfladen er z = 0. Ingen DOM; kører i hovedtråden med async-pauser.

export type P3 = [number, number, number];

export interface FeMateriale {
  /** Betonens E-modul, tryk- og trækstyrke (MPa), brudenergi Gf (N/mm) og tværkontraktion. */
  Ec: number; fc: number; ft: number; Gf: number; nu: number;
  /** Armeringens flydespænding og E-modul. */
  fy: number; Es: number;
  /** Vedhæftningsstyrke for ribbet armering (MPa) og slip ved maksimal vedhæftning (mm). */
  tauBar: number; slipBar: number;
}
export interface FeAnker {
  id: number; x: number; y: number;
  /** Nederste punkt (z < 0) og øverste punkt (z ≥ 0; lastens angrebspunkt). */
  zBund: number; zTop: number;
  /** Stålareal (mm²) bruges til stivhed; d til vedhæftningsomkreds. */
  As: number; d: number;
  /** Indstøbt anker: hoved (radius, tykkelse) bærer i tryk mod betonen. Indlimet: vedhæftning tauMax (MPa) langs hele længden. */
  hoved: { r: number; t: number } | null; tauMax: number | null; slipAnker: number;
  /** Last i N: [Fx, Fy, Fz] (Fz > 0 = træk ud af betonen). */
  last: P3;
  /** Drejning om x og y holdes fast i toppen (fuld indspænding i pladen). */
  indspaendt: boolean;
}
export interface FeStang { fra: P3; til: P3; d: number; gruppe: number }
export interface FeInput {
  blok: { x0: number; x1: number; y0: number; y1: number; z0: number };
  /** Frie sider (kanter); de øvrige sider er afskårne og lejet med glidende understøtning i normalretningen. */
  frie: { xNeg: boolean; xPos: boolean; yNeg: boolean; yPos: boolean };
  ankre: FeAnker[];
  stang: FeStang[];
  /** Trykket under pladen: resultant (N) fordelt over polygonen (plan, mm). */
  tryk: { C: number; polygon: [number, number][] } | null;
  mat: FeMateriale;
  /** Ønsket elementstørrelse (mm). */
  maal: number;
  /** Forhold mellem grov og fin celle uden for zonen omkring ankrene (standard 2,2). */
  grovFaktor?: number;
  /** Intern længde ℓ (mm) for ikke-lokal middelværdi af trækspændingen ved revnedannelse (standard 50 mm ≈ 3 · største tilslag). */
  ellKarakt?: number;
  /** Lodret understøtning: 'bund' = hele undersiden; 'top' = overfladen uden for en ring med radius ringR om ankrene (som i en prøvningsramme, når nettolasten er træk). */
  stoette?: 'bund' | 'top'; ringR?: number;
  /** Afskåret side, hvor den vandrette reaktion optages (fastholder begge vandrette retninger); null = kun tre støttepunkter. */
  lateral?: 'x+' | 'x-' | 'y+' | 'y-' | null;
}
export interface FeValg {
  maxTrin?: number; tolerance?: number; cgTol?: number; maxSekunder?: number; tandAntal?: number;
  fremdrift?: (r: { trin: number; lambda: number; peak: number; sekunder: number }) => void;
  /** Kaldes af og til; returnér true for at afbryde. */
  afbryd?: () => boolean;
  /** Mellem-pauser så brugerfladen kan tegne (kaldes asynkront). */
  pause?: () => Promise<void>;
}
export interface FeKurvePkt { lambda: number; u: number }
export interface FeStangResultat { fra: P3; til: P3; gruppe: number; udnyttelse: number; flyder: boolean }
export interface FeResultat {
  /** Største lastfaktor λ (belastning = λ · de påførte laster). */
  lambda: number;
  kurve: FeKurvePkt[];
  net: { nx: number; ny: number; nz: number; xs: number[]; ys: number[]; zs: number[]; elementer: number; frihedsgrader: number; fin: number };
  /** Skade 0–1 pr. element (1 − stivhedsfaktor) ved maksimum (indeks i + nx·(j + ny·k)). */
  skade: Float32Array;
  stang: FeStangResultat[];
  /** Andel af vedhæftningsfjedrene, der har sluppet ved maksimum. */
  vedhaeftningSluppet: { anker: number; stang: number };
  /** Største hovedtrækspænding i % af ft og største trykudnyttelse i betonen i det sidste, lineære trin. */
  trin: number; sekunder: number;
  /** Skadeomfang omkring hvert anker ved maksimum. */
  skadeAnker: { id: number; dybde: number; radius: number; naarKant: boolean }[];
  /** Ankerkræfter (N) ved maksimum, aksial og tværgående, pr. anker. */
  ankerKraft: { id: number; aksial: number; tvaer: number }[];
  stop: 'maksimum-overskredet' | 'ingen-kapacitet-tilbage' | 'trin-graense' | 'tid' | 'afbrudt' | 'mekanisme';
  advarsler: string[];
  /** λ i første trin (første revne) og om resultatet er pålideligt: falsk, hvis kapaciteten stiger uden grænse efter første revne (nettet for groft til at danne en brudflade) eller maksimum ikke er nået. */
  forsteRevne: number; paalidelig: boolean;
  /** Antal lineære løsninger og CG-iterationer i alt. */
  loesninger: number; iterationer: number;
}

// ---------------------------------------------------------------- hex8

const OX = [0, 1, 1, 0, 0, 1, 1, 0], OY = [0, 0, 1, 1, 0, 0, 1, 1], OZ = [0, 0, 0, 0, 1, 1, 1, 1];
const SX = OX.map((v) => 2 * v - 1), SY = OY.map((v) => 2 * v - 1), SZ = OZ.map((v) => 2 * v - 1);

function bMatrix(dx: number, dy: number, dz: number, xi: number, eta: number, zeta: number): Float64Array {
  const B = new Float64Array(6 * 24);
  for (let a = 0; a < 8; a++) {
    const nx = (SX[a]! * (1 + SY[a]! * eta) * (1 + SZ[a]! * zeta)) / 8 * (2 / dx);
    const ny = (SY[a]! * (1 + SX[a]! * xi) * (1 + SZ[a]! * zeta)) / 8 * (2 / dy);
    const nz = (SZ[a]! * (1 + SX[a]! * xi) * (1 + SY[a]! * eta)) / 8 * (2 / dz);
    const c = 3 * a;
    B[0 * 24 + c] = nx; B[1 * 24 + c + 1] = ny; B[2 * 24 + c + 2] = nz;
    B[3 * 24 + c] = ny; B[3 * 24 + c + 1] = nx;
    B[4 * 24 + c + 1] = nz; B[4 * 24 + c + 2] = ny;
    B[5 * 24 + c] = nz; B[5 * 24 + c + 2] = nx;
  }
  return B;
}
function dMatrix(nu: number): Float64Array {
  const l = nu / ((1 + nu) * (1 - 2 * nu)), mu = 1 / (2 * (1 + nu));
  const D = new Float64Array(36);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[i * 6 + j] = l + (i === j ? 2 * mu : 0);
  D[3 * 6 + 3] = D[4 * 6 + 4] = D[5 * 6 + 5] = mu;
  return D;
}
/** Elementstivhed for E = 1 (2×2×2 Gauss). */
export function hexStivhed(dx: number, dy: number, dz: number, nu: number): Float64Array {
  const K = new Float64Array(576), D = dMatrix(nu), g = 1 / Math.sqrt(3), w = (dx * dy * dz) / 8;
  const DB = new Float64Array(6 * 24);
  for (const xi of [-g, g]) for (const eta of [-g, g]) for (const ze of [-g, g]) {
    const B = bMatrix(dx, dy, dz, xi, eta, ze);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 24; j++) { let s = 0; for (let k = 0; k < 6; k++) s += D[i * 6 + k]! * B[k * 24 + j]!; DB[i * 24 + j] = s; }
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) { let s = 0; for (let k = 0; k < 6; k++) s += B[k * 24 + i]! * DB[k * 24 + j]!; K[i * 24 + j]! += w * s; }
  }
  return K;
}

// ---------------------------------------------------------------- materialemodel

export interface Trappe { f: Float64Array; s: Float64Array; antal: number }
/** Blødgørende træk: lineær afløbsgren til εu = 2Gf/(ft·h); n tænder; f = sekantfaktor, s = spænding ved tandens ende (MPa). */
export function traekTrappe(m: FeMateriale, h: number, n: number): { trappe: Trappe; epsU: number; groft: boolean } {
  const e0 = m.ft / m.Ec;
  let epsU = (2 * m.Gf) / (m.ft * h), groft = false;
  if (epsU < 1.5 * e0) { epsU = 1.5 * e0; groft = true; }
  const f = new Float64Array(n + 1), s = new Float64Array(n + 1);
  f[0] = 1; s[0] = m.ft;
  for (let k = 1; k < n; k++) {
    const eps = e0 + (k / n) * (epsU - e0), sig = m.ft * (1 - k / n);
    f[k] = sig / eps / m.Ec; s[k] = sig;
  }
  f[n] = DOED; s[n] = Infinity;
  return { trappe: { f, s, antal: n }, epsU, groft };
}
const DOED = 1e-3;
const TRYK_F = [1, 0.5, 0.25, 0.1, 1e-3], TRYK_K = [1, 1, 0.9, 0.8, Infinity];

// ---------------------------------------------------------------- systemet

interface Lille { dof: Int32Array; K: Float64Array; n: number; faktor: number }
interface Led {
  p: number; cn: Int32Array; w: Float64Array; R: Float64Array;
  ka: number; kt: number;
  /** Trin for vedhæftningen: stivhed og slipgrænse pr. trin. */
  kaTrin: number[]; slipGraense: number[]; trin: number; art: 'anker' | 'stang' | 'hoved';
  /** Gruppe af leddet (til ankre: indeks). */
  ref: number;
}

/** Celleindeks og lokal koordinat (0–1) af v i de voksende linjer a. */
function finds(a: number[], v: number): [number, number] {
  const n = a.length - 1;
  if (v <= a[0]!) return [0, 0];
  if (v >= a[n]!) return [n - 1, 1];
  let lo = 0, hi = n;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (a[mid]! <= v) lo = mid; else hi = mid; }
  return [lo, (v - a[lo]!) / (a[lo + 1]! - a[lo]!)];
}
/** Linjer fra a til b med fin celle sf i zonerne og grov celle sc ellers (glidende overgang). */
export function linjer(a: number, b: number, sf: number, sc: number, zoner: [number, number][]): number[] {
  const fin = (p: number) => zoner.some(([z0, z1]) => p >= z0 - 1e-9 && p <= z1 + 1e-9);
  const pts = [a];
  let p = a, sz = sf;
  while (p < b - 1e-9) {
    const maal = fin(p + 0.5 * sf) ? sf : sc;
    sz = maal > sz ? Math.min(maal, sz * 1.5) : maal;
    p = Math.min(b, p + sz); pts.push(p);
  }
  // fordel resten, så sidste celle ikke bliver for lille
  const n = pts.length - 1;
  if (n >= 2 && pts[n]! - pts[n - 1]! < 0.4 * sf) pts.splice(n - 1, 1);
  const f = (b - a) / (pts[pts.length - 1]! - a);
  return pts.map((v) => a + (v - a) * f);
}
/** Sørger for en net-linje ved v (flytter nærmeste linje, hvis den er tæt på; ellers indsættes en ny). */
export function tving(l: number[], v: number, tol: number): void {
  if (v <= l[0]! + 1e-9 || v >= l[l.length - 1]! - 1e-9) return;
  let bi = 0;
  for (let i = 1; i < l.length; i++) if (Math.abs(l[i]! - v) < Math.abs(l[bi]! - v)) bi = i;
  if (Math.abs(l[bi]! - v) < 1e-6) return;
  if (Math.abs(l[bi]! - v) < tol && bi > 0 && bi < l.length - 1) l[bi] = v;
  else { l.push(v); l.sort((a, b) => a - b); }
}
interface Klasse { Ke: Float64Array; Bc: Float64Array; h: number; dx: number; dy: number; dz: number }
class System {
  nx = 0; ny = 0; nz = 0; xs: number[] = []; ys: number[] = []; zs: number[] = [];
  nKnude = 0; nE = 0; nDof = 0; nC = 0;
  klasser: Klasse[] = []; eKlasse!: Uint16Array; D!: Float64Array;
  enode!: Int32Array;
  fe!: Float64Array;
  Ec = 0;
  lille: Lille[] = [];
  led: Led[] = [];
  fast!: Uint8Array;
  diag!: Float64Array;
  private ue = new Float64Array(24); private ye = new Float64Array(24);

  knude(i: number, j: number, k: number): number { return i + (this.nx + 1) * (j + (this.ny + 1) * k); }

  /** Bilineære formfunktioner i et punkt (afkortet til blokken). */
  vaegte(x: number, y: number, z: number): { cn: Int32Array; w: Float64Array } {
    const [i, fx] = finds(this.xs, x), [j, fy] = finds(this.ys, y), [k, fz] = finds(this.zs, z);
    const xi = 2 * fx - 1, eta = 2 * fy - 1, ze = 2 * fz - 1;
    const cn = new Int32Array(8), w = new Float64Array(8);
    for (let a = 0; a < 8; a++) { cn[a] = this.knude(i + OX[a]!, j + OY[a]!, k + OZ[a]!); w[a] = ((1 + SX[a]! * xi) * (1 + SY[a]! * eta) * (1 + SZ[a]! * ze)) / 8; }
    return { cn, w };
  }

  apply(x: Float64Array, y: Float64Array): void {
    y.fill(0);
    const { enode, fe, ue, ye, eKlasse, klasser } = this;
    const sc = this.Ec;
    for (let e = 0; e < this.nE; e++) {
      const f = fe[e]! * sc, Ke0 = klasser[eKlasse[e]!]!.Ke;
      for (let a = 0; a < 8; a++) { const b = 3 * enode[8 * e + a]!; ue[3 * a] = x[b]!; ue[3 * a + 1] = x[b + 1]!; ue[3 * a + 2] = x[b + 2]!; }
      for (let i = 0; i < 24; i++) { let s = 0; const r = i * 24; for (let j = 0; j < 24; j++) s += Ke0[r + j]! * ue[j]!; ye[i] = s * f; }
      for (let a = 0; a < 8; a++) { const b = 3 * enode[8 * e + a]!; y[b]! += ye[3 * a]!; y[b + 1]! += ye[3 * a + 1]!; y[b + 2]! += ye[3 * a + 2]!; }
    }
    for (const L of this.lille) {
      const n = L.n, d = L.dof, K = L.K, f = L.faktor;
      for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += K[i * n + j]! * x[d[j]!]!; y[d[i]!]! += s * f; }
    }
    for (const L of this.led) {
      const p = L.p, R = L.R;
      let dxv = x[p]!, dyv = x[p + 1]!, dzv = x[p + 2]!;
      for (let a = 0; a < L.cn.length; a++) { const b = 3 * L.cn[a]!, w = L.w[a]!; dxv -= w * x[b]!; dyv -= w * x[b + 1]!; dzv -= w * x[b + 2]!; }
      const l0 = R[0]! * dxv + R[1]! * dyv + R[2]! * dzv, l1 = R[3]! * dxv + R[4]! * dyv + R[5]! * dzv, l2 = R[6]! * dxv + R[7]! * dyv + R[8]! * dzv;
      const f0 = L.ka * l0, f1 = L.kt * l1, f2 = L.kt * l2;
      const fx = R[0]! * f0 + R[3]! * f1 + R[6]! * f2, fy = R[1]! * f0 + R[4]! * f1 + R[7]! * f2, fz = R[2]! * f0 + R[5]! * f1 + R[8]! * f2;
      y[p]! += fx; y[p + 1]! += fy; y[p + 2]! += fz;
      for (let a = 0; a < L.cn.length; a++) { const b = 3 * L.cn[a]!, w = L.w[a]!; y[b]! -= w * fx; y[b + 1]! -= w * fy; y[b + 2]! -= w * fz; }
    }
    const fast = this.fast;
    for (let i = 0; i < this.nDof; i++) if (fast[i]) y[i] = 0;
  }

  bygDiagonal(): void {
    const d = this.diag;
    d.fill(0);
    const { enode, fe, eKlasse, klasser } = this;
    for (let e = 0; e < this.nE; e++) {
      const f = fe[e]! * this.Ec, Ke0 = klasser[eKlasse[e]!]!.Ke;
      for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) d[3 * enode[8 * e + a]! + c]! += f * Ke0[(3 * a + c) * 25]!;
    }
    for (const L of this.lille) for (let i = 0; i < L.n; i++) d[L.dof[i]!]! += L.faktor * L.K[i * L.n + i]!;
    for (const L of this.led) {
      const R = L.R;
      for (let c = 0; c < 3; c++) {
        const k = L.ka * R[c]! * R[c]! + L.kt * (R[3 + c]! * R[3 + c]! + R[6 + c]! * R[6 + c]!);
        d[L.p + c]! += k;
        for (let a = 0; a < L.cn.length; a++) d[3 * L.cn[a]! + c]! += L.w[a]! * L.w[a]! * k;
      }
    }
    for (let i = 0; i < this.nDof; i++) if (!(d[i]! > 1e-12) || this.fast[i]) d[i] = 1;
  }
}

/** Forkonditioneret konjugeret gradient med Jacobi; varmstart fra x. Returnerer antal iterationer. */
function pcg(S: System, b: Float64Array, x: Float64Array, tol: number, maxIt: number): { it: number; rel: number } {
  const n = S.nDof, r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n);
  const fast = S.fast, d = S.diag;
  for (let i = 0; i < n; i++) if (fast[i]) x[i] = 0;
  S.apply(x, q);
  let bn = 0;
  for (let i = 0; i < n; i++) { r[i] = fast[i] ? 0 : b[i]! - q[i]!; bn += (fast[i] ? 0 : b[i]!) ** 2; }
  bn = Math.sqrt(bn) || 1;
  let rz = 0;
  for (let i = 0; i < n; i++) { z[i] = r[i]! / d[i]!; p[i] = z[i]!; rz += r[i]! * z[i]!; }
  let it = 0, rn = Math.sqrt(r.reduce((s, v) => s + v * v, 0));
  while (rn / bn > tol && it < maxIt) {
    S.apply(p, q);
    let pq = 0;
    for (let i = 0; i < n; i++) pq += p[i]! * q[i]!;
    if (!(pq > 0)) break;
    const al = rz / pq;
    let rr = 0;
    for (let i = 0; i < n; i++) { x[i]! += al * p[i]!; r[i]! -= al * q[i]!; rr += r[i]! * r[i]!; }
    rn = Math.sqrt(rr);
    let rzN = 0;
    for (let i = 0; i < n; i++) { z[i] = r[i]! / d[i]!; rzN += r[i]! * z[i]!; }
    const be = rzN / rz; rz = rzN;
    for (let i = 0; i < n; i++) p[i] = z[i]! + be * p[i]!;
    it++;
  }
  return { it, rel: rn / bn };
}

// ---------------------------------------------------------------- bjælke og stang

/** Timoshenko-bjælke langs z (12 frihedsgrader: u v w θx θy θz i begge ender). */
export function bjaelkeStivhed(E: number, A: number, L: number): Float64Array {
  const d = Math.sqrt((4 * A) / Math.PI), I = (Math.PI * d ** 4) / 64, G = E / 2.6, J = 2 * I;
  const phi = (12 * E * I) / (0.9 * G * A * L * L), c = (E * I) / (L ** 3 * (1 + phi));
  const K = new Float64Array(144);
  const s = (i: number, j: number, v: number) => { K[i * 12 + j]! += v; };
  // aksial (w: 2, 8) og vridning (θz: 5, 11)
  for (const [i, j, v] of [[2, 2, 1], [2, 8, -1], [8, 2, -1], [8, 8, 1]] as const) s(i, j, (E * A / L) * v);
  for (const [i, j, v] of [[5, 5, 1], [5, 11, -1], [11, 5, -1], [11, 11, 1]] as const) s(i, j, (G * J / L) * v);
  const M = [[12, 6 * L, -12, 6 * L], [6 * L, (4 + phi) * L * L, -6 * L, (2 - phi) * L * L], [-12, -6 * L, 12, -6 * L], [6 * L, (2 - phi) * L * L, -6 * L, (4 + phi) * L * L]];
  const xz = [0, 4, 6, 10], yz = [1, 3, 7, 9];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
    s(xz[a]!, xz[b]!, c * M[a]![b]!);
    const sg = (a % 2 === 1 ? -1 : 1) * (b % 2 === 1 ? -1 : 1);
    s(yz[a]!, yz[b]!, c * sg * M[a]![b]!);
  }
  return K;
}
function stangStivhed(EA: number, L: number, e: P3): Float64Array {
  const K = new Float64Array(36), k = EA / L;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const v = k * e[i]! * e[j]!;
    K[i * 6 + j]! += v; K[(i + 3) * 6 + j + 3]! += v; K[i * 6 + j + 3]! -= v; K[(i + 3) * 6 + j]! -= v;
  }
  return K;
}

// ---------------------------------------------------------------- opbygning

interface Bygget {
  S: System; F: Float64Array; ankerNode: { a: number; p: number; z: number }[][];
  stangDele: { stang: number; l: Lille; led: Led[]; gruppe: number; fra: P3; til: P3; e: P3 }[];
  nStangLed: number;
  advarsler: string[];
}

function ortonormal(e: P3): [P3, P3] {
  const h: P3 = Math.abs(e[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let t1: P3 = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]];
  const n = Math.hypot(...t1); t1 = [t1[0] / n, t1[1] / n, t1[2] / n];
  const t2: P3 = [e[1] * t1[2] - e[2] * t1[1], e[2] * t1[0] - e[0] * t1[2], e[0] * t1[1] - e[1] * t1[0]];
  return [t1, t2];
}

function bygModel(inp: FeInput): Bygget {
  const advarsler: string[] = [];
  const S = new System(), b = inp.blok, m = inp.mat;
  // topfladen er z = 0. Fint net omkring ankrene (og mod frie kanter), grovere andre steder.
  const sf = Math.max(5, inp.maal), sc = inp.grovFaktor != null ? sf * inp.grovFaktor : 2.2 * sf;
  const hefMax = Math.max(50, ...inp.ankre.map((A) => -A.zBund));
  const R = 1.7 * hefMax + 30;
  const zonerX: [number, number][] = [], zonerY: [number, number][] = [];
  for (const A of inp.ankre) {
    zonerX.push([A.x - R, A.x + R]); zonerY.push([A.y - R, A.y + R]);
    if (inp.frie.xNeg) zonerX.push([b.x0, A.x]); if (inp.frie.xPos) zonerX.push([A.x, b.x1]);
    if (inp.frie.yNeg) zonerY.push([b.y0, A.y]); if (inp.frie.yPos) zonerY.push([A.y, b.y1]);
  }
  if (inp.tryk) for (const [px, py] of inp.tryk.polygon) { zonerX.push([px - 0.5 * R, px + 0.5 * R]); zonerY.push([py - 0.5 * R, py + 0.5 * R]); }
  const zMin = Math.max(b.z0, -hefMax - 0.8 * hefMax - 20);
  S.xs = linjer(b.x0, b.x1, sf, sc, zonerX); S.ys = linjer(b.y0, b.y1, sf, sc, zonerY);
  // z: grov nedefra, fin fra zMin og op (opbygges oppefra, så toppen har den fine celle)
  S.zs = linjer(0, -b.z0, sf, sc, [[0, -zMin]]).map((v) => -v).reverse();
  for (const A of inp.ankre) { tving(S.xs, A.x, 0.45 * sf); tving(S.ys, A.y, 0.45 * sf); if (A.hoved) tving(S.zs, A.zBund + A.hoved.t, 0.45 * sf); }
  S.nx = S.xs.length - 1; S.ny = S.ys.length - 1; S.nz = S.zs.length - 1;
  // ankerhovedets trykflade: knuderne i hovedets plan under dets overside dubleres, så betonen over hovedet (og kun den) belastes
  const dup = new Map<number, number>(), dupAnker: number[][] = [];
  let nKn = (S.nx + 1) * (S.ny + 1) * (S.nz + 1);
  for (const A of inp.ankre) {
    const liste: number[] = [];
    if (A.hoved) {
      let kh = 0; for (let k = 1; k <= S.nz; k++) if (Math.abs(S.zs[k]! - (A.zBund + A.hoved.t)) < Math.abs(S.zs[kh]! - (A.zBund + A.hoved.t))) kh = k;
      const rr = Math.max(A.hoved.r, 1.45 * sf) + 1e-6; // mindst 3×3 knuder, så trykket ikke samles i ét knudepunkt
      for (let j = 0; j <= S.ny; j++) for (let i = 0; i <= S.nx; i++) if (Math.hypot(S.xs[i]! - A.x, S.ys[j]! - A.y) <= rr) { const n0 = S.knude(i, j, kh); dup.set(n0, nKn); liste.push(nKn++); }
      if (!liste.length) advarsler.push(`Ankerhovedet på anker ${A.id} ligger ikke på et netpunkt; anker ${A.id} er ikke modelleret med hoved.`);
    }
    dupAnker.push(liste);
  }
  S.nKnude = nKn; S.nE = S.nx * S.ny * S.nz; S.nC = 3 * S.nKnude; S.Ec = m.Ec;
  S.D = dMatrix(m.nu);
  S.enode = new Int32Array(8 * S.nE); S.fe = new Float64Array(S.nE).fill(1); S.eKlasse = new Uint16Array(S.nE);
  const kls = new Map<string, number>();
  for (let k = 0; k < S.nz; k++) for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) {
    const e = i + S.nx * (j + S.ny * k);
    for (let a = 0; a < 8; a++) { const n0 = S.knude(i + OX[a]!, j + OY[a]!, k + OZ[a]!); S.enode[8 * e + a] = OZ[a] === 0 && dup.has(n0) ? dup.get(n0)! : n0; }
    const dx = S.xs[i + 1]! - S.xs[i]!, dy = S.ys[j + 1]! - S.ys[j]!, dz = S.zs[k + 1]! - S.zs[k]!;
    const key = `${dx.toFixed(3)}|${dy.toFixed(3)}|${dz.toFixed(3)}`;
    let c = kls.get(key);
    if (c == null) { c = S.klasser.length; kls.set(key, c); S.klasser.push({ Ke: hexStivhed(dx, dy, dz, m.nu), Bc: bMatrix(dx, dy, dz, 0, 0, 0), h: Math.cbrt(dx * dy * dz), dx, dy, dz }); }
    S.eKlasse[e] = c;
  }
  const dzFin = Math.min(...S.klasser.map((k) => k.dz)), dzMin = dzFin;
  // frihedsgrader: beton | ankerknuder (6) | stangknuder (3)
  let nd = S.nC;
  const ankerNode: Bygget['ankerNode'] = [];
  const knudeZ: number[] = S.zs;
  for (const A of inp.ankre) {
    const zs = [A.zBund, ...knudeZ.filter((z) => z > A.zBund + 0.2 * dzMin && z < -0.2 * dzMin), 0];
    if (A.zTop > 0.5) zs.push(A.zTop);
    ankerNode.push(zs.map((z) => { const o = { a: ankerNode.length, p: nd, z }; nd += 6; return o; }));
  }
  const stangDele: Bygget['stangDele'] = [];
  type Del = { fra: P3; til: P3; gruppe: number; d: number; stang: number };
  const dele: Del[] = [];
  inp.stang.forEach((st, si) => {
    const L = Math.hypot(st.til[0] - st.fra[0], st.til[1] - st.fra[1], st.til[2] - st.fra[2]);
    if (L < 1e-6) return;
    const n = Math.max(1, Math.round(L / dzFin));
    for (let i = 0; i < n; i++) {
      const f = (t: number): P3 => [st.fra[0] + (st.til[0] - st.fra[0]) * t, st.fra[1] + (st.til[1] - st.fra[1]) * t, st.fra[2] + (st.til[2] - st.fra[2]) * t];
      dele.push({ fra: f(i / n), til: f((i + 1) / n), gruppe: st.gruppe, d: st.d, stang: si });
    }
  });
  // knuder for stænger: ét sæt pr. del-ende (ikke delt mellem stænger; hver stang er en kæde)
  const kaede = new Map<number, number>();
  const nodeFor = (si: number, key: string, map: Map<string, number>): number => { const v = map.get(key); if (v != null) return v; const p = nd; nd += 3; map.set(key, p); return p; };
  const kortPerStang = new Map<number, Map<string, number>>();
  void kaede;
  const nodeKey = (p: P3) => `${p[0].toFixed(3)}|${p[1].toFixed(3)}|${p[2].toFixed(3)}`;
  const delPunkter = dele.map((dl) => {
    let mp = kortPerStang.get(dl.stang); if (!mp) { mp = new Map(); kortPerStang.set(dl.stang, mp); }
    return [nodeFor(dl.stang, nodeKey(dl.fra), mp), nodeFor(dl.stang, nodeKey(dl.til), mp)] as const;
  });
  S.nDof = nd;
  S.fast = new Uint8Array(nd); S.diag = new Float64Array(nd);
  // randbetingelser: lodret understøtning (bund eller en ring på overfladen), vandret reaktion kun på én afskåret side i forskydningens retning;
  // alle andre sider er frie, så radiale trækspændinger omkring en brudkegle ikke kan forhindres af kunstige understøtninger
  const fixDof = (n: number, c: number) => { S.fast[3 * n + c] = 1; };
  const lat = inp.lateral ?? null;
  const ringR = (() => {
    if (inp.stoette !== 'top') return 0;
    let dmax = 0;
    for (let j = 0; j <= S.ny; j++) for (let i = 0; i <= S.nx; i++) dmax = Math.max(dmax, Math.min(...inp.ankre.map((A) => Math.hypot(A.x - S.xs[i]!, A.y - S.ys[j]!))));
    return Math.min(inp.ringR ?? 2 * hefMax, 0.85 * dmax);
  })();
  for (let k = 0; k <= S.nz; k++) for (let j = 0; j <= S.ny; j++) for (let i = 0; i <= S.nx; i++) {
    const n = S.knude(i, j, k);
    if (k === 0 && inp.stoette !== 'top') fixDof(n, 2);
    if (k === S.nz && inp.stoette === 'top') {
      const x = S.xs[i]!, y = S.ys[j]!, dmin = Math.min(...inp.ankre.map((A) => Math.hypot(A.x - x, A.y - y)));
      if (dmin >= ringR) fixDof(n, 2);
    }
    if ((lat === 'x+' && i === S.nx) || (lat === 'x-' && i === 0) || (lat === 'y+' && j === S.ny) || (lat === 'y-' && j === 0)) { fixDof(n, 0); fixDof(n, 1); }
  }
  if (!lat) { fixDof(S.knude(0, 0, 0), 0); fixDof(S.knude(0, 0, 0), 1); fixDof(S.knude(S.nx, 0, 0), 1); }

  const F = new Float64Array(nd);
  const Ea = 210000;
  // ankre
  inp.ankre.forEach((A, ai) => {
    const nodes = ankerNode[ai]!;
    for (let q = 0; q + 1 < nodes.length; q++) {
      const n1 = nodes[q]!, n2 = nodes[q + 1]!, L = n2.z - n1.z;
      const dof = new Int32Array(12);
      for (let c = 0; c < 6; c++) { dof[c] = n1.p + c; dof[6 + c] = n2.p + c; }
      S.lille.push({ dof, K: bjaelkeStivhed(Ea, A.As, L), n: 12, faktor: 1 });
    }
    nodes.forEach((nd0, q) => { S.fast[nd0.p + 5] = 1; if (A.indspaendt && q === nodes.length - 1) { S.fast[nd0.p + 3] = 1; S.fast[nd0.p + 4] = 1; } });
    const R0 = new Float64Array([0, 0, 1, 1, 0, 0, 0, 1, 0]);
    // tværgående kontakt og eventuel vedhæftning i alle knuder i betonen
    nodes.forEach((n0, q) => {
      if (n0.z > 1e-6) return;
      const naboer = [nodes[q - 1], nodes[q + 1]].filter((v) => v && v.z <= 1e-6) as typeof nodes;
      let Lt = 0; for (const nb of naboer) Lt += Math.abs(nb.z - n0.z) / 2;
      if (Lt <= 0) return;
      const { cn, w } = S.vaegte(A.x, A.y, n0.z);
      const kt = 5 * m.Ec * Lt;
      const kaTrin: number[] = [0], slipG: number[] = [Infinity];
      if (A.tauMax != null && A.tauMax > 0) {
        const s1 = A.slipAnker, k0 = ((A.tauMax / s1) * Math.PI * A.d * Lt);
        kaTrin.length = 0; slipG.length = 0;
        kaTrin.push(k0, (0.4 * k0 * s1) / (3 * s1), 1e-3 * k0); slipG.push(s1, 3 * s1, Infinity);
      }
      S.led.push({ p: n0.p, cn, w, R: R0, ka: kaTrin[0]!, kt, kaTrin, slipGraense: slipG, trin: 0, art: 'anker', ref: ai });
    });
    // hoved: stiv kobling mellem ankerets nederste knude og de dublerede betonknuder i hovedets trykflade (kun betonen over hovedet belastes)
    if (A.hoved && dupAnker[ai]!.length) {
      const cn = Int32Array.from(dupAnker[ai]!), w = new Float64Array(cn.length).fill(1 / cn.length);
      const kHead = 20 * m.Ec * Math.max(dzFin, 2 * A.hoved.r);
      S.led.push({ p: nodes[0]!.p, cn, w, R: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), ka: kHead, kt: kHead, kaTrin: [kHead], slipGraense: [Infinity], trin: 0, art: 'hoved', ref: ai });
    }
    const top = nodes[nodes.length - 1]!;
    F[top.p]! += A.last[0]; F[top.p + 1]! += A.last[1]; F[top.p + 2]! += A.last[2];
  });
  // armering
  const tauStang = m.tauBar, s1 = m.slipBar;
  const nodeVist = new Set<number>();
  dele.forEach((dl, di) => {
    const dir: P3 = [dl.til[0] - dl.fra[0], dl.til[1] - dl.fra[1], dl.til[2] - dl.fra[2]];
    const L = Math.hypot(...dir), e: P3 = [dir[0] / L, dir[1] / L, dir[2] / L];
    const [p1, p2] = delPunkter[di]!;
    const dof = new Int32Array([p1, p1 + 1, p1 + 2, p2, p2 + 1, p2 + 2]);
    const A = (Math.PI * dl.d * dl.d) / 4;
    const lil: Lille = { dof, K: stangStivhed(m.Es * A, L, e), n: 6, faktor: 1 };
    S.lille.push(lil);
    const leder: Led[] = [];
    for (const [p, pt] of [[p1, dl.fra], [p2, dl.til]] as const) {
      const [t1, t2] = ortonormal(e), { cn, w } = S.vaegte(pt[0], pt[1], pt[2]);
      const Lt = L / 2;
      // fælles knude mellem to dele: ét led pr. del-ende (halv længde hver)
      const k0 = (tauStang / s1) * Math.PI * dl.d * Lt;
      const led: Led = { p, cn, w, R: new Float64Array([...e, ...t1, ...t2]), ka: k0, kt: 5 * m.Ec * Lt, kaTrin: [k0, (0.4 * k0 * s1) / (3 * s1), 1e-3 * k0], slipGraense: [s1, 3 * s1, Infinity], trin: 0, art: 'stang', ref: dl.stang };
      // knuder uden for betonen (usandsynligt) alligevel koblet til nærmeste punkt
      S.led.push(led); leder.push(led); nodeVist.add(p);
    }
    stangDele.push({ stang: dl.stang, l: lil, led: leder, gruppe: dl.gruppe, fra: dl.fra, til: dl.til, e });
  });
  // tryk under pladen: konstant tryk over polygonen (andel pr. celle ved punktprøver)
  if (inp.tryk && inp.tryk.C > 0 && inp.tryk.polygon.length >= 3) {
    const poly = inp.tryk.polygon;
    const inde = (x: number, y: number) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const kk = S.nz, vaegtCelle: { i: number; j: number; v: number }[] = [];
    let sum = 0;
    for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) {
      let hit = 0;
      for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) if (inde(S.xs[i]! + ((a + 0.5) / 4) * (S.xs[i + 1]! - S.xs[i]!), S.ys[j]! + ((c + 0.5) / 4) * (S.ys[j + 1]! - S.ys[j]!))) hit++;
      if (hit) { vaegtCelle.push({ i, j, v: hit / 16 }); sum += hit / 16; }
    }
    if (sum > 0) for (const c of vaegtCelle) {
      const f = (inp.tryk.C * c.v) / sum / 4;
      for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) F[3 * S.knude(c.i + di, c.j + dj, kk) + 2]! -= f;
    } else advarsler.push('Trykzonen under pladen ligger uden for betonblokken og er udeladt.');
  }
  S.bygDiagonal();
  return { S, F, ankerNode, stangDele, nStangLed: nodeVist.size, advarsler };
}

// ---------------------------------------------------------------- spændinger og analyse

function hovedspaendinger(s: Float64Array): { s1: number; s3: number; I1: number; J2: number } {
  const I1 = s[0]! + s[1]! + s[2]!, p = I1 / 3;
  const a = s[0]! - p, b = s[1]! - p, c = s[2]! - p, xy = s[3]!, yz = s[4]!, zx = s[5]!;
  const J2 = 0.5 * (a * a + b * b + c * c) + xy * xy + yz * yz + zx * zx;
  const J3 = a * (b * c - yz * yz) - xy * (xy * c - yz * zx) + zx * (xy * yz - b * zx);
  if (J2 < 1e-18) return { s1: p, s3: p, I1, J2 };
  const r = Math.max(-1, Math.min(1, (3 * Math.sqrt(3) / 2) * J3 / J2 ** 1.5)), th = Math.acos(r) / 3, k = 2 * Math.sqrt(J2 / 3);
  return { s1: p + k * Math.cos(th), s3: p + k * Math.cos(th - (2 * Math.PI) / 3), I1, J2 };
}

const nul = () => Promise.resolve();

export async function koerFE(inp: FeInput, valg: FeValg = {}): Promise<FeResultat> {
  const t0 = Date.now();
  const sek = () => (Date.now() - t0) / 1000;
  const tol = valg.tolerance ?? 0.04, maxTrin = valg.maxTrin ?? 1500, maxSek = valg.maxSekunder ?? 180, nT = valg.tandAntal ?? 4;
  const bg = bygModel(inp), S = bg.S, F = bg.F, m = inp.mat;
  const advarsler = [...bg.advarsler];
  const Tk = S.klasser.map((k) => traekTrappe(m, k.h, nT));
  const hFin = Math.min(...S.klasser.map((k) => k.h)), hGrov = Math.max(...S.klasser.map((k) => k.h));
  if (Tk.some((t) => t.groft)) advarsler.push(`Nogle elementer (op til ${hGrov.toFixed(0)} mm) er for store til den valgte brudenergi (karakteristisk længde ${((m.Ec * m.Gf) / (m.ft * m.ft)).toFixed(0)} mm): trækbruddet regnes mere sprødt dér. Brug et finere net.`);
  const D0 = S.D;
  // ikke-lokal middelværdi af den største hovedtrækspænding (kun til revneinitiering): fjerner spændingssingulariteter ved ankerhoved og hjørner
  const ell = inp.ellKarakt ?? 50;
  const cxE = new Float64Array(S.nE), cyE = new Float64Array(S.nE), czE = new Float64Array(S.nE), vE = new Float64Array(S.nE);
  for (let k = 0; k < S.nz; k++) for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) {
    const e = i + S.nx * (j + S.ny * k);
    cxE[e] = (S.xs[i]! + S.xs[i + 1]!) / 2; cyE[e] = (S.ys[j]! + S.ys[j + 1]!) / 2; czE[e] = (S.zs[k]! + S.zs[k + 1]!) / 2;
    vE[e] = (S.xs[i + 1]! - S.xs[i]!) * (S.ys[j + 1]! - S.ys[j]!) * (S.zs[k + 1]! - S.zs[k]!);
  }
  const nbStart = new Int32Array(S.nE + 1), nbListe: number[] = [], nbVaegt: number[] = [];
  for (let k = 0; k < S.nz; k++) for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) {
    const e = i + S.nx * (j + S.ny * k);
    nbStart[e] = nbListe.length;
    const [i0] = finds(S.xs, cxE[e]! - ell), [i1] = finds(S.xs, cxE[e]! + ell), [j0] = finds(S.ys, cyE[e]! - ell), [j1] = finds(S.ys, cyE[e]! + ell), [k0] = finds(S.zs, czE[e]! - ell), [k1] = finds(S.zs, czE[e]! + ell);
    const start = nbListe.length; let sum = 0;
    for (let kk = k0; kk <= k1; kk++) for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) {
      const e2 = ii + S.nx * (jj + S.ny * kk), r2 = ((cxE[e2]! - cxE[e]!) ** 2 + (cyE[e2]! - cyE[e]!) ** 2 + (czE[e2]! - czE[e]!) ** 2) / (ell * ell);
      if (r2 >= 1 && e2 !== e) continue;
      const w = vE[e2]! * (1 - Math.min(r2, 1)) ** 2 + (e2 === e ? 1e-9 : 0);
      nbListe.push(e2); nbVaegt.push(w); sum += w;
    }
    for (let q = start; q < nbListe.length; q++) nbVaegt[q]! /= sum;
  }
  nbStart[S.nE] = nbListe.length;
  const sLoc = new Float64Array(S.nE);
  const nE = S.nE, fE = new Float64Array(S.nE).fill(1), tTrin = new Uint8Array(nE), cTrin = new Uint8Array(nE);
  const nL = S.led.length, nSt = bg.stangDele.length;
  const u = new Float64Array(S.nDof), ue = new Float64Array(24), eps = new Float64Array(6), sig = new Float64Array(6);
  const spaending = (e: number, ud: Float64Array) => {
    const Bc = S.klasser[S.eKlasse[e]!]!.Bc, D = D0;
    for (let a = 0; a < 8; a++) { const b = 3 * S.enode[8 * e + a]!; ue[3 * a] = u[b]!; ue[3 * a + 1] = u[b + 1]!; ue[3 * a + 2] = u[b + 2]!; }
    for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 24; j++) v += Bc[i * 24 + j]! * ue[j]!; eps[i] = v; }
    const fEl = S.fe[e]! * m.Ec;
    for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += D[i * 6 + j]! * eps[j]!; ud[i] = v * fEl; }
  };
  
  const rT = new Float64Array(nE), rC = new Float64Array(nE), rL = new Float64Array(nL), rS = new Float64Array(nSt);
  const kurve: FeKurvePkt[] = [];
  // referenceknude til kurven: det mest belastede anker
  let ref = 0, refF = -1;
  inp.ankre.forEach((A, i) => { const f = Math.hypot(...A.last); if (f > refF) { refF = f; ref = i; } });
  const refDof = bg.ankerNode[ref] ? bg.ankerNode[ref]![bg.ankerNode[ref]!.length - 1]!.p + (Math.abs(inp.ankre[ref]!.last[2]) >= Math.hypot(inp.ankre[ref]!.last[0], inp.ankre[ref]!.last[1]) ? 2 : (Math.abs(inp.ankre[ref]!.last[0]) >= Math.abs(inp.ankre[ref]!.last[1]) ? 0 : 1)) : 0;
  let peak = 0, uPeak = 0, peakTrin = -1, stop: FeResultat['stop'] = 'trin-graense', loes = 0, iter = 0;
  let snap: { fe: Float32Array; stang: FeStangResultat[]; lagt: { anker: number; stang: number }; akr: { id: number; aksial: number; tvaer: number }[]; skade: Float32Array } | null = null;
  const tilStand = { t: 0 };
  void tilStand;
  let trin = 0, efterPeak = 0;
  for (trin = 1; trin <= maxTrin; trin++) {
    S.bygDiagonal();
    const r = pcg(S, F, u, valg.cgTol ?? 1e-4, 1500);
    loes++; iter += r.it;
    if (!(r.rel < 1e-2) || !Number.isFinite(r.rel)) {
      // brudmekanisme: dele af betonen er revnet helt igennem, og ligningssystemet er (næsten) singulært; kapaciteten er det største λ indtil da
      stop = 'mekanisme';
      if (peak === 0) advarsler.push('Ligningssystemet kunne ikke løses allerede i første trin; modellen er sandsynligvis ikke understøttet korrekt.');
      break;
    }
    // spændinger i beton
    let rmax = 0;
    for (let e = 0; e < nE; e++) {
      sLoc[e] = 0; rT[e] = 0; rC[e] = 0;
      if (tTrin[e]! >= nT && cTrin[e]! >= 4) continue;
      spaending(e, sig);
      const hs = hovedspaendinger(sig);
      sLoc[e] = hs.s1;
      if (cTrin[e]! < 4 && hs.s3 < 0) rC[e] = -hs.s3 / ((m.fc + 4.1 * Math.max(0, -hs.s1)) * TRYK_K[cTrin[e]!]!);
    }
    for (let e = 0; e < nE; e++) {
      const tt = tTrin[e]!;
      if (tt < nT) {
        let sn = sLoc[e]!;
        if (tt === 0) { sn = 0; for (let q = nbStart[e]!; q < nbStart[e + 1]!; q++) sn += nbVaegt[q]! * Math.max(0, sLoc[nbListe[q]!]!); }
        if (sn > 0) rT[e] = sn / Tk[S.eKlasse[e]!]!.trappe.s[tt]!;
      }
      if (rT[e]! > rmax) rmax = rT[e]!; if (rC[e]! > rmax) rmax = rC[e]!;
    }
    // vedhæftning og stænger
    for (let l = 0; l < nL; l++) {
      const L = S.led[l]!; rL[l] = 0;
      if (L.art === 'hoved' || !(L.slipGraense[L.trin]! < Infinity)) continue;
      let dx = u[L.p]!, dy = u[L.p + 1]!, dz = u[L.p + 2]!;
      for (let a = 0; a < L.cn.length; a++) { const b = 3 * L.cn[a]!, w = L.w[a]!; dx -= w * u[b]!; dy -= w * u[b + 1]!; dz -= w * u[b + 2]!; }
      rL[l] = Math.abs(L.R[0]! * dx + L.R[1]! * dy + L.R[2]! * dz) / L.slipGraense[L.trin]!;
      if (rL[l]! > rmax) rmax = rL[l]!;
    }
    for (let q = 0; q < nSt; q++) {
      const sd = bg.stangDele[q]!; rS[q] = 0;
      if (sd.l.faktor < 0.5) continue;
      const d = sd.l.dof;
      const dl = (u[d[3]!]! - u[d[0]!]!) * sd.e[0] + (u[d[4]!]! - u[d[1]!]!) * sd.e[1] + (u[d[5]!]! - u[d[2]!]!) * sd.e[2];
      const L = Math.hypot(sd.til[0] - sd.fra[0], sd.til[1] - sd.fra[1], sd.til[2] - sd.fra[2]);
      rS[q] = Math.abs((m.Es * dl) / L) / m.fy;
      if (rS[q]! > rmax) rmax = rS[q]!;
    }
    if (!(rmax > 1e-12)) { stop = 'ingen-kapacitet-tilbage'; break; }
    const lam = 1 / rmax;
    // brudmekanisme: når betonen omkring ankeret er revnet igennem, bliver spændingerne næsten nul (λ → ∞), men flytningerne store; λ er da uden betydning
    const uLam = Math.abs(lam * u[refDof]!);
    if (peak > 0 && uLam > Math.max(5, 25 * uPeak)) { stop = 'mekanisme'; break; }
    kurve.push({ lambda: lam, u: lam * u[refDof]! });
    if (lam > peak) {
      peak = lam; peakTrin = trin; efterPeak = 0; uPeak = uLam;
      // gem tilstanden ved maksimum
      const skade = new Float32Array(nE);
      for (let e = 0; e < nE; e++) skade[e] = Math.max(1 - S.fe[e]!, tTrin[e]! > 0 ? 1 - Tk[S.eKlasse[e]!]!.trappe.f[Math.min(tTrin[e]!, nT)]! : 0);
      const stang: FeStangResultat[] = bg.stangDele.map((sd, q) => ({ fra: sd.fra, til: sd.til, gruppe: sd.gruppe, udnyttelse: lam * rS[q]!, flyder: sd.l.faktor < 0.5 }));
      const lagt = { anker: 0, stang: 0 }; let nA = 0, nS = 0;
      for (const L of S.led) { if (L.art === 'hoved') continue; if (L.art === 'anker') { nA++; if (L.trin > 0) lagt.anker++; } else { nS++; if (L.trin > 0) lagt.stang++; } }
      lagt.anker = nA ? lagt.anker / nA : 0; lagt.stang = nS ? lagt.stang / nS : 0;
      const akr = inp.ankre.map((A, ai) => {
        const nodes = bg.ankerNode[ai]!, top = nodes[nodes.length - 1]!;
        return { id: A.id, aksial: lam * Math.abs(A.last[2]), tvaer: lam * Math.hypot(A.last[0], A.last[1]), top: top.p };
      }).map(({ id, aksial, tvaer }) => ({ id, aksial, tvaer }));
      snap = { fe: Float32Array.from(S.fe), stang, lagt, akr, skade };
    } else efterPeak++;
    valg.fremdrift?.({ trin, lambda: lam, peak, sekunder: sek() });
    // efter et fald kan armeringen først tage over, når revnerne er åbnet: fortsæt, til lasten er faldet til under 30 % eller der længe ikke er set et nyt maksimum
    const vindue = kurve.slice(-25).reduce((a, k) => Math.max(a, k.lambda), 0);
    if (peak > 0 && vindue < 0.6 * peak && efterPeak >= 25) { stop = 'maksimum-overskredet'; break; }
    if (efterPeak >= 300) { stop = 'maksimum-overskredet'; break; }
    if (sek() > maxSek) { stop = 'tid'; advarsler.push(`Tidsgrænsen på ${maxSek} s er nået; kapaciteten er det største λ indtil da.`); break; }
    if (valg.afbryd?.()) { stop = 'afbrudt'; break; }
    // fremfør de kritiske komponenter ét trin
    const taerskel = rmax * (1 - tol);
    for (let e = 0; e < nE; e++) {
      let aendret = false;
      if (rT[e]! >= taerskel) { tTrin[e]!++; aendret = true; fE[e] = Tk[S.eKlasse[e]!]!.trappe.f[Math.min(tTrin[e]!, nT)]!; }
      if (rC[e]! >= taerskel) { cTrin[e]!++; aendret = true; }
      if (aendret) S.fe[e] = Math.min(fE[e]!, TRYK_F[Math.min(cTrin[e]!, 4)]!);
    }
    for (let l = 0; l < nL; l++) if (rL[l]! >= taerskel) { const L = S.led[l]!; L.trin = Math.min(L.trin + 1, L.kaTrin.length - 1); L.ka = L.kaTrin[L.trin]!; }
    for (let q = 0; q < nSt; q++) if (rS[q]! >= taerskel) bg.stangDele[q]!.l.faktor = 1e-3;
    if (valg.pause && trin % 3 === 0) await valg.pause(); else if (trin % 50 === 0) await nul();
  }
  if (trin > maxTrin) advarsler.push(`Trinbegrænsningen (${maxTrin}) er nået før et tydeligt maksimum; kapaciteten er det største λ indtil da.`);
  if (!snap) throw new Error('FE-beregningen gav intet resultat');
  const s0 = snap as NonNullable<typeof snap>;
  // skadeomfang pr. anker
  const skadeAnker = inp.ankre.map((A) => {
    let dyb = 0, rad = 0, kant = false;
    for (let k = 0; k < S.nz; k++) for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) {
      const e = i + S.nx * (j + S.ny * k);
      if (s0.skade[e]! < 0.5) continue;
      const cx = (S.xs[i]! + S.xs[i + 1]!) / 2, cy = (S.ys[j]! + S.ys[j + 1]!) / 2, cz = (S.zs[k]! + S.zs[k + 1]!) / 2;
      const rr = Math.hypot(cx - A.x, cy - A.y);
      if (rr > 3 * Math.abs(A.zBund) + 200) continue;
      rad = Math.max(rad, rr); dyb = Math.max(dyb, -cz);
      if ((i === 0 && inp.frie.xNeg) || (i === S.nx - 1 && inp.frie.xPos) || (j === 0 && inp.frie.yNeg) || (j === S.ny - 1 && inp.frie.yPos)) kant = true;
    }
    return { id: A.id, dybde: dyb, radius: rad, naarKant: kant };
  });
  const forste = kurve[0]?.lambda ?? peak;
  let paalidelig = true;
  if (peak > 3.5 * forste) { paalidelig = false; advarsler.push(`Kapaciteten stiger til ${(peak / forste).toFixed(1).replace('.', ',')} gange første-revne-lasten uden at give efter: nettet er for groft til at danne en brudflade (spændingslåsning). Resultatet er ikke pålideligt; brug et finere net.`); }
  else if (stop === 'tid' || stop === 'trin-graense' || peakTrin >= trin - 3) { paalidelig = false; advarsler.push('Maksimum blev ikke nået, før beregningen stoppede; kapaciteten er mindst det viste (nedre skøn) og ikke pålidelig som bæreevne.'); }
  return {
    forsteRevne: forste, paalidelig,
    lambda: peak, kurve, net: { nx: S.nx, ny: S.ny, nz: S.nz, xs: S.xs, ys: S.ys, zs: S.zs, elementer: nE, frihedsgrader: S.nDof, fin: hFin },
    skade: s0.skade, stang: s0.stang, vedhaeftningSluppet: s0.lagt, trin: peakTrin, sekunder: sek(), skadeAnker, ankerKraft: s0.akr, stop, advarsler, loesninger: loes, iterationer: iter,
  };
}

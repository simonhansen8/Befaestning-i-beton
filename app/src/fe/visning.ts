// SVG-tegninger af FE-resultatet (ingen DOM): belastningskurve, snit og plan med skade, stænger farvet efter udnyttelse.
import type { FeInput, FeResultat } from './kerne';

const f1 = (v: number, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');
const skadeFarve = (s: number): string => {
  // 0,05 → lys gul, 1 → mørk rød
  const t = Math.min(1, Math.max(0, s));
  const r = Math.round(255 - 70 * t), g = Math.round(230 - 200 * t), b = Math.round(150 - 130 * t);
  return `rgb(${r},${g},${b})`;
};
const udnFarve = (u: number): string => (u >= 1 ? '#b42318' : u >= 0.7 ? '#d97706' : u >= 0.35 ? '#0f766e' : '#2563eb');

export function kurveSvg(r: FeResultat, b = 340, h = 190): string {
  const pts = r.kurve;
  if (pts.length < 2) return '';
  const um = Math.max(...pts.map((p) => Math.abs(p.u))) || 1, lm = Math.max(...pts.map((p) => p.lambda)) * 1.1 || 1;
  const L = 40, R = 10, T = 12, B = 30, w = b - L - R, hh = h - T - B;
  const X = (u: number) => L + (Math.abs(u) / um) * w, Y = (l: number) => T + hh - (l / lm) * hh;
  const sti = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.u).toFixed(1)},${Y(p.lambda).toFixed(1)}`).join('');
  const top = pts.reduce((a, p) => (p.lambda > a.lambda ? p : a), pts[0]!);
  return `<svg class="fekurve" viewBox="0 0 ${b} ${h}" role="img" aria-label="Lastfaktor mod flytning"><rect x="${L}" y="${T}" width="${w}" height="${hh}" fill="none" stroke="#99a"/>
<path d="${sti}" fill="none" stroke="#2563eb" stroke-width="1.5"/>
<line x1="${L}" x2="${L + w}" y1="${Y(1).toFixed(1)}" y2="${Y(1).toFixed(1)}" stroke="#b42318" stroke-dasharray="4 3"/><text x="${L + w - 2}" y="${(Y(1) - 3).toFixed(1)}" font-size="10" text-anchor="end" fill="#b42318">λ = 1 (påført last)</text>
<circle cx="${X(top.u).toFixed(1)}" cy="${Y(top.lambda).toFixed(1)}" r="3.5" fill="#b42318"/><text x="${(X(top.u) + 6).toFixed(1)}" y="${(Y(top.lambda) - 4).toFixed(1)}" font-size="10">λ = ${f1(top.lambda, 2)}</text>
<text x="${L + w / 2}" y="${h - 6}" font-size="10" text-anchor="middle">flytning af ankeret ved lastens angrebspunkt [mm] (lineær, λ-skaleret)</text>
<text x="10" y="${T + hh / 2}" font-size="10" text-anchor="middle" transform="rotate(-90 10 ${T + hh / 2})">lastfaktor λ</text>
<text x="${L}" y="${T + hh + 12}" font-size="10">0</text><text x="${L + w}" y="${T + hh + 12}" font-size="10" text-anchor="end">${f1(um, um < 1 ? 2 : 1)}</text></svg>`;
}

/** Snit gennem et anker (akse 'x': planet y = ankerets y; 'y': planet x = ankerets x). Skade vises i de celler, planet skærer. */
export function snitFeSvg(r: FeResultat, inp: FeInput, akse: 'x' | 'y', ankerIdx: number, bredde = 360): string {
  const A = inp.ankre[ankerIdx]; if (!A) return '';
  const { nx, ny, nz, xs, ys, zs } = r.net;
  const h = akse === 'x' ? xs : ys, vlin = akse === 'x' ? ys : xs, vpos = akse === 'x' ? A.y : A.x, hpos = akse === 'x' ? A.x : A.y;
  const [h0, h1] = [h[0]!, h[h.length - 1]!];
  const z0 = zs[0]!, zTop = Math.max(0, A.zTop) + 20;
  const sc = bredde / (h1 - h0), hoejde = (zTop - z0) * sc + 6;
  const X = (v: number) => (v - h0) * sc, Z = (z: number) => (zTop - z) * sc + 3;
  let jv = 0; while (jv < vlin.length - 2 && vlin[jv + 1]! <= vpos) jv++;
  const celler: string[] = [];
  const nh = h.length - 1;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nh; i++) {
    const e = akse === 'x' ? i + nx * (jv + ny * k) : jv + nx * (i + ny * k);
    const s = r.skade[e]!;
    if (s < 0.04) continue;
    celler.push(`<rect x="${X(h[i]!).toFixed(1)}" y="${Z(zs[k + 1]!).toFixed(1)}" width="${((h[i + 1]! - h[i]!) * sc + 0.4).toFixed(1)}" height="${((zs[k + 1]! - zs[k]!) * sc + 0.4).toFixed(1)}" fill="${skadeFarve(s)}"/>`);
  }
  const stang = r.stang.filter((s) => Math.min(Math.abs((akse === 'x' ? s.fra[1] : s.fra[0]) - vpos), Math.abs((akse === 'x' ? s.til[1] : s.til[0]) - vpos)) < 0.6 * (A.d + 40) + 60).map((s) => {
    const a = akse === 'x' ? s.fra[0] : s.fra[1], bb = akse === 'x' ? s.til[0] : s.til[1];
    return `<line x1="${X(a).toFixed(1)}" y1="${Z(s.fra[2]).toFixed(1)}" x2="${X(bb).toFixed(1)}" y2="${Z(s.til[2]).toFixed(1)}" stroke="${udnFarve(s.udnyttelse)}" stroke-width="2"/>`;
  });
  const anker = inp.ankre.filter((q) => Math.abs((akse === 'x' ? q.y : q.x) - vpos) < 1).map((q) => {
    const p = akse === 'x' ? q.x : q.y;
    return `<line x1="${X(p).toFixed(1)}" y1="${Z(q.zTop).toFixed(1)}" x2="${X(p).toFixed(1)}" y2="${Z(q.zBund).toFixed(1)}" stroke="#222" stroke-width="${Math.max(2, q.d * sc).toFixed(1)}"/>` +
      (q.hoved ? `<rect x="${(X(p) - q.hoved.r * sc).toFixed(1)}" y="${Z(q.zBund + q.hoved.t).toFixed(1)}" width="${(2 * q.hoved.r * sc).toFixed(1)}" height="${(q.hoved.t * sc).toFixed(1)}" fill="#222"/>` : '');
  });
  void hpos;
  return `<svg class="fesnit" viewBox="0 0 ${bredde} ${hoejde.toFixed(0)}" role="img" aria-label="Snit i ${akse === 'x' ? 'x' : 'y'}-retningen med skade"><rect x="0" y="${Z(0).toFixed(1)}" width="${bredde}" height="${((0 - z0) * sc).toFixed(1)}" fill="#eef0f3" stroke="#99a"/>${celler.join('')}${stang.join('')}${anker.join('')}<line x1="0" x2="${bredde}" y1="${Z(0).toFixed(1)}" y2="${Z(0).toFixed(1)}" stroke="#555"/></svg>`;
}

/** Plan i dybden z (negativ): skade i det lag, som z ligger i. */
export function planFeSvg(r: FeResultat, inp: FeInput, z: number, bredde = 360): string {
  const { nx, ny, nz, xs, ys, zs } = r.net;
  let k = 0; while (k < nz - 1 && zs[k + 1]! <= z) k++;
  const x0 = xs[0]!, y0 = ys[0]!, Lx = xs[nx]! - x0, Ly = ys[ny]! - y0, sc = bredde / Lx, hoejde = Ly * sc;
  const X = (v: number) => (v - x0) * sc, Y = (v: number) => (ys[ny]! - v) * sc;
  const celler: string[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const s = r.skade[i + nx * (j + ny * k)]!;
    if (s < 0.04) continue;
    celler.push(`<rect x="${X(xs[i]!).toFixed(1)}" y="${Y(ys[j + 1]!).toFixed(1)}" width="${((xs[i + 1]! - xs[i]!) * sc + 0.4).toFixed(1)}" height="${((ys[j + 1]! - ys[j]!) * sc + 0.4).toFixed(1)}" fill="${skadeFarve(s)}"/>`);
  }
  const ankre = inp.ankre.map((q) => `<circle cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${Math.max(2.5, (q.d / 2) * sc).toFixed(1)}" fill="#222"/>`);
  const frie = inp.frie;
  const kant = [frie.xNeg ? [0, 0, 0, hoejde] : null, frie.xPos ? [bredde, 0, bredde, hoejde] : null, frie.yPos ? [0, 0, bredde, 0] : null, frie.yNeg ? [0, hoejde, bredde, hoejde] : null]
    .filter((v): v is number[] => !!v).map((v) => `<line x1="${v[0]}" y1="${v[1]}" x2="${v[2]}" y2="${v[3]}" stroke="#111" stroke-width="3"/>`);
  return `<svg class="feplan" viewBox="0 0 ${bredde} ${hoejde.toFixed(0)}" role="img" aria-label="Plan i dybden ${f1(-z, 0)} mm med skade"><rect width="${bredde}" height="${hoejde.toFixed(1)}" fill="#eef0f3" stroke="#99a"/>${celler.join('')}${ankre.join('')}${kant.join('')}</svg>`;
}
export const FE_FORKLARING = 'Rød/gul = revnet beton (jo mørkere, jo mere beskadiget). Stænger: blå/grøn lav udnyttelse, orange høj, rød = flydning. Sorte linjer ved plan: fri kant.';

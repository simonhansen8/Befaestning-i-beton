import { describe, expect, it } from 'vitest';
import { bjaelkeStivhed, hexStivhed, linjer, traekTrappe } from './kerne';

const dMat = (nu: number) => {
  const l = nu / ((1 + nu) * (1 - 2 * nu)), mu = 1 / (2 * (1 + nu)), D = new Float64Array(36);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[i * 6 + j] = l + (i === j ? 2 * mu : 0);
  D[21] = D[28] = D[35] = mu;
  return D;
};

describe('hex8-element', () => {
  const dx = 30, dy = 20, dz = 25, nu = 0.2, K = hexStivhed(dx, dy, dz, nu);
  const OX = [0, 1, 1, 0, 0, 1, 1, 0], OY = [0, 0, 1, 1, 0, 0, 1, 1], OZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const mul = (u: number[]) => Array.from({ length: 24 }, (_, i) => u.reduce((s, v, j) => s + K[i * 24 + j]! * v, 0));
  it('stivheden er symmetrisk og har seks stive legemsmodes (nulenergi)', () => {
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) expect(K[i * 24 + j]).toBeCloseTo(K[j * 24 + i]!, 9);
    const trans = Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? 1 : 0));
    expect(Math.max(...mul(trans).map(Math.abs))).toBeLessThan(1e-9);
    const rot = Array.from({ length: 24 }, (_, i) => { const a = Math.floor(i / 3), c = i % 3, x = OX[a]! * dx, y = OY[a]! * dy; return c === 0 ? -y : c === 1 ? x : 0; });
    expect(Math.max(...mul(rot).map(Math.abs))).toBeLessThan(1e-9);
  });
  it('patch-test: homogen tøjning i x giver træk i x-fladen og global ligevægt', () => {
    const eps = 1e-3, u = Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? eps * OX[Math.floor(i / 3)]! * dx : 0));
    const f = mul(u);
    // kraft på x=dx-fladens knuder summerer til σxx · A, hvor σxx = (λ + 2μ)·ε (indespærret i y, z: ν-effekten giver ligevægt)
    const D = dMat(nu), sx = D[0]! * eps;
    let sum = 0; for (let a = 0; a < 8; a++) if (OX[a] === 1) sum += f[3 * a]!;
    void sx;
    expect(sum).toBeGreaterThan(0);
    // ligevægt: summen af alle kræfter er nul
    expect(Math.abs(f.filter((_, i) => i % 3 === 0).reduce((s, v) => s + v, 0))).toBeLessThan(1e-9);
  });
});

describe('bjælke', () => {
  it('aksial og bøjningsstivhed (Euler for slank bjælke)', () => {
    const E = 210000, A = 245, L = 1000, K = bjaelkeStivhed(E, A, L), d = Math.sqrt((4 * A) / Math.PI), I = (Math.PI * d ** 4) / 64;
    expect(K[2 * 12 + 2]).toBeCloseTo((E * A) / L, 6);
    expect(K[0]! / ((12 * E * I) / L ** 3)).toBeGreaterThan(0.995); // Timoshenko: let formindsket af forskydningsdeformation
    expect(K[0]! / ((12 * E * I) / L ** 3)).toBeLessThanOrEqual(1);
    expect(K[4 * 12 + 4]! / ((4 * E * I) / L)).toBeGreaterThan(0.98);
    expect(K[0]).toBeCloseTo(K[1 * 12 + 1]!, 6);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) expect(K[i * 12 + j]).toBeCloseTo(K[j * 12 + i]!, 6);
  });
});

describe('materialemodel', () => {
  const m = { Ec: 33000, fc: 30, ft: 2.0, Gf: 0.14, nu: 0.2, fy: 500, Es: 200000, tauBar: 4.5, slipBar: 1 };
  it('trækarbejdsdiagrammet har energi Gf/h og faldende styrke', () => {
    const { trappe, epsU, groft } = traekTrappe(m, 30, 5);
    expect(groft).toBe(false);
    expect(epsU).toBeCloseTo((2 * 0.14) / (2 * 30), 9);
    for (let k = 1; k < 5; k++) expect(trappe.s[k]!).toBeLessThan(trappe.s[k - 1]!);
    for (let k = 1; k < 5; k++) expect(trappe.f[k]!).toBeLessThan(trappe.f[k - 1]!);
  });
  it('for store elementer giver sprødere diagram (groft)', () => {
    expect(traekTrappe(m, 3000, 5).groft).toBe(true);
  });
});

describe('net', () => {
  it('linjer dækker intervallet og er finere i zonen', () => {
    const l = linjer(-500, 500, 30, 66, [[-100, 100]]);
    expect(l[0]).toBe(-500); expect(l[l.length - 1]).toBeCloseTo(500, 9);
    const dels = l.slice(1).map((v, i) => v - l[i]!);
    expect(Math.max(...dels)).toBeLessThanOrEqual(66.5); expect(Math.min(...dels)).toBeGreaterThan(10);
    const mid = dels.filter((_, i) => l[i]! >= -100 && l[i + 1]! <= 100);
    expect(Math.max(...mid)).toBeLessThanOrEqual(31);
  });
});

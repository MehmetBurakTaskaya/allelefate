import { describe, expect, it } from 'vitest';
import {
  NEUTRAL,
  advance,
  createRng,
  createRun,
  expectedFrequency,
  fixationProbability,
  isAbsorbed,
  runReplicates,
  type Params,
  type ReplicateSetup,
} from '../src/sim';

const setup = (N: number, params: Params, count0 = 1): ReplicateSetup => ({
  N,
  count0,
  params,
  window: 0,
  cap: 1e6,
  seed: 1962,
  stream: 0,
  stride: 1,
});

const se = (p: number, n: number) => Math.sqrt((p * (1 - p)) / n);

describe('deterministic step', () => {
  it('follows the standard selection recursion', () => {
    const p = 0.3;
    const s = 0.2;
    const h = 0.25;
    const q = 1 - p;
    const mean = p * p * (1 + s) + 2 * p * q * (1 + h * s) + q * q;
    const next = (p * p * (1 + s) + p * q * (1 + h * s)) / mean;
    expect(expectedFrequency(p, { ...NEUTRAL, s, h })).toBeCloseTo(next, 14);
    expect(expectedFrequency(p, { ...NEUTRAL, s, h })).toBeGreaterThan(p);
    expect(expectedFrequency(p, { ...NEUTRAL, s: -s, h })).toBeLessThan(p);
  });

  it('settles at v/(u + v) under mutation and at the source frequency under migration', () => {
    const mutation: Params = { ...NEUTRAL, u: 0.003, v: 0.001 };
    const migration: Params = { ...NEUTRAL, m: 0.05, pm: 0.8 };
    let a = 0.9;
    let b = 0.1;
    for (let t = 0; t < 20000; t++) {
      a = expectedFrequency(a, mutation);
      b = expectedFrequency(b, migration);
    }
    expect(a).toBeCloseTo(0.25, 10);
    expect(b).toBeCloseTo(0.8, 10);
  });

  it('applies selection, then mutation, then migration', () => {
    const params: Params = { ...NEUTRAL, s: 0.5, h: 0.5, u: 0.1, v: 0.02, m: 0.2, pm: 1 };
    const selected = expectedFrequency(0.4, { ...NEUTRAL, s: 0.5, h: 0.5 });
    const mutated = selected * 0.9 + (1 - selected) * 0.02;
    expect(expectedFrequency(0.4, params)).toBeCloseTo(0.8 * mutated + 0.2, 14);
  });
});

describe('fixation probability of a new mutation under selection', () => {
  // Genic selection: h = 1/2, so the heterozygote's advantage is sigma = s/2 and Kimura's
  // formula reads (1 - e^{-2 sigma}) / (1 - e^{-4 N sigma}).
  const kimura = (N: number, sigma: number) =>
    (1 - Math.exp(-2 * sigma)) / (1 - Math.exp(-4 * N * sigma));

  it('reduces to the closed form when there is no dominance', () => {
    for (const [N, s] of [
      [10, 0.1],
      [100, 0.04],
      [1000, -0.002],
      [5000, 0.3],
    ]) {
      expect(fixationProbability(1 / (2 * N), N, s, 0.5) / kimura(N, s / 2)).toBeCloseTo(1, 10);
      // The numerical integral used for other h must agree next to h = 1/2.
      expect(fixationProbability(1 / (2 * N), N, s, 0.5 + 1e-7) / kimura(N, s / 2)).toBeCloseTo(
        1,
        3,
      );
    }
  });

  it('tends to the neutral value and to 2 sigma = 2hs in the two limits', () => {
    expect(fixationProbability(0.3, 100, 0, 0.5)).toBe(0.3);
    expect(fixationProbability(0.3, 100, 1e-8, 0.2)).toBeCloseTo(0.3, 6);
    const s = 0.004;
    expect(fixationProbability(1 / 2e5, 1e5, s, 0.5) / (2 * 0.5 * s)).toBeGreaterThan(0.995);
    expect(fixationProbability(1 / 2e5, 1e5, s, 0.5) / (2 * 0.5 * s)).toBeLessThan(1);
  });

  it('survives extreme arguments', () => {
    expect(fixationProbability(1 / 2e5, 1e5, 0.5, 0.5)).toBeCloseTo(1 - Math.exp(-0.5), 6);
    expect(fixationProbability(1 / 2e5, 1e5, -0.5, 0.5)).toBe(0);
    expect(fixationProbability(0.5, 1e5, -0.5, 0)).toBeGreaterThanOrEqual(0);
    expect(fixationProbability(0.999, 1e4, -0.1, 1)).toBeLessThan(1);
  });

  it('ranks dominant above additive above recessive for a rare beneficial allele', () => {
    const at = (h: number) => fixationProbability(1 / 1000, 500, 0.02, h);
    expect(at(1)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(0));
    expect(at(0)).toBeGreaterThan(1 / 1000);
    // A dominant mutation has heterozygote advantage s: about 2s.
    expect(at(1) / 0.04).toBeGreaterThan(0.95);
    expect(at(1) / 0.04).toBeLessThan(1.02);
  });

  it.each([
    [10, 0.2, 60000],
    [100, 0.1, 60000],
    [100, 0.04, 120000],
    [1000, 0.04, 120000],
    [1000, 0.02, 200000],
  ])('matches Kimura in simulation: N = %d, s = %d', (N, s, reps) => {
    const params: Params = { ...NEUTRAL, s, h: 0.5 };
    const totals = runReplicates(setup(N, params), reps);
    expect(totals.open).toBe(0);
    const theory = kimura(N, s / 2);
    const simulated = totals.fixed / reps;
    // The diffusion result is itself an approximation of order s, hence the extra 6%.
    expect(Math.abs(simulated - theory)).toBeLessThan(3.5 * se(theory, reps) + 0.06 * theory);
  });

  it('approaches 2 sigma = s for large N and small s, so most new beneficial alleles are lost', () => {
    const N = 5000;
    const s = 0.02;
    const reps = 200000;
    const totals = runReplicates(setup(N, { ...NEUTRAL, s, h: 0.5 }), reps);
    const simulated = totals.fixed / reps;
    expect(simulated / s).toBeGreaterThan(0.9);
    expect(simulated / s).toBeLessThan(1.1);
    expect(totals.lost / reps).toBeGreaterThan(0.97);
  });

  it('lets a mildly deleterious allele fix in a small population only', () => {
    const s = -0.02;
    const small = runReplicates(setup(10, { ...NEUTRAL, s }), 100000);
    const theory = fixationProbability(1 / 20, 10, s, 0.5);
    expect(Math.abs(small.fixed / 100000 - theory)).toBeLessThan(
      3.5 * se(theory, 100000) + 0.06 * theory,
    );
    expect(theory / (1 / 20)).toBeGreaterThan(0.75);
    expect(fixationProbability(1 / 2000, 1000, s, 0.5) / (1 / 2000)).toBeLessThan(1e-6);
  });
});

describe('forces that keep the population polymorphic', () => {
  const longRun = (params: Params, N: number, generations: number) => {
    const run = createRun(N, N, params);
    const rng = createRng(2026, 4);
    for (let t = 0; t < generations; t++) advance(run, rng);
    return run;
  };
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const share = (xs: number[], test: (x: number) => boolean) => xs.filter(test).length / xs.length;

  it('mutation in both directions never lets the allele settle', () => {
    // 4Nu = 4Nv = 4: drift is weaker than mutation and the population stays mixed.
    const run = longRun({ ...NEUTRAL, u: 0.01, v: 0.01 }, 100, 40000);
    expect(isAbsorbed(run)).toBe(false);
    expect(mean(run.freqs)).toBeGreaterThan(0.45);
    expect(mean(run.freqs)).toBeLessThan(0.55);
    expect(share(run.freqs, (p) => p > 0 && p < 1)).toBeGreaterThan(0.99);
  });

  it('weak mutation brings a lost allele back', () => {
    // 4Nu = 0.04: the population sits at a boundary most of the time, but never for good.
    const run = longRun({ ...NEUTRAL, u: 0.0005, v: 0.0005 }, 20, 200000);
    expect(isAbsorbed(run)).toBe(false);
    expect(run.firstLost).not.toBeNull();
    expect(run.firstFixed).not.toBeNull();
    expect(share(run.freqs, (p) => p === 0 || p === 1)).toBeGreaterThan(0.5);
    expect(mean(run.freqs)).toBeGreaterThan(0.35);
    expect(mean(run.freqs)).toBeLessThan(0.65);
  });

  it('migration holds the frequency around that of the source', () => {
    // 4Nm = 20.
    const run = longRun({ ...NEUTRAL, m: 0.05, pm: 0.3 }, 100, 40000);
    expect(isAbsorbed(run)).toBe(false);
    expect(mean(run.freqs)).toBeGreaterThan(0.27);
    expect(mean(run.freqs)).toBeLessThan(0.33);
    expect(share(run.freqs, (p) => p > 0 && p < 1)).toBeGreaterThan(0.99);
  });

  it('migration from a source without the allele makes loss final', () => {
    const run = longRun({ ...NEUTRAL, m: 0.05, pm: 0 }, 100, 5000);
    expect(isAbsorbed(run)).toBe(true);
    expect(run.counts[5000]).toBe(0);
  });
});

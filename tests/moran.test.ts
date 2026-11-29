import { describe, expect, it } from 'vitest';
import {
  NEUTRAL,
  effectiveSize,
  expectedHeterozygosity,
  fixationProbability,
  meanAbsorptionTime,
  runReplicates,
  type Params,
  type ReplicateSetup,
} from '../src/sim';

const MORAN: Params = { ...NEUTRAL, model: 'moran' };

const setup = (N: number, count0: number, over: Partial<ReplicateSetup> = {}): ReplicateSetup => ({
  N,
  count0,
  params: MORAN,
  window: 0,
  cap: 1e6,
  seed: 1958,
  stream: 0,
  stride: 1,
  ...over,
});

const se = (p: number, n: number) => Math.sqrt((p * (1 - p)) / n);

describe('Moran model', () => {
  it.each([
    [10, 0.3],
    [40, 0.5],
  ])('fixes a neutral allele with probability p0: N = %d, p0 = %d', (N, p0) => {
    const reps = 6000;
    const totals = runReplicates(setup(N, Math.round(2 * N * p0)), reps);
    expect(Math.abs(totals.fixed / reps - p0)).toBeLessThan(3.5 * se(p0, reps));
  });

  it('loses heterozygosity twice as fast per generation as Wright-Fisher', () => {
    const N = 20;
    const reps = 20000;
    const window = 40;
    const totals = runReplicates(setup(N, N, { window, cap: window }), reps);
    const theory = expectedHeterozygosity(0.5, N, window, 'moran');
    // (1 - 2/(2N)^2)^(2N) per generation is very nearly 1 - 1/N.
    expect(theory[1] / 0.5).toBeCloseTo(1 - 1 / N, 2);
    for (const t of [1, 10, 40]) {
      expect(totals.sumH[t] / reps / theory[t]).toBeGreaterThan(0.96);
      expect(totals.sumH[t] / reps / theory[t]).toBeLessThan(1.04);
    }
    const wrightFisher = expectedHeterozygosity(0.5, N, window, 'wf');
    expect(Math.log(theory[40] / 0.5) / Math.log(wrightFisher[40] / 0.5)).toBeCloseTo(2, 1);
  });

  it('absorbs in half the Wright-Fisher number of generations', () => {
    const N = 50;
    const reps = 5000;
    const totals = runReplicates(setup(N, N), reps);
    const mean = (totals.sumFixTime + totals.sumLossTime) / reps;
    const theory = meanAbsorptionTime(0.5, effectiveSize('moran', N));
    expect(theory).toBeCloseTo(meanAbsorptionTime(0.5, N) / 2, 9);
    expect(mean / theory).toBeGreaterThan(0.94);
    expect(mean / theory).toBeLessThan(1.06);
  });

  it('fixes a new beneficial mutation half as often as Wright-Fisher', () => {
    const N = 200;
    const s = 0.08;
    const reps = 40000;
    const totals = runReplicates(setup(N, 1, { params: { ...MORAN, s } }), reps);
    const theory = fixationProbability(1 / (2 * N), effectiveSize('moran', N), s, 0.5);
    // About sigma = s/2 instead of 2 sigma = s.
    expect(theory / (s / 2)).toBeGreaterThan(0.95);
    expect(theory / (s / 2)).toBeLessThan(1.0);
    expect(Math.abs(totals.fixed / reps - theory)).toBeLessThan(
      3.5 * se(theory, reps) + 0.06 * theory,
    );
  });

  it('is fixed by its seed', () => {
    const a = runReplicates(setup(30, 30), 200);
    const b = runReplicates(setup(30, 30), 200);
    expect(a.fixed).toBe(b.fixed);
    expect(a.sumFixTime).toBe(b.sumFixTime);
    const c = runReplicates(setup(30, 30, { seed: 7 }), 200);
    expect(c.sumFixTime + c.sumLossTime).not.toBe(a.sumFixTime + a.sumLossTime);
  });
});

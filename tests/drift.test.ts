import { describe, expect, it } from 'vitest';
import {
  NEUTRAL,
  advance,
  createRng,
  createRun,
  estimate,
  expectedHeterozygosity,
  initialCount,
  meanAbsorptionTime,
  meanFixationTime,
  meanLossTime,
  runReplicates,
  sizeAt,
  type Params,
  type ReplicateSetup,
} from '../src/sim';

const setup = (over: Partial<ReplicateSetup> & { N: number; count0: number }): ReplicateSetup => ({
  params: NEUTRAL,
  window: 0,
  cap: 400 * over.N,
  seed: 1930,
  stream: 0,
  stride: 1,
  ...over,
});

/** Standard error of a proportion. */
const se = (p: number, n: number) => Math.sqrt((p * (1 - p)) / n);

describe('neutral Wright-Fisher drift', () => {
  it.each([
    [10, 0.5],
    [10, 0.2],
    [50, 0.1],
    [50, 0.7],
    [200, 0.5],
    [1000, 0.02],
  ])('fixes with probability p0: N = %d, p0 = %d', (N, p0) => {
    const reps = 6000;
    const count0 = initialCount(N, p0, false);
    const totals = runReplicates(setup({ N, count0 }), reps);
    expect(totals.open).toBe(0);
    const start = count0 / (2 * N);
    expect(Math.abs(totals.fixed / reps - start)).toBeLessThan(3.5 * se(start, reps));
  });

  it('fixes a single new copy with probability 1/(2N)', () => {
    const N = 25;
    const reps = 60000;
    const totals = runReplicates(setup({ N, count0: 1 }), reps);
    expect(Math.abs(totals.fixed / reps - 1 / (2 * N))).toBeLessThan(3.5 * se(1 / (2 * N), reps));
  });

  it.each([[10], [20], [100]])('loses heterozygosity as (1 - 1/(2N))^t: N = %d', (N) => {
    const reps = 20000;
    const window = 3 * N;
    const totals = runReplicates(setup({ N, count0: N, window, cap: window }), reps);
    const theory = expectedHeterozygosity(0.5, N, window);
    for (const t of [1, N, 2 * N, 3 * N]) {
      expect(theory[t]).toBeCloseTo(0.5 * Math.pow(1 - 1 / (2 * N), t), 12);
      expect(totals.sumH[t] / reps / theory[t]).toBeGreaterThan(0.96);
      expect(totals.sumH[t] / reps / theory[t]).toBeLessThan(1.04);
    }
  });

  it.each([
    [50, 0.5],
    [50, 0.1],
    [200, 0.5],
    [200, 0.25],
  ])('takes -4N[p ln p + q ln q] generations to absorb: N = %d, p0 = %d', (N, p0) => {
    const reps = 5000;
    const totals = runReplicates(setup({ N, count0: Math.round(2 * N * p0) }), reps);
    const mean = (totals.sumFixTime + totals.sumLossTime) / reps;
    const theory = meanAbsorptionTime(p0, N);
    expect(theory).toBeCloseTo(-4 * N * (p0 * Math.log(p0) + (1 - p0) * Math.log(1 - p0)), 9);
    expect(mean / theory).toBeGreaterThan(0.95);
    expect(mean / theory).toBeLessThan(1.05);
  });

  it('splits the waiting time correctly between fixation and loss', () => {
    const N = 100;
    const p0 = 0.2;
    const totals = runReplicates(setup({ N, count0: 40 }), 12000);
    const fix = estimate(totals.sumFixTime, totals.sumFixTime2, totals.fixed);
    const loss = estimate(totals.sumLossTime, totals.sumLossTime2, totals.lost);
    expect(fix.mean / meanFixationTime(p0, N)).toBeGreaterThan(0.94);
    expect(fix.mean / meanFixationTime(p0, N)).toBeLessThan(1.06);
    expect(loss.mean / meanLossTime(p0, N)).toBeGreaterThan(0.94);
    expect(loss.mean / meanLossTime(p0, N)).toBeLessThan(1.06);
    // The conditional times average back to the unconditional one.
    expect(p0 * meanFixationTime(p0, N) + (1 - p0) * meanLossTime(p0, N)).toBeCloseTo(
      meanAbsorptionTime(p0, N),
      9,
    );
  });

  it('gives a new mutation that fixes about 4N generations to do so', () => {
    expect(meanFixationTime(1 / 2000, 1000) / 4000).toBeGreaterThan(0.999);
    const N = 30;
    const totals = runReplicates(setup({ N, count0: 1 }), 60000);
    const fix = estimate(totals.sumFixTime, totals.sumFixTime2, totals.fixed);
    expect(fix.mean / meanFixationTime(1 / (2 * N), N)).toBeGreaterThan(0.93);
    expect(fix.mean / meanFixationTime(1 / (2 * N), N)).toBeLessThan(1.07);
  });
});

describe('bottleneck', () => {
  const bottleneck = { start: 10, duration: 5, size: 5 };

  it('changes the size only for the scheduled generations', () => {
    expect(sizeAt(200, 9, bottleneck)).toBe(200);
    expect(sizeAt(200, 10, bottleneck)).toBe(5);
    expect(sizeAt(200, 14, bottleneck)).toBe(5);
    expect(sizeAt(200, 15, bottleneck)).toBe(200);
    expect(sizeAt(3, 12, bottleneck)).toBe(3);
  });

  it('leaves a loss of heterozygosity that the recovery does not undo', () => {
    const N = 500;
    const reps = 20000;
    const window = 40;
    const params: Params = { ...NEUTRAL, bottleneck };
    const through = runReplicates(setup({ N, count0: N, params, window, cap: window }), reps);
    const theory = expectedHeterozygosity(0.5, N, window, 'wf', bottleneck);
    const without = expectedHeterozygosity(0.5, N, window);
    // Five generations of ten gene copies: (1 - 1/10)^5 = 0.59 of the variation survives.
    expect(theory[14] / theory[9]).toBeCloseTo(Math.pow(0.9, 5), 12);
    expect(theory[window] / without[window]).toBeLessThan(0.6);
    for (const t of [9, 14, 15, 40]) {
      expect(through.sumH[t] / reps / theory[t]).toBeGreaterThan(0.96);
      expect(through.sumH[t] / reps / theory[t]).toBeLessThan(1.04);
    }
  });
});

describe('a single run', () => {
  const play = (seed: number, generations = 200) => {
    const run = createRun(50, 50, NEUTRAL);
    const rng = createRng(seed, 1);
    for (let t = 0; t < generations; t++) advance(run, rng);
    return run;
  };

  it('is fixed by its seed', () => {
    expect(play(42).counts).toEqual(play(42).counts);
    expect(play(42).counts).not.toEqual(play(43).counts);
  });

  it('stays put once the allele is lost or fixed', () => {
    const run = play(5, 2000);
    const end = run.counts[2000];
    expect([0, 100]).toContain(end);
    const at = (end === 0 ? run.firstLost : run.firstFixed)!;
    expect(at).toBeGreaterThan(0);
    expect(run.counts.slice(at).every((c) => c === end)).toBe(true);
    expect(run.counts.slice(0, at).every((c) => c > 0 && c < 100)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { binomial, createRng } from '../src/sim';

function logFactorial(n: number): number {
  let sum = 0;
  for (let i = 2; i <= n; i++) sum += Math.log(i);
  return sum;
}

function pmf(n: number, p: number, k: number): number {
  return Math.exp(
    logFactorial(n) -
      logFactorial(k) -
      logFactorial(n - k) +
      k * Math.log(p) +
      (n - k) * Math.log(1 - p),
  );
}

describe('binomial sampler', () => {
  it('returns the trivial cases exactly', () => {
    const rng = createRng(1);
    expect(binomial(rng, 100, 0)).toBe(0);
    expect(binomial(rng, 100, 1)).toBe(100);
    expect(binomial(rng, 0, 0.5)).toBe(0);
  });

  it.each([
    [20, 0.1],
    [40, 0.3],
    [40, 0.9],
    [400, 0.5],
    [4000, 0.004],
    [4000, 0.37],
    [200000, 0.5],
    [200000, 0.99995],
  ])('has the right mean and variance for n = %d, p = %d', (n, p) => {
    const rng = createRng(7, n);
    const draws = 200000;
    let sum = 0;
    let squares = 0;
    for (let i = 0; i < draws; i++) {
      const k = binomial(rng, n, p);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(n);
      sum += k;
      squares += k * k;
    }
    const mean = sum / draws;
    const variance = squares / draws - mean * mean;
    const sd = Math.sqrt(n * p * (1 - p));
    expect(Math.abs(mean - n * p)).toBeLessThan((4 * sd) / Math.sqrt(draws));
    expect(variance / (sd * sd)).toBeGreaterThan(0.98);
    expect(variance / (sd * sd)).toBeLessThan(1.02);
  });

  // Chi-square against the exact probabilities, on both code paths: inversion (n p < 10)
  // and rejection (n p >= 10).
  it.each([
    [30, 0.2],
    [60, 0.25],
    [60, 0.8],
    [500, 0.04],
  ])('matches the exact distribution for n = %d, p = %d', (n, p) => {
    const rng = createRng(11, n);
    const draws = 400000;
    const seen = new Float64Array(n + 1);
    for (let i = 0; i < draws; i++) seen[binomial(rng, n, p)] += 1;
    let chi2 = 0;
    let cells = 0;
    let pooledSeen = 0;
    let pooledExpected = 0;
    for (let k = 0; k <= n; k++) {
      const expected = draws * pmf(n, p, k);
      if (expected < 10) {
        pooledSeen += seen[k];
        pooledExpected += expected;
        continue;
      }
      chi2 += (seen[k] - expected) ** 2 / expected;
      cells += 1;
    }
    if (pooledExpected > 5) {
      chi2 += (pooledSeen - pooledExpected) ** 2 / pooledExpected;
      cells += 1;
    }
    // Mean of chi-square is its degrees of freedom, standard deviation sqrt(2 df).
    const df = cells - 1;
    expect(chi2).toBeLessThan(df + 4 * Math.sqrt(2 * df));
  });

  it('stays exact where a normal approximation breaks down', () => {
    const rng = createRng(3);
    const n = 200000;
    const p = 1e-7;
    const draws = 200000;
    let zeros = 0;
    let sum = 0;
    for (let i = 0; i < draws; i++) {
      const k = binomial(rng, n, p);
      if (k === 0) zeros += 1;
      sum += k;
    }
    // P(0) = (1 - p)^n = e^{-0.02}
    expect(zeros / draws).toBeCloseTo(Math.exp(-0.02), 2);
    expect(sum / draws).toBeGreaterThan(0.017);
    expect(sum / draws).toBeLessThan(0.023);
  });
});

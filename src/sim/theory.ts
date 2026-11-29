import type { Bottleneck, ModelKind } from './model';
import { sizeAt } from './model';

/**
 * Variance effective size. A Moran population loses variation twice as fast per generation
 * as a Wright-Fisher population of the same census size, because the number of offspring
 * per gene copy has variance 2 instead of 1.
 */
export function effectiveSize(model: ModelKind, N: number): number {
  return model === 'moran' ? N / 2 : N;
}

/** Nodes on [0, 1] that crowd both ends, where the integrand below can be very steep. */
const NODES = (() => {
  const perSide = 1500;
  const low = Math.log(1e-12);
  const high = Math.log(0.5);
  const xs: number[] = [0];
  for (let i = 0; i < perSide; i++) xs.push(Math.exp(low + ((high - low) * i) / perSide));
  xs.push(0.5);
  for (let i = perSide - 1; i >= 0; i--) xs.push(1 - Math.exp(low + ((high - low) * i) / perSide));
  xs.push(1);
  return Float64Array.from(xs);
})();

/**
 * Probability that an allele at frequency p is eventually fixed (Kimura 1962):
 *
 *   u(p) = int_0^p G(x) dx / int_0^1 G(x) dx,   G(x) = exp(-2 Ne s [2h x + (1 - 2h) x^2])
 *
 * for genotype fitnesses 1, 1 + hs, 1 + s and 0 <= h <= 1. Without dominance (h = 1/2) the
 * heterozygote's advantage is s/2 and the integral closes to
 * (1 - e^{-2 Ne s p}) / (1 - e^{-2 Ne s}).
 */
export function fixationProbability(p: number, Ne: number, s: number, h = 0.5): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const a = 2 * Ne * s;
  if (Math.abs(a) < 1e-9) return p;
  if (Math.abs(h - 0.5) < 1e-12) {
    // Written so that neither sign of a can overflow.
    return a > 0
      ? Math.expm1(-a * p) / Math.expm1(-a)
      : (Math.exp(a * (1 - p)) * Math.expm1(a * p)) / Math.expm1(a);
  }
  const exponent = (x: number) => -a * (2 * h * x + (1 - 2 * h) * x * x);
  // For h between 0 and 1 the exponent is monotone, so its maximum sits at an end.
  const top = Math.max(exponent(0), exponent(1));
  const g = (x: number) => Math.exp(exponent(x) - top);
  let whole = 0;
  let part = 0;
  let previous = g(0);
  for (let i = 1; i < NODES.length; i++) {
    const x0 = NODES[i - 1];
    const x1 = NODES[i];
    const current = g(x1);
    if (p > x0 && p <= x1) part = whole + 0.5 * (previous + g(p)) * (p - x0);
    whole += 0.5 * (previous + current) * (x1 - x0);
    previous = current;
  }
  return part / whole;
}

const xlogx = (x: number) => (x <= 0 ? 0 : x * Math.log(x));

/** Mean generations until a neutral allele at frequency p is lost or fixed (diffusion). */
export function meanAbsorptionTime(p: number, Ne: number): number {
  return -4 * Ne * (xlogx(p) + xlogx(1 - p));
}

/** Mean generations to fixation of a neutral allele, among the runs in which it is fixed. */
export function meanFixationTime(p: number, Ne: number): number {
  if (p >= 1) return 0;
  return p <= 0 ? 4 * Ne : (-4 * Ne * xlogx(1 - p)) / p;
}

/** Mean generations to loss of a neutral allele, among the runs in which it is lost. */
export function meanLossTime(p: number, Ne: number): number {
  if (p <= 0) return 0;
  return p >= 1 ? 4 * Ne : (-4 * Ne * xlogx(p)) / (1 - p);
}

/** Factor by which one generation of drift alone multiplies the expected heterozygosity. */
export function heterozygosityRetained(model: ModelKind, N: number): number {
  const copies = 2 * N;
  // Wright-Fisher: 1 - 1/(2N). Moran: 1 - 2/(2N)^2 per event, 2N events per generation.
  return model === 'moran' ? Math.pow(1 - 2 / (copies * copies), copies) : 1 - 1 / copies;
}

/**
 * Expected heterozygosity 2pq under drift alone for generations 0..generations, following
 * the population size through any bottleneck.
 */
export function expectedHeterozygosity(
  h0: number,
  N: number,
  generations: number,
  model: ModelKind = 'wf',
  bottleneck: Bottleneck | null = null,
): Float64Array {
  const out = new Float64Array(generations + 1);
  out[0] = h0;
  let previous = N;
  for (let t = 1; t <= generations; t++) {
    const size = sizeAt(N, t, bottleneck);
    let factor = heterozygosityRetained(model, size);
    // A Moran population that changes size is first refounded by binomial sampling.
    if (model === 'moran' && size !== previous) factor *= 1 - 1 / (2 * size);
    out[t] = out[t - 1] * factor;
    previous = size;
  }
  return out;
}

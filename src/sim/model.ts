import { binomial } from './binomial';
import type { Rng } from './rng';

export type ModelKind = 'wf' | 'moran';

export interface Bottleneck {
  /** First generation that is born small. At least 1. */
  start: number;
  /** Number of consecutive small generations. */
  duration: number;
  /** Diploid individuals during the bottleneck. Lanes already smaller are unaffected. */
  size: number;
}

/**
 * The tracked allele is A, the other one a. Genotype fitnesses are aa: 1, Aa: 1 + hs,
 * AA: 1 + s.
 */
export interface Params {
  model: ModelKind;
  s: number;
  h: number;
  /** Mutation rate A -> a per gene copy per generation. */
  u: number;
  /** Mutation rate a -> A per gene copy per generation. */
  v: number;
  /** Share of each generation's gametes that comes from the source population. */
  m: number;
  /** Frequency of A in the source population. */
  pm: number;
  bottleneck: Bottleneck | null;
}

export const NEUTRAL: Params = {
  model: 'wf',
  s: 0,
  h: 0.5,
  u: 0,
  v: 0,
  m: 0,
  pm: 0.5,
  bottleneck: null,
};

/**
 * Frequency of A among the gametes that found the next generation, before sampling.
 * Order within a generation: zygotes -> viability selection -> mutation -> migration.
 */
export function expectedFrequency(p: number, params: Params): number {
  const { s, h, u, v, m, pm } = params;
  let x = p;
  if (s !== 0) {
    const q = 1 - x;
    const mean = x * x * (1 + s) + 2 * x * q * (1 + h * s) + q * q;
    x = (x * (x * (1 + s) + q * (1 + h * s))) / mean;
  }
  if (u !== 0 || v !== 0) x = x * (1 - u) + (1 - x) * v;
  if (m !== 0) x = (1 - m) * x + m * pm;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Diploid size of the given generation. */
export function sizeAt(N: number, generation: number, bottleneck: Bottleneck | null): number {
  if (
    bottleneck &&
    generation >= bottleneck.start &&
    generation < bottleneck.start + bottleneck.duration
  ) {
    return Math.min(N, bottleneck.size);
  }
  return N;
}

/** True if the allele cannot come back once its count is zero. */
export function lossIsFinal(params: Params): boolean {
  return params.v === 0 && (params.m === 0 || params.pm === 0);
}

/** True if the allele cannot be dislodged once every copy is A. */
export function fixationIsFinal(params: Params): boolean {
  return params.u === 0 && (params.m === 0 || params.pm === 1);
}

/** Copies of A at the start: a single new mutation, or the nearest count to p0 that segregates. */
export function initialCount(N: number, p0: number, newAllele: boolean): number {
  if (newAllele) return 1;
  return Math.min(2 * N - 1, Math.max(1, Math.round(2 * N * p0)));
}

/** One Wright-Fisher generation: 2N gametes drawn with replacement from the parental pool. */
export function wrightFisherStep(
  rng: Rng,
  count: number,
  parents: number,
  offspring: number,
  params: Params,
): number {
  return binomial(rng, 2 * offspring, expectedFrequency(count / (2 * parents), params));
}

/**
 * One Moran generation: 2N birth-death events among 2N gene copies. In each event one copy,
 * chosen uniformly, dies and is replaced by a newborn that carries A with the same
 * post-selection, post-mutation, post-migration probability the Wright-Fisher step uses.
 */
export function moranStep(rng: Rng, count: number, N: number, params: Params): number {
  const copies = 2 * N;
  let k = count;
  let remaining = copies;
  while (remaining > 0) {
    const x = k / copies;
    const born = expectedFrequency(x, params);
    const up = born * (1 - x);
    const change = up + (1 - born) * x;
    if (change <= 0) break;
    if (change < 0.2) {
      // Most events replace a copy with one of the same kind. Their number before the next
      // real change is geometric, so they are skipped in one draw; the chain stays exact.
      const idle = Math.floor(Math.log(1 - rng.next()) / Math.log1p(-change));
      if (idle >= remaining) break;
      remaining -= idle + 1;
      k += rng.next() * change < up ? 1 : -1;
    } else {
      remaining -= 1;
      const r = rng.next();
      if (r < up) k += 1;
      else if (r < change) k -= 1;
    }
  }
  return k;
}

/**
 * Advances one generation. A Moran population has no natural way to change size, so when a
 * bottleneck starts or ends the new population is founded by one round of binomial sampling
 * from the old one, and the birth-death events of that generation follow.
 */
export function step(
  rng: Rng,
  count: number,
  parents: number,
  offspring: number,
  params: Params,
): number {
  if (params.model === 'wf') return wrightFisherStep(rng, count, parents, offspring, params);
  const founded =
    parents === offspring ? count : binomial(rng, 2 * offspring, count / (2 * parents));
  return moranStep(rng, founded, offspring, params);
}

export type Fate = 'lost' | 'fixed' | 'segregating';

export function fateOf(count: number, N: number): Fate {
  return count <= 0 ? 'lost' : count >= 2 * N ? 'fixed' : 'segregating';
}

export interface Run {
  readonly N: number;
  /** Replaceable, so that a bottleneck can be called while the run is under way. */
  params: Params;
  /** Copies of A in each generation so far, starting with generation 0. */
  readonly counts: number[];
  /** Diploid size of each generation so far. */
  readonly sizes: number[];
  /** Frequency of A in each generation so far. */
  readonly freqs: number[];
  /** First generation without a copy of A, if there has been one. */
  firstLost: number | null;
  /** First generation with nothing but A, if there has been one. */
  firstFixed: number | null;
}

export function createRun(N: number, count0: number, params: Params): Run {
  const run: Run = {
    N,
    params,
    counts: [count0],
    sizes: [N],
    freqs: [count0 / (2 * N)],
    firstLost: null,
    firstFixed: null,
  };
  return run;
}

export function generationOf(run: Run): number {
  return run.counts.length - 1;
}

export function currentFate(run: Run): Fate {
  const t = generationOf(run);
  return fateOf(run.counts[t], run.sizes[t]);
}

/** True once nothing can change any more. */
export function isAbsorbed(run: Run): boolean {
  const fate = currentFate(run);
  return (
    (fate === 'lost' && lossIsFinal(run.params)) ||
    (fate === 'fixed' && fixationIsFinal(run.params))
  );
}

export function advance(run: Run, rng: Rng): void {
  const t = generationOf(run);
  const parents = run.sizes[t];
  const offspring = sizeAt(run.N, t + 1, run.params.bottleneck);
  const count = isAbsorbed(run)
    ? (run.counts[t] / parents) * offspring
    : step(rng, run.counts[t], parents, offspring, run.params);
  run.counts.push(count);
  run.sizes.push(offspring);
  run.freqs.push(count / (2 * offspring));
  if (count <= 0 && run.firstLost === null) run.firstLost = t + 1;
  if (count >= 2 * offspring && run.firstFixed === null) run.firstFixed = t + 1;
}

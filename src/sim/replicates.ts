import {
  fateOf,
  fixationIsFinal,
  lossIsFinal,
  sizeAt,
  step,
  type Fate,
  type Params,
} from './model';
import { createRng } from './rng';

export interface ReplicateSetup {
  N: number;
  count0: number;
  params: Params;
  /** Generations that are recorded and drawn. */
  window: number;
  /**
   * Runs still segregating at the end of the window are continued, unrecorded, up to this
   * generation so that fixation probability and waiting times are not cut short.
   */
  cap: number;
  seed: number;
  /** Keeps the replicates of one lane apart from those of another. */
  stream: number;
  /** Every stride-th generation of a trajectory is kept for drawing. */
  stride: number;
}

export interface ReplicateTotals {
  runs: number;
  /** State at the end of the window. */
  windowLost: number;
  windowFixed: number;
  windowSegregating: number;
  /** Final fate, counting the continuation. Only filled when both boundaries are final. */
  fixed: number;
  lost: number;
  open: number;
  sumFixTime: number;
  sumFixTime2: number;
  sumLossTime: number;
  sumLossTime2: number;
  /** Sum over runs of 2pq in each generation of the window. */
  sumH: Float64Array;
}

export function emptyTotals(window: number): ReplicateTotals {
  return {
    runs: 0,
    windowLost: 0,
    windowFixed: 0,
    windowSegregating: 0,
    fixed: 0,
    lost: 0,
    open: 0,
    sumFixTime: 0,
    sumFixTime2: 0,
    sumLossTime: 0,
    sumLossTime2: 0,
    sumH: new Float64Array(window + 1),
  };
}

export interface ReplicateResult {
  trajectory: Float32Array;
  /** State at the end of the window. */
  fate: Fate;
}

/** A generous number of generations for every neutral run to reach a boundary. */
export function defaultCap(N: number, window: number): number {
  return Math.max(window, 60 * N);
}

/** Runs replicate number `index` and adds it to the totals. */
export function runReplicate(
  setup: ReplicateSetup,
  index: number,
  totals: ReplicateTotals,
): ReplicateResult {
  const { N, params, window, stride } = setup;
  const rng = createRng(setup.seed, setup.stream * 100003 + index + 1);
  const finalLoss = lossIsFinal(params);
  const finalFix = fixationIsFinal(params);
  const trajectory = new Float32Array(Math.floor(window / stride) + 1);

  let size = N;
  let count = setup.count0;
  let absorbedAt: number | null = null;
  let p = count / (2 * size);
  trajectory[0] = p;
  totals.sumH[0] += 2 * p * (1 - p);

  const settled = () => (count <= 0 && finalLoss) || (count >= 2 * size && finalFix);

  for (let t = 1; t <= window; t++) {
    const next = sizeAt(N, t, params.bottleneck);
    if (absorbedAt === null) {
      count = step(rng, count, size, next, params);
      size = next;
      if (settled()) absorbedAt = t;
    } else {
      count = (count / size) * next;
      size = next;
    }
    p = count / (2 * size);
    totals.sumH[t] += 2 * p * (1 - p);
    if (t % stride === 0) trajectory[t / stride] = p;
  }

  const fate = fateOf(count, size);
  totals.runs += 1;
  if (fate === 'lost') totals.windowLost += 1;
  else if (fate === 'fixed') totals.windowFixed += 1;
  else totals.windowSegregating += 1;

  if (finalLoss && finalFix) {
    for (let t = window + 1; absorbedAt === null && t <= setup.cap; t++) {
      const next = sizeAt(N, t, params.bottleneck);
      count = step(rng, count, size, next, params);
      size = next;
      if (settled()) absorbedAt = t;
    }
    if (absorbedAt === null) {
      totals.open += 1;
    } else if (count <= 0) {
      totals.lost += 1;
      totals.sumLossTime += absorbedAt;
      totals.sumLossTime2 += absorbedAt * absorbedAt;
    } else {
      totals.fixed += 1;
      totals.sumFixTime += absorbedAt;
      totals.sumFixTime2 += absorbedAt * absorbedAt;
    }
  }
  return { trajectory, fate };
}

/** Runs a whole batch without keeping the trajectories. */
export function runReplicates(setup: ReplicateSetup, replicates: number): ReplicateTotals {
  const totals = emptyTotals(setup.window);
  for (let i = 0; i < replicates; i++) runReplicate(setup, i, totals);
  return totals;
}

export interface Estimate {
  mean: number;
  /** Standard error of the mean; NaN with fewer than two values. */
  se: number;
  n: number;
}

export function estimate(sum: number, sumSquares: number, n: number): Estimate {
  if (n === 0) return { mean: NaN, se: NaN, n };
  const mean = sum / n;
  const variance = n > 1 ? Math.max(0, (sumSquares - n * mean * mean) / (n - 1)) : NaN;
  return { mean, se: Math.sqrt(variance / n), n };
}

/** 95% Wilson score interval for a proportion. */
export function wilson(successes: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.959964;
  const phat = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (phat + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

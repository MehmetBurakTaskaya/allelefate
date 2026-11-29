import { initialCount, type ModelKind, type Params } from '../sim';

export interface AppState {
  /** Diploid individuals in each lane. */
  sizes: [number, number, number];
  /** Starting frequency of allele A. */
  p0: number;
  /** Start from a single copy, 1/(2N), instead of p0. */
  newAllele: boolean;
  generations: number;
  s: number;
  h: number;
  /** Mutation A -> a. */
  u: number;
  /** Mutation a -> A. */
  v: number;
  m: number;
  pm: number;
  bottleneck: { on: boolean; start: number; duration: number; size: number };
  model: ModelKind;
  seed: number;
  /** Generations per second. */
  rate: number;
  /** Draw the individuals grouped by genotype instead of in random order. */
  sorted: boolean;
  /** Runs per population in the replicate panel. */
  replicates: number;
}

export const RATES = [2, 5, 10, 20, 50, 100, 200] as const;

export const SIZES = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 100000];

const oneTwoFive = (fromExp: number, toExp: number, last = 1) => {
  const out: number[] = [];
  for (let e = fromExp; e <= toExp; e++) {
    for (const lead of [1, 2, 5]) {
      if (e === toExp && lead > last) break;
      out.push(Number(`${lead}e${e}`));
    }
  }
  return out;
};

const POSITIVE_S = oneTwoFive(-3, -1, 5);

/** Slider stops. Rates span orders of magnitude, so the sliders move in 1-2-5 steps. */
export const STOPS = {
  s: [...POSITIVE_S.map((x) => -x).reverse(), 0, ...POSITIVE_S],
  mutation: [0, ...oneTwoFive(-6, -1, 1)],
  migration: [0, ...oneTwoFive(-4, -1, 5)],
  generations: [50, 100, 200, 400, 1000, 2000, 5000],
  bottleneckSize: [1, 2, 5, 10, 20, 50, 100],
};

export const LIMITS = {
  size: [2, 100000],
  p0: [0.01, 0.99],
  h: [0, 1],
  pm: [0, 1],
  bottleneckStart: [1, 5000],
  bottleneckDuration: [1, 50],
  replicates: [100, 3000],
} as const;

export const DEFAULT_STATE: AppState = {
  sizes: [20, 200, 2000],
  p0: 0.5,
  newAllele: false,
  generations: 400,
  s: 0,
  h: 0.5,
  u: 0,
  v: 0,
  m: 0,
  pm: 0.5,
  bottleneck: { on: false, start: 60, duration: 10, size: 5 },
  model: 'wf',
  // The year of Wright's "Evolution in Mendelian populations".
  seed: 1931,
  rate: 20,
  sorted: false,
  replicates: 300,
};

export function cloneState(state: AppState): AppState {
  return {
    ...state,
    sizes: [...state.sizes] as AppState['sizes'],
    bottleneck: { ...state.bottleneck },
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function nearest(stops: readonly number[], value: number): number {
  return stops.reduce((best, x) => (Math.abs(x - value) < Math.abs(best - value) ? x : best));
}

const trim = (value: number) => String(Number(value.toPrecision(6)));

export function encodeState(state: AppState): string {
  const b = state.bottleneck;
  const params = new URLSearchParams({
    n: state.sizes.join('-'),
    p: trim(state.p0),
    new: state.newAllele ? '1' : '0',
    gen: String(state.generations),
    s: trim(state.s),
    h: trim(state.h),
    u: trim(state.u),
    v: trim(state.v),
    m: trim(state.m),
    pm: trim(state.pm),
    bn: b.on ? '1' : '0',
    bt: String(b.start),
    bd: String(b.duration),
    bs: String(b.size),
    model: state.model,
    seed: String(state.seed),
    rate: String(state.rate),
    sort: state.sorted ? '1' : '0',
    reps: String(state.replicates),
  });
  return params.toString();
}

export function decodeState(query: string): AppState {
  const params = new URLSearchParams(query);
  const d = DEFAULT_STATE;
  const state = cloneState(d);

  const number = (key: string, fallback: number, [min, max]: readonly [number, number]) => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? clamp(value, min, max) : fallback;
  };
  const stop = (key: string, fallback: number, stops: readonly number[]) => {
    const raw = params.get(key);
    const value = Number(raw);
    return raw === null || raw.trim() === '' || !Number.isFinite(value)
      ? fallback
      : nearest(stops, value);
  };
  const flag = (key: string, fallback: boolean) =>
    params.get(key) === null ? fallback : params.get(key) === '1';

  (params.get('n') ?? '').split('-').forEach((raw, i) => {
    const value = Number(raw);
    if (raw !== '' && Number.isFinite(value) && i < 3) {
      state.sizes[i] = Math.round(clamp(value, ...LIMITS.size));
    }
  });
  state.p0 = number('p', d.p0, LIMITS.p0);
  state.newAllele = flag('new', d.newAllele);
  state.generations = stop('gen', d.generations, STOPS.generations);
  state.s = stop('s', d.s, STOPS.s);
  state.h = number('h', d.h, LIMITS.h);
  state.u = stop('u', d.u, STOPS.mutation);
  state.v = stop('v', d.v, STOPS.mutation);
  state.m = stop('m', d.m, STOPS.migration);
  state.pm = number('pm', d.pm, LIMITS.pm);
  state.bottleneck = {
    on: flag('bn', d.bottleneck.on),
    start: Math.round(number('bt', d.bottleneck.start, LIMITS.bottleneckStart)),
    duration: Math.round(number('bd', d.bottleneck.duration, LIMITS.bottleneckDuration)),
    size: stop('bs', d.bottleneck.size, STOPS.bottleneckSize),
  };
  state.model = params.get('model') === 'moran' ? 'moran' : 'wf';
  state.seed = Math.round(number('seed', d.seed, [0, 999999]));
  state.rate = nearest(RATES, number('rate', d.rate, [RATES[0], RATES[RATES.length - 1]]));
  state.sorted = flag('sort', d.sorted);
  state.replicates = nearest(
    [100, 300, 1000, 3000],
    number('reps', d.replicates, LIMITS.replicates),
  );
  return state;
}

/** The parameters every lane shares. */
export function paramsOf(state: AppState): Params {
  const b = state.bottleneck;
  return {
    model: state.model,
    s: state.s,
    h: state.h,
    u: state.u,
    v: state.v,
    m: state.m,
    pm: state.pm,
    bottleneck: b.on ? { start: b.start, duration: b.duration, size: b.size } : null,
  };
}

export function startCount(state: AppState, lane: number): number {
  return initialCount(state.sizes[lane], state.p0, state.newAllele);
}

/** The frequency a lane actually starts at, after rounding to whole copies. */
export function startFrequency(state: AppState, lane: number): number {
  return startCount(state, lane) / (2 * state.sizes[lane]);
}

export const PRESETS: Record<string, (state: AppState) => void> = {
  default: () => {},
  new: (state) => {
    state.newAllele = true;
    state.sizes = [10, 100, 1000];
    state.generations = 200;
  },
  beneficial: (state) => {
    state.newAllele = true;
    state.s = 0.05;
    state.generations = 1000;
    state.rate = 50;
  },
  harmful: (state) => {
    state.s = -0.02;
    state.p0 = 0.5;
    state.generations = 400;
  },
  bottleneck: (state) => {
    state.sizes = [200, 2000, 20000];
    state.bottleneck = { on: true, start: 60, duration: 10, size: 5 };
    state.generations = 200;
    state.rate = 10;
  },
  mutation: (state) => {
    state.u = 0.002;
    state.v = 0.002;
    state.generations = 2000;
    state.rate = 100;
  },
  migration: (state) => {
    state.p0 = 0.1;
    state.m = 0.01;
    state.pm = 0.6;
    state.generations = 1000;
    state.rate = 50;
  },
  moran: (state) => {
    state.model = 'moran';
  },
};

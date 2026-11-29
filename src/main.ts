import './styles.css';
import {
  advance,
  createRng,
  createRun,
  currentFate,
  effectiveSize,
  expectedHeterozygosity,
  fixationIsFinal,
  fixationProbability,
  generationOf,
  lossIsFinal,
  meanAbsorptionTime,
  meanFixationTime,
  meanLossTime,
  type Bottleneck,
  type Params,
  type Rng,
  type Run,
} from './sim';
import { buildControls, type ChangeKind } from './ui/controls';
import { gens, int, list, percent, prob, signed } from './ui/format';
import { LaneView } from './ui/laneview';
import { MapView } from './ui/mapview';
import { MAX_LINES, ReplicateView, type ReplicateLane } from './ui/repview';
import {
  DEFAULT_STATE,
  PRESETS,
  RATES,
  cloneState,
  decodeState,
  encodeState,
  paramsOf,
  startCount,
  startFrequency,
  type AppState,
} from './ui/state';
import { initTheme, readPalette } from './ui/theme';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let state: AppState = decodeState(window.location.search);
let palette = readPalette();
let params: Params = paramsOf(state);
let runs: Run[] = [];
let rngs: Rng[] = [];
let theoryH: Float64Array[] = [];
/** Simulation time in generations; the lanes are advanced to its whole part. */
let clock = 0;
let playing = false;
let dirty = true;
let lastFrame = 0;
let verdictKey = '';

const playButton = $<HTMLButtonElement>('play');
const bottleneckButton = $<HTMLButtonElement>('bottleneck-now');
const finishButton = $<HTMLButtonElement>('finish');
const seedInput = $<HTMLInputElement>('seed');
const rateOutput = $('rate');
const clockLine = $('clock');
const repCount = $<HTMLSelectElement>('rep-count');
const repStatus = $('rep-status');
const repSummary = $('rep-summary');

const laneViews = [0, 1, 2].map(
  (i) =>
    new LaneView(i, (N) => {
      state.sizes[i] = N;
      changed('model');
    }),
);
$('lanes').append(...laneViews.map((view) => view.root));

const mapView = new MapView($<HTMLCanvasElement>('map-canvas'), $('map-readout'), $('map-summary'));

const replicateView = new ReplicateView($('rep-grid'), (done, total, finished) => {
  repStatus.textContent = finished
    ? `${int(total / 3)} runs per population, seed ${state.seed}.`
    : `${int(done)} of ${int(total)} runs…`;
  repSummary.textContent = finished ? replicateSummary() : '';
});
let replicatesSeen = false;
let replicateTimer = 0;

const controls = buildControls($<HTMLFormElement>('settings'), () => state, changed);

/** The bottleneck as far as one lane is concerned: none if the lane is already that small. */
function laneBottleneck(N: number): Bottleneck | null {
  const b = params.bottleneck;
  return b && b.size < N ? b : null;
}

function driftTheory(lane: number): Float64Array {
  const p = startFrequency(state, lane);
  return expectedHeterozygosity(
    2 * p * (1 - p),
    state.sizes[lane],
    state.generations,
    state.model,
    params.bottleneck,
  );
}

function reset(): void {
  state.bottleneck.start = Math.min(state.bottleneck.start, state.generations);
  params = paramsOf(state);
  runs = state.sizes.map((N, i) => createRun(N, startCount(state, i), params));
  rngs = state.sizes.map((_, i) => createRng(state.seed, i + 1));
  theoryH = state.sizes.map((_, i) => driftTheory(i));
  laneViews.forEach((view, i) => view.setSize(state.sizes[i]));
  clock = 0;
  verdictKey = '';
  if (reducedMotion.matches) {
    // Nothing moves by itself: the page shows the finished run.
    playing = false;
    advanceTo(state.generations, Infinity);
    clock = state.generations;
  } else {
    playing = true;
  }
  dirty = true;
}

function generation(): number {
  return generationOf(runs[0]);
}

/** Advances all three lanes together, giving up for this frame once the budget is spent. */
function advanceTo(target: number, budgetMs: number): void {
  const started = performance.now();
  let t = generation();
  while (t < target) {
    for (let i = 0; i < runs.length; i++) advance(runs[i], rngs[i]);
    t += 1;
    dirty = true;
    if ((t & 7) === 0 && performance.now() - started > budgetMs) break;
  }
}

function changed(kind: ChangeKind): void {
  if (kind === 'model') {
    reset();
    scheduleReplicates();
    drawMap();
  }
  dirty = true;
  syncChrome();
  scheduleUrl();
}

let urlTimer = 0;
function scheduleUrl(): void {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => {
    const query = encodeState(state);
    const fresh = query === encodeState(DEFAULT_STATE);
    history.replaceState(null, '', fresh ? window.location.pathname : `?${query}`);
  }, 200);
}

function syncChrome(): void {
  const done = generation() >= state.generations;
  playButton.textContent = done ? 'Replay' : playing ? 'Pause' : 'Play';
  finishButton.disabled = done;
  bottleneckButton.disabled = done;
  rateOutput.textContent = `${state.rate}/s`;
  $<HTMLButtonElement>('slower').disabled = state.rate === RATES[0];
  $<HTMLButtonElement>('faster').disabled = state.rate === RATES[RATES.length - 1];
  if (document.activeElement !== seedInput) seedInput.value = String(state.seed);
  repCount.value = String(state.replicates);
  $('rep-count-text').textContent = int(state.replicates);
}

function describeForces(): string {
  const parts: string[] = [state.model === 'moran' ? 'Moran' : 'Wright–Fisher'];
  parts.push(state.s === 0 ? 'neutral' : `s = ${signed(state.s)}, h = ${state.h.toFixed(2)}`);
  if (state.u + state.v > 0) parts.push('mutation');
  if (state.m > 0) parts.push('migration');
  return parts.join(' · ');
}

function laneName(lane: number): string {
  const distinct = new Set(state.sizes).size === 3;
  return distinct ? `N = ${int(state.sizes[lane])}` : `lane ${lane + 1}`;
}

function updateVerdict(): void {
  const t = generation();
  const done = t >= state.generations;
  const finalLoss = lossIsFinal(params);
  const finalFix = fixationIsFinal(params);
  const fates = runs.map((run) => {
    const fate = currentFate(run);
    if (fate === 'lost' && finalLoss) return 'lost';
    if (fate === 'fixed' && finalFix) return 'fixed';
    return 'segregating';
  });
  const settled = fates.every((fate) => fate !== 'segregating');
  const key = `${fates.join()}/${done}/${playing}/${encodeState(state)}`;

  const inBottleneck = runs[0].sizes[t] < runs[0].N || runs[2].sizes[t] < runs[2].N;
  clockLine.innerHTML =
    `Generation <b>${int(t)}</b> of ${int(state.generations)} · ${describeForces()}` +
    (inBottleneck ? ' · <b>bottleneck</b>' : '');

  if (key === verdictKey) return;
  verdictKey = key;

  const groups: Array<[fate: string, lanes: number[]]> = [];
  fates.forEach((fate, lane) => {
    const group = groups.find(([name]) => name === fate);
    if (group) group[1].push(lane);
    else groups.push([fate, [lane]]);
  });
  const showP = done || !playing;
  const phrases = groups.map(([fate, lanes]) => {
    if (fate === 'segregating') {
      const names = lanes.map(
        (lane) => laneName(lane) + (showP ? ` (p = ${prob(runs[lane].freqs[t])})` : ''),
      );
      const word = finalLoss && finalFix ? 'still segregating' : 'segregating';
      return `${word} in ${list(names)}`;
    }
    const names = lanes.map((lane, k) => {
      const at = fate === 'lost' ? runs[lane].firstLost! : runs[lane].firstFixed!;
      return `${laneName(lane)} after ${int(at)}${k === 0 ? ' generations' : ''}`;
    });
    return `${fate} in ${list(names)}`;
  });
  const line = phrases.join(', ');
  $('verdict-line').textContent =
    line.charAt(0).toUpperCase() + line.slice(1) + (done || settled ? '.' : ' so far.');

  const sentences: string[] = [];
  const sizes = state.sizes;
  const ne = (N: number) => effectiveSize(state.model, N);
  const start = state.newAllele
    ? 'Each population started with a single copy of the allele'
    : `All three started at p = ${state.p0.toFixed(2)}`;
  sentences.push(`${start} and follow the same rules.`);
  if (!(finalLoss && finalFix)) {
    sentences.push(
      'Mutation or migration keeps supplying the allele, so no outcome is permanent: the larger the population, the closer it stays to the balance point.',
    );
  } else if (state.s === 0) {
    if (state.newAllele) {
      sentences.push(
        `A neutral copy is fixed with probability 1/(2N), here ${list(sizes.map((N) => prob(1 / (2 * N))))}, and in the rare runs where that happens it takes about 4Nₑ generations: ${list(sizes.map((N) => int(4 * ne(N))))}.`,
      );
    } else if (!params.bottleneck) {
      sentences.push(
        `For a neutral allele the chance of fixation is its starting frequency in every one of them. Only the wait depends on size: on average ${list(sizes.map((N, i) => gens(meanAbsorptionTime(startFrequency(state, i), ne(N)))))} generations until it is lost or fixed.`,
      );
    } else {
      sentences.push(
        'For a neutral allele the chance of fixation is its starting frequency in every one of them, bottleneck or not.',
      );
    }
  } else if (!params.bottleneck) {
    sentences.push(
      `With s = ${signed(state.s)} and h = ${state.h.toFixed(2)}, theory puts the chance of fixation at ${list(sizes.map((N, i) => prob(fixationProbability(startFrequency(state, i), ne(N), state.s, state.h))))}.`,
    );
  }
  const b = params.bottleneck;
  if (b) {
    const kept = Math.pow(1 - 1 / (2 * b.size), b.duration);
    sentences.push(
      `The bottleneck (${int(b.size)} individual${b.size === 1 ? '' : 's'} from generation ${int(b.start)} for ${int(b.duration)}) leaves about ${percent(kept)} of the expected heterozygosity in the lanes it cuts, and the recovery does not bring the rest back.`,
    );
  }
  if (state.model === 'moran') {
    sentences.push('In the Moran model drift runs twice as fast per generation (Nₑ = N/2).');
  }
  $('verdict-detail').textContent = sentences.join(' ');
}

function draw(): void {
  runs.forEach((run, i) =>
    laneViews[i].draw(run, palette, {
      generations: state.generations,
      seed: state.seed,
      sorted: state.sorted,
      theoryH: theoryH[i],
    }),
  );
  updateVerdict();
}

function drawMap(): void {
  mapView.draw({ sizes: state.sizes, s: state.s, h: state.h, model: state.model }, palette);
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (playing) {
    clock = Math.min(state.generations, clock + dt * state.rate);
    advanceTo(Math.floor(clock), 10);
    // If the frame budget ran out, the clock waits for the lanes.
    clock = Math.min(clock, generation() + 1);
    if (generation() >= state.generations) {
      playing = false;
      syncChrome();
    }
  }
  if (dirty) {
    dirty = false;
    draw();
  }
  requestAnimationFrame(frame);
}

// Replicates

function replicateLanes(): ReplicateLane[] {
  const final = lossIsFinal(params) && fixationIsFinal(params);
  const G = state.generations;
  return state.sizes.map((N, lane) => {
    const p = startFrequency(state, lane);
    const ne = effectiveSize(state.model, N);
    const constant = laneBottleneck(N) === null;
    const neutral = state.s === 0;
    // A Moran generation costs 2N events, so the unrecorded continuation gets a budget.
    const cap =
      state.model === 'moran'
        ? Math.max(G, Math.min(30 * N, Math.floor(2e8 / (state.replicates * 2 * N))))
        : Math.max(G, 60 * N);
    return {
      setup: {
        N,
        count0: startCount(state, lane),
        params,
        window: G,
        cap,
        seed: state.seed,
        stream: lane + 1,
        stride: Math.max(1, Math.ceil(G / 400)),
      },
      theory: {
        fixation: !final
          ? null
          : neutral
            ? p
            : constant
              ? fixationProbability(p, ne, state.s, state.h)
              : null,
        fixationTime: final && neutral && constant ? meanFixationTime(p, ne) : null,
        lossTime: final && neutral && constant ? meanLossTime(p, ne) : null,
        heterozygosity: driftTheory(lane),
      },
      final,
    };
  });
}

function startReplicates(): void {
  window.clearTimeout(replicateTimer);
  replicateView.start(replicateLanes(), state.replicates, palette);
}

function scheduleReplicates(): void {
  if (!replicatesSeen) return;
  replicateView.stop();
  repStatus.textContent = 'Waiting for the settings to settle…';
  repSummary.textContent = '';
  window.clearTimeout(replicateTimer);
  replicateTimer = window.setTimeout(startReplicates, 350);
}

function replicateSummary(): string {
  const lanes = replicateView.state;
  if (lanes.some((l) => !l.totals)) return '';
  const G = state.generations;
  const totals = lanes.map((l) => l.totals!);
  const sizes = lanes.map((l) => l.lane.setup.N);
  const final = lanes[0].lane.final;
  const digits = state.replicates >= 1000 ? 1 : 0;
  const decided = totals.map((t) => t.fixed + t.lost);
  const fixedShare = totals.map((t, i) => (decided[i] ? t.fixed / decided[i] : NaN));
  const meanH = totals.map((t) => t.sumH[G] / t.runs);
  const out: string[] = [];
  const drawn =
    state.replicates > MAX_LINES ? ` The charts draw the first ${MAX_LINES} runs of each.` : '';

  if (!final) {
    out.push(
      `At generation ${int(G)} the allele is segregating in ${list(totals.map((t) => percent(t.windowSegregating / t.runs, digits)))} of the runs (N = ${list(sizes.map(int))}), with a mean heterozygosity of ${list(meanH.map((h) => h.toFixed(3)))}. Drift alone would have left ${list(lanes.map((l) => l.lane.theory.heterozygosity[G].toFixed(3)))}.`,
    );
  } else if (state.s === 0 && !state.newAllele) {
    const waits = totals.map((t, i) => (t.sumFixTime + t.sumLossTime) / Math.max(1, decided[i]));
    out.push(
      `Fixed in ${list(fixedShare.map((x) => percent(x, digits)))} of the runs for N = ${list(sizes.map(int))}: population size does not move the odds, which are the starting frequency (${percent(state.p0, 0)}). It moves the wait, here ${list(waits.map(gens))} generations on average until the allele is lost or fixed.`,
    );
  } else if (state.s === 0) {
    out.push(
      `A single neutral copy went to fixation in ${list(totals.map((t) => `${int(t.fixed)} of ${int(t.runs)}`))} runs (N = ${list(sizes.map(int))}); the expectation is 1/(2N), or ${list(sizes.map((N) => percent(1 / (2 * N), 2)))}. It is not that large populations protect a new allele. They make each copy a smaller share.`,
    );
  } else if (state.s > 0 && state.newAllele) {
    out.push(
      `A new copy with s = ${signed(state.s)} was lost in ${list(totals.map((t, i) => percent(t.lost / Math.max(1, decided[i]), 1)))} of the runs (N = ${list(sizes.map(int))}). An advantage does not make an allele safe while it is rare: the first few generations are a matter of luck in a population of any size.`,
    );
  } else {
    out.push(
      `With s = ${signed(state.s)} the allele was fixed in ${list(fixedShare.map((x) => percent(x, digits)))} of the runs for N = ${list(sizes.map(int))}. The same coefficient that hardly matters in the small population decides nearly every run in the large one.`,
    );
  }
  const b = params.bottleneck;
  if (b && b.start + b.duration <= G) {
    const without = state.sizes.map((N, i) => {
      const p = startFrequency(state, i);
      return expectedHeterozygosity(2 * p * (1 - p), N, G, state.model, null)[G];
    });
    out.push(
      `Long after the bottleneck, at generation ${int(G)}, mean heterozygosity stands at ${list(meanH.map((h) => h.toFixed(3)))}; without it drift alone would have left ${list(without.map((h) => h.toFixed(3)))}. The population is back to full size, and the variation is not.`,
    );
  }
  return out.join(' ') + drawn;
}

// Wiring

function togglePlay(): void {
  if (generation() >= state.generations) {
    const reduced = reducedMotion.matches;
    reset();
    if (reduced) {
      // An explicit replay is a request for motion.
      runs = state.sizes.map((N, i) => createRun(N, startCount(state, i), params));
      rngs = state.sizes.map((_, i) => createRng(state.seed, i + 1));
      clock = 0;
      playing = true;
    }
  } else {
    playing = !playing;
  }
  verdictKey = '';
  dirty = true;
  syncChrome();
}

function restart(): void {
  reset();
  syncChrome();
}

function finish(): void {
  advanceTo(state.generations, Infinity);
  clock = state.generations;
  playing = false;
  dirty = true;
  syncChrome();
}

function stepOnce(): void {
  playing = false;
  advanceTo(Math.min(state.generations, generation() + 1), Infinity);
  clock = generation();
  verdictKey = '';
  dirty = true;
  syncChrome();
}

function changeRate(direction: number): void {
  const index = RATES.indexOf(state.rate as (typeof RATES)[number]);
  state.rate = RATES[Math.min(RATES.length - 1, Math.max(0, index + direction))];
  changed('display');
}

function bottleneckNow(): void {
  const t = generation();
  if (t >= state.generations) return;
  // Generations already simulated are untouched, so the run does not need to start over
  // and the link still reproduces it.
  state.bottleneck = { ...state.bottleneck, on: true, start: t + 1 };
  params = paramsOf(state);
  runs.forEach((run) => (run.params = params));
  theoryH = state.sizes.map((_, i) => driftTheory(i));
  controls.sync();
  scheduleReplicates();
  verdictKey = '';
  dirty = true;
  scheduleUrl();
}

function newSeed(): void {
  state.seed = Math.floor(Math.random() * 1000000);
  changed('model');
}

function runReplicatesNow(): void {
  replicatesSeen = true;
  startReplicates();
}

playButton.addEventListener('click', togglePlay);
$('restart').addEventListener('click', restart);
finishButton.addEventListener('click', finish);
$('slower').addEventListener('click', () => changeRate(-1));
$('faster').addEventListener('click', () => changeRate(1));
bottleneckButton.addEventListener('click', bottleneckNow);
$('reseed').addEventListener('click', newSeed);
$('rep-run').addEventListener('click', runReplicatesNow);

seedInput.addEventListener('change', () => {
  const value = Math.round(Number(seedInput.value));
  if (Number.isFinite(value)) {
    state.seed = Math.min(999999, Math.max(0, value));
    changed('model');
  }
});

repCount.addEventListener('change', () => {
  state.replicates = Number(repCount.value);
  syncChrome();
  scheduleUrl();
  runReplicatesNow();
});

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    const next = cloneState(DEFAULT_STATE);
    next.replicates = state.replicates;
    next.sorted = state.sorted;
    PRESETS[button.dataset.preset!]?.(next);
    state = next;
    controls.sync();
    changed('model');
  });
});

$('reset').addEventListener('click', () => {
  state = cloneState(DEFAULT_STATE);
  controls.sync();
  changed('model');
});

const copyButton = $<HTMLButtonElement>('copy-link');
copyButton.addEventListener('click', async () => {
  const query = encodeState(state);
  const url = `${window.location.origin}${window.location.pathname}?${query}`;
  try {
    await navigator.clipboard.writeText(url);
    copyButton.textContent = 'Link copied';
  } catch {
    // Without clipboard access the link is still in the address bar.
    history.replaceState(null, '', `?${query}`);
    copyButton.textContent = 'Link is in the address bar';
  }
  window.setTimeout(() => (copyButton.textContent = 'Copy link to this setup'), 1800);
});

const shortcuts = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => shortcuts.showModal());

const toggleTheme = initTheme(() => {
  palette = readPalette();
  $('theme-label').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  dirty = true;
  if (runs.length > 0) {
    drawMap();
    replicateView.redraw(palette);
  }
});
$('theme-toggle').addEventListener('click', toggleTheme);

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || shortcuts.open) return;
  const target = event.target as HTMLElement;
  if (target.closest('input, select, textarea')) return;
  // A focused button already acts on Space.
  if (event.key === ' ' && target.closest('button, summary, a')) return;
  const actions: Record<string, () => void> = {
    ' ': togglePlay,
    '[': () => changeRate(-1),
    ']': () => changeRate(1),
    '.': stepOnce,
    r: restart,
    s: finish,
    b: bottleneckNow,
    n: newSeed,
    m: runReplicatesNow,
    t: toggleTheme,
    '?': () => shortcuts.showModal(),
  };
  const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!action) return;
  event.preventDefault();
  action();
});

// The settings are a rail on wide screens and a folded section on narrow ones.
const wide = window.matchMedia('(min-width: 62rem)');
const details = $<HTMLDetailsElement>('settings-details');
details.open = wide.matches;
wide.addEventListener('change', (event) => (details.open = event.matches));

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches && playing) finish();
});

new ResizeObserver(() => {
  dirty = true;
  drawMap();
  replicateView.redraw(palette);
}).observe($('lanes'));

// The replicates cost a few hundred runs per lane; they wait until someone looks.
new IntersectionObserver(
  (entries, observer) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      if (!replicatesSeen) runReplicatesNow();
    }
  },
  { rootMargin: '0px 0px -15% 0px' },
).observe($('rep-grid'));

reset();
syncChrome();
drawMap();
document.fonts.ready.then(() => {
  dirty = true;
  drawMap();
  replicateView.redraw(palette);
});
lastFrame = performance.now();
requestAnimationFrame(frame);

import { estimate, wilson, type Fate, type ReplicateSetup, type ReplicateTotals } from '../sim';
import type { ReplicateJob, ReplicateProgress } from '../worker/replicates.worker';
import { gens, int, percent, prob } from './format';
import { fitCanvas, withAlpha, type Palette } from './theme';

export interface ReplicateLane {
  setup: ReplicateSetup;
  /** Theoretical values, or null where no simple result applies to the current settings. */
  theory: {
    fixation: number | null;
    fixationTime: number | null;
    lossTime: number | null;
    heterozygosity: Float64Array;
  };
  /** Both boundaries are permanent, so "probability of fixation" means something. */
  final: boolean;
}

/** More lines than this add ink but no information. */
export const MAX_LINES = 600;

interface LaneState {
  lane: ReplicateLane;
  totals: ReplicateTotals | null;
  trajectories: Float32Array[];
  fates: Fate[];
  /** Number of trajectories already on the canvas. */
  drawn: number;
  finished: boolean;
}

interface LaneDom {
  title: HTMLElement;
  lines: HTMLCanvasElement;
  bar: [HTMLElement, HTMLElement, HTMLElement];
  shares: HTMLElement;
  hetero: HTMLCanvasElement;
  cells: Record<string, [HTMLElement, HTMLElement]>;
  foot: HTMLElement;
}

const ROWS: Array<[key: string, label: string]> = [
  ['fix', 'Probability of fixation'],
  ['tfix', 'Generations to fixation'],
  ['tloss', 'Generations to loss'],
  ['het', 'Heterozygosity at the end'],
];

export class ReplicateView {
  private readonly dom: LaneDom[] = [];
  private lanes: LaneState[] = [];
  private worker: Worker | null = null;
  private job = 0;
  private replicates = 0;
  private palette: Palette | null = null;

  constructor(
    grid: HTMLElement,
    private readonly onProgress: (done: number, total: number, finished: boolean) => void,
  ) {
    for (let i = 0; i < 3; i++) {
      const root = document.createElement('article');
      root.className = 'rep-lane';
      const title = document.createElement('h3');
      const lines = document.createElement('canvas');
      lines.setAttribute('role', 'img');
      const bar = document.createElement('div');
      bar.className = 'rep-bar';
      const parts = ['is-lost', 'is-seg', 'is-fixed'].map((name) => {
        const span = document.createElement('span');
        span.className = name;
        return span;
      }) as LaneDom['bar'];
      bar.append(...parts);
      const shares = document.createElement('p');
      shares.className = 'rep-shares';
      const caption = document.createElement('p');
      caption.className = 'rep-caption';
      caption.textContent = 'Mean heterozygosity of the runs, and its expectation (dashed)';
      const hetero = document.createElement('canvas');
      hetero.setAttribute('aria-hidden', 'true');

      const stats = document.createElement('dl');
      stats.className = 'rep-stats';
      const headRow = document.createElement('div');
      headRow.className = 'rep-stats-head';
      headRow.innerHTML = '<dt></dt><dd>Simulated</dd><dd>Theory</dd>';
      stats.append(headRow);
      const cells: LaneDom['cells'] = {};
      for (const [key, label] of ROWS) {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = label;
        const simulated = document.createElement('dd');
        const theory = document.createElement('dd');
        row.append(dt, simulated, theory);
        stats.append(row);
        cells[key] = [simulated, theory];
      }
      const foot = document.createElement('p');
      foot.className = 'rep-foot';
      root.append(title, lines, bar, shares, caption, hetero, stats, foot);
      grid.append(root);
      this.dom.push({ title, lines, bar: parts, shares, hetero, cells, foot });
    }
  }

  get state(): ReadonlyArray<{ lane: ReplicateLane; totals: ReplicateTotals | null }> {
    return this.lanes;
  }

  get running(): boolean {
    return this.worker !== null;
  }

  start(lanes: ReplicateLane[], replicates: number, palette: Palette): void {
    this.stop();
    this.palette = palette;
    this.replicates = replicates;
    this.lanes = lanes.map((lane) => ({
      lane,
      totals: null,
      trajectories: [],
      fates: [],
      drawn: 0,
      finished: false,
    }));
    this.redraw(palette);
    this.onProgress(0, replicates * lanes.length, false);

    const id = ++this.job;
    this.worker = new Worker(new URL('../worker/replicates.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<ReplicateProgress>) => {
      const message = event.data;
      if (message.id !== this.job) return;
      const state = this.lanes[message.lane];
      state.totals = message.totals;
      state.trajectories.push(...message.trajectories);
      state.fates.push(...message.fates);
      state.finished = message.finished;
      this.drawLines(message.lane, false);
      this.drawStats(message.lane);
      const done = this.lanes.reduce((sum, l) => sum + (l.totals?.runs ?? 0), 0);
      const finished = this.lanes.every((l) => l.finished);
      if (finished) this.stop();
      this.onProgress(done, this.replicates * this.lanes.length, finished);
    };
    const job: ReplicateJob = {
      id,
      lanes: lanes.map((lane) => lane.setup),
      replicates,
      keep: MAX_LINES,
    };
    this.worker.postMessage(job);
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  redraw(palette: Palette): void {
    this.palette = palette;
    this.lanes.forEach((_, i) => {
      this.drawLines(i, true);
      this.drawStats(i);
    });
  }

  private drawLines(index: number, fromScratch: boolean): void {
    const palette = this.palette;
    const state = this.lanes[index];
    const dom = this.dom[index];
    const width = dom.lines.clientWidth;
    if (!palette || !state || width === 0) return;
    const height = 220;
    const resized =
      dom.lines.style.height !== `${height}px` || dom.lines.dataset.w !== String(width);
    const ctx = fitCanvas(dom.lines, width, height);
    dom.lines.dataset.w = String(width);
    const { window: G, stride, N } = state.lane.setup;
    const left = 26;
    const right = width - 8;
    const top = 10;
    const bottom = height - 22;
    const X = (g: number) => left + (g / G) * (right - left);
    const Y = (p: number) => bottom - p * (bottom - top);

    if (fromScratch || resized) {
      state.drawn = 0;
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const p of [0, 0.5, 1]) {
        ctx.moveTo(left, Math.round(Y(p)) + 0.5);
        ctx.lineTo(right, Math.round(Y(p)) + 0.5);
      }
      ctx.stroke();
      const b = state.lane.setup.params.bottleneck;
      if (b && b.start <= G && b.size < N) {
        ctx.fillStyle = withAlpha(palette.ink, 0.1);
        const bx = X(b.start - 0.5);
        ctx.fillRect(
          bx,
          top,
          Math.max(1.5, Math.min(right, X(b.start + b.duration - 0.5)) - bx),
          bottom - top,
        );
      }
      ctx.font = `500 11px ${palette.fontSans}`;
      ctx.fillStyle = palette.muted;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText('1', left - 6, Y(1) + 3);
      ctx.fillText('p', left - 6, Y(0.5));
      ctx.fillText('0', left - 6, Y(0) - 3);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText('0', left, bottom + 6);
      ctx.textAlign = 'right';
      ctx.fillText(`generation ${int(G)}`, right, bottom + 6);
    }

    const alpha = Math.max(0.05, Math.min(0.5, 36 / Math.min(this.replicates, MAX_LINES)));
    const colour: Record<Fate, string> = {
      lost: withAlpha(palette.alleleB, alpha),
      fixed: withAlpha(palette.alleleA, alpha),
      segregating: withAlpha(palette.ink, alpha * 0.9),
    };
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    for (let i = state.drawn; i < state.trajectories.length; i++) {
      const line = state.trajectories[i];
      ctx.strokeStyle = colour[state.fates[i]];
      ctx.beginPath();
      ctx.moveTo(X(0), Y(line[0]));
      for (let k = 1; k < line.length; k++) {
        ctx.lineTo(X(k * stride), Y(line[k]));
        // Nothing happens after a boundary is reached for good; skip the flat tail.
        if (state.lane.final && (line[k] === 0 || line[k] === 1)) {
          ctx.lineTo(X((line.length - 1) * stride), Y(line[k]));
          break;
        }
      }
      ctx.stroke();
    }
    state.drawn = state.trajectories.length;
  }

  private drawStats(index: number): void {
    const palette = this.palette;
    const state = this.lanes[index];
    const dom = this.dom[index];
    if (!palette || !state) return;
    const { setup, theory, final } = state.lane;
    const totals = state.totals;
    const G = setup.window;
    dom.title.textContent = `N = ${int(setup.N)}`;

    const runs = totals?.runs ?? 0;
    const share = (n: number) => (runs === 0 ? 0 : n / runs);
    const lost = share(totals?.windowLost ?? 0);
    const seg = share(totals?.windowSegregating ?? 0);
    const fixed = share(totals?.windowFixed ?? 0);
    dom.bar[0].style.width = `${lost * 100}%`;
    dom.bar[1].style.width = `${seg * 100}%`;
    dom.bar[2].style.width = `${fixed * 100}%`;
    const digits = this.replicates >= 1000 ? 1 : 0;
    dom.shares.innerHTML =
      `<span>Lost <b>${percent(lost, digits)}</b></span>` +
      `<span>Segregating <b>${percent(seg, digits)}</b></span>` +
      `<span>Fixed <b>${percent(fixed, digits)}</b></span>`;
    dom.lines.setAttribute(
      'aria-label',
      `${int(runs)} runs of a population of ${int(setup.N)}: at generation ${int(G)}, ` +
        `${percent(lost)} lost, ${percent(seg)} segregating, ${percent(fixed)} fixed.`,
    );

    const set = (key: string, simulated: string, expected: string) => {
      dom.cells[key][0].innerHTML = simulated;
      dom.cells[key][1].textContent = expected;
    };
    const none = '–';
    const notes: string[] = [];
    if (!totals || runs === 0) {
      for (const [key] of ROWS) set(key, none, none);
    } else {
      if (final) {
        const decided = totals.fixed + totals.lost;
        const [low, high] = wilson(totals.fixed, decided);
        set(
          'fix',
          decided === 0
            ? none
            : `${prob(totals.fixed / decided)}<small>95% interval ${prob(low)} to ${prob(high)}</small>`,
          theory.fixation === null ? none : prob(theory.fixation),
        );
        const fix = estimate(totals.sumFixTime, totals.sumFixTime2, totals.fixed);
        const loss = estimate(totals.sumLossTime, totals.sumLossTime2, totals.lost);
        const time = (e: typeof fix) =>
          e.n === 0
            ? `${none}<small>no such run</small>`
            : `${gens(e.mean)}<small>${e.n > 1 ? `± ${gens(e.se)}, ` : ''}${int(e.n)} run${e.n === 1 ? '' : 's'}</small>`;
        set('tfix', time(fix), theory.fixationTime === null ? none : gens(theory.fixationTime));
        set('tloss', time(loss), theory.lossTime === null ? none : gens(theory.lossTime));
        if (totals.open > 0) {
          notes.push(
            `${int(totals.open)} run${totals.open === 1 ? ' was' : 's were'} still segregating at generation ${int(setup.cap)}, where the continuation stops, and ${totals.open === 1 ? 'is' : 'are'} left out of the first three rows.`,
          );
        }
        if (theory.fixation === null) {
          notes.push('No theory value: the fixation formula assumes a constant population size.');
        } else if (theory.fixationTime === null) {
          notes.push(
            'Waiting times are given a theory value only for a neutral allele in a population of constant size.',
          );
        }
      } else {
        set('fix', none, none);
        set('tfix', none, none);
        set('tloss', none, none);
        notes.push(
          'Mutation or migration can bring the allele back or dislodge it, so no run ends for good and there is no probability of fixation to report.',
        );
      }
      set('het', (totals.sumH[G] / runs).toFixed(4), theory.heterozygosity[G].toFixed(4));
      if (setup.params.s !== 0 || setup.params.u + setup.params.v + setup.params.m > 0) {
        notes.push(
          'The dashed line is drift alone; selection, mutation and migration move the solid one away from it.',
        );
      }
    }
    dom.foot.textContent = notes.join(' ');

    // Mean heterozygosity against expectation.
    const width = dom.hetero.clientWidth;
    if (width === 0) return;
    const height = 96;
    const ctx = fitCanvas(dom.hetero, width, height);
    ctx.clearRect(0, 0, width, height);
    const left = 26;
    const right = width - 8;
    const top = 8;
    const bottom = height - 8;
    const X = (g: number) => left + (g / G) * (right - left);
    const Y = (h: number) => bottom - (h / 0.5) * (bottom - top);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const h of [0, 0.5]) {
      ctx.moveTo(left, Math.round(Y(h)) + 0.5);
      ctx.lineTo(right, Math.round(Y(h)) + 0.5);
    }
    ctx.stroke();
    ctx.font = `500 11px ${palette.fontSans}`;
    ctx.fillStyle = palette.muted;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillText('0.5', left - 6, Y(0.5) + 3);
    ctx.fillText('H', left - 6, Y(0.25));
    ctx.fillText('0', left - 6, Y(0) - 3);

    const path = (value: (g: number) => number) => {
      const stepG = Math.max(1, Math.floor(G / 600));
      ctx.beginPath();
      for (let g = 0; g <= G; g += stepG) {
        if (g === 0) ctx.moveTo(X(g), Y(value(g)));
        else ctx.lineTo(X(g), Y(value(g)));
      }
      ctx.lineTo(X(G), Y(value(G)));
      ctx.stroke();
    };
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.25;
    path((g) => theory.heterozygosity[g]);
    ctx.restore();
    if (totals && runs > 0) {
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      path((g) => totals.sumH[g] / runs);
    }
  }
}

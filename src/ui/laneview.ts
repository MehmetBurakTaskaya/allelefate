import {
  createRng,
  currentFate,
  fixationIsFinal,
  generationOf,
  lossIsFinal,
  type Run,
} from '../sim';
import { int, prob } from './format';
import { SIZES } from './state';
import { fitCanvas, withAlpha, type Palette } from './theme';

export interface LaneDrawOptions {
  generations: number;
  seed: number;
  sorted: boolean;
  /** Expected heterozygosity under drift alone, per generation. */
  theoryH: Float64Array;
}

/** Marks smaller than this many CSS pixels stop being readable as individuals. */
const MIN_PITCH = 3;
const MAX_PITCH = 30;

export class LaneView {
  readonly root: HTMLElement;
  private readonly select: HTMLSelectElement;
  private readonly result: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly note: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private genotypes = new Uint8Array(0);
  private genotypeKey = '';

  constructor(
    private readonly index: number,
    onSize: (N: number) => void,
  ) {
    this.root = document.createElement('article');
    this.root.className = 'lane';

    const head = document.createElement('div');
    head.className = 'lane-head';
    const pick = document.createElement('label');
    pick.className = 'lane-pick';
    this.select = document.createElement('select');
    this.select.setAttribute('aria-label', `Population size of lane ${index + 1}`);
    this.select.addEventListener('change', () => onSize(Number(this.select.value)));
    pick.append(this.select);

    const result = document.createElement('p');
    result.className = 'lane-result';
    this.result = document.createElement('strong');
    this.detail = document.createElement('span');
    result.append(this.result, this.detail);
    head.append(pick, result);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'lane-canvas';
    this.canvas.setAttribute('role', 'img');
    this.note = document.createElement('p');
    this.note.className = 'lane-note';
    this.root.append(head, this.canvas, this.note);
  }

  setSize(N: number): void {
    const sizes = SIZES.includes(N) ? SIZES : [...SIZES, N].sort((a, b) => a - b);
    this.select.replaceChildren(
      ...sizes.map((size) => new Option(`N = ${int(size)}`, String(size))),
    );
    this.select.value = String(N);
  }

  /** Genotypes (copies of A: 0, 1 or 2) of the individuals drawn for this generation. */
  private individuals(run: Run, t: number, shown: number, options: LaneDrawOptions): Uint8Array {
    const key = `${t}/${shown}/${options.sorted}/${options.seed}/${run.counts[t]}`;
    if (key === this.genotypeKey) return this.genotypes;
    const size = run.sizes[t];
    const count = Math.round(run.counts[t]);
    // A stream of its own: drawing must never use up numbers the simulation would get.
    const rng = createRng(options.seed ^ 0x5eed, this.index * 1000003 + t);
    const out = new Uint8Array(shown);
    if (shown === size) {
      // Everyone fits: pair the actual 2N gene copies at random.
      const copies = new Uint8Array(2 * size);
      copies.fill(1, 0, count);
      for (let i = copies.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        const swap = copies[i];
        copies[i] = copies[j];
        copies[j] = swap;
      }
      for (let i = 0; i < size; i++) out[i] = copies[2 * i] + copies[2 * i + 1];
    } else {
      const p = count / (2 * size);
      for (let i = 0; i < shown; i++) out[i] = (rng.next() < p ? 1 : 0) + (rng.next() < p ? 1 : 0);
    }
    if (options.sorted) out.sort((a, b) => b - a);
    this.genotypes = out;
    this.genotypeKey = key;
    return out;
  }

  draw(run: Run, palette: Palette, options: LaneDrawOptions): void {
    const width = this.canvas.clientWidth;
    if (width === 0) return;
    const narrow = width < 520;
    const height = narrow ? 164 : 184;
    const ctx = fitCanvas(this.canvas, width, height);
    ctx.clearRect(0, 0, width, height);

    const t = generationOf(run);
    const G = options.generations;
    const pad = narrow ? 8 : 12;
    const side = Math.min(height - 2 * pad, Math.round(width * 0.3));

    // The current generation.
    const size = run.sizes[t];
    const capacity = Math.floor(side / MIN_PITCH) ** 2;
    const shown = Math.min(size, capacity);
    const cols = Math.ceil(Math.sqrt(shown));
    const rows = Math.ceil(shown / cols);
    const pitch = Math.min(MAX_PITCH, side / cols);
    const gx = pad + (side - cols * pitch) / 2;
    const gy = pad + (height - 2 * pad - rows * pitch) / 2;
    const genotypes = this.individuals(run, t, shown, options);
    const colours = [palette.alleleB, palette.het, palette.alleleA];

    if (pitch >= 9) {
      const r = pitch * 0.4;
      for (let i = 0; i < shown; i++) {
        const x = gx + ((i % cols) + 0.5) * pitch;
        const y = gy + (Math.floor(i / cols) + 0.5) * pitch;
        const g = genotypes[i];
        if (g === 1) {
          // Large enough to show what a heterozygote is: one copy of each.
          ctx.fillStyle = palette.alleleA;
          ctx.beginPath();
          ctx.arc(x, y, r, Math.PI / 2, (3 * Math.PI) / 2);
          ctx.fill();
          ctx.fillStyle = palette.alleleB;
          ctx.beginPath();
          ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
          ctx.fill();
        } else {
          ctx.fillStyle = colours[g];
          ctx.beginPath();
          ctx.arc(x, y, r, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
    } else {
      const gap = pitch > 6 ? 1 : pitch > 3.6 ? 0.6 : 0.4;
      const mark = pitch - gap;
      for (let g = 0; g < 3; g++) {
        ctx.fillStyle = colours[g];
        for (let i = 0; i < shown; i++) {
          if (genotypes[i] !== g) continue;
          ctx.fillRect(gx + (i % cols) * pitch, gy + Math.floor(i / cols) * pitch, mark, mark);
        }
      }
    }

    // Charts.
    const labelW = narrow ? 22 : 26;
    const x0 = pad + side + pad + labelW;
    const x1 = width - pad - (narrow ? 2 : 6);
    const top = pad + 2;
    const axisH = 14;
    const gapH = 12;
    const hH = Math.round((height - top - pad - axisH - gapH) * 0.27);
    const fH = height - top - pad - axisH - gapH - hH;
    const hTop = top + fH + gapH;
    const X = (g: number) => x0 + (g / G) * (x1 - x0);
    const Y = (p: number) => top + (1 - p) * fH;
    const YH = (h: number) => hTop + (1 - h / 0.5) * hH;

    ctx.font = `500 ${narrow ? 10 : 11}px ${palette.fontSans}`;
    ctx.textBaseline = 'middle';

    const bottleneck = run.params.bottleneck;
    if (bottleneck && bottleneck.start <= G && bottleneck.size < run.N) {
      const bx0 = X(bottleneck.start - 0.5);
      const bx1 = Math.min(x1, X(bottleneck.start + bottleneck.duration - 0.5));
      ctx.fillStyle = withAlpha(palette.ink, 0.1);
      ctx.fillRect(bx0, top, Math.max(1.5, bx1 - bx0), fH);
      ctx.fillRect(bx0, hTop, Math.max(1.5, bx1 - bx0), hH);
    }

    // Share of A below the line, share of a above it.
    const freqs = run.freqs;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    for (let g = 0; g <= t; g++) ctx.lineTo(X(g), Y(freqs[g]));
    ctx.lineTo(X(t), Y(0));
    ctx.closePath();
    ctx.fillStyle = withAlpha(palette.alleleA, 0.3);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(X(0), Y(1));
    for (let g = 0; g <= t; g++) ctx.lineTo(X(g), Y(freqs[g]));
    ctx.lineTo(X(t), Y(1));
    ctx.closePath();
    ctx.fillStyle = withAlpha(palette.alleleB, 0.3);
    ctx.fill();

    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const p of [0, 0.5, 1]) {
      ctx.moveTo(x0, Math.round(Y(p)) + 0.5);
      ctx.lineTo(x1, Math.round(Y(p)) + 0.5);
    }
    ctx.moveTo(x0, Math.round(YH(0)) + 0.5);
    ctx.lineTo(x1, Math.round(YH(0)) + 0.5);
    ctx.stroke();

    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'right';
    ctx.fillText('1', x0 - 5, Y(1) + 3);
    ctx.fillText('p', x0 - 5, Y(0.5));
    ctx.fillText('0', x0 - 5, Y(0) - 3);
    ctx.fillText('H', x0 - 5, hTop + hH / 2);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('0', x0, hTop + hH + 4);
    ctx.textAlign = 'center';
    ctx.fillText(int(G / 2), X(G / 2), hTop + hH + 4);
    ctx.textAlign = 'right';
    ctx.fillText(`generation ${int(G)}`, x1, hTop + hH + 4);
    ctx.textBaseline = 'middle';

    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let g = 0; g <= t; g++) {
      if (g === 0) ctx.moveTo(X(g), Y(freqs[g]));
      else ctx.lineTo(X(g), Y(freqs[g]));
    }
    ctx.stroke();

    // Heterozygosity of this run against its expectation.
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = palette.muted;
    ctx.beginPath();
    for (let g = 0; g <= G; g++) {
      if (g === 0) ctx.moveTo(X(g), YH(options.theoryH[g]));
      else ctx.lineTo(X(g), YH(options.theoryH[g]));
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let g = 0; g <= t; g++) {
      const h = 2 * freqs[g] * (1 - freqs[g]);
      if (g === 0) ctx.moveTo(X(g), YH(h));
      else ctx.lineTo(X(g), YH(h));
    }
    ctx.stroke();

    const finalLoss = lossIsFinal(run.params);
    const finalFix = fixationIsFinal(run.params);
    const mark = (g: number, p: number, colour: string) => {
      ctx.fillStyle = colour;
      ctx.strokeStyle = palette.surface;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(X(g), Y(p), 4.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    };
    if (run.firstLost !== null && finalLoss) mark(run.firstLost, 0, palette.alleleB);
    if (run.firstFixed !== null && finalFix) mark(run.firstFixed, 1, palette.alleleA);

    if (t < G) {
      ctx.strokeStyle = withAlpha(palette.ink, 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(X(t)) + 0.5, top);
      ctx.lineTo(Math.round(X(t)) + 0.5, hTop + hH);
      ctx.stroke();
    }

    // Text beside the lane title.
    const fate = currentFate(run);
    const p = freqs[t];
    let headline = 'Segregating';
    if (fate === 'lost') {
      headline = finalLoss ? `Lost in generation ${int(run.firstLost!)}` : 'Lost for now';
    } else if (fate === 'fixed') {
      headline = finalFix ? `Fixed in generation ${int(run.firstFixed!)}` : 'Fixed for now';
    }
    if (this.result.textContent !== headline) this.result.textContent = headline;
    this.result.dataset.state = fate;
    this.detail.textContent = `p = ${prob(p)} · H = ${(2 * p * (1 - p)).toFixed(3)}`;

    const small =
      size < run.N ? `Bottleneck: ${int(size)} of ${int(run.N)} individuals left. ` : '';
    const note =
      shown === size
        ? `${small}${size === 1 ? 'The one individual' : `All ${int(size)} individuals`} drawn.`
        : `${small}A random sample of ${int(shown)} of the ${int(size)} individuals is drawn.`;
    if (this.note.textContent !== note) this.note.textContent = note;
    this.canvas.setAttribute(
      'aria-label',
      `Population of ${int(run.N)}: generation ${int(t)}, frequency of A ${prob(p)}. ${headline}.`,
    );
  }
}

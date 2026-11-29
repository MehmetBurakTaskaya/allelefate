import { effectiveSize, fixationProbability, type ModelKind } from '../sim';
import { int, list, prob, signed, times } from './format';
import { fitCanvas, rgb, type Palette } from './theme';

export interface MapInput {
  sizes: readonly number[];
  s: number;
  h: number;
  model: ModelKind;
}

const S_MIN = 1e-4;
const S_MAX = 0.5;
const N_MIN = 10;
const N_MAX = 100000;
/** Share of the plot width given to the neutral column between the two logarithmic halves. */
const NEUTRAL_BAND = 0.06;
/** log10 of the ratio at which the colour saturates. */
const RANGE = 4;
const FULL_COLS = 180;
const FULL_ROWS = 110;

const decades = Math.log10(S_MAX / S_MIN);

/** Horizontal position in [0, 1] of a selection coefficient. */
function sToUnit(s: number): number {
  const half = (1 - NEUTRAL_BAND) / 2;
  if (s === 0) return 0.5;
  const a = Math.min(S_MAX, Math.max(S_MIN, Math.abs(s)));
  const along = Math.log10(a / S_MIN) / decades;
  return s > 0 ? 0.5 + NEUTRAL_BAND / 2 + along * half : 0.5 - NEUTRAL_BAND / 2 - along * half;
}

function unitToS(x: number): number {
  const half = (1 - NEUTRAL_BAND) / 2;
  const offset = Math.abs(x - 0.5) - NEUTRAL_BAND / 2;
  if (offset <= 0) return 0;
  const a = S_MIN * Math.pow(10, Math.min(1, offset / half) * decades);
  return x > 0.5 ? a : -a;
}

const nToUnit = (N: number) =>
  Math.log10(Math.min(N_MAX, Math.max(N_MIN, N)) / N_MIN) / Math.log10(N_MAX / N_MIN);
const unitToN = (y: number) => N_MIN * Math.pow(N_MAX / N_MIN, y);

/** Fixation probability of one new copy, as a multiple of the neutral 1/(2N). */
export function relativeFixation(N: number, s: number, h: number, model: ModelKind): number {
  return fixationProbability(1 / (2 * N), effectiveSize(model, N), s, h) * 2 * N;
}

export class MapView {
  private image: HTMLCanvasElement | null = null;
  private imageKey = '';
  private box = { left: 0, top: 0, width: 1, height: 1 };
  private input: MapInput | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly readout: HTMLElement,
    private readonly summary: HTMLElement,
  ) {
    const show = (event: PointerEvent) => {
      if (!this.input) return;
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left - this.box.left) / this.box.width;
      const y = 1 - (event.clientY - rect.top - this.box.top) / this.box.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) {
        this.readout.textContent = '';
        return;
      }
      const s = Number(unitToS(x).toPrecision(2));
      const N = Math.round(Number(unitToN(y).toPrecision(2)));
      const ratio = relativeFixation(N, s, this.input.h, this.input.model);
      this.readout.textContent =
        `N = ${int(N)}, s = ${signed(s)}: a new copy is fixed with probability ` +
        `${prob(ratio / (2 * N))}, ${times(ratio)} × the neutral 1/(2N).`;
    };
    canvas.addEventListener('pointermove', show);
    canvas.addEventListener('pointerdown', show);
    canvas.addEventListener('pointerleave', () => (this.readout.textContent = ''));
  }

  private render(input: MapInput, palette: Palette): HTMLCanvasElement {
    const key = `${input.h}/${input.model}/${palette.surface}/${palette.alleleA}`;
    if (this.image && key === this.imageKey) return this.image;
    const image = this.image ?? document.createElement('canvas');
    // With dominance every cell needs a numerical integral, so the grid is made coarser;
    // the picture is smooth enough to be scaled up.
    const coarse = Math.abs(input.h - 0.5) > 1e-9 ? 2 : 1;
    const COLS = Math.round(FULL_COLS / coarse);
    const ROWS = Math.round(FULL_ROWS / coarse);
    image.width = COLS;
    image.height = ROWS;
    const ctx = image.getContext('2d')!;
    const data = ctx.createImageData(COLS, ROWS);
    const base = rgb(palette.surface);
    const up = rgb(palette.alleleA);
    const down = rgb(palette.alleleB);
    for (let row = 0; row < ROWS; row++) {
      const N = unitToN(1 - (row + 0.5) / ROWS);
      for (let col = 0; col < COLS; col++) {
        const s = unitToS((col + 0.5) / COLS);
        const ratio = relativeFixation(N, s, input.h, input.model);
        const level = Math.max(-RANGE, Math.min(RANGE, Math.log10(Math.max(ratio, 1e-300))));
        const t = Math.pow(Math.abs(level) / RANGE, 0.8);
        const to = level >= 0 ? up : down;
        const at = (row * COLS + col) * 4;
        data.data[at] = base[0] + (to[0] - base[0]) * t;
        data.data[at + 1] = base[1] + (to[1] - base[1]) * t;
        data.data[at + 2] = base[2] + (to[2] - base[2]) * t;
        data.data[at + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
    this.image = image;
    this.imageKey = key;
    return image;
  }

  draw(input: MapInput, palette: Palette): void {
    this.input = input;
    const width = this.canvas.clientWidth;
    if (width === 0) return;
    const narrow = width < 520;
    const height = Math.round(Math.min(520, Math.max(300, width * 0.56)));
    const ctx = fitCanvas(this.canvas, width, height);
    ctx.clearRect(0, 0, width, height);

    const left = narrow ? 46 : 62;
    const right = width - 10;
    const top = 10;
    const bottom = height - (narrow ? 40 : 44);
    this.box = { left, top, width: right - left, height: bottom - top };
    const X = (s: number) => left + sToUnit(s) * (right - left);
    const Y = (N: number) => bottom - nToUnit(N) * (bottom - top);

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.render(input, palette), left, top, right - left, bottom - top);

    ctx.font = `500 ${narrow ? 10 : 11}px ${palette.fontSans}`;
    ctx.fillStyle = palette.muted;
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const N of [10, 100, 1000, 10000, 100000]) {
      ctx.fillText(int(N), left - 6, Math.min(bottom - 5, Math.max(top + 5, Y(N))));
    }
    ctx.save();
    ctx.translate(narrow ? 9 : 12, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('population size N', 0, 0);
    ctx.restore();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    const ticks = narrow
      ? [-0.1, -0.001, 0, 0.001, 0.1]
      : [-0.1, -0.01, -0.001, 0, 0.001, 0.01, 0.1];
    for (const s of ticks) {
      ctx.fillText(s === 0 ? '0' : signed(s), X(s), bottom + 6);
      ctx.beginPath();
      ctx.moveTo(Math.round(X(s)) + 0.5, bottom);
      ctx.lineTo(Math.round(X(s)) + 0.5, bottom + 4);
      ctx.stroke();
    }
    ctx.fillText(
      'selection coefficient s (harmful ← neutral → beneficial)',
      (left + right) / 2,
      bottom + 22,
    );

    // The line 2 Ne |s| = 1 on both sides: below it drift decides, above it selection does.
    const perNe = input.model === 'moran' ? 2 : 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.5;
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(sign * S_MIN), Y(perNe / (2 * S_MIN)));
      ctx.lineTo(X(sign * S_MAX), Y(Math.max(1, perNe / (2 * S_MAX))));
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'right';
    ctx.font = `600 ${narrow ? 10 : 12}px ${palette.fontSans}`;
    const label = input.model === 'moran' ? '2Nₑ|s| = 1, Nₑ = N/2' : '2N|s| = 1';
    const anchor = narrow ? 0.004 : 0.0012;
    ctx.fillText(label, X(anchor) - 10, Y(perNe / (2 * anchor)) + 4);
    if (!narrow) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `500 11px ${palette.fontSans}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText('drift decides', X(0), Y(30));
      ctx.fillStyle = palette.ink;
      ctx.fillText('selection removes it', X(-0.03), Y(20000));
      ctx.fillText('selection helps it', X(0.03), Y(20000));
    }

    // The three lanes.
    ctx.font = `700 11px ${palette.fontSans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const s = Math.sign(input.s) * Math.min(S_MAX, Math.max(S_MIN, Math.abs(input.s)));
    input.sizes.forEach((N, i) => {
      const x = X(s);
      const y = Y(N);
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, 2 * Math.PI);
      ctx.fillStyle = palette.ink;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.surface;
      ctx.stroke();
      ctx.fillStyle = palette.surface;
      ctx.fillText(String(i + 1), x, y + 0.5);
    });

    this.summary.textContent = this.describe(input);
  }

  private describe(input: MapInput): string {
    const { sizes, s, h, model } = input;
    const scale = model === 'moran' ? 'N' : '2N';
    const product = (N: number) => 2 * effectiveSize(model, N) * Math.abs(s);
    if (s === 0) {
      return (
        `With s = 0 all three lanes sit in the neutral column: a new copy is fixed with ` +
        `probability 1/(2N), that is ${list(sizes.map((N) => prob(1 / (2 * N))))}. ` +
        `Give the allele an advantage or a cost in the settings and the marks move apart.`
      );
    }
    const parts = sizes.map((N) => {
      const ratio = relativeFixation(N, s, h, model);
      return `${prob(ratio / (2 * N))} in N = ${int(N)} (${times(ratio)} × neutral, ${scale}|s| = ${times(product(N))})`;
    });
    const inside = sizes.filter((N) => product(N) < 1);
    const wedge =
      inside.length === 0
        ? 'None of the lanes is inside the wedge: selection is felt in all three.'
        : inside.length === sizes.length
          ? 'All three lanes are inside the wedge, where the allele is close to neutral.'
          : `Inside the wedge: N = ${list(inside.map(int))}. There the allele is close to neutral, and the same s that decides its fate in a large population hardly registers.`;
    return `For s = ${signed(s)} and h = ${h.toFixed(2)}, a new copy is fixed with probability ${list(parts)}. ${wedge}`;
  }
}

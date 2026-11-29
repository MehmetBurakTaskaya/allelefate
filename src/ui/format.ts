const SUPERSCRIPT: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

/** 2000 -> "2,000". */
export function int(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** A frequency or probability with a sensible number of digits. */
export function prob(value: number): string {
  if (!Number.isFinite(value)) return '–';
  if (value === 0) return '0';
  if (value === 1) return '1';
  if (value >= 0.01 && value <= 0.99) return value.toFixed(3);
  if (value > 0.99) return value.toFixed(4);
  if (value >= 0.0001) return value.toFixed(value >= 0.001 ? 4 : 5);
  return sci(value);
}

/** 3.2e-7 -> "3.2 × 10⁻⁷". */
export function sci(value: number): string {
  if (value === 0) return '0';
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const mantissa = value / Math.pow(10, exponent);
  const power = [...String(exponent)].map((c) => SUPERSCRIPT[c]).join('');
  const lead = Math.abs(mantissa - 1) < 1e-9 ? '' : `${Number(mantissa.toFixed(1))} × `;
  return `${lead}10${power}`;
}

/** A small rate: plain decimals down to 0.001, powers of ten below. */
export function rate(value: number): string {
  if (value === 0) return '0';
  return Math.abs(value) >= 0.001 ? String(Number(value.toPrecision(3))) : sci(value);
}

export function percent(share: number, digits = 0): string {
  return `${(share * 100).toFixed(digits)}%`;
}

/** A count of generations: one decimal while small, whole numbers with separators above. */
export function gens(value: number): string {
  if (!Number.isFinite(value)) return '–';
  return value < 100 ? value.toFixed(1) : int(value);
}

/** A multiple of the neutral expectation. */
export function times(ratio: number): string {
  if (ratio >= 1000 || ratio < 0.001) return sci(Number(ratio.toPrecision(2)));
  if (ratio >= 100) return int(ratio);
  return String(Number(ratio.toPrecision(ratio >= 10 ? 3 : 2)));
}

export function signed(value: number): string {
  return value > 0 ? `+${rate(value)}` : value < 0 ? `−${rate(-value)}` : '0';
}

/** "a, b and c". */
export function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

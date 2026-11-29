import type { Rng } from './rng';

/** Stirling series remainder ln(k!) - [ln(sqrt(2 pi)) + (k + 1/2) ln(k + 1) - (k + 1)]. */
const STIRLING_TAIL = [
  0.08106146679532726, 0.04134069595540929, 0.02767792568499834, 0.02079067210376509,
  0.01664469118982119, 0.01387612882307075, 0.01189670994589177, 0.01041126526197209,
  0.009255462182712733, 0.008330563433362871,
];

function stirlingTail(k: number): number {
  if (k < 10) return STIRLING_TAIL[k];
  const r = 1 / (k + 1);
  const r2 = r * r;
  return (1 / 12 - (1 / 360 - r2 / 1260) * r2) * r;
}

/** Sequential search from zero. Exact, and fast while the mean n p is small. */
function inversion(rng: Rng, n: number, p: number): number {
  const odds = p / (1 - p);
  let f = Math.exp(n * Math.log1p(-p));
  let u = rng.next();
  let k = 0;
  while (u > f && k < n) {
    u -= f;
    k += 1;
    f *= ((n - k + 1) / k) * odds;
  }
  return k;
}

/**
 * Hörmann's transformed rejection with squeeze (BTRS, 1993). It samples the binomial
 * distribution itself, not a normal stand-in, and needs n p >= 10 with p <= 1/2.
 */
function btrs(rng: Rng, n: number, p: number): number {
  const spq = Math.sqrt(n * p * (1 - p));
  const b = 1.15 + 2.53 * spq;
  const a = -0.0873 + 0.0248 * b + 0.01 * p;
  const c = n * p + 0.5;
  const vr = 0.92 - 4.2 / b;
  const alpha = (2.83 + 5.1 / b) * spq;
  const odds = p / (1 - p);
  const m = Math.floor((n + 1) * p);
  const hm = stirlingTail(m) + stirlingTail(n - m);

  for (;;) {
    const u = rng.next() - 0.5;
    let v = rng.next();
    const us = 0.5 - Math.abs(u);
    const k = Math.floor(((2 * a) / us + b) * u + c);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || k > n || v === 0) continue;
    v = Math.log((v * alpha) / (a / (us * us) + b));
    const bound =
      (m + 0.5) * Math.log((m + 1) / (odds * (n - m + 1))) +
      (n + 1) * Math.log((n - m + 1) / (n - k + 1)) +
      (k + 0.5) * Math.log((odds * (n - k + 1)) / (k + 1)) +
      hm -
      stirlingTail(k) -
      stirlingTail(n - k);
    if (v <= bound) return k;
  }
}

/**
 * Number of successes in n trials with success probability p. Exact for every n and p:
 * near p = 0 and p = 1, where a normal approximation would produce impossible counts,
 * it falls back to inversion.
 */
export function binomial(rng: Rng, n: number, p: number): number {
  if (n <= 0 || !(p > 0)) return 0;
  if (p >= 1) return n;
  if (p > 0.5) return n - binomial(rng, n, 1 - p);
  return n * p < 10 ? inversion(rng, n, p) : btrs(rng, n, p);
}

export interface Rng {
  /** Uniform on [0, 1) with 53 random bits. */
  next(): number;
}

/** Scrambles an integer; used to turn (seed, stream) into well-separated generator states. */
function mix(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * sfc32. Each (seed, stream) pair gives an independent sequence, so a lane or a replicate can
 * have a generator of its own and changing one lane never shifts the draws of another.
 */
export function createRng(seed: number, stream = 0): Rng {
  let a = mix(seed >>> 0);
  let b = mix((stream >>> 0) ^ 0x9e3779b9);
  let c = mix(a ^ Math.imul(b, 0x27d4eb2f) ^ 0x165667b1);
  let d = 1;
  const next32 = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) next32();
  return {
    // Two outputs per number: 32 bits alone would make frequencies below 2^-32 unreachable
    // and could return exactly 0 far too often for the logarithms in the samplers.
    next: () => (next32() * 2097152 + (next32() >>> 11)) / 9007199254740992,
  };
}

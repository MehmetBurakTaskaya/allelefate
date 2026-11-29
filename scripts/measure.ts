/**
 * Prints the figures quoted in the README.
 * Usage: npm run measure -- [replicates per case]
 */
import {
  NEUTRAL,
  effectiveSize,
  estimate,
  expectedHeterozygosity,
  fixationProbability,
  meanAbsorptionTime,
  meanFixationTime,
  runReplicates,
  wilson,
  type Params,
  type ReplicateSetup,
} from '../src/sim';

const reps = Number(process.argv[2] ?? 20000);
const SEED = 1931;
const SIZES = [20, 200, 2000];

const title = (text: string) => console.log(`\n${text}\n${'-'.repeat(text.length)}`);
const f = (x: number, digits = 4) => x.toFixed(digits);
const pad = (text: string | number, width: number) => String(text).padStart(width);

function setup(
  N: number,
  count0: number,
  params: Params,
  window = 0,
  cap = 1e7,
  stream = 1,
): ReplicateSetup {
  return { N, count0, params, window, cap, seed: SEED, stream, stride: 1 };
}

title(`1. Neutral allele from p = 0.5 (${reps} runs each, seed ${SEED})`);
console.log('      N   P(fix)   95% interval      theory   mean wait    ± se   theory');
for (const N of SIZES) {
  const t = runReplicates(setup(N, N, NEUTRAL), reps);
  const [lo, hi] = wilson(t.fixed, reps);
  const wait = estimate(
    t.sumFixTime + t.sumLossTime,
    t.sumFixTime2 + t.sumLossTime2,
    t.fixed + t.lost,
  );
  console.log(
    `${pad(N, 7)}   ${f(t.fixed / reps)}   ${f(lo)} to ${f(hi)}   ${f(0.5)}   ${pad(f(wait.mean, 1), 9)}  ${pad(f(wait.se, 1), 6)}   ${pad(f(meanAbsorptionTime(0.5, N), 1), 6)}`,
  );
}

title(`2. A single new neutral copy (${reps * 10} runs each)`);
console.log('      N   P(fix)     theory 1/(2N)   wait if fixed   theory');
for (const N of SIZES) {
  const t = runReplicates(setup(N, 1, NEUTRAL), reps * 10);
  const fix = estimate(t.sumFixTime, t.sumFixTime2, t.fixed);
  console.log(
    `${pad(N, 7)}   ${f(t.fixed / t.runs, 5)}    ${f(1 / (2 * N), 5)}        ${pad(f(fix.mean, 0), 9)}   ${pad(f(meanFixationTime(1 / (2 * N), N), 0), 6)}  (${t.fixed} fixed)`,
  );
}

for (const s of [0.05, 0.02]) {
  title(`3. A single new copy with s = ${s}, h = 0.5 (${reps * 10} runs each)`);
  console.log('      N    2Ns   lost      P(fix)    Kimura    neutral 1/(2N)');
  for (const N of SIZES) {
    const t = runReplicates(setup(N, 1, { ...NEUTRAL, s }), reps * 10);
    console.log(
      `${pad(N, 7)}  ${pad(2 * N * s, 5)}   ${f((t.lost / t.runs) * 100, 2)}%   ${f(t.fixed / t.runs, 5)}   ${f(fixationProbability(1 / (2 * N), N, s, 0.5), 5)}   ${f(1 / (2 * N), 5)}`,
    );
  }
}

title(`4. A single new copy with s = -0.02, h = 0.5 (${reps * 10} runs each)`);
console.log('      N    2Ns   P(fix)     Kimura      relative to neutral (theory)');
for (const N of SIZES) {
  const s = -0.02;
  const t = runReplicates(setup(N, 1, { ...NEUTRAL, s }), reps * 10);
  const theory = fixationProbability(1 / (2 * N), N, s, 0.5);
  console.log(
    `${pad(N, 7)}  ${pad(2 * N * s, 5)}   ${f(t.fixed / t.runs, 5)}    ${theory.toExponential(3)}   ${(theory * 2 * N).toExponential(2)}`,
  );
}

title(`5. Heterozygosity, neutral from p = 0.5 (${reps} runs each)`);
console.log('      N   generation   mean H    (1 - 1/2N)^t / 2');
for (const [N, t] of [
  [20, 20],
  [20, 100],
  [200, 400],
  [2000, 400],
]) {
  const totals = runReplicates(setup(N, N, NEUTRAL, t, t), reps);
  console.log(
    `${pad(N, 7)}   ${pad(t, 10)}   ${f(totals.sumH[t] / reps)}    ${f(expectedHeterozygosity(0.5, N, t)[t])}`,
  );
}

title(`6. Bottleneck: 5 individuals for generations 60 to 69 (${reps} runs each)`);
console.log('      N   mean H at 59   at 70    at 200   theory at 200   without bottleneck');
const bottleneck = { start: 60, duration: 10, size: 5 };
for (const N of [200, 2000, 20000]) {
  const totals = runReplicates(setup(N, N, { ...NEUTRAL, bottleneck }, 200, 200), reps);
  const theory = expectedHeterozygosity(0.5, N, 200, 'wf', bottleneck);
  const plain = expectedHeterozygosity(0.5, N, 200);
  console.log(
    `${pad(N, 7)}   ${f(totals.sumH[59] / reps)}         ${f(totals.sumH[70] / reps)}   ${f(totals.sumH[200] / reps)}   ${f(theory[200])}          ${f(plain[200])}`,
  );
}
console.log(`  share of heterozygosity kept by the bottleneck: ${f(Math.pow(0.9, 10))}`);

title(`7. Moran against Wright-Fisher, N = 200 (${reps} runs each)`);
{
  const N = 200;
  const moran: Params = { ...NEUTRAL, model: 'moran' };
  const ne = effectiveSize('moran', N);
  const wf = runReplicates(setup(N, N, NEUTRAL), reps);
  const mo = runReplicates(setup(N, N, moran), reps);
  const wait = (t: typeof wf) => (t.sumFixTime + t.sumLossTime) / (t.fixed + t.lost);
  console.log(
    `  neutral, p = 0.5: mean wait WF ${f(wait(wf), 1)} (theory ${f(meanAbsorptionTime(0.5, N), 1)}), Moran ${f(wait(mo), 1)} (theory ${f(meanAbsorptionTime(0.5, ne), 1)}); P(fix) Moran ${f(mo.fixed / reps)}`,
  );
  const s = 0.05;
  const wfS = runReplicates(setup(N, 1, { ...NEUTRAL, s }), reps * 5);
  const moS = runReplicates(setup(N, 1, { ...moran, s }), reps * 5);
  console.log(
    `  new copy, s = ${s}: P(fix) WF ${f(wfS.fixed / wfS.runs, 5)} (theory ${f(fixationProbability(1 / (2 * N), N, s), 5)}), Moran ${f(moS.fixed / moS.runs, 5)} (theory ${f(fixationProbability(1 / (2 * N), ne, s), 5)})`,
  );
}

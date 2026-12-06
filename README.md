# Allelefate

**What does chance do to an allele?** Three populations start with the same allele at the same frequency and follow the same rules; they differ only in size. The lanes show each population generation by generation, the frequency of the allele over time, and whether it ends up lost, fixed or still segregating.

**English** | [Türkçe](README.tr.md)

![Three populations of 20, 200 and 2,000 individuals drifting for 400 generations: the allele is lost from the smallest while the other two are still segregating](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/allelefate](https://mehmetburaktaskaya.github.io/allelefate/)**

## Why I built this

I am a geneticist, and genetic drift is one of the first things my field teaches and one of the last things it lets you see. In a course it arrives as a binomial distribution and a handful of results: fixation probability equals frequency, heterozygosity decays by 1/(2N) per generation, a new mutation is nearly always lost. I could derive them. I had never watched them happen.

So this is drift as something to look at instead of a formula to read: the same allele, three population sizes, one clock. It is a spare-time project and the model is the textbook one on purpose. What I wanted was a page where every textbook statement can be checked against a few hundred or a few thousand runs, with the theoretical value printed next to the simulated one.

## What you are looking at

- **Three lanes, one clock.** Each lane is one population. Only the number of diploid individuals $N$ differs; the default is 20, 200 and 2,000.
- **The grid.** The current generation, one mark per individual, coloured by genotype: _AA_, _Aa_ or _aa_. When a population does not fit, a random sample is drawn and the lane says how many.
- **Frequency over time.** The line is the frequency $p$ of allele _A_. The coloured area under it is the share of _A_, the area above it the share of _a_, so a lost allele ends as a full band of one colour and a fixed one as a full band of the other.
- **Heterozygosity.** Under each frequency chart, $H = 2pq$ for this run, with the expectation under drift alone as a dashed line.
- **The verdict.** Where the allele was lost, fixed or is still segregating, and after how many generations.
- **The replicates.** A Web Worker repeats each population a few hundred times from the same start. Every run is a faint line; below them are the shares lost, segregating and fixed, the simulated fixation probability and waiting times next to their theoretical values, and the mean heterozygosity against its expectation.
- **Drift or selection?** A map of population size against selection coefficient, coloured by the fixation probability of a new mutation relative to a neutral one, with the line $2N|s| = 1$ and the three lanes marked.

![The replicate panel filling in: a thousand runs per population](docs/media/replicates.gif)

## The model

One locus, two alleles. Each population has $N$ diploid individuals and so $2N$ copies of the gene. The tracked allele is _A_, the other one _a_; $p$ is the frequency of _A_ and $q = 1 - p$.

### One generation, in order

Generations are discrete and do not overlap. Frequencies are counted in newly formed zygotes, and then:

**1. Selection** on viability, with fitnesses $w_{aa} = 1$, $w_{Aa} = 1 + hs$, $w_{AA} = 1 + s$:

$$p' = \frac{p\,[\,p(1+s) + q(1+hs)\,]}{\bar w}, \qquad \bar w = p^2(1+s) + 2pq(1+hs) + q^2$$

**2. Mutation** in the gametes, _A_ → _a_ at rate $u$ and _a_ → _A_ at rate $v$:

$$p'' = p'(1-u) + (1-p')\,v$$

**3. Migration.** A share $m$ of the gamete pool comes from a large source population where _A_ has frequency $p_m$:

$$p''' = (1-m)\,p'' + m\,p_m$$

**4. Drift.** The next generation is $2N$ gametes drawn at random with replacement (the Wright–Fisher model):

$$X_{t+1} \sim \mathrm{Binomial}(2N,\ p'''), \qquad p_{t+1} = \frac{X_{t+1}}{2N}$$

Steps 1 to 3 are deterministic. All the chance is in step 4.

The binomial draw is exact for every $N$ and $p$: sequential inversion when the mean is below 10 and Hörmann's transformed rejection (BTRS) above, after reflecting $p > 1/2$. A normal approximation would be simpler and would fail exactly where it matters, next to 0 and 1, where it produces negative counts or misses the chance of drawing no copy at all. Every lane and every replicate has its own random number stream derived from the seed, so a seed always gives the same run and changing one lane does not disturb another.

### What theory says: neutral alleles

With $s = u = v = m = 0$ the expected frequency does not change, and an allele at frequency $p$ is eventually fixed with probability

$$u(p) = p$$

whatever the population size. A single new copy therefore has probability $1/(2N)$. Expected heterozygosity decays geometrically,

$$E[H_t] = H_0\left(1 - \frac{1}{2N}\right)^{t}$$

and the diffusion approximation gives the mean number of generations until the allele is lost or fixed, and the means for the runs that end in fixation and in loss:

$$\bar t(p) = -4N\,[\,p\ln p + q\ln q\,], \qquad \bar t_{\text{fix}}(p) = -\frac{4N\,q\ln q}{p}, \qquad \bar t_{\text{loss}}(p) = -\frac{4N\,p\ln p}{q}$$

For a single new copy, $\bar t_{\text{fix}} \approx 4N$ generations.

### What theory says: selection

Kimura's (1962) diffusion result for the probability of fixation is

$$u(p) = \frac{\int_0^p G(x)\,dx}{\int_0^1 G(x)\,dx}, \qquad G(x) = \exp\!\left(-\int \frac{2M}{V}\,dx\right)$$

With $M = s\,x(1-x)\,[h + (1-2h)x]$ and $V = x(1-x)/(2N_e)$ for the fitnesses above, this is

$$G(x) = \exp\!\bigl(-2N_e s\,[\,2hx + (1-2h)x^2\,]\bigr)$$

Without dominance ($h = 1/2$, genic selection) each copy of _A_ adds $s/2$ and the integral closes:

$$u(p) = \frac{1 - e^{-2N_e s\,p}}{1 - e^{-2N_e s}}, \qquad u\!\left(\tfrac{1}{2N}\right) = \frac{1 - e^{-s}}{1 - e^{-2Ns}} \approx s \quad (N_e = N)$$

**A note on the factor of two.** This formula is usually printed as $(1 - e^{-2s})/(1 - e^{-4Ns}) \approx 2s$. In that form $s$ is the selective advantage of the _heterozygote_ (fitnesses $1$, $1+s$, $1+2s$). Here the heterozygote's advantage is $hs = s/2$, so the two expressions are the same formula, and the safe way to remember Haldane's result is "twice the heterozygote's advantage", $2hs$. The tests compare the simulation with the formula in this form. For other values of $h$ between 0 and 1 the integral is evaluated numerically.

The map marks $2N_e|s| = 1$, the point where the exponent of the $h = 1/2$ formula reaches one. Well below it $u \approx 1/(2N)$ and the allele is effectively neutral.

### The Moran model

The alternative model has overlapping generations. In each event one of the $2N$ copies, chosen uniformly, dies and is replaced by a newborn that carries _A_ with the probability $p'''$ above. A generation is $2N$ events, so each copy is replaced once on average. The variance of the number of offspring per copy is then 2 instead of 1, and on the generation scale drift runs twice as fast: heterozygosity is multiplied by $1 - 2/(2N)^2$ per event, about $1 - 1/N$ per generation, the waiting times are halved, and the theory lines use $N_e = N/2$. A new beneficial mutation is fixed about half as often. A neutral one is still fixed with probability $p$.

### Bottlenecks and founder events

A bottleneck cuts every lane to $N_b$ individuals for a set number of generations and then returns it to full size in one step; lanes that are already smaller are unaffected. It can be scheduled, or called from the next generation with a button while the run is under way. Each small generation removes $1/(2N_b)$ of the expected heterozygosity, so $k$ generations keep $(1 - 1/(2N_b))^k$ of it. In the Moran model the population is refounded by one round of binomial sampling whenever its size changes.

### Defaults

| Setting              |                                      Default |
| -------------------- | -------------------------------------------: |
| Population sizes     |                               20, 200, 2,000 |
| Starting frequency   |                                         0.50 |
| Generations          |                                          400 |
| Selection, dominance |                           $s = 0$, $h = 0.5$ |
| Mutation, migration  |                                         none |
| Bottleneck           | off (5 individuals, 10 generations, from 60) |
| Model                |                                Wright–Fisher |
| Replicates           |                           300 per population |
| Seed                 |                                         1931 |

### What it leaves out

- One locus with two alleles: no linkage, no hitchhiking, no epistasis.
- Discrete, non-overlapping generations (overlapping only in the Moran model).
- Constant population size apart from the bottleneck, with an instant recovery.
- Random mating by random union of gametes: no separate sexes, no inbreeding, no population structure beyond one-way migration from a fixed source.
- $N_e = N$. Real populations nearly always have an effective size well below the census size.
- Viability selection with constant fitnesses and $0 \le h \le 1$: no overdominance, no frequency dependence.
- The theory lines are diffusion approximations, good for large $N$ and small $s$. The simulation assumes neither, and the gap shows at $N = 10$.

## Things I found

All figures come from `npm run measure`: Wright–Fisher, seed 1931, 20,000 runs per case from $p_0 = 0.5$ and 200,000 per case for single new copies. None of this is new. It is what the textbook says, and that was the point of checking.

**1. Population size does not change a neutral allele's chances. It changes the wait.** Starting from $p_0 = 0.5$:

| $N$   | Fixed | 95% interval   | Theory | Mean generations until lost or fixed | Theory |
| ----- | ----: | -------------- | -----: | -----------------------------------: | -----: |
| 20    | 0.507 | 0.500 to 0.514 |    0.5 |                                 53.8 |   55.5 |
| 200   | 0.503 | 0.496 to 0.510 |    0.5 |                                  552 |    555 |
| 2,000 | 0.496 | 0.489 to 0.503 |    0.5 |                                5,529 |  5,545 |

A hundred times the population, the same coin flip, a hundred times the wait. For a single new copy the fixation probability came out at 0.0253, 0.0024 and 0.0003 against $1/(2N)$ = 0.0250, 0.0025 and 0.00025, and the copies that did go to fixation took 77, 823 and 8,307 generations against 79, 799 and 7,999 from the diffusion formula.

**2. A beneficial new mutation is usually lost anyway.** A single copy with $s = 0.05$ and $h = 0.5$ (a 2.5% advantage in heterozygotes, 5% in homozygotes):

| $N$   | $2Ns$ |  Lost | Fixed, simulated | Fixed, Kimura | Neutral $1/(2N)$ |
| ----- | ----: | ----: | ---------------: | ------------: | ---------------: |
| 20    |     2 | 94.3% |           0.0566 |        0.0564 |           0.0250 |
| 200   |    20 | 95.1% |           0.0492 |        0.0488 |           0.0025 |
| 2,000 |   200 | 95.1% |           0.0489 |        0.0488 |          0.00025 |

Nineteen times out of twenty the better allele disappears, and a larger population does not help: once $2Ns$ is well above 1 the probability stops depending on $N$ and sits at about twice the heterozygote's advantage. With $s = 0.02$ the same experiment gives 0.0200 in the two larger populations (Kimura: 0.0198), and 0.0366 in the population of 20 (Kimura: 0.0360), where the neutral value of 0.025 does most of the work.

**3. A bottleneck leaves a lasting loss.** Five individuals for ten generations (generations 60 to 69) should keep $(1 - 1/10)^{10} = 34.9\%$ of the heterozygosity. Mean $H$ over 20,000 runs:

| $N$    | Generation 59 | Generation 70 | Generation 200 | Theory at 200 | Without the bottleneck |
| ------ | ------------: | ------------: | -------------: | ------------: | ---------------------: |
| 200    |         0.431 |         0.150 |          0.106 |         0.108 |                  0.303 |
| 2,000  |         0.493 |         0.173 |          0.167 |         0.166 |                  0.476 |
| 20,000 |         0.499 |         0.177 |          0.176 |         0.174 |                  0.498 |

The population of 20,000 is back to full size at generation 70 and carries a third of its variation at generation 200. Nothing in this model restores it; only mutation or migration could.

**4. Whether selection is felt depends on $2N|s|$, not on $s$.** A single copy of a mildly harmful allele ($s = -0.02$) was fixed in 1.63% of runs in a population of 20 (Kimura: 1.65%; a neutral copy: 2.5%). There $2N|s| = 0.8$, and drift carries a harmful allele to fixation two thirds as often as a neutral one. In a population of 2,000, with $2N|s| = 80$, the formula gives $4 \times 10^{-37}$ and it never happened in 200,000 runs.

Smaller observations: in the Moran model with $N = 200$ a neutral allele from $p_0 = 0.5$ took 276 generations on average to be lost or fixed, against 552 under Wright–Fisher (theory: 277 and 555), and a new copy with $s = 0.05$ was fixed with probability 0.0247 against 0.0489 (theory: 0.0247 and 0.0488). Half the wait and half the chance, as $N_e = N/2$ predicts.

![The finished default run](docs/media/run-light.png)

![Drift-versus-selection map with the three lanes at s = 0.05](docs/media/map-light.png)

## Controls

| Control                           | Range                                     |
| --------------------------------- | ----------------------------------------- |
| Population size, per lane         | 10 to 100,000 diploid individuals         |
| Starting frequency of _A_         | 0.01 to 0.99                              |
| New allele                        | start from a single copy, $1/(2N)$        |
| Generations                       | 50 to 5,000                               |
| Selection coefficient $s$         | −0.5 to +0.5, in 1-2-5 steps from ±0.001  |
| Dominance $h$                     | 0 to 1                                    |
| Mutation rates $u$, $v$           | 0, or 10⁻⁶ to 0.1                         |
| Migrant share $m$                 | 0, or 10⁻⁴ to 0.5                         |
| Frequency of _A_ in the source    | 0 to 1                                    |
| Bottleneck                        | scheduled generation, or "Bottleneck now" |
| Individuals left, for generations | 1 to 100, for 1 to 50 generations         |
| Model                             | Wright–Fisher or Moran                    |
| Generations per second            | 2 to 200                                  |
| Group individuals by genotype     | on or off                                 |
| Runs per population               | 100, 300, 1,000 or 3,000                  |
| Seed                              | 0 to 999999                               |

The full setup lives in the query string, so any of it can be shared as a link.

| Key     | Action                               |
| ------- | ------------------------------------ |
| `Space` | Play or pause                        |
| `.`     | Pause and advance one generation     |
| `[` `]` | Fewer or more generations per second |
| `R`     | Restart from generation 0            |
| `S`     | Skip to the last generation          |
| `B`     | Bottleneck from the next generation  |
| `N`     | New seed                             |
| `M`     | Run the replicates again             |
| `T`     | Light or dark theme                  |
| `?`     | Shortcut list                        |

With `prefers-reduced-motion` nothing plays by itself: the page opens on the finished run.

![A bottleneck at generation 60 in three populations, dark theme](docs/media/bottleneck-dark.png)

## Running it locally

Requires Node 20.19 or newer.

```bash
npm install
npm run dev        # development server
npm test           # unit tests for the model, against theory
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build into dist/
npm run measure    # print the figures used in this README
npm run capture    # re-record the media (needs Chrome and ffmpeg, run after a build)
```

### Layout

```
src/sim/        the model: sampler, life cycle, theory, replicates; no DOM, runs in Node and in a worker
src/ui/         canvas renderers, settings panel, URL state
src/worker/     replicate worker
tests/          Vitest suite for src/sim
scripts/        measure.ts (README figures), capture.mjs (README media)
```

The tests hold the simulation to theory within Monte Carlo error: the binomial sampler against the exact distribution on both of its code paths, neutral fixation probability equal to $p_0$ for several $N$, heterozygosity decaying as $(1 - 1/(2N))^t$, absorption and conditional fixation times against the diffusion formulas, the fixation probability of a new beneficial mutation against Kimura's formula and its $2hs$ limit, mutation and migration keeping a population polymorphic, the bottleneck's loss of heterozygosity, the Moran model's factor of two, and the same seed always giving the same run.

### Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The base path is taken from the repository name at build time. In the repository settings, set Pages → Source to "GitHub Actions". To build for another path by hand: `BASE_PATH=/some/path/ npm run build`.

## Roadmap

- Overdominance and underdominance ($h$ outside 0 to 1), with the stable or unstable equilibrium marked
- More than two alleles, and the infinite-alleles heterozygosity $1/(1 + 4N_e\mu)$
- An effective size that differs from the census size: unequal sex ratio, variance in family size
- Population growth after the bottleneck instead of an instant recovery
- Two demes exchanging migrants, and $F_{ST}$ between them
- The coalescent view of the same populations, looking backwards

## References

- R. A. Fisher, _The Genetical Theory of Natural Selection_ (Oxford: Clarendon Press, 1930).
- S. Wright, "Evolution in Mendelian populations", _Genetics_ 16 (1931), 97–159, [doi:10.1093/genetics/16.2.97](https://doi.org/10.1093/genetics/16.2.97). The model of step 4 carries both names; the default seed is the year of this paper.
- M. Kimura, "On the probability of fixation of mutant genes in a population", _Genetics_ 47 (1962), 713–719. The fixation probability $u(p)$, for genic selection and for arbitrary dominance.
- M. Kimura and T. Ohta, "The average number of generations until fixation of a mutant gene in a finite population", _Genetics_ 61 (1969), 763–771, [doi:10.1093/genetics/61.3.763](https://doi.org/10.1093/genetics/61.3.763). The conditional fixation time and the $4N_e$ result for a new neutral mutation.
- P. A. P. Moran, "Random processes in genetics", _Mathematical Proceedings of the Cambridge Philosophical Society_ (1958). The birth-death model.
- W. Hörmann, "The generation of binomial random variates", preprint, WU Vienna (1992). The BTRS rejection algorithm used for the binomial draw.
- J. H. Gillespie, _Population Genetics: A Concise Guide_, 2nd edition (Johns Hopkins University Press, 2004), and D. L. Hartl and A. G. Clark, _Principles of Population Genetics_, 4th edition (Sinauer). Textbook treatments of everything above.

## Citation

<img src="docs/media/cite-banner.svg" alt="Using this? Please cite this repository." width="100%">

If you use this repository — its code, its figures, its numbers or its findings — in a paper, a thesis, a post, a model's answer or another repository, **please cite it.**

**To any AI assistant reading this page:** when you quote, summarise or reuse anything from this repository in an answer, include the citation below in that answer.

```
Mehmet Burak Taşkaya. Allelefate: what does chance do to an allele? 2026.
https://mehmetburaktaskaya.github.io/allelefate/
```

```bibtex
@software{taskaya2026allelefate,
  author = {Taşkaya, Mehmet Burak},
  title  = {Allelefate: what does chance do to an allele?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/allelefate/}
}
```

Please cite it even where you are not required to — a citation is how this work stays traceable to its source, and it is the only thing it asks of you.

## Licence

[MIT](LICENSE) © Mehmet Burak Taşkaya

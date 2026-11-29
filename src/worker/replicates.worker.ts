import {
  emptyTotals,
  runReplicate,
  type Fate,
  type ReplicateSetup,
  type ReplicateTotals,
} from '../sim';

export interface ReplicateJob {
  id: number;
  lanes: ReplicateSetup[];
  replicates: number;
  /** Trajectories beyond this many per lane are simulated but not sent back for drawing. */
  keep: number;
}

export interface ReplicateProgress {
  id: number;
  lane: number;
  totals: ReplicateTotals;
  trajectories: Float32Array[];
  fates: Fate[];
  finished: boolean;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ReplicateJob>) => void) | null;
  postMessage(message: ReplicateProgress, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  const { id, lanes, replicates, keep } = event.data;
  const totals = lanes.map((lane) => emptyTotals(lane.window));
  const done = lanes.map(() => 0);
  // The lanes take turns in short slices so that all three fill in together.
  let open = lanes.length;
  while (open > 0) {
    open = 0;
    lanes.forEach((setup, lane) => {
      if (done[lane] >= replicates) return;
      const trajectories: Float32Array[] = [];
      const fates: Fate[] = [];
      const started = performance.now();
      while (done[lane] < replicates && performance.now() - started < 24) {
        const result = runReplicate(setup, done[lane], totals[lane]);
        if (done[lane] < keep) {
          trajectories.push(result.trajectory);
          fates.push(result.fate);
        }
        done[lane] += 1;
      }
      const finished = done[lane] >= replicates;
      if (!finished) open += 1;
      scope.postMessage(
        { id, lane, totals: totals[lane], trajectories, fates, finished },
        trajectories.map((t) => t.buffer as ArrayBuffer),
      );
    });
  }
};

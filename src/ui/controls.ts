import { int, list, rate, signed, times } from './format';
import { LIMITS, STOPS, type AppState } from './state';

/** 'model' changes need a new run; 'display' changes only a redraw. */
export type ChangeKind = 'model' | 'display';

interface FieldBase {
  id: string;
  label: string;
  hint?: (state: AppState) => string;
  disabled?: (state: AppState) => boolean;
  kind?: ChangeKind;
}

interface RangeField extends FieldBase {
  type: 'range';
  min: number;
  max: number | ((state: AppState) => number);
  step: number;
  get: (state: AppState) => number;
  set: (state: AppState, value: number) => void;
  format: (value: number, state: AppState) => string;
}

interface StopsField extends FieldBase {
  type: 'stops';
  stops: readonly number[];
  get: (state: AppState) => number;
  set: (state: AppState, value: number) => void;
  format: (value: number, state: AppState) => string;
}

interface ToggleField extends FieldBase {
  type: 'toggle';
  get: (state: AppState) => boolean;
  set: (state: AppState, value: boolean) => void;
}

interface SelectField extends FieldBase {
  type: 'select';
  options: Array<[value: string, label: string]>;
  get: (state: AppState) => string;
  set: (state: AppState, value: string) => void;
}

type Field = RangeField | StopsField | ToggleField | SelectField;

interface Group {
  legend: string;
  note?: string;
  fields: Field[];
}

const perLane = (state: AppState, f: (N: number) => number) =>
  list(state.sizes.map((N) => times(f(N))));

const GROUPS: Group[] = [
  {
    legend: 'Start',
    fields: [
      {
        type: 'range',
        id: 'p0',
        label: 'Starting frequency of A',
        min: LIMITS.p0[0],
        max: LIMITS.p0[1],
        step: 0.01,
        get: (s) => s.p0,
        set: (s, v) => (s.p0 = v),
        format: (v, s) => (s.newAllele ? '1/(2N)' : v.toFixed(2)),
        disabled: (s) => s.newAllele,
      },
      {
        type: 'toggle',
        id: 'new',
        label: 'New allele: start from a single copy',
        get: (s) => s.newAllele,
        set: (s, v) => (s.newAllele = v),
      },
      {
        type: 'stops',
        id: 'generations',
        label: 'Generations',
        stops: STOPS.generations,
        get: (s) => s.generations,
        set: (s, v) => (s.generations = v),
        format: (v) => int(v),
      },
    ],
  },
  {
    legend: 'Selection',
    note: 'Fitness of aa, Aa, AA: 1, 1 + hs, 1 + s.',
    fields: [
      {
        type: 'stops',
        id: 's',
        label: 'Selection coefficient s',
        stops: STOPS.s,
        get: (s) => s.s,
        set: (s, v) => (s.s = v),
        format: (v) => signed(v),
        hint: (s) =>
          s.s === 0
            ? 'Neutral.'
            : `2N|s| in the three lanes: ${perLane(s, (N) => 2 * N * Math.abs(s.s))}.`,
      },
      {
        type: 'range',
        id: 'h',
        label: 'Dominance h',
        min: 0,
        max: 1,
        step: 0.05,
        get: (s) => s.h,
        set: (s, v) => (s.h = v),
        format: (v) => v.toFixed(2),
        hint: (s) =>
          s.h === 0.5
            ? 'No dominance: each copy of A adds s/2.'
            : s.h === 0
              ? 'A is fully recessive.'
              : s.h === 1
                ? 'A is fully dominant.'
                : s.h < 0.5
                  ? 'A is partly recessive.'
                  : 'A is partly dominant.',
      },
    ],
  },
  {
    legend: 'Mutation',
    note: 'Per gene copy per generation.',
    fields: [
      {
        type: 'stops',
        id: 'u',
        label: 'A → a, rate u',
        stops: STOPS.mutation,
        get: (s) => s.u,
        set: (s, v) => (s.u = v),
        format: (v) => rate(v),
      },
      {
        type: 'stops',
        id: 'v',
        label: 'a → A, rate v',
        stops: STOPS.mutation,
        get: (s) => s.v,
        set: (s, v) => (s.v = v),
        format: (v) => rate(v),
        hint: (s) =>
          s.u + s.v === 0
            ? ''
            : `4N(u + v) in the three lanes: ${perLane(s, (N) => 4 * N * (s.u + s.v))}.`,
      },
    ],
  },
  {
    legend: 'Migration',
    note: 'One way, from a large source population.',
    fields: [
      {
        type: 'stops',
        id: 'm',
        label: 'Migrant share m',
        stops: STOPS.migration,
        get: (s) => s.m,
        set: (s, v) => (s.m = v),
        format: (v) => rate(v),
        hint: (s) =>
          s.m === 0 ? '' : `4Nm in the three lanes: ${perLane(s, (N) => 4 * N * s.m)}.`,
      },
      {
        type: 'range',
        id: 'pm',
        label: 'Frequency of A in the source',
        min: 0,
        max: 1,
        step: 0.05,
        get: (s) => s.pm,
        set: (s, v) => (s.pm = v),
        format: (v) => v.toFixed(2),
        disabled: (s) => s.m === 0,
      },
    ],
  },
  {
    legend: 'Bottleneck',
    note: 'A founder event is the same thing: few individuals, briefly.',
    fields: [
      {
        type: 'toggle',
        id: 'bn',
        label: 'Scheduled',
        get: (s) => s.bottleneck.on,
        set: (s, v) => (s.bottleneck.on = v),
      },
      {
        type: 'range',
        id: 'bt',
        label: 'From generation',
        min: 1,
        max: (s) => s.generations,
        step: 1,
        get: (s) => s.bottleneck.start,
        set: (s, v) => (s.bottleneck.start = v),
        format: (v) => int(v),
        disabled: (s) => !s.bottleneck.on,
      },
      {
        type: 'stops',
        id: 'bs',
        label: 'Individuals left',
        stops: STOPS.bottleneckSize,
        get: (s) => s.bottleneck.size,
        set: (s, v) => (s.bottleneck.size = v),
        format: (v) => int(v),
        disabled: (s) => !s.bottleneck.on,
      },
      {
        type: 'range',
        id: 'bd',
        label: 'For generations',
        min: LIMITS.bottleneckDuration[0],
        max: LIMITS.bottleneckDuration[1],
        step: 1,
        get: (s) => s.bottleneck.duration,
        set: (s, v) => (s.bottleneck.duration = v),
        format: (v) => int(v),
        disabled: (s) => !s.bottleneck.on,
        hint: (s) =>
          s.bottleneck.on
            ? `Keeps ${(Math.pow(1 - 1 / (2 * s.bottleneck.size), s.bottleneck.duration) * 100).toFixed(0)}% of the expected heterozygosity (Wright–Fisher).`
            : '',
      },
    ],
  },
  {
    legend: 'Model',
    fields: [
      {
        type: 'select',
        id: 'model',
        label: 'Reproduction',
        options: [
          ['wf', 'Wright–Fisher'],
          ['moran', 'Moran'],
        ],
        get: (s) => s.model,
        set: (s, v) => (s.model = v === 'moran' ? 'moran' : 'wf'),
        hint: (s) =>
          s.model === 'moran'
            ? 'One birth and one death at a time; 2N events count as a generation. Drift runs twice as fast.'
            : 'The whole population is replaced each generation by 2N gametes drawn at random.',
      },
    ],
  },
  {
    legend: 'Display',
    fields: [
      {
        type: 'toggle',
        id: 'sort',
        label: 'Group individuals by genotype',
        kind: 'display',
        get: (s) => s.sorted,
        set: (s, v) => (s.sorted = v),
      },
    ],
  },
];

export interface Controls {
  /** Brings every input in line with the state, after a preset or a reset. */
  sync(): void;
}

export function buildControls(
  form: HTMLFormElement,
  state: () => AppState,
  onChange: (kind: ChangeKind) => void,
): Controls {
  const syncers: Array<() => void> = [];

  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.legend;
    fieldset.append(legend);
    if (group.note) {
      const note = document.createElement('p');
      note.className = 'group-note';
      note.textContent = group.note;
      fieldset.append(note);
    }

    for (const field of group.fields) {
      const wrap = document.createElement('div');
      wrap.className = field.type === 'toggle' ? 'field field-toggle' : 'field';
      const id = `set-${field.id}`;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = field.label;
      const hint = document.createElement('p');
      hint.className = 'hint';
      const fire = () => {
        onChange(field.kind ?? 'model');
        syncAll();
      };

      if (field.type === 'toggle') {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = id;
        input.addEventListener('change', () => {
          field.set(state(), input.checked);
          fire();
        });
        wrap.append(input, label);
        syncers.push(() => {
          input.checked = field.get(state());
          input.disabled = field.disabled?.(state()) ?? false;
        });
      } else if (field.type === 'select') {
        const select = document.createElement('select');
        select.id = id;
        for (const [value, text] of field.options) select.append(new Option(text, value));
        select.addEventListener('change', () => {
          field.set(state(), select.value);
          fire();
        });
        wrap.append(label, select);
        syncers.push(() => {
          select.value = field.get(state());
        });
      } else {
        const output = document.createElement('output');
        output.htmlFor.add(id);
        const input = document.createElement('input');
        input.type = 'range';
        input.id = id;
        const stops = field.type === 'stops' ? field.stops : null;
        const read = () => (stops ? stops[Number(input.value)] : Number(input.value));
        input.addEventListener('input', () => {
          field.set(state(), read());
          fire();
        });
        wrap.append(label, output, input);
        syncers.push(() => {
          const s = state();
          const value = field.get(s);
          if (stops) {
            input.min = '0';
            input.max = String(stops.length - 1);
            input.step = '1';
            const index = stops.indexOf(value);
            input.value = String(index < 0 ? 0 : index);
          } else if (field.type === 'range') {
            input.min = String(field.min);
            input.max = String(typeof field.max === 'function' ? field.max(s) : field.max);
            input.step = String(field.step);
            input.value = String(value);
          }
          input.disabled = field.disabled?.(s) ?? false;
          output.textContent = field.format(value, s);
          input.setAttribute('aria-valuetext', output.textContent);
        });
      }

      if (field.hint) {
        wrap.append(hint);
        syncers.push(() => {
          hint.textContent = field.hint!(state());
          hint.hidden = hint.textContent === '';
        });
      }
      fieldset.append(wrap);
    }
    form.append(fieldset);
  }

  function syncAll() {
    for (const sync of syncers) sync();
  }
  syncAll();
  return { sync: syncAll };
}

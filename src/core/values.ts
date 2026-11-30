import type {
  AmnioticFluid,
  DecelerationType,
  DipstickGrade,
  FetalPosition,
  Posture,
  ProteinResult,
  ReadingKind,
  ReadingOfKind,
  SupportiveCareAnswer,
} from './types.js';

/** A number in a range, whole when `integer`, or one of the extra `codes` if there are any. */
export interface NumberValueSpec<C extends string = string> {
  readonly type: 'number';
  readonly min: number;
  readonly max: number;
  readonly integer: boolean;
  readonly codes?: readonly C[];
}

/** One of a fixed set of codes. */
export interface CodeValueSpec<C extends string = string> {
  readonly type: 'code';
  readonly values: readonly C[];
}

/** Any text that is not blank. */
export interface TextValueSpec {
  readonly type: 'text';
}

/** The values a reading field accepts. */
export type ReadingValueSpec = NumberValueSpec | CodeValueSpec | TextValueSpec;

type SpecFor<V> = [V] extends [number]
  ? NumberValueSpec<never>
  : [V] extends [string]
    ? string extends V
      ? TextValueSpec
      : CodeValueSpec<V>
    : NumberValueSpec<Extract<V, string>> & { readonly codes: readonly Extract<V, string>[] };

type FieldSpecs<R> = {
  readonly [F in Exclude<keyof R, 'kind' | 'at' | 'id'>]-?: SpecFor<NonNullable<R[F]>>;
};

/** The spec of every value field of every reading kind. */
export type ReadingValues = { readonly [K in ReadingKind]: FieldSpecs<ReadingOfKind<K>> };

/** Lists a union's values from a record that must name each of them once. */
export function valuesOf<T extends string>(record: Readonly<Record<T, true>>): readonly T[] {
  return Object.freeze(Object.keys(record) as T[]);
}

const number = (min: number, max: number): NumberValueSpec<never> => ({
  type: 'number',
  min,
  max,
  integer: false,
});

const integer = (min: number, max: number): NumberValueSpec<never> => ({
  type: 'number',
  min,
  max,
  integer: true,
});

const code = <T extends string>(record: Readonly<Record<T, true>>): CodeValueSpec<T> => ({
  type: 'code',
  values: valuesOf(record),
});

const text: TextValueSpec = { type: 'text' };

const supportiveCare = code<SupportiveCareAnswer>({ yes: true, no: true, declined: true });

function freezeValues(values: ReadingValues): ReadingValues {
  for (const fields of Object.values(values)) {
    for (const spec of Object.values(fields)) Object.freeze(spec);
    Object.freeze(fields);
  }
  return Object.freeze(values);
}

/** What every reading field accepts; `normalizeReadings` reports anything else as `invalid-value`. */
export const READING_VALUES: ReadingValues = freezeValues({
  'fetal-heart-rate': { beatsPerMinute: number(1, 300) },
  'amniotic-fluid': {
    state: code<AmnioticFluid>({
      intact: true,
      ruptured: true,
      clear: true,
      meconium: true,
      blood: true,
      absent: true,
    }),
    meconiumGrade: integer(1, 3),
  },
  moulding: { grade: integer(0, 3) },
  cervix: { dilatationCm: number(0, 10) },
  descent: { fifthsPalpable: integer(0, 5) },
  contractions: { per10Minutes: integer(0, 10), durationSeconds: number(0, 300) },
  oxytocin: { unitsPerLitre: number(0, 100), dropsPerMinute: number(0, 200) },
  drug: { name: text, dose: text, route: text },
  'iv-fluid': { name: text, volumeMl: number(0, 10_000), dropsPerMinute: number(0, 200) },
  pulse: { beatsPerMinute: number(1, 300) },
  'blood-pressure': { systolic: number(1, 300), diastolic: number(1, 300) },
  temperature: { celsius: number(25, 45) },
  urine: {
    protein: {
      ...integer(0, 4),
      codes: valuesOf<Exclude<ProteinResult, DipstickGrade>>({ trace: true }),
    },
    acetone: integer(0, 4),
    volumeMl: number(0, 5_000),
  },
  companion: { given: supportiveCare },
  'pain-relief': { given: supportiveCare },
  'oral-fluid': { given: supportiveCare },
  posture: { position: code<Posture>({ supine: true, mobile: true }) },
  decelerations: {
    type: code<DecelerationType>({ none: true, early: true, late: true, variable: true }),
  },
  'fetal-position': {
    position: code<FetalPosition>({ anterior: true, posterior: true, transverse: true }),
  },
  caput: { grade: integer(0, 3) },
});

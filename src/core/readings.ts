import type {
  CaputGrade,
  DipstickGrade,
  DistributiveOmit,
  FifthsPalpable,
  Instant,
  MeconiumGrade,
  MouldingGrade,
  ProteinResult,
  Reading,
  ReadingIssue,
  ReadingIssueCode,
  ReadingKind,
  TimedReading,
} from './types.js';
import { parseInstant, toIsoString } from './time.js';
import { READING_VALUES as VALUES } from './values.js';
import type { CodeValueSpec, NumberValueSpec } from './values.js';

type Fields = Readonly<Partial<Record<string, unknown>>>;
type Payload = DistributiveOmit<Reading, 'at' | 'id'>;
type PayloadOf<K extends ReadingKind> = Extract<Payload, { readonly kind: K }>;
type Parse<T> = (value: unknown) => T | null;

/** Options for `normalizeReadings`. */
export interface NormalizeOptions {
  readonly notAfter?: number;
}

/** Valid readings sorted by time, and the readings left out with why. */
export interface NormalizedReadings {
  readonly readings: readonly TimedReading[];
  readonly issues: readonly ReadingIssue[];
}

const number =
  <T extends number = number>({ min, max, integer }: NumberValueSpec): Parse<T> =>
  (value) =>
    typeof value === 'number' &&
    (integer ? Number.isInteger(value) : Number.isFinite(value)) &&
    value >= min &&
    value <= max
      ? (value as T)
      : null;

const oneOf =
  <T extends string>({ values }: CodeValueSpec<T>): Parse<T> =>
  (value) =>
    values.find((candidate) => candidate === value) ?? null;

const proteinResult: Parse<ProteinResult> = (value) =>
  VALUES.urine.protein.codes.find((code) => code === value) ??
  number<DipstickGrade>(VALUES.urine.protein)(value);

const text: Parse<string> = (value) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

function optional<T>(value: unknown, parse: Parse<T>): T | undefined | null {
  return value === undefined || value === null ? undefined : parse(value);
}

const PARSERS: { readonly [K in ReadingKind]: (fields: Fields) => PayloadOf<K> | null } = {
  'fetal-heart-rate': ({ beatsPerMinute }) => {
    const bpm = number(VALUES['fetal-heart-rate'].beatsPerMinute)(beatsPerMinute);
    return bpm === null ? null : { kind: 'fetal-heart-rate', beatsPerMinute: bpm };
  },
  'amniotic-fluid': ({ state, meconiumGrade }) => {
    const value = oneOf(VALUES['amniotic-fluid'].state)(state);
    const grade = optional(
      meconiumGrade,
      number<MeconiumGrade>(VALUES['amniotic-fluid'].meconiumGrade),
    );
    if (value === null || grade === null) return null;
    if (grade === undefined) return { kind: 'amniotic-fluid', state: value };
    return value === 'meconium'
      ? { kind: 'amniotic-fluid', state: value, meconiumGrade: grade }
      : null;
  },
  moulding: ({ grade }) => {
    const value = number<MouldingGrade>(VALUES.moulding.grade)(grade);
    return value === null ? null : { kind: 'moulding', grade: value };
  },
  cervix: ({ dilatationCm }) => {
    const value = number(VALUES.cervix.dilatationCm)(dilatationCm);
    return value === null ? null : { kind: 'cervix', dilatationCm: value };
  },
  descent: ({ fifthsPalpable }) => {
    const value = number<FifthsPalpable>(VALUES.descent.fifthsPalpable)(fifthsPalpable);
    return value === null ? null : { kind: 'descent', fifthsPalpable: value };
  },
  contractions: ({ per10Minutes, durationSeconds }) => {
    const count = number(VALUES.contractions.per10Minutes)(per10Minutes);
    const duration = number(VALUES.contractions.durationSeconds)(durationSeconds);
    return count === null || duration === null
      ? null
      : { kind: 'contractions', per10Minutes: count, durationSeconds: duration };
  },
  oxytocin: ({ unitsPerLitre, dropsPerMinute }) => {
    const units = number(VALUES.oxytocin.unitsPerLitre)(unitsPerLitre);
    const drops = number(VALUES.oxytocin.dropsPerMinute)(dropsPerMinute);
    return units === null || drops === null
      ? null
      : { kind: 'oxytocin', unitsPerLitre: units, dropsPerMinute: drops };
  },
  drug: ({ name, dose, route }) => {
    const drugName = text(name);
    const drugDose = optional(dose, text);
    const drugRoute = optional(route, text);
    if (drugName === null || drugDose === null || drugRoute === null) return null;
    return {
      kind: 'drug',
      name: drugName,
      ...(drugDose === undefined ? {} : { dose: drugDose }),
      ...(drugRoute === undefined ? {} : { route: drugRoute }),
    };
  },
  'iv-fluid': ({ name, volumeMl, dropsPerMinute }) => {
    const fluidName = text(name);
    const volume = optional(volumeMl, number(VALUES['iv-fluid'].volumeMl));
    const rate = optional(dropsPerMinute, number(VALUES['iv-fluid'].dropsPerMinute));
    if (fluidName === null || volume === null || rate === null) return null;
    return {
      kind: 'iv-fluid',
      name: fluidName,
      ...(volume === undefined ? {} : { volumeMl: volume }),
      ...(rate === undefined ? {} : { dropsPerMinute: rate }),
    };
  },
  pulse: ({ beatsPerMinute }) => {
    const bpm = number(VALUES.pulse.beatsPerMinute)(beatsPerMinute);
    return bpm === null ? null : { kind: 'pulse', beatsPerMinute: bpm };
  },
  'blood-pressure': ({ systolic, diastolic }) => {
    const high = number(VALUES['blood-pressure'].systolic)(systolic);
    const low = number(VALUES['blood-pressure'].diastolic)(diastolic);
    return high === null || low === null || low >= high
      ? null
      : { kind: 'blood-pressure', systolic: high, diastolic: low };
  },
  temperature: ({ celsius }) => {
    const value = number(VALUES.temperature.celsius)(celsius);
    return value === null ? null : { kind: 'temperature', celsius: value };
  },
  urine: ({ protein, acetone, volumeMl }) => {
    const proteinGrade = optional(protein, proteinResult);
    const acetoneGrade = optional(acetone, number<DipstickGrade>(VALUES.urine.acetone));
    const volume = optional(volumeMl, number(VALUES.urine.volumeMl));
    if (proteinGrade === null || acetoneGrade === null || volume === null) return null;
    if (proteinGrade === undefined && acetoneGrade === undefined && volume === undefined)
      return null;
    return {
      kind: 'urine',
      ...(proteinGrade === undefined ? {} : { protein: proteinGrade }),
      ...(acetoneGrade === undefined ? {} : { acetone: acetoneGrade }),
      ...(volume === undefined ? {} : { volumeMl: volume }),
    };
  },
  companion: ({ given }) => {
    const value = oneOf(VALUES.companion.given)(given);
    return value === null ? null : { kind: 'companion', given: value };
  },
  'pain-relief': ({ given }) => {
    const value = oneOf(VALUES['pain-relief'].given)(given);
    return value === null ? null : { kind: 'pain-relief', given: value };
  },
  'oral-fluid': ({ given }) => {
    const value = oneOf(VALUES['oral-fluid'].given)(given);
    return value === null ? null : { kind: 'oral-fluid', given: value };
  },
  posture: ({ position }) => {
    const value = oneOf(VALUES.posture.position)(position);
    return value === null ? null : { kind: 'posture', position: value };
  },
  decelerations: ({ type }) => {
    const value = oneOf(VALUES.decelerations.type)(type);
    return value === null ? null : { kind: 'decelerations', type: value };
  },
  'fetal-position': ({ position }) => {
    const value = oneOf(VALUES['fetal-position'].position)(position);
    return value === null ? null : { kind: 'fetal-position', position: value };
  },
  caput: ({ grade }) => {
    const value = number<CaputGrade>(VALUES.caput.grade)(grade);
    return value === null ? null : { kind: 'caput', grade: value };
  },
};

function isReadingKind(kind: unknown): kind is ReadingKind {
  return typeof kind === 'string' && Object.hasOwn(PARSERS, kind);
}

function isInstant(value: unknown): value is Instant {
  return value instanceof Date || typeof value === 'number' || typeof value === 'string';
}

function parsePayload<K extends ReadingKind>(kind: K, fields: Fields): PayloadOf<K> | null {
  return PARSERS[kind](fields);
}

type Checked =
  | { readonly ok: true; readonly reading: TimedReading; readonly key: string }
  | { readonly ok: false; readonly code: ReadingIssueCode; readonly id?: string };

function check(input: unknown, index: number, notAfter: number | undefined): Checked {
  if (typeof input !== 'object' || input === null) return { ok: false, code: 'unknown-kind' };
  const fields = input as Fields;
  const id = typeof fields['id'] === 'string' ? fields['id'] : undefined;
  const withId = id === undefined ? {} : { id };
  const kind = fields['kind'];
  if (!isReadingKind(kind)) return { ok: false, code: 'unknown-kind', ...withId };
  const at = fields['at'];
  const time = isInstant(at) ? parseInstant(at) : null;
  if (time === null) return { ok: false, code: 'invalid-time', ...withId };
  const payload = parsePayload(kind, fields);
  if (payload === null) return { ok: false, code: 'invalid-value', ...withId };
  if (notAfter !== undefined && time > notAfter) return { ok: false, code: 'in-future', ...withId };
  const reading = { ...payload, ...withId, at: toIsoString(time), time, index } as TimedReading;
  return { ok: true, reading, key: `${String(time)}|${JSON.stringify(payload)}` };
}

function compareKeys(a: { readonly key: string }, b: { readonly key: string }): number {
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/** Validates readings, drops duplicates and sorts the rest by time; never throws on bad clinical data. */
export function normalizeReadings(
  readings: readonly Reading[],
  options: NormalizeOptions = {},
): NormalizedReadings {
  const inputs: readonly unknown[] = readings;
  const issues: ReadingIssue[] = [];
  const accepted: { readonly key: string; readonly reading: TimedReading }[] = [];
  inputs.forEach((input, index) => {
    const result = check(input, index, options.notAfter);
    if (result.ok) accepted.push({ key: result.key, reading: result.reading });
    else
      issues.push({
        index,
        code: result.code,
        ...(result.id === undefined ? {} : { id: result.id }),
      });
  });
  accepted.sort(
    (a, b) =>
      a.reading.time - b.reading.time ||
      compareKeys(a, b) ||
      (a.reading.id ?? '').localeCompare(b.reading.id ?? ''),
  );
  const seen = new Set<string>();
  const kept: TimedReading[] = [];
  for (const { key, reading } of accepted) {
    if (seen.has(key)) {
      issues.push({
        index: reading.index,
        code: 'duplicate',
        ...(reading.id === undefined ? {} : { id: reading.id }),
      });
      continue;
    }
    seen.add(key);
    kept.push(reading);
  }
  issues.sort((a, b) => a.index - b.index);
  return { readings: kept, issues };
}

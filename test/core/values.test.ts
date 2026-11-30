import { describe, expect, it } from 'vitest';
import { normalizeReadings } from '../../src/core/readings.js';
import type { Reading, ReadingKind } from '../../src/core/types.js';
import { READING_VALUES, type ReadingValueSpec } from '../../src/core/values.js';
import { LABOUR_ONSETS } from '../../src/lcg/values.js';

const VALID: Record<ReadingKind, Record<string, unknown>> = {
  'fetal-heart-rate': { beatsPerMinute: 140 },
  'amniotic-fluid': { state: 'meconium' },
  moulding: { grade: 0 },
  cervix: { dilatationCm: 5 },
  descent: { fifthsPalpable: 3 },
  contractions: { per10Minutes: 3, durationSeconds: 40 },
  oxytocin: { unitsPerLitre: 10, dropsPerMinute: 20 },
  drug: { name: 'Paracetamol' },
  'iv-fluid': { name: 'Ringer lactate' },
  pulse: { beatsPerMinute: 80 },
  'blood-pressure': { systolic: 120, diastolic: 80 },
  temperature: { celsius: 37 },
  urine: {},
  companion: { given: 'yes' },
  'pain-relief': { given: 'yes' },
  'oral-fluid': { given: 'yes' },
  posture: { position: 'mobile' },
  decelerations: { type: 'none' },
  'fetal-position': { position: 'anterior' },
  caput: { grade: 0 },
};

const FIELDS = Object.entries(READING_VALUES).flatMap(([kind, fields]) =>
  Object.entries(fields as Record<string, ReadingValueSpec>).map(
    ([field, spec]) => [kind as ReadingKind, field, spec] as const,
  ),
);

function accepts(kind: ReadingKind, field: string, value: unknown): boolean {
  const other =
    field === 'systolic' ? { diastolic: 1 } : field === 'diastolic' ? { systolic: 300 } : {};
  const reading = { kind, at: '2026-01-10T08:00:00Z', ...VALID[kind], ...other, [field]: value };
  return normalizeReadings([reading as unknown as Reading]).issues.length === 0;
}

describe('READING_VALUES', () => {
  it('pins the accepted ranges', () => {
    const ranges = FIELDS.flatMap(([kind, field, spec]) =>
      spec.type === 'number' ? [[`${kind}.${field}`, spec.min, spec.max, spec.integer]] : [],
    );
    expect(ranges).toEqual([
      ['fetal-heart-rate.beatsPerMinute', 1, 300, false],
      ['amniotic-fluid.meconiumGrade', 1, 3, true],
      ['moulding.grade', 0, 3, true],
      ['cervix.dilatationCm', 0, 10, false],
      ['descent.fifthsPalpable', 0, 5, true],
      ['contractions.per10Minutes', 0, 10, true],
      ['contractions.durationSeconds', 0, 300, false],
      ['oxytocin.unitsPerLitre', 0, 100, false],
      ['oxytocin.dropsPerMinute', 0, 200, false],
      ['iv-fluid.volumeMl', 0, 10_000, false],
      ['iv-fluid.dropsPerMinute', 0, 200, false],
      ['pulse.beatsPerMinute', 1, 300, false],
      ['blood-pressure.systolic', 1, 300, false],
      ['blood-pressure.diastolic', 1, 300, false],
      ['temperature.celsius', 25, 45, false],
      ['urine.protein', 0, 4, true],
      ['urine.acetone', 0, 4, true],
      ['urine.volumeMl', 0, 5_000, false],
      ['caput.grade', 0, 3, true],
    ]);
  });

  it('pins the accepted codes', () => {
    expect(READING_VALUES['amniotic-fluid'].state.values).toEqual([
      'intact',
      'ruptured',
      'clear',
      'meconium',
      'blood',
      'absent',
    ]);
    for (const kind of ['companion', 'pain-relief', 'oral-fluid'] as const) {
      expect(READING_VALUES[kind].given.values).toEqual(['yes', 'no', 'declined']);
    }
    expect(READING_VALUES.posture.position.values).toEqual(['supine', 'mobile']);
    expect(READING_VALUES.decelerations.type.values).toEqual(['none', 'early', 'late', 'variable']);
    expect(READING_VALUES['fetal-position'].position.values).toEqual([
      'anterior',
      'posterior',
      'transverse',
    ]);
    expect(READING_VALUES.urine.protein.codes).toEqual(['trace']);
    expect(LABOUR_ONSETS).toEqual(['spontaneous', 'induced']);
  });

  it.each(FIELDS)('matches what normalizeReadings accepts for %s %s', (kind, field, spec) => {
    const ok = (value: unknown) => accepts(kind, field, value);
    if (spec.type === 'text') {
      expect(ok('text')).toBe(true);
      expect(ok('  ')).toBe(false);
    } else if (spec.type === 'code') {
      for (const value of spec.values) expect(ok(value)).toBe(true);
      expect(ok('other')).toBe(false);
    } else {
      if (field !== 'diastolic') expect(ok(spec.max)).toBe(true);
      if (field !== 'systolic') expect(ok(spec.min)).toBe(true);
      expect(ok(spec.min - 1)).toBe(false);
      expect(ok(spec.max + 1)).toBe(false);
      expect(ok(spec.min + 0.5)).toBe(!spec.integer);
      for (const code of spec.codes ?? []) expect(ok(code)).toBe(true);
      expect(ok('other')).toBe(false);
      expect(ok(Number.NaN)).toBe(false);
    }
  });

  it('is frozen at every level', () => {
    const isDeepFrozen = (value: unknown): boolean =>
      typeof value !== 'object' ||
      value === null ||
      (Object.isFrozen(value) && Object.values(value).every(isDeepFrozen));
    expect(isDeepFrozen(READING_VALUES)).toBe(true);
    expect(isDeepFrozen(LABOUR_ONSETS)).toBe(true);
  });
});

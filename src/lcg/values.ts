import { valuesOf } from '../core/values.js';
import type { LabourOnset } from './types.js';

/** The ways labour can start. */
export const LABOUR_ONSETS: readonly LabourOnset[] = valuesOf<LabourOnset>({
  spontaneous: true,
  induced: true,
});

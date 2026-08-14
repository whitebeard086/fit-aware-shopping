import type { MeasurementRequirement } from './measurement.js';

/**
 * A user's preferred garment fit profile.
 *
 * Transcribed 1:1 from docs/DATA_MODEL.md ("User fit profile"). The profile
 * expresses preferred garment dimensions or derived garment targets, not raw
 * body measurements. `requirements` are the {@link MeasurementRequirement}s the
 * fit engine (S03) scores a product size against.
 */
export type FitProfile = {
  id: string;
  userId: string;
  name: string;
  garmentCategory: 'top' | 'bottom';
  preferredFit: 'slim' | 'regular' | 'relaxed' | 'oversized';
  unit: 'cm' | 'in';
  requirements: MeasurementRequirement[];
};

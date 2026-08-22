import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type { MeasurementType } from '@fit/types';

const MEASUREMENT_TYPES = [
  'chest',
  'shoulder',
  'length',
  'sleeve',
  'waist',
  'hip',
  'inseam',
  'rise',
  'thigh',
  'leg_opening',
] as const;

/**
 * One normalized measurement in canonical cm (D-14). Mirrors
 * @fit/measurements NormalizedMeasurement: unit is always 'cm', sourceUnit +
 * raw* fields preserve the original seller data (ADR-009).
 */
export class NormalizedMeasurementDto {
  @IsIn(MEASUREMENT_TYPES)
  type!: MeasurementType;

  @IsIn(['cm'])
  unit!: 'cm';

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  value?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  min?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  max?: number;

  @IsIn(['cm', 'in'])
  sourceUnit!: 'cm' | 'in';

  @IsOptional()
  @IsString()
  rawLabel?: string;

  @IsOptional()
  @IsString()
  rawValue?: string;
}

/**
 * One normalized size with its measurements (D-14).
 *
 * `sizeDiagnostics` is optional — normalizeChart may attach per-size
 * diagnostics (e.g. UNKNOWN_LABEL on a dropped row); accepting it keeps the
 * raw normalize output round-trippable through evaluate's normalizedSizes
 * input without forbidNonWhitelisted rejecting it.
 */
export class NormalizedSizeDto {
  @IsString()
  @MaxLength(64)
  label!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => NormalizedMeasurementDto)
  measurements!: NormalizedMeasurementDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DiagnosticDto)
  sizeDiagnostics?: DiagnosticDto[];
}

/**
 * A normalization/extraction diagnostic entry (D-14), mirroring
 * @fit/measurements Diagnostic.
 */
export class DiagnosticDto {
  @IsString()
  code!: string;

  @IsIn(['info', 'warning', 'error'])
  severity!: 'info' | 'warning' | 'error';

  @IsString()
  message!: string;

  @IsOptional()
  @IsString()
  rowRef?: string;
}

/**
 * Extraction provenance metadata echoed back (D-14) so the extension can warn
 * about dropped rows / extraction method before evaluating.
 */
export class ExtractionMetaDto {
  @IsString()
  marketplace!: string;

  @IsOptional()
  @IsString()
  externalId?: string;

  @IsString()
  url!: string;

  @IsString()
  extractionMethod!: string;

  @IsString()
  extractorVersion!: string;

  @IsString()
  parserVersion!: string;

  @IsOptional()
  @IsString()
  sizeChartImageUrl?: string;

  // --- Phase 5 additive metadata (D-05/D-12/D-17); never changes the
  // existing sizes/diagnostics/fail shape. ---

  /** Model version that produced the result; '' for deterministic rows. */
  @IsOptional()
  @IsString()
  aiModelVersion?: string;

  /** Fraction of measurement cells with a usable value (0..1). */
  @IsOptional()
  @IsNumber()
  extractionConfidence?: number;

  /** ISO timestamp set when the result was served from the cache (D-12). */
  @IsOptional()
  @IsString()
  cachedAt?: string;
}

/**
 * POST /v1/extraction/normalize response (D-11/D-14): normalized sizes +
 * diagnostics + fail flag + extraction metadata.
 */
export class ExtractionResultDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NormalizedSizeDto)
  sizes!: NormalizedSizeDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DiagnosticDto)
  diagnostics!: DiagnosticDto[];

  @IsBoolean()
  fail!: boolean;

  @IsObject()
  @ValidateNested()
  @Type(() => ExtractionMetaDto)
  extraction!: ExtractionMetaDto;
}

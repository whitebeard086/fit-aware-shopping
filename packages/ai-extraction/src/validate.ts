/**
 * Double-validation layer for model output (R009 / 05-AI-SPEC §4b).
 *
 * Layer 2 of three: `JSON.parse` (layer 1, in {@link validateVisionPayload})
 * -> class-validator DTO with `whitelist: true` + `forbidNonWhitelisted: true`
 * (this file) -> unchanged `normalizeChart` business rules (`@fit/measurements`).
 *
 * The DTO shape is kept in lock-step with `visionChartJsonSchema` so the model
 * is validated against the exact contract it was instructed with. Extra/unknown
 * keys and out-of-range numbers are rejected outright (T-05-02a).
 *
 * @packageDocumentation
 */
import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import {
  type ValidationError,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
  validate,
} from 'class-validator';

/** A single measurement row as emitted by the model (layer-2 DTO). */
export class MeasurementRowDto {
  @IsString()
  label!: string;

  @IsString()
  rawValue!: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(500)
  value?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(500)
  min?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(500)
  max?: number;

  @IsOptional()
  @IsEnum(['cm', 'in'])
  unit?: 'cm' | 'in';
}

/** A single size (label + measurement rows) as emitted by the model. */
export class SizeRowDto {
  @IsString()
  sizeLabel!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MeasurementRowDto)
  rows!: MeasurementRowDto[];
}

/** The full chart payload as emitted by the model. */
export class VisionChartDto {
  @IsOptional()
  @IsEnum(['cm', 'in'])
  chartUnit?: 'cm' | 'in';

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SizeRowDto)
  sizes!: SizeRowDto[];
}

/** Result of {@link validateVisionPayload}: either ok with rows or errors. */
export interface VisionPayloadValidation {
  ok: boolean;
  /** Parsed + DTO-validated rows (present only when `ok`). */
  rows?: SizeRowDto[];
  /** Chart-declared unit, when the model transcribed one. */
  chartUnit?: 'cm' | 'in';
  /** Machine-readable error strings for the repair prompt. */
  errors: string[];
}

/**
 * Parse + class-validate a raw model JSON string.
 *
 * Layer 1 (`JSON.parse`) and layer 2 (class-validator) live here. On success the
 * validated {@link SizeRowDto}s are returned verbatim (numeric fields and
 * `rawValue` untouched — R009 "never fabricate"). On failure a machine-readable
 * error list is returned for the repair prompt (05-AI-SPEC §4 "Layer 4").
 *
 * `whitelist: true` + `forbidNonWhitelisted: true` reject fabricated/extra keys
 * outright; `@ArrayMinSize(1)` rejects empty `sizes`; `@Min(1)/@Max(500)`
 * reject out-of-range numbers.
 *
 * @param text - The raw `response.text` from the model (guaranteed parseable by
 *   `responseJsonSchema`, but NOT guaranteed correct values).
 * @returns The validation result.
 */
export async function validateVisionPayload(
  text: string,
): Promise<VisionPayloadValidation> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['JSON.parse failed: response was not valid JSON'] };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, errors: ['Payload root must be a JSON object'] };
  }

  const dto = plainToInstance(VisionChartDto, parsed);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  if (errors.length > 0) {
    return {
      ok: false,
      errors: errors.map(formatValidationError),
    };
  }

  return {
    ok: true,
    rows: dto.sizes,
    chartUnit: dto.chartUnit,
    errors: [],
  };
}

/** Format a class-validator error into a stable, machine-readable string. */
function formatValidationError(error: ValidationError): string {
  const prop = error.property;
  const constraints = error.constraints
    ? Object.values(error.constraints).join('; ')
    : 'invalid';
  const nested = error.children?.length
    ? ` (${error.children.map(formatValidationError).join(' | ')})`
    : '';
  return `${prop}: ${constraints}${nested}`;
}

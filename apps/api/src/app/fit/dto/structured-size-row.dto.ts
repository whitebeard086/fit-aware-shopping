import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * One measurement row within a size. Mirrors @fit/measurements
 * StructuredSizeRow.rows 1:1 (D-01 precision: normalizeChart's input is
 * StructuredSizeRow[], NOT RawSizeRow — the wire DTO must mirror THAT shape).
 */
export class StructuredMeasurementRowDto {
  @IsString()
  label!: string;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  value?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  min?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  max?: number;

  @IsOptional()
  @IsIn(['cm', 'in'])
  unit?: 'cm' | 'in';

  @IsOptional()
  @IsIn(['cm', 'in'])
  minUnit?: 'cm' | 'in';

  @IsOptional()
  @IsIn(['cm', 'in'])
  maxUnit?: 'cm' | 'in';

  @IsOptional()
  @IsString()
  rawLabel?: string;

  @IsOptional()
  @IsString()
  rawValue?: string;
}

/**
 * One size row (label + measurement rows). Mirrors StructuredSizeRow exactly so
 * the wire shape IS normalizeChart's input (D-01). Payload-size DoS caps
 * (T-02-07, ASVS V5): <= 20 rows per size, sizeLabel <= 64 chars — they mirror
 * parseChartText's oversized-chart guard.
 */
export class StructuredSizeRowDto {
  @IsString()
  @MaxLength(64)
  sizeLabel!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => StructuredMeasurementRowDto)
  rows!: StructuredMeasurementRowDto[];
}

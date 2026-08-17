import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

/**
 * The 10 canonical measurement types (mirrors @fit/types MeasurementType 1:1 -
 * research Pitfall 4: unions/enums silently pass unless validated with @IsIn).
 */
export const MEASUREMENT_TYPES = [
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
 * R001 boundary probe: min==max and min<max are valid (the engine treats
 * min==max as a point range); min>max is rejected. Property-level validator on
 * `max` so it runs inside the nested requirements[] validation too.
 */
@ValidatorConstraint({ name: 'minLessThanOrEqualMax', async: false })
export class MinLessThanOrEqualMax implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const { min } = args.object as { min?: number };
    if (typeof value !== 'number' || typeof min !== 'number') return true;
    return min <= value;
  }

  defaultMessage(): string {
    return 'min must be less than or equal to max';
  }
}

/**
 * One per-measurement fit requirement. Mirrors @fit/types MeasurementRequirement
 * 1:1 so the wire shape is validated before it touches the JSON column (D-07).
 * Every level of the nested array needs @ValidateNested + @Type (research
 * Pitfall 4) or arrays pass validation silently.
 */
export class MeasurementRequirementDto {
  @IsIn(MEASUREMENT_TYPES)
  type!: string;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  min?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  @Validate(MinLessThanOrEqualMax)
  max?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  target?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  tolerance?: number;

  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  @Max(1)
  weight!: number;

  @IsBoolean()
  required!: boolean;
}

/** POST /v1/fit-profiles payload (R001 + D-09: unit is display-only). */
export class CreateProfileDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsIn(['top', 'bottom'])
  garmentCategory!: 'top' | 'bottom';

  @IsIn(['slim', 'regular', 'relaxed', 'oversized'])
  preferredFit!: 'slim' | 'regular' | 'relaxed' | 'oversized';

  @IsIn(['cm', 'in'])
  unit!: 'cm' | 'in';

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MeasurementRequirementDto)
  requirements!: MeasurementRequirementDto[];
}

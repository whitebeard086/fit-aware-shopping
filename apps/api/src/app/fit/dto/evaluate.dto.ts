import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsOptional,
  IsString,
  MaxLength,
  registerDecorator,
  ValidateNested,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { InlineProfileDto } from '../../fit-profiles/dto/inline-profile.dto';
import { NormalizedSizeDto } from '../../extraction/dto/extraction-result.dto';
import { ProductMetaDto } from './product-meta.dto';
import { StructuredSizeRowDto } from './structured-size-row.dto';

/**
 * XOR constraint (research Pitfall 4 / plan review finding): exactly one of the
 * listed keys must be present on the object. The @ValidateIf pair approach is
 * rejected because each field's condition is evaluated independently and cannot
 * express mutual exclusion across two optional fields.
 */
@ValidatorConstraint({ name: 'isXor', async: false })
export class IsXorConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const [a, b] = args.constraints as [string, string];
    const obj = args.object as Record<string, unknown>;
    return !!obj[a] !== !!obj[b];
  }

  defaultMessage(args: ValidationArguments): string {
    const [a, b] = args.constraints as [string, string];
    return `exactly one of ${a}, ${b} must be provided`;
  }
}

/**
 * Custom decorator applying IsXorConstraint to a DTO property. class-validator's
 * @Validate is PropertyDecorator-only (no class-level decoration in 0.15.1), so
 * the constraint is applied to a required property (product) and inspects the
 * whole object via ValidationArguments.object — functionally identical to
 * class-level validation (pinned in the plan summary).
 */
export function IsXor(keys: string[], validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isXor',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: keys,
      validator: IsXorConstraint,
    });
  };
}

/**
 * Second IsXor constraint instance (A6 fallback, plan review). class-validator
 * dedupes validators by name within a property, so a second XOR pair needs its
 * own constraint name. Applied to the always-required `product` field so it runs
 * even when both `sizes` and `normalizedSizes` are absent (applying it to the
 * @IsOptional `sizes` field would be short-circuited when sizes is undefined).
 */
@ValidatorConstraint({ name: 'isXor2', async: false })
export class IsXor2Constraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const [a, b] = args.constraints as [string, string];
    const obj = args.object as Record<string, unknown>;
    return !!obj[a] !== !!obj[b];
  }

  defaultMessage(args: ValidationArguments): string {
    const [a, b] = args.constraints as [string, string];
    return `exactly one of ${a}, ${b} must be provided`;
  }
}

export function IsXor2(keys: string[], validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isXor2',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: keys,
      validator: IsXor2Constraint,
    });
  };
}

/**
 * POST /v1/fit/evaluate payload.
 *
 * - XOR fitProfileId/profile (D-06): anonymous users send an inline `profile`;
 *   authenticated users send `fitProfileId` (validated against the JWT at the
 *   service level). Both or neither -> 422 VALIDATION_FAILED.
 * - `product` always required.
 * - XOR `sizes`/`normalizedSizes` (D-12): the extension either sends raw
 *   structured rows (`sizes`) for the API to normalize inline, OR already-
 *   canonical normalized sizes (`normalizedSizes`) from the normalize endpoint,
 *   never both. Exactly one must be present -> 422 otherwise.
 * - Payload-size DoS caps (T-02-07, ASVS V5): <= 50 sizes, <= 20 rows per
 *   size and <= 64 chars per sizeLabel (in StructuredSizeRowDto), <= 512
 *   chars per url (in ProductMetaDto) — all rejected 422 before normalizeChart.
 */
export class EvaluateDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  fitProfileId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineProfileDto)
  profile?: InlineProfileDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => ProductMetaDto)
  @IsXor(['fitProfileId', 'profile'])
  @IsXor2(['sizes', 'normalizedSizes'])
  product!: ProductMetaDto;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => StructuredSizeRowDto)
  sizes?: StructuredSizeRowDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NormalizedSizeDto)
  normalizedSizes?: NormalizedSizeDto[];
}

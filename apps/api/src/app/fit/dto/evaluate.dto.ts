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
 * POST /v1/fit/evaluate payload.
 *
 * - XOR fitProfileId/profile (D-06): anonymous users send an inline `profile`;
 *   authenticated users send `fitProfileId` (validated against the JWT at the
 *   service level). Both or neither -> 422 VALIDATION_FAILED.
 * - `product` + `sizes` always required. Sizes are StructuredSizeRow[] — the
 *   exact normalizeChart input shape (D-01 precision).
 * - Payload-size DoS caps (T-02-07, ASVS V5): <= 50 sizes (here), <= 20 rows
 *   per size and <= 64 chars per sizeLabel (in StructuredSizeRowDto), <= 512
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
  product!: ProductMetaDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => StructuredSizeRowDto)
  sizes!: StructuredSizeRowDto[];
}

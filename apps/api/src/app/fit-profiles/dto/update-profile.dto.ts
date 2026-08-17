import { PartialType } from '@nestjs/mapped-types';
import { CreateProfileDto } from './create-profile.dto';

/**
 * PATCH /v1/fit-profiles/:id payload. PartialType makes every create field
 * optional (and applies @IsOptional to each) while inheriting the same nested
 * validation - so a partial payload like { name } or a single requirement
 * field passes with identical shape enforcement as create.
 */
export class UpdateProfileDto extends PartialType(CreateProfileDto) {}

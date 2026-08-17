import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaService } from '@fit/db';
import { toCm } from '@fit/measurements';
import type { FitProfile, MeasurementRequirement, MeasurementType } from '@fit/types';
import { ErrorCodes } from '../common/errors/error-codes';
import { CreateProfileDto, MeasurementRequirementDto } from './dto/create-profile.dto';
import { InlineProfileDto } from './dto/inline-profile.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

/**
 * Fit-profile persistence with per-user ownership scoping (D-06, IDOR T-02-01).
 *
 * Every read/update/delete goes through getOwnedProfile -> findFirst({ where:
 * { id, userId } }) - the CHOSEN fail-closed pattern (review finding): returns
 * null for both not-found and not-owner, so the caller always gets a consistent
 * 404 PROFILE_NOT_FOUND and learns nothing about the profile's existence.
 * request.user.sub (set by the 02-02 AuthGuard) is the userId in every query;
 * the client never controls it.
 */
@Injectable()
export class FitProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string) {
    return this.prisma.fitProfile.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  /** D-06 ownership gate. 404 PROFILE_NOT_FOUND for unknown id OR another user's id. */
  async getOwnedProfile(id: string, userId: string) {
    const profile = await this.prisma.fitProfile.findFirst({ where: { id, userId } });
    if (!profile) throw new NotFoundException({ code: ErrorCodes.PROFILE_NOT_FOUND });
    return profile;
  }

  async create(userId: string, dto: CreateProfileDto) {
    return this.prisma.fitProfile.create({
      data: {
        userId,
        name: dto.name,
        garmentCategory: dto.garmentCategory,
        preferredFit: dto.preferredFit,
        unit: dto.unit,
        requirements: this.canonicalizeForStorage(dto.unit, dto.requirements),
      },
    });
  }

  /**
   * PATCH: ownership-gated, partial-only (PartialType). Only the provided
   * fields are written. D-09: when requirements are patched, the effective
   * display unit is the patch's unit (if given) else the stored unit - 'in'
   * values convert to canonical cm before persist, exactly like create.
   */
  async update(id: string, userId: string, dto: UpdateProfileDto) {
    const existing = await this.getOwnedProfile(id, userId);
    const unit = (dto.unit ?? existing.unit) as 'cm' | 'in';

    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.garmentCategory !== undefined) data.garmentCategory = dto.garmentCategory;
    if (dto.preferredFit !== undefined) data.preferredFit = dto.preferredFit;
    if (dto.unit !== undefined) data.unit = dto.unit;
    if (dto.requirements !== undefined) {
      data.requirements = this.canonicalizeForStorage(unit, dto.requirements);
    }

    // No-op: nothing to update — return the existing profile unchanged.
    if (Object.keys(data).length === 0) return existing;

    try {
      return await this.prisma.fitProfile.update({
        where: { id, userId }, // ownership enforced atomically (WR-04)
        data,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException({ code: ErrorCodes.PROFILE_NOT_FOUND });
      }
      throw error;
    }
  }

  async remove(id: string, userId: string) {
    try {
      return await this.prisma.fitProfile.delete({
        where: { id, userId }, // ownership enforced atomically (WR-04)
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException({ code: ErrorCodes.PROFILE_NOT_FOUND });
      }
      throw error;
    }
  }

  /**
   * D-09 boundary conversion for the anonymous inline evaluate path (plan 02-04):
   * maps the validated inline DTO to a domain FitProfile with canonical cm
   * requirements (the engine contract); identity fields are empty for anonymous
   * use. Profile.unit stays the display-only unit.
   */
  toDomainProfile(dto: InlineProfileDto): FitProfile {
    return {
      id: '',
      userId: '',
      name: dto.name,
      garmentCategory: dto.garmentCategory,
      preferredFit: dto.preferredFit,
      unit: dto.unit,
      requirements: this.canonicalizeForStorage(dto.unit, dto.requirements),
    };
  }

  /**
   * D-09: requirement values are stored in canonical cm ALWAYS. When the display
   * unit is 'in', convert min/max/target/tolerance via @fit/measurements toCm
   * (integer x254 arithmetic, round2 hundredths) before persist; when 'cm',
   * pass through. null/undefined values are omitted from the stored object so
   * the JSON column never carries nulls. P1 prohibition (values/data-integrity):
   * client display units never reach the JSON column as canonical cm.
   */
  private canonicalizeForStorage(
    unit: 'cm' | 'in',
    requirements: MeasurementRequirementDto[],
  ): MeasurementRequirement[] {
    return requirements.map((r) => {
      // r.type is validated against the 10-union by @IsIn at the DTO boundary;
      // the cast narrows the DTO's string to the domain union for the engine.
      const req: MeasurementRequirement = {
        type: r.type as MeasurementType,
        weight: r.weight,
        required: r.required,
      };
      if (r.min != null) req.min = unit === 'in' ? toCm(r.min) : r.min;
      if (r.max != null) req.max = unit === 'in' ? toCm(r.max) : r.max;
      if (r.target != null) req.target = unit === 'in' ? toCm(r.target) : r.target;
      if (r.tolerance != null) req.tolerance = unit === 'in' ? toCm(r.tolerance) : r.tolerance;
      return req;
    });
  }
}

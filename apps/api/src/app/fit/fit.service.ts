import { Injectable, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { evaluate } from '@fit/fit-engine';
import { normalizeChart } from '@fit/measurements';
import type { Diagnostic, NormalizedMeasurement, NormalizedSize } from '@fit/measurements';
import type {
  FitEvaluation,
  FitProfile,
  MeasurementRequirement,
  Product,
  ProductSize,
  SizeMeasurement,
} from '@fit/types';
import { CANONICAL_UNIT } from '@fit/types';
import type { FitProfile as DbFitProfile } from '@fit/db';
import { ErrorCodes } from '../common/errors/error-codes';
import { FitProfilesService } from '../fit-profiles/fit-profiles.service';
import type { NormalizedSizeDto } from '../extraction/dto/extraction-result.dto';
import { EvaluateDto } from './dto/evaluate.dto';

/**
 * POST /v1/fit/evaluate orchestration (D-01/D-02/D-03/D-06/D-10/D-12):
 *
 * - `sizes` path: normalizeChart(dto.sizes) -> 422 UNPARSEABLE_CHART on fail
 *   -> map NormalizedSize[] to ProductSize[] (canonical cm).
 * - `normalizedSizes` path (D-12): sizes arrive already canonical from the
 *   normalize endpoint; map them to ProductSize[] directly and skip stage-1
 *   normalization (normalize already surfaced diagnostics via D-14).
 *
 * Either path feeds the deterministic engine. Fully stateless (D-10).
 */
@Injectable()
export class FitService {
  constructor(private readonly profilesService: FitProfilesService) {}

  async evaluate(dto: EvaluateDto, userSub?: string): Promise<FitEvaluation> {
    // D-06: fitProfileId requires a verified owner.
    if (dto.fitProfileId && !userSub) {
      throw new UnauthorizedException({
        code: ErrorCodes.AUTH_REQUIRED,
        message: 'fitProfileId requires authentication',
      });
    }

    const profile: FitProfile = dto.fitProfileId
      ? this.toDomainProfile(
          await this.profilesService.getOwnedProfile(dto.fitProfileId, userSub!),
        )
      : this.profilesService.toDomainProfile(dto.profile!);

    const product = this.toProduct(dto.product);

    // Stage 1 (D-01/D-12): either normalize raw rows inline, or consume the
    // already-normalized sizes from the normalize endpoint.
    let sizes: ProductSize[];
    let diagnosticWarnings: string[];

    if (dto.normalizedSizes) {
      // D-12: canonical cm already — no re-normalization. For determinism with
      // the inline path (success criterion 4), surface non-info per-size
      // diagnostics (carried on each NormalizedSizeDto.sizeDiagnostics, which
      // the normalize endpoint emitted) into warnings, mirroring the inline
      // path's diagnostic merge.
      sizes = this.mapNormalizedSizesToProductSizes(dto.normalizedSizes, product);
      diagnosticWarnings = dto.normalizedSizes
        .flatMap((s) => s.sizeDiagnostics ?? [])
        .filter((d) => d.severity !== 'info')
        .map((d) => `${d.code}: ${d.message}`);
    } else {
      const rawSizes = dto.sizes;
      if (!rawSizes) {
        throw new UnprocessableEntityException({
          code: ErrorCodes.VALIDATION_FAILED,
          message: 'sizes is required when normalizedSizes is not provided',
        });
      }
      const result = normalizeChart(rawSizes);
      if (result.fail) {
        // D-03: zero usable sizes is a request failure, not an empty 200
        throw new UnprocessableEntityException({
          code: ErrorCodes.UNPARSEABLE_CHART,
          message: 'No usable sizes could be parsed from the chart',
        });
      }
      sizes = result.sizes.map((s: NormalizedSize) => ({
        id: `${s.label}_normalized`, // ephemeral (D-10 stateless)
        productId: product.id,
        label: s.label,
        measurements: s.measurements.map((m: NormalizedMeasurement): SizeMeasurement => ({
          type: m.type,
          value: m.value,
          min: m.min,
          max: m.max,
          unit: CANONICAL_UNIT, // engine requires cm input
          rawLabel: m.rawLabel,
          rawValue: m.rawValue,
        })),
        source: 'text',
      }));

      // D-02 (OQ2 resolution): merge non-info normalization diagnostics into
      // warnings for the inline-normalized path.
      diagnosticWarnings = result.diagnostics
        .filter((d: Diagnostic) => d.severity !== 'info')
        .map((d: Diagnostic) => `${d.code}: ${d.message}`);
    }

    // Stage 2 (D-01): the deterministic engine — never an LLM (R002/R020)
    const evaluation = evaluate(profile, product, sizes);

    return { ...evaluation, warnings: [...evaluation.warnings, ...diagnosticWarnings] };
  }

  /**
   * D-12: map normalized (canonical cm) sizes from the normalize endpoint
   * straight to ProductSize[] — no re-normalization, no diagnostics merge.
   */
  private mapNormalizedSizesToProductSizes(
    normalized: NormalizedSizeDto[],
    product: Product,
  ): ProductSize[] {
    return normalized.map((s) => ({
      id: `${s.label}_normalized`,
      productId: product.id,
      label: s.label,
      measurements: s.measurements.map((m): SizeMeasurement => ({
        type: m.type,
        value: m.value,
        min: m.min,
        max: m.max,
        unit: CANONICAL_UNIT,
        rawLabel: m.rawLabel,
        rawValue: m.rawValue,
      })),
      source: 'text',
    }));
  }

  /**
   * OQ3: a client-supplied productId is accepted verbatim; otherwise derive a
   * stable id from marketplace+url — the first 12 hex chars of
   * sha256(`${marketplace}:${url}`). Stateless per D-10; Phase 4/5 caching keys
   * on it. title defaults to '' when absent (DATA_MODEL Product.title required).
   */
  private toProduct(p: EvaluateDto['product']): Product {
    return {
      id: p.productId ?? this.deriveStableId(p.marketplace, p.url),
      marketplace: p.marketplace,
      url: p.url,
      title: p.title ?? '',
    };
  }

  private deriveStableId(marketplace: string, url: string): string {
    return createHash('sha256').update(`${marketplace}:${url}`).digest('hex').slice(0, 12);
  }

  /**
   * Saved-profile path (D-06): map the Prisma row to the domain FitProfile the
   * engine consumes. Ownership was already enforced by getOwnedProfile
   * (findFirst({ id, userId }) — fail-closed 404 PROFILE_NOT_FOUND for both
   * not-found and not-owner). The requirements JSON is canonical cm — enforced
   * at write time by the 02-03 D-09 boundary conversion; the casts narrow the
   * DB's string/JsonValue fields to the domain unions (DTO validation is the
   * runtime enforcement, same pattern as 02-03).
   */
  private toDomainProfile(row: DbFitProfile): FitProfile {
    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      garmentCategory: row.garmentCategory as FitProfile['garmentCategory'],
      preferredFit: row.preferredFit as FitProfile['preferredFit'],
      unit: row.unit as FitProfile['unit'],
      requirements: row.requirements as unknown as MeasurementRequirement[],
    };
  }
}

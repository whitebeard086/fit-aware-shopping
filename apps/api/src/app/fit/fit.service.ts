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
import { EvaluateDto } from './dto/evaluate.dto';

/**
 * POST /v1/fit/evaluate orchestration (D-01/D-02/D-03/D-06/D-10):
 *
 * normalizeChart(dto.sizes) -> 422 UNPARSEABLE_CHART on fail -> map
 * NormalizedSize[] to ProductSize[] with CANONICAL_UNIT (the engine's cm-only
 * contract) -> evaluate(profile, product, sizes) -> merge non-info
 * normalization diagnostics into warnings[].
 *
 * Fully stateless (D-10): nothing is written to Postgres; product.id is
 * client-supplied-or-derived (OQ3). Every number in the response is computed by
 * the deterministic @fit/fit-engine — never an LLM (R002/R020).
 */
@Injectable()
export class FitService {
  constructor(private readonly profilesService: FitProfilesService) {}

  async evaluate(dto: EvaluateDto, userSub?: string): Promise<FitEvaluation> {
    // D-06: fitProfileId requires a verified owner. The route is @OptionalAuth()
    // (anonymous calls admitted with request.user unset), so the SERVICE is the
    // enforcement point for the saved-profile path — an anonymous caller cannot
    // read anyone's stored profile.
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

    // Stage 1 (D-01): normalize raw seller rows INSIDE the API
    const result = normalizeChart(dto.sizes);
    if (result.fail) {
      // D-03: zero usable sizes is a request failure, not an empty 200
      throw new UnprocessableEntityException({
        code: ErrorCodes.UNPARSEABLE_CHART,
        message: 'No usable sizes could be parsed from the chart',
      });
    }

    const product = this.toProduct(dto.product);

    // Map NormalizedSize[] -> ProductSize[] (canonical cm — engine contract)
    const sizes: ProductSize[] = result.sizes.map((s: NormalizedSize) => ({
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

    // Stage 2 (D-01): the deterministic engine — never an LLM (R002/R020)
    const evaluation = evaluate(profile, product, sizes);

    // D-02 (OQ2 resolution): merge non-info normalization diagnostics into
    // warnings. Per-size diagnostics flow through the same mapping — they are
    // part of result.diagnostics (normalizeChart collects chart-wide and
    // per-size diagnostics together). Measurements reflect the engine's verdict:
    // rejected rows were already dropped by normalizeChart; the engine marks
    // missing requirements 'unavailable'.
    const diagnosticWarnings = result.diagnostics
      .filter((d: Diagnostic) => d.severity !== 'info')
      .map((d: Diagnostic) => `${d.code}: ${d.message}`);

    return { ...evaluation, warnings: [...evaluation.warnings, ...diagnosticWarnings] };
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

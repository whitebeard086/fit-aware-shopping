/**
 * Vision diagnostic codes (D-09/D-16/D-17).
 *
 * Reuses the `@fit/measurements` `Diagnostic` shape so vision failures plug into
 * the same downstream surface (the existing InsufficientDataCard / amber banner).
 * These codes describe *why* a vision extraction could not produce a validated,
 * normalized chart — never a confident wrong answer (R009).
 *
 * @packageDocumentation
 */
import {
  type Diagnostic,
  errorDiagnostic,
  warningDiagnostic,
  infoDiagnostic,
} from '@fit/measurements';
import type { VisionFailReason } from './provider.js';

/** Vision-specific diagnostic codes (D-09/D-16). */
export const VISION_DIAGNOSTICS = {
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  IMAGE_UNREADABLE: 'IMAGE_UNREADABLE',
  IMAGE_TOO_LARGE: 'IMAGE_TOO_LARGE',
  LLM_OUTPUT_TRUNCATED: 'LLM_OUTPUT_TRUNCATED',
  LLM_OUTPUT_BLOCKED: 'LLM_OUTPUT_BLOCKED',
  LLM_EMPTY_RESPONSE: 'LLM_EMPTY_RESPONSE',
  VALIDATION_EXHAUSTED: 'VALIDATION_EXHAUSTED',
} as const;

/**
 * Build a vision diagnostic from a {@link VisionFailReason}.
 *
 * Maps each fail reason to the matching code/severity/message. Severity is
 * `error` for hard failures and `warning` for the recoverable `VALIDATION_EXHAUSTED`
 * case (the caller may still degrade to explicit insufficient-data UX — D-17).
 *
 * @param reason - The fail reason from a {@link VisionExtractionResult}.
 * @param message - Optional human-readable override.
 * @param rowRef - Optional reference to the affected row.
 * @returns A {@link Diagnostic} using the `Diagnostic` convention.
 */
export function visionDiagnostic(
  reason: VisionFailReason,
  message?: string,
  rowRef?: string,
): Diagnostic {
  const code = VISION_DIAGNOSTICS[reason];
  const defaultMessage = VISION_DIAGNOSTIC_MESSAGES[reason];
  switch (reason) {
    case 'VALIDATION_EXHAUSTED':
      return warningDiagnostic(code, message ?? defaultMessage, rowRef);
    default:
      return errorDiagnostic(code, message ?? defaultMessage, rowRef);
  }
}

/** Default messages aligned with each fail reason. */
const VISION_DIAGNOSTIC_MESSAGES: Record<VisionFailReason, string> = {
  AI_UNAVAILABLE: 'AI vision fallback is unavailable (no provider configured).',
  IMAGE_UNREADABLE: 'Chart image could not be fetched or read.',
  IMAGE_TOO_LARGE: 'Chart image exceeded the maximum allowed size.',
  LLM_OUTPUT_TRUNCATED: 'Model output was truncated (finishReason MAX_TOKENS).',
  LLM_OUTPUT_BLOCKED: 'Model output was blocked (finishReason SAFETY / PROHIBITED_CONTENT).',
  LLM_EMPTY_RESPONSE: 'Model returned an empty response.',
  VALIDATION_EXHAUSTED: 'Model output failed validation after all attempts.',
};

export { errorDiagnostic, warningDiagnostic, infoDiagnostic };

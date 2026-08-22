/**
 * Repair-prompt retry budget and helpers (D-14 / 05-AI-SPEC §4 "Core Pattern").
 *
 * The actual loop lives in `gemini.ts` (`extractWithRetry`), but the attempt
 * budget, the exponential backoff with jitter, and the repair-prompt builder are
 * centralized here so the retry discipline is enforced in one place and is unit
 * testable on its own (see `retry.spec.ts`).
 *
 * Retries fire ONLY on parse / DTO / business-validation failures (the repair
 * prompt feeds the previous raw output + machine-readable errors back to the
 * model). `MAX_TOKENS` / `SAFETY` / `PROHIBITED_CONTENT` are handled by the
 * finishReason branch in `gemini.ts` BEFORE any retry — they never heal.
 *
 * @packageDocumentation
 */
import type { FetchedImage, VisionExtractionContext } from './provider.js';

/** D-14: 3 total attempts (initial call + 2 repair retries). */
export const MAX_ATTEMPTS = 3;

/** Base backoff delay in ms (D-14, agent discretion). */
export const REPAIR_BACKOFF_BASE_MS = 800;
/** Jitter window in ms added to each backoff. */
export const REPAIR_BACKOFF_JITTER_MS = 200;

/** Sleep helper (awaitable). */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Exponential backoff with jitter for attempt `n` (0-based).
 *
 * `800 * 2**attempt + random*200` (05-AI-SPEC §4). Bounded so the outer loop
 * never stalls the request (D-16).
 *
 * @param attempt - Zero-based attempt index (0 = after the first call).
 * @returns Milliseconds to wait before the next attempt.
 */
export function backoffDelay(attempt: number): number {
  return REPAIR_BACKOFF_BASE_MS * 2 ** attempt + Math.random() * REPAIR_BACKOFF_JITTER_MS;
}

/**
 * Build the repair prompt contents for a failed attempt.
 *
 * Feed the model its previous raw output plus the machine-readable validation
 * errors so it can fix ONLY what was wrong (never blind-retry). The image is
 * re-sent so the model re-reads the chart rather than guessing.
 *
 * @param image - The fetched chart image.
 * @param ctx - The minimal extraction context (D-08).
 * @param previousRaw - The previous raw `response.text` that failed validation.
 * @param errors - Machine-readable validation error strings.
 * @returns The contents array for the next `generateContent` call.
 */
export function buildRepairPrompt(
  image: FetchedImage,
  ctx: VisionExtractionContext,
  rawOutput: string,
  errors: string[],
): Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> {
  const errorBlock = errors.map((e) => `- ${e}`).join('\n');
  const text =
    `${buildContextText(ctx)}\n\n` +
    `Your previous response failed validation:\n${errorBlock}\n\n` +
    `Previous raw output (for self-correction, do NOT change correct cells):\n` +
    `${rawOutput}\n\n` +
    `Return the full corrected JSON object (schema unchanged). ` +
    `Preserve every rawValue verbatim.`;

  return [
    { inlineData: { mimeType: image.mimeType, data: image.base64 } },
    { text },
  ];
}

/** Build the minimal-context instruction text (D-08). */
export function buildContextText(ctx: VisionExtractionContext): string {
  const lines = [
    'Extract the size chart from the image as JSON. Rules:',
    '- Transcribe every cell verbatim into rawValue; never round, midpoint-collapse, ',
    'or unit-convert values.',
    '- Fill numeric value/min/max ONLY when clearly readable; otherwise omit them.',
    '- Set a row-level unit ONLY when printed next to the value.',
    '- Set chartUnit ONLY when the chart itself declares a unit (e.g. a "Size Chart (cm)" header).',
    '- Never invent values for unreadable cells — omit them.',
  ];
  if (ctx.marketplace) lines.push(`Marketplace: ${ctx.marketplace}`);
  if (ctx.productTitle) lines.push(`Product: ${ctx.productTitle}`);
  if (ctx.categoryHint) lines.push(`Category hint: ${ctx.categoryHint}`);
  return lines.join('\n');
}

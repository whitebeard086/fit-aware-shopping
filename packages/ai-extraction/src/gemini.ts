/**
 * Gemini vision provider (R009 / 05-AI-SPEC §4).
 *
 * Constructs the official `@google/genai` client with opt-in HTTP retries
 * (D-14 inner layer) and runs the outer validation/repair loop: one
 * `generateContent` per attempt, layered validation (parse -> class-validator
 * DTO -> unchanged `normalizeChart`), finishReason branching BEFORE any retry,
 * and a repair prompt (previous raw output + errors) instead of blind retries.
 *
 * The SDK only *warns* on a missing key (it does not throw), so the env-gating
 * lives in `provider.ts` (`createVisionExtractor`) — this module is only ever
 * constructed when a key is present (D-15).
 *
 * @packageDocumentation
 */
import { GoogleGenAI } from '@google/genai';
import { normalizeChart, type StructuredSizeRow } from '@fit/measurements';
import {
  GEMINI_MODEL,
  type FetchedImage,
  type VisionChartExtractor,
  type VisionExtractionContext,
  type VisionExtractionResult,
} from './provider.js';
import { visionChartJsonSchema } from './vision-schema.js';
import { validateVisionPayload } from './validate.js';
import { toChartInput } from './to-chart-input.js';
import {
  MAX_ATTEMPTS,
  backoffDelay,
  buildContextText,
  buildRepairPrompt,
  sleep,
} from './retry.js';

/**
 * Construct a Gemini-backed {@link VisionChartExtractor}.
 *
 * The `httpOptions.retryOptions` are opt-in (verified in js-genai 2.18.0) and
 * cover transient 408/429/5xx *inside* each call; the D-14 3-attempt budget is
 * the outer validation/repair loop in {@link extractWithRetry}.
 *
 * @param apiKey - A non-empty `GEMINI_API_KEY` (env-gated upstream in the factory).
 * @returns A {@link VisionChartExtractor} using the pinned {@link GEMINI_MODEL}.
 */
export function createGeminiExtractor(apiKey: string): VisionChartExtractor {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { retryOptions: { attempts: 3, initialDelay: 1.0, maxDelay: 60 } },
  });
  return { extract: (image, ctx) => extractWithRetry(ai, image, ctx) };
}

/**
 * Bounded repair-prompt extraction loop (D-14 / 05-AI-SPEC §4 "Core Pattern").
 *
 * @param ai - A client exposing `models.generateContent` (real or fake in tests).
 * @param image - The fetched chart image.
 * @param ctx - Minimal extraction context (D-08).
 * @returns A {@link VisionExtractionResult} — ok with converted rows, or a fail
 *   reason.
 */
export async function extractWithRetry(
  ai: GoogleGenAI,
  image: FetchedImage,
  ctx: VisionExtractionContext,
): Promise<VisionExtractionResult> {
  let contents: Array<
    { inlineData: { mimeType: string; data: string } } | { text: string }
  > = [
    { inlineData: { mimeType: image.mimeType, data: image.base64 } },
    { text: buildContextText(ctx) },
  ];

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const res = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: visionChartJsonSchema,
        maxOutputTokens: 4096,
        temperature: 0,
      },
    });

    const finish = res.candidates?.[0]?.finishReason;

    // Branch on finishReason BEFORE any retry — these cannot heal (Pitfall 3).
    if (finish === 'MAX_TOKENS') {
      return { ok: false, reason: 'LLM_OUTPUT_TRUNCATED' };
    }
    if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') {
      return { ok: false, reason: 'LLM_OUTPUT_BLOCKED' };
    }

    const text: string | undefined = res.text;
    if (!text) {
      return { ok: false, reason: 'LLM_EMPTY_RESPONSE' };
    }

    // Layers 1 + 2: JSON.parse + class-validator DTO (shape only).
    const layer2 = await validateVisionPayload(text);

    // Layer 3: unchanged deterministic business rules (R020). Vision rows flow
    // through the SAME normalizeChart as text rows; R009/R020 depend on this.
    let errors = layer2.errors;
    if (layer2.ok && layer2.rows) {
      const converted: StructuredSizeRow[] = toChartInput(
        layer2.rows,
        layer2.chartUnit,
      );
      const normalized = normalizeChart(converted);
      if (!normalized.fail) {
        return { ok: true, rows: converted, modelVersion: GEMINI_MODEL };
      }
      // Business-validation failure -> feed normalizeChart diagnostics back.
      errors = normalized.diagnostics.map((d) =>
        d.rowRef
          ? `${d.code}: ${d.message} (${d.rowRef})`
          : `${d.code}: ${d.message}`,
      );
    }

    // Layer 4: repair prompt (previous raw output + errors). Never blind-retry.
    if (attempt < MAX_ATTEMPTS - 1) {
      contents = buildRepairPrompt(image, ctx, text, errors);
      await sleep(backoffDelay(attempt));
    }
  }

  return { ok: false, reason: 'VALIDATION_EXHAUSTED' };
}

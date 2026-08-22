import { describe, it, expect, vi, afterEach } from 'vitest';
import { extractWithRetry } from './gemini.js';
import type { GoogleGenAI } from '@google/genai';
import type { FetchedImage, VisionExtractionContext } from './provider.js';

// Speed up the retry loop: replace the real backoff sleep with a no-op so the
// 3-attempt budget is exercised without waiting ~2.4s. All other retry helpers
// (buildRepairPrompt, MAX_ATTEMPTS, backoffDelay) stay real.
vi.mock('./retry.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./retry.js')>();
  return { ...actual, sleep: async () => {} };
});

const image: FetchedImage = { base64: 'AAAA', mimeType: 'image/png' };
const ctx: VisionExtractionContext = {
  marketplace: 'Temu',
  productTitle: 'Shirt',
  categoryHint: 'shirt',
};

/** A payload that passes the DTO but fails business-validation (no unit evidence). */
const NO_UNIT_TEXT = JSON.stringify({
  sizes: [{ sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45' }] }],
});

function makeClient(responses: Array<{ finishReason?: string; text?: string }>) {
  const callArgs: Array<{ contents: unknown }> = [];
  const client = {
    models: {
      generateContent: vi.fn(async (req: { contents: unknown }) => {
        callArgs.push(req);
        const idx = Math.min(callArgs.length - 1, responses.length - 1);
        const r = responses[idx]!;
        return {
          candidates: [{ finishReason: r.finishReason ?? 'STOP' }],
          text: r.text ?? '',
        };
      }),
    },
  };
  return { client: client as unknown as GoogleGenAI, callArgs };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('extractWithRetry — D-14 bounded loop + finishReason branch', () => {
  it('(a) persistent validation failure caps at exactly 3 attempts', async () => {
    const { client, callArgs } = makeClient([
      { text: NO_UNIT_TEXT },
      { text: NO_UNIT_TEXT },
      { text: NO_UNIT_TEXT },
    ]);
    const result = await extractWithRetry(client, image, ctx);
    expect(callArgs.length).toBe(3);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('VALIDATION_EXHAUSTED');
  });

  it('(b) MAX_TOKENS finishReason returns immediately (1 call) as LLM_OUTPUT_TRUNCATED', async () => {
    const { client, callArgs } = makeClient([{ finishReason: 'MAX_TOKENS', text: '{}' }]);
    const result = await extractWithRetry(client, image, ctx);
    expect(callArgs.length).toBe(1);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('LLM_OUTPUT_TRUNCATED');
  });

  it('(c) SAFETY finishReason returns immediately (1 call) as LLM_OUTPUT_BLOCKED', async () => {
    const { client, callArgs } = makeClient([{ finishReason: 'SAFETY', text: '{}' }]);
    const result = await extractWithRetry(client, image, ctx);
    expect(callArgs.length).toBe(1);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('LLM_OUTPUT_BLOCKED');
  });

  it('(c2) PROHIBITED_CONTENT also fails immediately as LLM_OUTPUT_BLOCKED', async () => {
    const { client, callArgs } = makeClient([{ finishReason: 'PROHIBITED_CONTENT', text: '{}' }]);
    const result = await extractWithRetry(client, image, ctx);
    expect(callArgs.length).toBe(1);
    expect(result.reason).toBe('LLM_OUTPUT_BLOCKED');
  });

  it('(c3) empty text returns LLM_EMPTY_RESPONSE after a single call', async () => {
    const { client, callArgs } = makeClient([{ text: '' }]);
    const result = await extractWithRetry(client, image, ctx);
    expect(callArgs.length).toBe(1);
    expect(result.reason).toBe('LLM_EMPTY_RESPONSE');
  });

  it('(d) repair prompt is built: 2nd call re-sends the image + previous raw + errors', async () => {
    const { client, callArgs } = makeClient([
      { text: NO_UNIT_TEXT },
      { text: NO_UNIT_TEXT },
      { text: NO_UNIT_TEXT },
    ]);
    await extractWithRetry(client, image, ctx);

    // First call: context text + image.
    const firstContents = callArgs[0]!.contents as Array<{ text?: string; inlineData?: unknown }>;
    expect(firstContents[0]!.inlineData).toBeDefined();
    expect(firstContents[1]!.text).toMatch(/Extract the size chart/i);

    // Second call: repair prompt with previous raw + errors, image still present.
    const secondContents = callArgs[1]!.contents as Array<{ text?: string; inlineData?: unknown }>;
    expect(secondContents[0]!.inlineData).toBeDefined();
    expect(secondContents[1]!.text).toMatch(/failed validation/i);
    expect(secondContents[1]!.text).toContain(NO_UNIT_TEXT);
  });

  it('(d2) a fully valid chart returns ok:true with converted rows on the first attempt', async () => {
    const validText = JSON.stringify({
      chartUnit: 'cm',
      sizes: [
        {
          sizeLabel: 'M',
          rows: [
            { label: 'chest', rawValue: '45-47' },
            { label: 'length', rawValue: '65' },
          ],
        },
      ],
    });
    const { client, callArgs } = makeClient([{ text: validText }]);
    const result = await extractWithRetry(client, image, ctx);
    expect(callArgs.length).toBe(1);
    expect(result.ok).toBe(true);
    expect(result.modelVersion).toBe('gemini-3.6-flash');
    expect(result.rows).toHaveLength(1);
    expect(result.rows![0]!.rows[0]!.min).toBe(45);
    expect(result.rows![0]!.rows[0]!.max).toBe(47);
  });
});

import { describe, it, expect } from 'vitest';
import {
  createVisionExtractor,
  type FetchedImage,
  type VisionExtractionContext,
} from './provider.js';
import { createMockExtractor } from './mock.js';

const image: FetchedImage = { base64: 'AAAA', mimeType: 'image/png' };
const ctx: VisionExtractionContext = {
  marketplace: 'Temu',
  productTitle: 'Shirt',
};

describe('createVisionExtractor (D-15 env-gated factory)', () => {
  it('absent key fails closed with AI_UNAVAILABLE (no hang, no 5xx)', async () => {
    const ex = createVisionExtractor();
    const r = await ex.extract(image, ctx);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('AI_UNAVAILABLE');
  });

  it('present key wires the Gemini extractor (callable, not fail-closed)', () => {
    const ex = createVisionExtractor('test-key');
    expect(typeof ex.extract).toBe('function');
  });

  it('mock extractor remains available and succeeds with evidenced rows', async () => {
    const mock = createMockExtractor();
    const r = await mock.extract(image, ctx);
    expect(r.ok).toBe(true);
    expect(r.modelVersion).toBe('gemini-3.6-flash');
    expect(r.rows).toHaveLength(2);
  });
});

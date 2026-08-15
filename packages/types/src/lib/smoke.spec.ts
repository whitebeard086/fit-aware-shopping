import { ENGINE_VERSION, CANONICAL_UNIT } from '../index.js';

describe('types smoke', () => {
  it('exports ENGINE_VERSION as 1.0.0', () => {
    expect(ENGINE_VERSION).toBe('1.0.0');
  });

  it('exports CANONICAL_UNIT as cm', () => {
    expect(CANONICAL_UNIT).toBe('cm');
  });
});

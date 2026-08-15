import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { toCm, round2 } from './convert.js';
import { parseChartText } from './parse.js';
import { normalizeChart } from './normalize.js';

describe('conversion properties', () => {
  it('toCm is monotonic: larger inches → larger cm', () => {
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(0), max: Math.fround(1000), noNaN: true }),
        fc.float({ min: Math.fround(0), max: Math.fround(1000), noNaN: true }),
        (a, b) => {
          if (a < b) return toCm(a) <= toCm(b);
          if (a > b) return toCm(a) >= toCm(b);
          return toCm(a) === toCm(b);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('cm → in → cm round-trip within 0.01', () => {
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(0.01), max: Math.fround(500), noNaN: true }),
        (cm) => {
          // Simulate: cm → inches (divide by 2.54) → cm (toCm)
          const inches = cm / 2.54;
          const roundTripped = toCm(inches);
          expect(Math.abs(roundTripped - round2(cm))).toBeLessThanOrEqual(0.01);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('toCm output is always non-negative for non-negative input', () => {
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(0), max: Math.fround(10000), noNaN: true }),
        (inches) => {
          expect(toCm(inches)).toBeGreaterThanOrEqual(0);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('parser properties', () => {
  it('parser round-trip: generated structured rows → stringify → parse → normalize matches', () => {
    const unitArb = fc.constantFrom('cm' as const, 'in' as const);

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            sizeLabel: fc.constantFrom('S', 'M', 'L', 'XL'),
            rows: fc.uniqueArray(
              fc.record({
                label: fc.constantFrom('chest', 'shoulder', 'length', 'sleeve'),
                value: fc.float({
                  min: Math.fround(1),
                  max: Math.fround(200),
                  noNaN: true,
                }),
                unit: unitArb,
              }),
              { minLength: 1, maxLength: 4, comparator: (a, b) => a.label === b.label },
            ),
          }),
          { minLength: 1, maxLength: 3 },
        ),
        (sizes) => {
          // Stringify each size as "SizeLabel: Label ValueUnit, ..."
          const lines = sizes.map((s) => {
            const entries = s.rows
              .map((r) => {
                const unitStr = r.unit === 'in' ? '"' : 'cm';
                // Use toFixed(4) to preserve enough precision for round-trip
                return `${r.label} ${r.value.toFixed(4)}${unitStr}`;
              })
              .join(', ');
            return `${s.sizeLabel}: ${entries}`;
          });
          const text = lines.join('\n');

          // Parse back
          const parsed = parseChartText(text);
          const original = normalizeChart(
            sizes.map((s) => ({
              sizeLabel: s.sizeLabel,
              rows: s.rows.map((r) => ({
                label: r.label,
                value: r.value,
                unit: r.unit,
              })),
            })),
          );
          const roundTripped = normalizeChart(parsed);

          // Both should have the same number of sizes
          expect(roundTripped.sizes.length).toBe(original.sizes.length);

          // For each size, same number of measurements
          for (let i = 0; i < original.sizes.length; i++) {
            const origSize = original.sizes[i]!;
            const rtSize = roundTripped.sizes[i]!;
            expect(rtSize.measurements.length).toBe(origSize.measurements.length);

            // Each measurement should have the same type and approximately the same value
            for (let j = 0; j < origSize.measurements.length; j++) {
              const origM = origSize.measurements[j]!;
              const rtM = rtSize.measurements.find((m) => m.type === origM.type);
              expect(rtM).toBeDefined();
              if (origM.value !== undefined && rtM!.value !== undefined) {
                // Tolerance accounts for float precision + toFixed(1) stringify precision loss
                expect(Math.abs(rtM!.value! - origM.value!)).toBeLessThanOrEqual(0.1);
              }
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('hostile strings never hang and only throw RangeError beyond 10k', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 15000 }), (s) => {
        const start = Date.now();
        try {
          parseChartText(s);
        } catch (e) {
          // Only RangeError is expected for long inputs
          if (s.length > 10_000) {
            expect(e).toBeInstanceOf(RangeError);
          }
          // Other errors are acceptable for malformed input
        }
        // Should complete within 1 second (no ReDoS)
        expect(Date.now() - start).toBeLessThan(1000);
      }),
      { numRuns: 200 },
    );
  });
});

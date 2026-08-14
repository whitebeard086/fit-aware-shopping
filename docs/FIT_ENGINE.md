# V1 Fit Engine Specification

## Goal

Given:
- one user FitProfile
- one garment Product with one or more sizes

return:
- best available size
- fit score
- measurement diagnostics
- confidence
- warnings

The engine must be deterministic and explainable.

## Inputs

For each requirement:

```text
min
max
target
tolerance
weight
required
```

For each garment measurement:
- exact value OR min/max range
- canonical unit

## Scoring concept

For a target/range:

1. If garment measurement is inside the acceptable range, return full score.
2. If it is outside but within tolerance, return a partial score.
3. If it is beyond tolerance, return a low/zero score.
4. If unavailable, return unavailable and do not pretend it matches.

For a measurement range from the seller, evaluate overlap with the user's acceptable range rather than treating the lower bound as the actual value.

## Weighted score

Conceptually:

```text
overall =
  sum(measurementScore * measurementWeight)
  /
  sum(applicableMeasurementWeights)
```

The implementation may refine this, but it must remain deterministic.

## Fit categories

Suggested initial thresholds:

```text
90-100   excellent
80-89    good
70-79    acceptable
60-69    poor
<60      very poor
```

These are starting defaults, not immutable truths. Keep thresholds configurable/testable.

## Recommendation

For each available size:
1. evaluate all applicable measurements
2. calculate weighted score
3. calculate confidence
4. rank by score
5. prefer the highest-confidence result when scores are effectively tied
6. return the best size plus diagnostics

Do not recommend a size if required measurements are missing and the system cannot establish minimum safety/quality conditions. Instead return insufficient data.

## Measurement importance

A generic top profile might start with:

```text
length    0.30
shoulder  0.25
chest     0.20
sleeve    0.20
waist     0.05
```

These are illustrative defaults. The implementation should make weights configurable by garment category and user preference.

For a tall/slim profile, length and sleeve may matter more.

## User experience output

Example:

```text
94% fit
Recommended size: XL
Confidence: High

Length       Match
Sleeve       Match
Shoulder     Match
Chest        Match

Warning:
Chest is 2 cm wider than the preferred target.
```

## Testing requirements

Unit tests should cover:
- exact match
- range match
- just inside tolerance
- just outside tolerance
- missing measurement
- multiple sizes
- different weights
- unit conversion
- seller measurement ranges
- tied scores
- insufficient required data
- invalid/negative measurements
- confidence degradation

Property-style tests are useful for:
- unit conversion consistency
- score monotonicity when a measurement moves farther from target
- deterministic repeatability

## Important non-goals

The fit engine does not:
- inspect HTML
- call Playwright
- call an LLM
- query PostgreSQL
- know about Temu
- make purchasing decisions

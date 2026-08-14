# V1 Data Model

## Canonical measurement types

Start with:

```ts
type MeasurementType =
  | "chest"
  | "shoulder"
  | "length"
  | "sleeve"
  | "waist"
  | "hip"
  | "inseam"
  | "rise"
  | "thigh"
  | "leg_opening";
```

V1 clothing categories can initially focus on tops, especially shirts and T-shirts.

## User fit profile

Conceptual model:

```ts
type FitProfile = {
  id: string;
  userId: string;
  name: string;
  garmentCategory: "top" | "bottom";
  preferredFit: "slim" | "regular" | "relaxed" | "oversized";
  unit: "cm" | "in";

  requirements: MeasurementRequirement[];
};

type MeasurementRequirement = {
  type: MeasurementType;
  min?: number;
  max?: number;
  target?: number;
  tolerance?: number;
  weight: number;
  required: boolean;
};
```

Do not assume every body measurement maps directly to garment measurement. The profile should represent the user's preferred garment dimensions or derived garment targets.

## Product

```ts
type Product = {
  id: string;
  marketplace: string;
  externalId?: string;
  url: string;
  title: string;
  category?: string;
  brand?: string;
  seller?: string;
  price?: number;
  currency?: string;
  imageUrl?: string;
  sourceData?: unknown;
};
```

## Product size

```ts
type ProductSize = {
  id: string;
  productId: string;
  label: string;

  measurements: SizeMeasurement[];

  source: "text" | "table" | "image" | "llm";
  extractionConfidence?: number;
};

type SizeMeasurement = {
  type: MeasurementType;
  value?: number;
  min?: number;
  max?: number;
  unit: "cm" | "in";
  rawLabel?: string;
  rawValue?: string;
};
```

## Fit evaluation

```ts
type FitEvaluation = {
  productId: string;
  recommendedSize?: string;
  score?: number;
  confidence: "high" | "medium" | "low" | "insufficient";

  measurements: MeasurementEvaluation[];

  warnings: string[];

  engineVersion: string;
};

type MeasurementEvaluation = {
  type: MeasurementType;
  status: "match" | "close" | "miss" | "unavailable";
  score?: number;
  weight: number;
  explanation?: string;
};
```

## Persistence guidance

Store:
1. raw source chart/data
2. normalized measurements
3. extraction method
4. extraction/parser version
5. normalized product size records
6. fit-engine version for evaluations

This makes debugging and reprocessing possible.

## Units

Pick one internal canonical unit, preferably centimeters.

Convert at ingestion time.

Always preserve source unit and raw representation for audit/debugging.

Never infer a unit silently when ambiguity exists.

## Example normalized data

Raw:

```text
XL: Bust 45-47", Length 30.5", Shoulder 18", Sleeve 25.5"
```

Canonical:

```json
{
  "size": "XL",
  "measurements": {
    "chest": { "min": 114.3, "max": 119.38, "unit": "cm" },
    "length": { "value": 77.47, "unit": "cm" },
    "shoulder": { "value": 45.72, "unit": "cm" },
    "sleeve": { "value": 64.77, "unit": "cm" }
  }
}
```

/**
 * Converts RawSizeRow[] (DOM extraction output) to StructuredSizeRow[]
 * (API evaluate input shape).
 *
 * Bridges the type gap between packages/measurements RawSizeRow (line 50-55)
 * and StructuredSizeRow (line 63-87). For each RawMeasurementRow, copies
 * label/value/min/max/unit/rawLabel/rawValue and derives minUnit/maxUnit
 * from the unit field when min/max are defined.
 */
import type { RawSizeRow, StructuredSizeRow } from '@fit/measurements';

export function rawToStructured(rows: RawSizeRow[]): StructuredSizeRow[] {
  return rows.map((sizeRow) => ({
    sizeLabel: sizeRow.sizeLabel,
    rows: sizeRow.rows.map((measurement) => ({
      label: measurement.label,
      value: measurement.value,
      min: measurement.min,
      max: measurement.max,
      unit: measurement.unit,
      minUnit: measurement.min !== undefined ? measurement.unit : undefined,
      maxUnit: measurement.max !== undefined ? measurement.unit : undefined,
      rawLabel: measurement.rawLabel,
      rawValue: measurement.rawValue,
    })),
  }));
}

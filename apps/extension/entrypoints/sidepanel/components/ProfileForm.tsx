/**
 * Profile form component for creating and editing fit profiles.
 *
 * Renders all FitProfile fields:
 * - Name (text input, max 100 chars)
 * - Garment category (select: top/bottom)
 * - Preferred fit (select: slim/regular/relaxed/oversized)
 * - Display unit (select: cm/in)
 * - Measurement requirements (dynamic list of rows)
 *
 * Supports both create mode (no initialData) and edit mode (with initialData).
 * Uses @tanstack/react-query useMutation for API calls.
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FitProfile, MeasurementType } from '@fit/types';
import type { MeasurementRequirement } from '@fit/types';
import type { ApiError as ApiErrorType } from '@fit/api-client';

const MEASUREMENT_TYPES: MeasurementType[] = [
  'chest',
  'shoulder',
  'length',
  'sleeve',
  'waist',
  'hip',
  'inseam',
  'rise',
  'thigh',
  'leg_opening',
];

const GARMENT_CATEGORIES = ['top', 'bottom'] as const;
const PREFERRED_FITS = ['slim', 'regular', 'relaxed', 'oversized'] as const;
const UNITS = ['cm', 'in'] as const;

interface ProfileFormProps {
  /** API client for create/update calls. */
  apiClient: ReturnType<typeof import('@fit/api-client').createApiClient>;
  /** If provided, form is in edit mode with pre-filled values. */
  initialData?: FitProfile;
  /** Called after successful create/update. */
  onSuccess?: () => void;
}

type RequirementRow = {
  type: MeasurementType;
  min: string;
  max: string;
  target: string;
  tolerance: string;
  weight: string;
  required: boolean;
};

function emptyRow(): RequirementRow {
  return {
    type: 'chest',
    min: '',
    max: '',
    target: '',
    tolerance: '',
    weight: '1',
    required: false,
  };
}

function profileToRows(requirements: MeasurementRequirement[]): RequirementRow[] {
  return requirements.map((r) => ({
    type: r.type,
    min: r.min?.toString() ?? '',
    max: r.max?.toString() ?? '',
    target: r.target?.toString() ?? '',
    tolerance: r.tolerance?.toString() ?? '',
    weight: r.weight.toString(),
    required: r.required,
  }));
}

function rowsToRequirements(rows: RequirementRow[]): MeasurementRequirement[] {
  return rows.map((r) => ({
    type: r.type,
    ...(r.min !== '' ? { min: parseFloat(r.min) } : {}),
    ...(r.max !== '' ? { max: parseFloat(r.max) } : {}),
    ...(r.target !== '' ? { target: parseFloat(r.target) } : {}),
    ...(r.tolerance !== '' ? { tolerance: parseFloat(r.tolerance) } : {}),
    weight: parseFloat(r.weight) || 1,
    required: r.required,
  }));
}

export default function ProfileForm({ apiClient, initialData, onSuccess }: ProfileFormProps) {
  const queryClient = useQueryClient();
  const isEdit = !!initialData;

  const [name, setName] = useState(initialData?.name ?? '');
  const [garmentCategory, setGarmentCategory] = useState<FitProfile['garmentCategory']>(
    initialData?.garmentCategory ?? 'top',
  );
  const [preferredFit, setPreferredFit] = useState<FitProfile['preferredFit']>(
    initialData?.preferredFit ?? 'regular',
  );
  const [unit, setUnit] = useState<FitProfile['unit']>(initialData?.unit ?? 'cm');
  const [rows, setRows] = useState<RequirementRow[]>(
    initialData?.requirements ? profileToRows(initialData.requirements) : [emptyRow()],
  );
  const [error, setError] = useState<string | null>(null);

  const updateRow = (index: number, field: keyof RequirementRow, value: string | boolean) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const addRow = () => setRows((prev) => [...prev, emptyRow()]);

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      return apiClient.createProfile({
        name,
        garmentCategory,
        preferredFit,
        unit,
        requirements: rowsToRequirements(rows),
      });
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['fitProfiles'] });
      onSuccess?.();
    },
    onError: (err: ApiErrorType) => {
      if (err.code === 'VALIDATION_FAILED') {
        setError(err.message);
      } else {
        setError('Something went wrong. Please check your connection and try again.');
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      return apiClient.updateProfile(initialData!.id, {
        name,
        garmentCategory,
        preferredFit,
        unit,
        requirements: rowsToRequirements(rows),
      });
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['fitProfiles'] });
      onSuccess?.();
    },
    onError: (err: ApiErrorType) => {
      if (err.code === 'VALIDATION_FAILED') {
        setError(err.message);
      } else {
        setError('Something went wrong. Please check your connection and try again.');
      }
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Check for duplicate measurement types
    const types = rows.map((r) => r.type);
    if (new Set(types).size !== types.length) {
      setError('Each measurement type can only be added once');
      return;
    }
    if (isEdit) {
      updateMutation.mutate();
    } else {
      createMutation.mutate();
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '6px 8px',
    fontSize: '13px',
    border: '1px solid #d1d5db',
    borderRadius: '4px',
    boxSizing: 'border-box',
  };

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    backgroundColor: '#ffffff',
  };

  const labelStyle: React.CSSProperties = {
    fontSize: '12px',
    fontWeight: 500,
    color: '#374151',
    marginBottom: '2px',
    display: 'block',
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Name */}
      <div>
        <label style={labelStyle} htmlFor="profile-name">
          Name
        </label>
        <input
          id="profile-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          required
          placeholder="e.g. My Summer Shirt"
          style={inputStyle}
        />
      </div>

      {/* Garment category + Preferred fit + Unit row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
        <div>
          <label style={labelStyle} htmlFor="garment-category">
            Category
          </label>
          <select
            id="garment-category"
            value={garmentCategory}
            onChange={(e) => setGarmentCategory(e.target.value as FitProfile['garmentCategory'])}
            style={selectStyle}
          >
            {GARMENT_CATEGORIES.map((gc) => (
              <option key={gc} value={gc}>
                {gc}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label style={labelStyle} htmlFor="preferred-fit">
            Fit
          </label>
          <select
            id="preferred-fit"
            value={preferredFit}
            onChange={(e) => setPreferredFit(e.target.value as FitProfile['preferredFit'])}
            style={selectStyle}
          >
            {PREFERRED_FITS.map((pf) => (
              <option key={pf} value={pf}>
                {pf}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label style={labelStyle} htmlFor="display-unit">
            Unit
          </label>
          <select
            id="display-unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value as FitProfile['unit'])}
            style={selectStyle}
          >
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Measurement requirements */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '8px',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 500, color: '#374151' }}>
            Measurements
          </span>
          <button
            type="button"
            onClick={addRow}
            style={{
              fontSize: '12px',
              color: '#2563eb',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            + Add measurement
          </button>
        </div>

        {rows.map((row, index) => (
          <div
            key={index}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr',
              gap: '4px',
              padding: '8px',
              backgroundColor: '#f9fafb',
              borderRadius: '6px',
              marginBottom: '4px',
            }}
          >
            {/* Row header: type select + remove button */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <select
                value={row.type}
                onChange={(e) => updateRow(index, 'type', e.target.value)}
                style={{ ...selectStyle, width: 'auto', flex: 1, marginRight: '8px' }}
              >
                {MEASUREMENT_TYPES.map((mt) => (
                  <option key={mt} value={mt}>
                    {mt}
                  </option>
                ))}
              </select>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRow(index)}
                  style={{
                    fontSize: '12px',
                    color: '#dc2626',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '2px 4px',
                  }}
                >
                  Remove
                </button>
              )}
            </div>

            {/* Row fields: min, max, target, tolerance, weight */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr',
                gap: '4px',
              }}
            >
              <div>
                <input
                  type="number"
                  placeholder="Min"
                  value={row.min}
                  onChange={(e) => updateRow(index, 'min', e.target.value)}
                  style={{ ...inputStyle, fontSize: '12px', padding: '4px 6px' }}
                />
              </div>
              <div>
                <input
                  type="number"
                  placeholder="Max"
                  value={row.max}
                  onChange={(e) => updateRow(index, 'max', e.target.value)}
                  style={{ ...inputStyle, fontSize: '12px', padding: '4px 6px' }}
                />
              </div>
              <div>
                <input
                  type="number"
                  placeholder="Target"
                  value={row.target}
                  onChange={(e) => updateRow(index, 'target', e.target.value)}
                  style={{ ...inputStyle, fontSize: '12px', padding: '4px 6px' }}
                />
              </div>
              <div>
                <input
                  type="number"
                  placeholder="Tol."
                  value={row.tolerance}
                  onChange={(e) => updateRow(index, 'tolerance', e.target.value)}
                  style={{ ...inputStyle, fontSize: '12px', padding: '4px 6px' }}
                />
              </div>
              <div>
                <input
                  type="number"
                  placeholder="Wt."
                  value={row.weight}
                  onChange={(e) => updateRow(index, 'weight', e.target.value)}
                  style={{ ...inputStyle, fontSize: '12px', padding: '4px 6px' }}
                />
              </div>
            </div>

            {/* Required checkbox */}
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '12px',
                color: '#374151',
              }}
            >
              <input
                type="checkbox"
                checked={row.required}
                onChange={(e) => updateRow(index, 'required', e.target.checked)}
              />
              Required
            </label>
          </div>
        ))}
      </div>

      {/* Error */}
      {error && (
        <div
          style={{
            padding: '8px',
            backgroundColor: '#fee2e2',
            borderRadius: '6px',
            color: '#991b1b',
            fontSize: '13px',
          }}
        >
          {error}
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isPending}
        style={{
          padding: '10px',
          fontSize: '14px',
          fontWeight: 500,
          color: 'white',
          backgroundColor: isPending ? '#93c5fd' : '#2563eb',
          border: 'none',
          borderRadius: '6px',
          cursor: isPending ? 'not-allowed' : 'pointer',
        }}
      >
        {isPending ? 'Saving\u2026' : 'Save Profile'}
      </button>
    </form>
  );
}

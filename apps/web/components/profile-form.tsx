'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { FitProfile, MeasurementType } from '@fit/types';
import { createWebApiClient } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription } from '@/components/ui/alert';

const apiClient = createWebApiClient();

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

type MeasurementRow = {
  type: MeasurementType;
  min: string;
  max: string;
  target: string;
  tolerance: string;
  weight: string;
  required: boolean;
};

type ProfileFormData = {
  name: string;
  garmentCategory: 'top' | 'bottom';
  preferredFit: 'slim' | 'regular' | 'relaxed' | 'oversized';
  unit: 'cm' | 'in';
  requirements: {
    type: MeasurementType;
    min?: number;
    max?: number;
    target?: number;
    tolerance?: number;
    weight: number;
    required: boolean;
  }[];
};

type ProfileFormProps = {
  initialData?: FitProfile;
  onSubmit: () => void;
};

function toRow(req: FitProfile['requirements'][0]): MeasurementRow {
  return {
    type: req.type,
    min: req.min?.toString() ?? '',
    max: req.max?.toString() ?? '',
    target: req.target?.toString() ?? '',
    tolerance: req.tolerance?.toString() ?? '',
    weight: req.weight.toString(),
    required: req.required,
  };
}

function emptyRow(): MeasurementRow {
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

export function ProfileForm({ initialData, onSubmit }: ProfileFormProps) {
  const [name, setName] = useState(initialData?.name ?? '');
  const [garmentCategory, setGarmentCategory] = useState<
    FitProfile['garmentCategory']
  >(initialData?.garmentCategory ?? 'top');
  const [preferredFit, setPreferredFit] = useState<FitProfile['preferredFit']>(
    initialData?.preferredFit ?? 'regular',
  );
  const [unit, setUnit] = useState<FitProfile['unit']>(
    initialData?.unit ?? 'cm',
  );
  const [rows, setRows] = useState<MeasurementRow[]>(
    initialData?.requirements?.length
      ? initialData.requirements.map(toRow)
      : [emptyRow()],
  );
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (data: ProfileFormData) => {
      if (initialData) {
        return apiClient.updateProfile(initialData.id, data);
      }
      return apiClient.createProfile(data);
    },
    onSuccess: () => onSubmit(),
    onError: () => {
      setError(
        'Something went wrong. Please check your connection and try again.',
      );
    },
  });

  function updateRow(index: number, field: keyof MeasurementRow, value: string | boolean) {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  }

  function addRow() {
    setRows((prev) => [...prev, emptyRow()]);
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const requirements = rows.map((row) => ({
      type: row.type,
      min: row.min ? parseFloat(row.min) : undefined,
      max: row.max ? parseFloat(row.max) : undefined,
      target: row.target ? parseFloat(row.target) : undefined,
      tolerance: row.tolerance ? parseFloat(row.tolerance) : undefined,
      weight: parseFloat(row.weight) || 1,
      required: row.required,
    }));

    mutation.mutate({
      name,
      garmentCategory,
      preferredFit,
      unit,
      requirements,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-name">Name</Label>
        <Input
          id="profile-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          placeholder="e.g. My Shirt Fit"
          required
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label>Garment Category</Label>
        <Select
          value={garmentCategory}
          onValueChange={(v) =>
            setGarmentCategory(v as FitProfile['garmentCategory'])
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="top">Top</SelectItem>
            <SelectItem value="bottom">Bottom</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Preferred Fit</Label>
        <Select
          value={preferredFit}
          onValueChange={(v) =>
            setPreferredFit(v as FitProfile['preferredFit'])
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="Select fit" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="slim">Slim</SelectItem>
            <SelectItem value="regular">Regular</SelectItem>
            <SelectItem value="relaxed">Relaxed</SelectItem>
            <SelectItem value="oversized">Oversized</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Display Unit</Label>
        <Select
          value={unit}
          onValueChange={(v) => setUnit(v as FitProfile['unit'])}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select unit" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cm">Centimeters (cm)</SelectItem>
            <SelectItem value="in">Inches (in)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Separator />

      <div className="flex flex-col gap-4">
        <Label>Measurement Requirements</Label>
        {rows.map((row, index) => (
          <div
            key={index}
            className="flex flex-wrap items-end gap-2 rounded-md border p-3"
          >
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Type</Label>
              <Select
                value={row.type}
                onValueChange={(v) =>
                  updateRow(index, 'type', v as MeasurementType)
                }
              >
                <SelectTrigger className="w-[130px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEASUREMENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t.replace('_', ' ')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Min</Label>
              <Input
                type="number"
                className="w-20"
                value={row.min}
                onChange={(e) => updateRow(index, 'min', e.target.value)}
                step="0.1"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Max</Label>
              <Input
                type="number"
                className="w-20"
                value={row.max}
                onChange={(e) => updateRow(index, 'max', e.target.value)}
                step="0.1"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Target</Label>
              <Input
                type="number"
                className="w-20"
                value={row.target}
                onChange={(e) => updateRow(index, 'target', e.target.value)}
                step="0.1"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Tolerance</Label>
              <Input
                type="number"
                className="w-20"
                value={row.tolerance}
                onChange={(e) => updateRow(index, 'tolerance', e.target.value)}
                step="0.1"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Weight</Label>
              <Input
                type="number"
                className="w-20"
                value={row.weight}
                onChange={(e) => updateRow(index, 'weight', e.target.value)}
                step="0.1"
                min="0"
              />
            </div>
            <div className="flex items-center gap-1">
              <input
                type="checkbox"
                id={`required-${index}`}
                checked={row.required}
                onChange={(e) =>
                  updateRow(index, 'required', e.target.checked)
                }
                className="h-4 w-4"
              />
              <Label htmlFor={`required-${index}`} className="text-xs">
                Req
              </Label>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => removeRow(index)}
              disabled={rows.length <= 1}
            >
              Remove
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          Add measurement
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" disabled={mutation.isPending} className="mt-2">
        {mutation.isPending ? 'Saving...' : 'Save Profile'}
      </Button>
    </form>
  );
}

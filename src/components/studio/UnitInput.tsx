'use client';

import { useState } from 'react';
import {
  feetInchesToMetres,
  getUnitPrecision,
  getUnitStep,
  metresToFeetInches,
  metresToUnitValue,
  unitValueToMetres,
  type DisplayUnit,
} from '@/lib/units';

interface UnitInputProps {
  label: string;
  valueMetres: number;
  unit: DisplayUnit;
  onChangeMetres: (nextMetres: number) => void;
  minMetres?: number;
  maxMetres?: number;
  disabled?: boolean;
  id?: string;
}

/**
 * Numeric measurement input that displays and parses metric or imperial units
 * while strictly emitting canonical metres to the parent store.
 */
export function UnitInput({
  label,
  valueMetres,
  unit,
  onChangeMetres,
  minMetres,
  maxMetres,
  disabled = false,
  id,
}: UnitInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  if (unit === 'ft-in') {
    const { sign, feet, inches } = metresToFeetInches(valueMetres);
    const displayFeet = sign < 0 ? -feet : feet;

    const commitFtIn = (nextFeet: number, nextInches: number) => {
      if (!Number.isFinite(nextFeet) || !Number.isFinite(nextInches)) return;
      const effectiveSign: 1 | -1 = nextFeet < 0 ? -1 : 1;
      let nextM = feetInchesToMetres(nextFeet, nextInches, effectiveSign);
      if (minMetres !== undefined) nextM = Math.max(minMetres, nextM);
      if (maxMetres !== undefined) nextM = Math.min(maxMetres, nextM);
      onChangeMetres(Math.round(nextM * 10000) / 10000);
    };

    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-[11px] font-medium text-slate-400">
          {label}
        </label>
        <div className="grid grid-cols-2 gap-1">
          <div className="relative">
            <input
              id={id}
              type="number"
              step={1}
              disabled={disabled}
              value={displayFeet}
              onChange={(e) => commitFtIn(Number(e.target.value), inches)}
              className="w-full rounded-md border border-slate-700/80 bg-slate-950/70 px-2 py-1.5 pr-6 font-mono text-xs text-slate-100 outline-none transition focus:border-sky-500 disabled:opacity-50"
            />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
              ft
            </span>
          </div>
          <div className="relative">
            <input
              type="number"
              step={0.5}
              disabled={disabled}
              value={inches}
              onChange={(e) => commitFtIn(displayFeet, Number(e.target.value))}
              className="w-full rounded-md border border-slate-700/80 bg-slate-950/70 px-2 py-1.5 pr-6 font-mono text-xs text-slate-100 outline-none transition focus:border-sky-500 disabled:opacity-50"
            />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
              in
            </span>
          </div>
        </div>
      </div>
    );
  }

  const precision = getUnitPrecision(unit);
  const formatted = metresToUnitValue(valueMetres, unit).toFixed(precision);

  const commit = (raw: string) => {
    const num = Number(raw);
    if (!Number.isFinite(num)) return;
    let nextM = unitValueToMetres(num, unit);
    if (minMetres !== undefined) nextM = Math.max(minMetres, nextM);
    if (maxMetres !== undefined) nextM = Math.min(maxMetres, nextM);
    onChangeMetres(Math.round(nextM * 10000) / 10000);
  };

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[11px] font-medium text-slate-400">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          step={getUnitStep(unit)}
          disabled={disabled}
          value={focused ? draft : formatted}
          onFocus={() => {
            setDraft(formatted);
            setFocused(true);
          }}
          onChange={(e) => {
            setDraft(e.target.value);
            if (e.target.value !== '' && e.target.value !== '-') {
              commit(e.target.value);
            }
          }}
          onBlur={() => {
            commit(draft);
            setFocused(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit(draft);
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="w-full rounded-md border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 pr-8 font-mono text-xs text-slate-100 outline-none transition focus:border-sky-500 disabled:opacity-50"
        />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
          {unit}
        </span>
      </div>
    </div>
  );
}

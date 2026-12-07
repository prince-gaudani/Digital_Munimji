import React, { useEffect, useState } from 'react';
import {
  DEFAULT_PREDICT_PRESETS,
  MAX_CUSTOM_DAYS,
  MIN_CUSTOM_DAYS,
  clampCustomDays,
  computeExpiryDateISO,
  stepCustomDays,
} from '../utils/customDays';

/**
 * Large mobile-friendly Custom Days (1..1095) picker for Expiry & Demand Prediction.
 * Features a large numeric input (`inputMode="numeric"`) flanked by -10, -1, +1, +10
 * quick-stepper buttons alongside tappable preset chips.
 */
export default function CustomDaysPicker({
  value = 7,
  onChange,
  presets = DEFAULT_PREDICT_PRESETS,
  min = MIN_CUSTOM_DAYS,
  max = MAX_CUSTOM_DAYS,
  label = 'કસ્ટમ દિવસો પસંદ કરો (1 થી 1095)',
  showExpiryPreview = false,
  id = 'custom-days-input',
}) {
  const safeValue = clampCustomDays(value, min, max);
  const [draft, setDraft] = useState(String(safeValue));

  useEffect(() => {
    setDraft(String(safeValue));
  }, [safeValue]);

  const commitDays = (nextDays) => {
    const clamped = clampCustomDays(nextDays, min, max);
    setDraft(String(clamped));
    if (onChange && clamped !== safeValue) {
      onChange(clamped);
    }
  };

  const handleStep = (delta) => {
    commitDays(stepCustomDays(safeValue, delta, min, max));
  };

  const handleInputChange = (e) => {
    const digitsOnly = e.target.value.replace(/[^\d]/g, '');
    setDraft(digitsOnly);
    if (digitsOnly !== '') {
      const parsed = Number.parseInt(digitsOnly, 10);
      if (!Number.isNaN(parsed) && parsed >= min && parsed <= max && onChange) {
        onChange(parsed);
      }
    }
  };

  const handleInputBlur = () => {
    commitDays(draft === '' ? min : draft);
  };

  return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-base font-bold text-slate-800">
          {label}
        </label>
        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          {min}–{max} દિવસ (3 વર્ષ)
        </span>
      </div>

      {/* Large numeric input flanked by -10, -1, +1, +10 quick-steppers */}
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => handleStep(-10)}
          disabled={safeValue <= min}
          aria-label="10 દિવસ ઘટાડો"
          className="min-h-[52px] min-w-[52px] rounded-xl border border-slate-300 bg-slate-100 px-3 text-base font-bold text-slate-800 active:scale-95 disabled:opacity-40"
        >
          -10
        </button>
        <button
          type="button"
          onClick={() => handleStep(-1)}
          disabled={safeValue <= min}
          aria-label="1 દિવસ ઘટાડો"
          className="min-h-[52px] min-w-[48px] rounded-xl border border-slate-300 bg-slate-100 px-3 text-lg font-bold text-slate-800 active:scale-95 disabled:opacity-40"
        >
          -1
        </button>

        <div className="relative flex-1">
          <input
            id={id}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            min={min}
            max={max}
            value={draft}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            aria-label={label}
            className="h-[52px] w-full rounded-xl border-2 border-emerald-500 bg-emerald-50/40 px-3 text-center text-2xl font-extrabold text-slate-900 focus:border-emerald-700 focus:outline-none"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
            દિવસ
          </span>
        </div>

        <button
          type="button"
          onClick={() => handleStep(1)}
          disabled={safeValue >= max}
          aria-label="1 દિવસ વધારો"
          className="min-h-[52px] min-w-[48px] rounded-xl border border-emerald-300 bg-emerald-100 px-3 text-lg font-bold text-emerald-900 active:scale-95 disabled:opacity-40"
        >
          +1
        </button>
        <button
          type="button"
          onClick={() => handleStep(10)}
          disabled={safeValue >= max}
          aria-label="10 દિવસ વધારો"
          className="min-h-[52px] min-w-[52px] rounded-xl border border-emerald-300 bg-emerald-100 px-3 text-base font-bold text-emerald-900 active:scale-95 disabled:opacity-40"
        >
          +10
        </button>
      </div>

      {/* Preset chips */}
      <div className="mt-3 flex flex-wrap gap-2">
        {presets.map((preset) => {
          const daysVal = typeof preset === 'object' ? preset.days : preset;
          const chipLabel =
            typeof preset === 'object'
              ? preset.label
              : daysVal === 365
                ? '1 વર્ષ (365)'
                : daysVal === 730
                  ? '2 વર્ષ (730)'
                  : daysVal === 1095
                    ? '3 વર્ષ (1095)'
                    : `${daysVal} દિવસ`;
          const isActive = safeValue === daysVal;
          return (
            <button
              key={daysVal}
              type="button"
              onClick={() => commitDays(daysVal)}
              className={`rounded-full px-3.5 py-2 text-sm font-bold transition active:scale-95 ${
                isActive
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              {chipLabel}
            </button>
          );
        })}
      </div>

      {showExpiryPreview && (
        <p className="mt-3 text-sm font-medium text-slate-600">
          અંદાજિત એક્સપાયરી તારીખ:{' '}
          <span className="font-bold text-slate-900">{computeExpiryDateISO(safeValue)}</span>
        </p>
      )}
    </div>
  );
}

import type { FormEvent } from 'react';
import { Filter, Loader2, Search, X } from 'lucide-react';
import { Button } from '../ui/Button';

export interface EventFilterFormValues {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPriceRupees: string;
  maxPriceRupees: string;
}

export const EMPTY_EVENT_FILTERS: EventFilterFormValues = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPriceRupees: '',
  maxPriceRupees: '',
};

export interface EventFiltersBarProps {
  values: EventFilterFormValues;
  validationError: string | null;
  activeFilterChips: Array<{ key: keyof EventFilterFormValues; label: string }>;
  isLoading: boolean;
  onChange: (field: keyof EventFilterFormValues, value: string) => void;
  onApply: (event: FormEvent) => void;
  onClear: () => void;
  onRemoveChip: (key: keyof EventFilterFormValues) => void;
}

export function EventFiltersBar({
  values,
  validationError,
  activeFilterChips,
  isLoading,
  onChange,
  onApply,
  onClear,
  onRemoveChip,
}: EventFiltersBarProps) {
  const inputClass =
    'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100';

  return (
    <form
      onSubmit={onApply}
      className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs"
      aria-label="Filter upcoming events"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="filter-name" className="mb-1 block text-xs font-medium text-slate-700">
            Event name
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="filter-name"
              type="text"
              placeholder="Search by title..."
              value={values.name}
              onChange={(e) => onChange('name', e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="filter-venue" className="mb-1 block text-xs font-medium text-slate-700">
            Venue
          </label>
          <input
            id="filter-venue"
            type="text"
            placeholder="City or venue..."
            value={values.venue}
            onChange={(e) => onChange('venue', e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="filter-category" className="mb-1 block text-xs font-medium text-slate-700">
            Category
          </label>
          <input
            id="filter-category"
            type="text"
            placeholder="Music, Technology..."
            value={values.category}
            onChange={(e) => onChange('category', e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="filter-min-price"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Min price (₹)
            </label>
            <input
              id="filter-min-price"
              type="number"
              min="0"
              step="1"
              placeholder="0"
              value={values.minPriceRupees}
              onChange={(e) => onChange('minPriceRupees', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="filter-max-price"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Max price (₹)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min="0"
              step="1"
              placeholder="Any"
              value={values.maxPriceRupees}
              onChange={(e) => onChange('maxPriceRupees', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="filter-start-date"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Start date
          </label>
          <input
            id="filter-start-date"
            type="date"
            value={values.startDate}
            onChange={(e) => onChange('startDate', e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="filter-end-date" className="mb-1 block text-xs font-medium text-slate-700">
            End date
          </label>
          <input
            id="filter-end-date"
            type="date"
            value={values.endDate}
            onChange={(e) => onChange('endDate', e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="flex items-end gap-2 sm:col-span-2">
          <Button type="submit" className="flex-1 sm:flex-none">
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Filter className="h-4 w-4" aria-hidden="true" />
            )}
            Apply filters
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onClear}
          >
            Clear filters
          </Button>
        </div>
      </div>

      {validationError && (
        <p role="alert" className="mt-3 text-xs font-medium text-rose-600">
          {validationError}
        </p>
      )}

      {activeFilterChips.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-medium text-slate-500">Active filters:</span>
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => onRemoveChip(chip.key)}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100"
            >
              <span>{chip.label}</span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

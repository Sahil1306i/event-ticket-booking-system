import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarX2 } from 'lucide-react';
import { BookTicketsModal } from '../components/bookings/BookTicketsModal';
import { EventCard } from '../components/events/EventCard';
import { EventFiltersBar } from '../components/events/EventFiltersBar';
import { Button } from '../components/ui/Button';
import { EventCardSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { eventService } from '../services/eventService';
import { ApiError } from '../types/api';
import {
  EMPTY_EVENT_FILTERS,
  type EventFilterFormValues,
  type EventItem,
  type EventSearchFilters,
} from '../types/event';
import { rupeesToPaise } from '../utils/currency';
import { toEndDateBoundaryIso, toStartDateBoundaryIso } from '../utils/datetime';

function buildSearchFilters(
  values: EventFilterFormValues
): { filters: EventSearchFilters; error: string | null } {
  const filters: EventSearchFilters = {};

  const name = values.name.trim();
  const venue = values.venue.trim();
  const category = values.category.trim();
  if (name) filters.name = name;
  if (venue) filters.venue = venue;
  if (category) filters.category = category;

  if (values.startDate.trim()) {
    const startIso = toStartDateBoundaryIso(values.startDate);
    if (!startIso) {
      return { filters, error: 'Please select a valid start date.' };
    }
    filters.startDate = startIso;
  }

  if (values.endDate.trim()) {
    const endIso = toEndDateBoundaryIso(values.endDate);
    if (!endIso) {
      return { filters, error: 'Please select a valid end date.' };
    }
    filters.endDate = endIso;
  }

  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    return { filters, error: 'Start date cannot be after end date.' };
  }

  if (values.minPriceRupees.trim() !== '') {
    const paise = rupeesToPaise(values.minPriceRupees);
    if (paise === null) {
      return { filters, error: 'Minimum price must be a non-negative amount (up to 2 decimals).' };
    }
    filters.minPrice = paise;
  }

  if (values.maxPriceRupees.trim() !== '') {
    const paise = rupeesToPaise(values.maxPriceRupees);
    if (paise === null) {
      return { filters, error: 'Maximum price must be a non-negative amount (up to 2 decimals).' };
    }
    filters.maxPrice = paise;
  }

  if (
    filters.minPrice !== undefined &&
    filters.maxPrice !== undefined &&
    filters.minPrice > filters.maxPrice
  ) {
    return { filters, error: 'Minimum price cannot exceed maximum price.' };
  }

  return { filters, error: null };
}

function hasAnyFilter(values: EventFilterFormValues): boolean {
  return Object.values(values).some((val) => val.trim().length > 0);
}

export function EventsPage() {
  const { token } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [draftFilters, setDraftFilters] = useState<EventFilterFormValues>(EMPTY_EVENT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<EventFilterFormValues>(EMPTY_EVENT_FILTERS);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const latestRequestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchEvents = useCallback(
    async (filterValues: EventFilterFormValues) => {
      if (!token) return;

      const { filters, error } = buildSearchFilters(filterValues);
      if (error) {
        setFilterError(error);
        return;
      }

      setFilterError(null);
      setLoadError(null);
      setIsLoading(true);

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const requestId = ++latestRequestIdRef.current;

      try {
        const result = hasAnyFilter(filterValues)
          ? await eventService.search(token, filters, controller.signal)
          : await eventService.listUpcoming(token, controller.signal);

        if (requestId !== latestRequestIdRef.current) {
          return;
        }
        setEvents(result);
        setAppliedFilters(filterValues);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (requestId !== latestRequestIdRef.current) {
          return;
        }
        setLoadError(
          err instanceof ApiError ? err.message : 'Unable to load upcoming events right now.'
        );
      } finally {
        if (requestId === latestRequestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const requestId = ++latestRequestIdRef.current;

    void eventService
      .listUpcoming(token, controller.signal)
      .then((result) => {
        if (requestId !== latestRequestIdRef.current) return;
        setEvents(result);
        setAppliedFilters(EMPTY_EVENT_FILTERS);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (requestId !== latestRequestIdRef.current) return;
        setLoadError(
          err instanceof ApiError ? err.message : 'Unable to load upcoming events right now.'
        );
      })
      .finally(() => {
        if (requestId === latestRequestIdRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
      abortControllerRef.current?.abort();
    };
  }, [token]);

  const handleFilterChange = (field: keyof EventFilterFormValues, value: string) => {
    setDraftFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleApplyFilters = (event: FormEvent) => {
    event.preventDefault();
    void fetchEvents(draftFilters);
  };

  const handleClearFilters = () => {
    setDraftFilters(EMPTY_EVENT_FILTERS);
    setFilterError(null);
    void fetchEvents(EMPTY_EVENT_FILTERS);
  };

  const handleRemoveChip = (key: keyof EventFilterFormValues) => {
    const next = { ...appliedFilters, [key]: '' };
    setDraftFilters(next);
    void fetchEvents(next);
  };

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: keyof EventFilterFormValues; label: string }> = [];
    if (appliedFilters.name.trim()) chips.push({ key: 'name', label: `Name: ${appliedFilters.name.trim()}` });
    if (appliedFilters.venue.trim()) chips.push({ key: 'venue', label: `Venue: ${appliedFilters.venue.trim()}` });
    if (appliedFilters.category.trim()) chips.push({ key: 'category', label: `Category: ${appliedFilters.category.trim()}` });
    if (appliedFilters.minPriceRupees.trim()) chips.push({ key: 'minPriceRupees', label: `Min: ₹${appliedFilters.minPriceRupees.trim()}` });
    if (appliedFilters.maxPriceRupees.trim()) chips.push({ key: 'maxPriceRupees', label: `Max: ₹${appliedFilters.maxPriceRupees.trim()}` });
    if (appliedFilters.startDate.trim()) chips.push({ key: 'startDate', label: `From: ${appliedFilters.startDate.trim()}` });
    if (appliedFilters.endDate.trim()) chips.push({ key: 'endDate', label: `To: ${appliedFilters.endDate.trim()}` });
    return chips;
  }, [appliedFilters]);

  const selectedEvent = useMemo(
    () => events.find((item) => item.id === selectedEventId) ?? null,
    [events, selectedEventId]
  );

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200/80 bg-white px-6 py-8 shadow-xs sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Upcoming Events
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Discover your next experience.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Explore curated concerts, tech conferences, sports fixtures, theatre, and workshops
            happening soon.
          </p>
        </div>

        <div className="mt-6">
          <EventFiltersBar
            values={draftFilters}
            validationError={filterError}
            activeFilterChips={activeFilterChips}
            isLoading={isLoading}
            onChange={handleFilterChange}
            onApply={handleApplyFilters}
            onClear={handleClearFilters}
            onRemoveChip={handleRemoveChip}
          />
        </div>
      </section>

      <section aria-live="polite" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-slate-600">
            {isLoading
              ? 'Loading upcoming events...'
              : `Showing ${events.length} upcoming ${events.length === 1 ? 'event' : 'events'}`}
          </p>
        </div>

        {loadError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void fetchEvents(appliedFilters)}
            >
              Retry
            </Button>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <EventCardSkeleton key={idx} />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <CalendarX2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-900">
              No matching events found
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {hasAnyFilter(appliedFilters)
                ? 'Try adjusting or clearing your search filters to see more upcoming events.'
                : 'There are currently no upcoming events scheduled. Check back soon.'}
            </p>
            {hasAnyFilter(appliedFilters) && (
              <Button type="button" variant="secondary" className="mt-5" onClick={handleClearFilters}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((item) => (
              <EventCard
                key={item.id}
                event={item}
                nowMs={nowMs}
                onBookClick={(selected) => setSelectedEventId(selected.id)}
              />
            ))}
          </div>
        )}
      </section>

      <BookTicketsModal
        key={selectedEvent?.id ?? 'closed'}
        event={selectedEvent}
        onClose={() => setSelectedEventId(null)}
        onBookingSuccess={() => void fetchEvents(appliedFilters)}
        onInventoryChanged={() => void fetchEvents(appliedFilters)}
      />
    </div>
  );
}

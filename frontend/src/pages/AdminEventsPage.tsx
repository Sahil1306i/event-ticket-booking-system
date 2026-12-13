import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, PlusCircle, Search, Trash2 } from 'lucide-react';
import { AddSeatsModal } from '../components/admin/AddSeatsModal';
import { EventFormModal } from '../components/admin/EventFormModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { eventService } from '../services/eventService';
import { ApiError } from '../types/api';
import type { EventItem } from '../types/event';
import { formatINR } from '../utils/currency';
import { formatEventDateTime } from '../utils/datetime';

export function AdminEventsPage() {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [seatsTarget, setSeatsTarget] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadEvents = useCallback(
    async (query: string) => {
      if (!token) return;
      setIsLoading(true);
      setLoadError(null);
      try {
        const trimmed = query.trim();
        const items = trimmed
          ? await eventService.search(token, { name: trimmed })
          : await eventService.listUpcoming(token);
        setEvents(items);
        setAppliedQuery(trimmed);
      } catch (err) {
        setLoadError(
          err instanceof ApiError ? err.message : 'Unable to load upcoming events.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    void eventService
      .listUpcoming(token)
      .then((items) => {
        if (!active) return;
        setEvents(items);
        setAppliedQuery('');
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError ? err.message : 'Unable to load upcoming events.'
        );
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadEvents(searchQuery);
  };

  const handleConfirmDelete = async () => {
    if (!token || !deleteTarget || isDeleting) return;

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await eventService.deleteEvent(token, deleteTarget.id);
      showToast(`Deleted "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await loadEvents(appliedQuery);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'Unable to delete event. Please try again.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Administrator Console
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Upcoming Event Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage upcoming events, update schedules or pricing, add seats, and remove unbooked
            events.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setEditingEvent(null);
            setIsFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Event
        </Button>
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search upcoming events"
            placeholder="Search upcoming events by name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary">
            Search
          </Button>
          {appliedQuery && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSearchQuery('');
                void loadEvents('');
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </form>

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
            onClick={() => void loadEvents(appliedQuery)}
          >
            Retry
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold tracking-wider text-slate-600 uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Code
                </th>
                <th scope="col" className="px-4 py-3">
                  Event
                </th>
                <th scope="col" className="px-4 py-3">
                  Category
                </th>
                <th scope="col" className="px-4 py-3">
                  Venue
                </th>
                <th scope="col" className="px-4 py-3">
                  Date &amp; Time
                </th>
                <th scope="col" className="px-4 py-3">
                  Price
                </th>
                <th scope="col" className="px-4 py-3">
                  Seats
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                Array.from({ length: 4 }, (_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-4 py-4">
                      <div className="h-5 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    No upcoming events found.
                  </td>
                </tr>
              ) : (
                events.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {item.eventCode}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">{item.name}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Badge variant="indigo">{item.category}</Badge>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{item.venue}</td>
                    <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                      {formatEventDateTime(item.eventDatetime)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                      {formatINR(item.ticketPrice)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Badge variant={item.availableSeats === 0 ? 'danger' : 'success'}>
                        {item.availableSeats}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingEvent(item);
                            setIsFormOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setSeatsTarget(item)}
                        >
                          <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Add Seats
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(item);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isFormOpen && (
        <EventFormModal
          key={editingEvent ? `edit-${editingEvent.id}` : 'create'}
          isOpen={isFormOpen}
          editingEvent={editingEvent}
          onClose={() => {
            setIsFormOpen(false);
            setEditingEvent(null);
          }}
          onSaved={() => void loadEvents(appliedQuery)}
        />
      )}

      <AddSeatsModal
        key={seatsTarget?.id ?? 'closed'}
        event={seatsTarget}
        onClose={() => setSeatsTarget(null)}
        onAdded={() => void loadEvents(appliedQuery)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Event"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.name}" (${deleteTarget.eventCode})? Events with existing confirmed or cancelled bookings cannot be deleted.`
            : ''
        }
        confirmLabel="Delete event"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={isDeleting}
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!isDeleting) {
            setDeleteError(null);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

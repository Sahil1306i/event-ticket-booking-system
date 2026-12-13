import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Compass, Ticket } from 'lucide-react';
import { TicketCard } from '../components/bookings/TicketCard';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { bookingService } from '../services/bookingService';
import { ApiError } from '../types/api';
import type { BookingHistoryItem, BookingStatus } from '../types/booking';

type StatusFilter = 'ALL' | BookingStatus;

export function MyBookingsPage() {
  const { token } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [bookings, setBookings] = useState<BookingHistoryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bookingToCancel, setBookingToCancel] = useState<BookingHistoryItem | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const loadBookings = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const items = await bookingService.getMyBookings(token);
      setBookings(items);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Unable to load your bookings.');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;

    void bookingService
      .getMyBookings(token)
      .then((items) => {
        if (!active) return;
        setBookings(items);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load your bookings.');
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

  const counts = useMemo(
    () => ({
      ALL: bookings.length,
      CONFIRMED: bookings.filter((b) => b.status === 'CONFIRMED').length,
      CANCELLED: bookings.filter((b) => b.status === 'CANCELLED').length,
    }),
    [bookings]
  );

  const filteredBookings = useMemo(() => {
    if (statusFilter === 'ALL') return bookings;
    return bookings.filter((b) => b.status === statusFilter);
  }, [bookings, statusFilter]);

  const handleConfirmCancel = async () => {
    if (!token || !bookingToCancel || isCancelling) return;

    setIsCancelling(true);
    setCancelError(null);

    try {
      await bookingService.cancelBooking(token, bookingToCancel.id);
      showToast(`Booking #${bookingToCancel.id} cancelled and seats restored.`);
      setBookingToCancel(null);
      await loadBookings();
    } catch (err) {
      setCancelError(
        err instanceof ApiError ? err.message : 'Unable to cancel booking. Please try again.'
      );
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Tickets &amp; History
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            My Bookings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View your digital passes, past orders, and cancel eligible upcoming bookings.
          </p>
        </div>

        {bookings.length > 0 && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-2xs">
            {(
              [
                { key: 'ALL', label: 'All' },
                { key: 'CONFIRMED', label: 'Confirmed' },
                { key: 'CANCELLED', label: 'Cancelled' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === tab.key
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label} ({counts[tab.key]})
              </button>
            ))}
          </div>
        )}
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{loadError}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => void loadBookings()}>
            Retry
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <Ticket className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">No bookings yet</h2>
          <p className="mt-1 max-w-md text-sm text-slate-600">
            When you reserve tickets for an event, your digital passes will appear right here.
          </p>
          <Button type="button" className="mt-5" onClick={() => navigate('/events')}>
            <Compass className="h-4 w-4" aria-hidden="true" />
            Explore Events
          </Button>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No {statusFilter.toLowerCase()} bookings found.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBookings.map((booking) => (
            <TicketCard
              key={booking.id}
              booking={booking}
              nowMs={nowMs}
              onRequestCancel={(selected) => {
                setCancelError(null);
                setBookingToCancel(selected);
              }}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(bookingToCancel)}
        title="Cancel Booking"
        description={
          bookingToCancel
            ? `Are you sure you want to cancel booking #${bookingToCancel.id} for "${bookingToCancel.event.name}"? Your booking will be marked as cancelled and its ${bookingToCancel.tickets} ${
                bookingToCancel.tickets === 1 ? 'seat' : 'seats'
              } will be returned to available inventory.`
            : ''
        }
        confirmLabel="Confirm cancellation"
        cancelLabel="Keep booking"
        variant="danger"
        isLoading={isCancelling}
        errorMessage={cancelError}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => {
          if (!isCancelling) {
            setCancelError(null);
            setBookingToCancel(null);
          }
        }}
      />
    </div>
  );
}

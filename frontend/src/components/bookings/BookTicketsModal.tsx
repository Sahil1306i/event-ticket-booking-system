import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Calendar, CheckCircle2, MapPin, Minus, Plus, Ticket } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { bookingService } from '../../services/bookingService';
import { ApiError } from '../../types/api';
import type { BookingRecord } from '../../types/booking';
import type { EventItem } from '../../types/event';
import { formatINR } from '../../utils/currency';
import { formatEventDateTime } from '../../utils/datetime';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface BookTicketsModalProps {
  event: EventItem | null;
  onClose: () => void;
  onBookingSuccess: () => void;
  onInventoryChanged: () => void;
}

export function BookTicketsModal({
  event,
  onClose,
  onBookingSuccess,
  onInventoryChanged,
}: BookTicketsModalProps) {
  const { token } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [ticketsInput, setTicketsInput] = useState('1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    setTicketsInput('1');
    setErrorMessage(null);
    setConfirmedBooking(null);
    setIsSubmitting(false);
    submitLockRef.current = false;
  }, [event?.id]);

  if (!event) {
    return null;
  }

  const parsedTickets = /^\d+$/.test(ticketsInput.trim()) ? Number(ticketsInput.trim()) : NaN;
  const maxSelectable = Math.max(1, event.availableSeats);
  const isValidTickets =
    Number.isInteger(parsedTickets) &&
    parsedTickets >= 1 &&
    parsedTickets <= event.availableSeats &&
    Number.isSafeInteger(parsedTickets * event.ticketPrice);

  const safeDisplayQuantity =
    Number.isInteger(parsedTickets) && parsedTickets >= 1 ? parsedTickets : 1;
  const totalPaise = safeDisplayQuantity * event.ticketPrice;

  const handleStep = (delta: number) => {
    const current = Number.isInteger(parsedTickets) ? parsedTickets : 1;
    const next = Math.min(maxSelectable, Math.max(1, current + delta));
    setTicketsInput(String(next));
    setErrorMessage(null);
  };

  const handleConfirm = async () => {
    if (!token || submitLockRef.current) return;

    if (!isValidTickets) {
      setErrorMessage(
        event.availableSeats <= 0
          ? 'No seats are currently available for this event.'
          : `Please choose between 1 and ${event.availableSeats} tickets.`
      );
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const booking = await bookingService.bookEvent(token, event.id, parsedTickets);
      setConfirmedBooking(booking);
      showToast(`Confirmed ${booking.tickets} ticket(s) for ${event.name}`);
      onBookingSuccess();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to complete booking. Please try again.';
      setErrorMessage(message);
      onInventoryChanged();
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(event)}
      onClose={onClose}
      title={confirmedBooking ? 'Booking Confirmed' : 'Confirm Your Tickets'}
      description={confirmedBooking ? undefined : `Event code: ${event.eventCode}`}
    >
      {confirmedBooking ? (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                Your tickets are reserved!
              </p>
              <p className="mt-0.5 text-xs text-emerald-700">
                Booking reference <span className="font-semibold">#{confirmedBooking.id}</span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">{event.name}</span>
              <Badge variant="success">{confirmedBooking.status}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {event.venue} · {formatEventDateTime(event.eventDatetime)}
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3">
              <span className="text-slate-600">
                {confirmedBooking.tickets}{' '}
                {confirmedBooking.tickets === 1 ? 'ticket' : 'tickets'}
              </span>
              <span className="text-base font-semibold text-slate-900">
                {formatINR(confirmedBooking.totalPrice)}
              </span>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={onClose}>
              Done
            </Button>
            <Button
              type="button"
              onClick={() => {
                onClose();
                navigate('/bookings');
              }}
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              View My Bookings
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-base font-semibold text-slate-900">{event.name}</h3>
            <div className="mt-2 space-y-1.5 text-sm text-slate-600">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{event.venue}</span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{formatEventDateTime(event.eventDatetime)}</span>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-sm">
              <span className="text-slate-600">
                Price per ticket:{' '}
                <strong className="font-semibold text-slate-900">
                  {formatINR(event.ticketPrice)}
                </strong>
              </span>
              <span className="font-medium text-indigo-700">
                {event.availableSeats} seats left
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="ticket-quantity"
              className="block text-sm font-medium text-slate-700"
            >
              Ticket quantity
            </label>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease ticket quantity"
                disabled={isSubmitting || safeDisplayQuantity <= 1}
                onClick={() => handleStep(-1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>

              <input
                id="ticket-quantity"
                type="number"
                min={1}
                max={maxSelectable}
                step={1}
                value={ticketsInput}
                disabled={isSubmitting}
                onChange={(e) => {
                  setTicketsInput(e.target.value);
                  setErrorMessage(null);
                }}
                className="h-10 w-24 rounded-lg border border-slate-300 bg-white px-3 text-center text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />

              <button
                type="button"
                aria-label="Increase ticket quantity"
                disabled={isSubmitting || safeDisplayQuantity >= event.availableSeats}
                onClick={() => handleStep(1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
            <span className="text-sm font-medium text-slate-700">Total booking price</span>
            <span
              data-testid="booking-total-price"
              className="text-xl font-semibold text-indigo-700"
            >
              {Number.isSafeInteger(totalPaise) ? formatINR(totalPaise) : 'Exceeds limit'}
            </span>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="button"
              isLoading={isSubmitting}
              disabled={event.availableSeats <= 0}
              onClick={() => void handleConfirm()}
            >
              {isSubmitting ? 'Confirming...' : 'Confirm booking'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

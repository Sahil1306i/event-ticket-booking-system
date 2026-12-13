import { Calendar, MapPin, Ticket } from 'lucide-react';
import type { BookingHistoryItem } from '../../types/booking';
import { formatINR } from '../../utils/currency';
import { formatEventDateTime } from '../../utils/datetime';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface TicketCardProps {
  booking: BookingHistoryItem;
  nowMs: number;
  onRequestCancel: (booking: BookingHistoryItem) => void;
}

export function TicketCard({ booking, nowMs, onRequestCancel }: TicketCardProps) {
  const isConfirmed = booking.status === 'CONFIRMED';
  const isEventUpcoming = new Date(booking.event.eventDatetime).getTime() > nowMs;
  const canCancelNow = booking.canCancel && isConfirmed && isEventUpcoming;

  return (
    <article
      className={`overflow-hidden rounded-xl border transition-shadow ${
        isConfirmed
          ? 'border-slate-200 bg-white shadow-xs hover:shadow-sm'
          : 'border-slate-200/80 bg-slate-50/80 opacity-90'
      }`}
    >
      <div
        className={`h-1.5 w-full ${isConfirmed ? 'bg-indigo-600' : 'bg-slate-300'}`}
        aria-hidden="true"
      />

      <div className="grid grid-cols-1 md:grid-cols-[1fr_260px]">
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-wide text-indigo-600 uppercase">
                {booking.event.category}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs text-slate-500">#{booking.id}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                {booking.event.eventCode}
              </span>
            </div>

            <Badge variant={isConfirmed ? 'success' : 'neutral'}>{booking.status}</Badge>
          </div>

          <h2
            className={`mt-3 text-lg font-semibold ${
              isConfirmed ? 'text-slate-900' : 'text-slate-600 line-through decoration-slate-400'
            }`}
          >
            {booking.event.name}
          </h2>

          <dl className="mt-3 space-y-1.5 text-sm text-slate-600">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <dd>{booking.event.venue}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <dd>{formatEventDateTime(booking.event.eventDatetime)}</dd>
            </div>
          </dl>

          <p className="mt-4 text-xs text-slate-500">
            Booked on {formatEventDateTime(booking.bookedAt)}
          </p>
        </div>

        <div className="flex flex-col justify-between border-t border-dashed border-slate-200 bg-slate-50/70 p-5 sm:p-6 md:border-t-0 md:border-l">
          <div className="flex items-baseline justify-between md:block">
            <div className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <Ticket className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <span>
                {booking.tickets} {booking.tickets === 1 ? 'Ticket' : 'Tickets'}
              </span>
            </div>
            <div className="md:mt-3">
              <p className="text-xs text-slate-500">Total paid</p>
              <p className="text-xl font-semibold text-slate-900">
                {formatINR(booking.totalPrice)}
              </p>
            </div>
          </div>

          <div className="mt-4 md:mt-5">
            {canCancelNow ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full border-rose-200 text-rose-700 hover:bg-rose-50"
                onClick={() => onRequestCancel(booking)}
              >
                Cancel Booking
              </Button>
            ) : (
              <p className="text-xs text-slate-500">
                {isConfirmed ? 'Event already started' : 'Booking cancelled'}
              </p>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

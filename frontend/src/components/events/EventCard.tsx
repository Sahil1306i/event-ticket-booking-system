import { Calendar, Clock, MapPin, Users } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import type { EventItem } from '../../types/event';
import { getCategoryTheme } from '../../utils/categoryTheme';
import { formatINR } from '../../utils/currency';
import { formatEventDate, formatEventTime } from '../../utils/datetime';

export interface EventCardProps {
  event: EventItem;
  nowMs: number;
  onBookClick: (event: EventItem) => void;
}

export function EventCard({ event, nowMs, onBookClick }: EventCardProps) {
  const theme = getCategoryTheme(event.category);
  const CategoryIcon = theme.Icon;
  const isSoldOut = event.availableSeats <= 0;
  const hasStarted = new Date(event.eventDatetime).getTime() <= nowMs;
  const isBookingDisabled = isSoldOut || hasStarted;

  return (
    <Card className="flex flex-col overflow-hidden transition-shadow duration-150 hover:shadow-md">
      <div
        className={`relative flex h-24 items-center justify-between border-b px-5 ${theme.bannerBg}`}
      >
        <span
          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium ${theme.badgeBg}`}
        >
          {event.category}
        </span>

        <div className="flex items-center gap-2">
          {isSoldOut && <Badge variant="danger">Sold Out</Badge>}
          {!isSoldOut && hasStarted && <Badge variant="neutral">Started</Badge>}
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-lg bg-white/85 shadow-2xs ${theme.accentText}`}
            aria-hidden="true"
          >
            <CategoryIcon className="h-4 w-4" />
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="line-clamp-2 text-base font-semibold leading-snug text-slate-900">
            {event.name}
          </h2>
        </div>

        <dl className="mt-4 space-y-2 text-sm text-slate-600">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd className="truncate">{event.venue}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd>{formatEventDate(event.eventDatetime)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd>{formatEventTime(event.eventDatetime)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd className={isSoldOut ? 'font-medium text-rose-600' : 'text-slate-600'}>
              {isSoldOut ? '0 seats left' : `${event.availableSeats} seats left`}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
          <div>
            <p className="text-xs text-slate-500">Ticket price</p>
            <p className="text-lg font-semibold text-slate-900">
              {formatINR(event.ticketPrice)}
            </p>
          </div>

          <Button
            type="button"
            variant={isBookingDisabled ? 'secondary' : 'primary'}
            disabled={isBookingDisabled}
            onClick={() => onBookClick(event)}
          >
            {isSoldOut ? 'Sold Out' : hasStarted ? 'Event Started' : 'Book Now'}
          </Button>
        </div>
      </div>
    </Card>
  );
}

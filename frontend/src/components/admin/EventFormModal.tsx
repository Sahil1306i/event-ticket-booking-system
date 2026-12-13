import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { eventService } from '../../services/eventService';
import { ApiError } from '../../types/api';
import type { EventItem, EventMutationPayload } from '../../types/event';
import { paiseToRupeesInput, rupeesToPaise } from '../../utils/currency';
import { isoToLocalDateTimeInput, localDateTimeInputToIso } from '../../utils/datetime';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

export interface EventFormModalProps {
  isOpen: boolean;
  editingEvent: EventItem | null;
  onClose: () => void;
  onSaved: () => void;
}

interface FormErrors {
  eventCode?: string;
  name?: string;
  venue?: string;
  category?: string;
  eventDatetime?: string;
  ticketPrice?: string;
  availableSeats?: string;
}

export function EventFormModal({
  isOpen,
  editingEvent,
  onClose,
  onSaved,
}: EventFormModalProps) {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [eventCode, setEventCode] = useState('');
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState('');
  const [eventDatetime, setEventDatetime] = useState('');
  const [ticketPriceRupees, setTicketPriceRupees] = useState('');
  const [availableSeats, setAvailableSeats] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setServerError(null);
    setIsSubmitting(false);

    if (editingEvent) {
      setEventCode(editingEvent.eventCode);
      setName(editingEvent.name);
      setVenue(editingEvent.venue);
      setCategory(editingEvent.category);
      setEventDatetime(isoToLocalDateTimeInput(editingEvent.eventDatetime));
      setTicketPriceRupees(paiseToRupeesInput(editingEvent.ticketPrice));
      setAvailableSeats(String(editingEvent.availableSeats));
    } else {
      setEventCode('');
      setName('');
      setVenue('');
      setCategory('');
      setEventDatetime('');
      setTicketPriceRupees('');
      setAvailableSeats('');
    }
  }, [isOpen, editingEvent]);

  const validate = (): { payload: EventMutationPayload | null; errors: FormErrors } => {
    const errors: FormErrors = {};

    const normalizedCode = eventCode.trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedVenue = venue.trim();
    const trimmedCategory = category.trim();
    const isoDatetime = localDateTimeInputToIso(eventDatetime);
    const pricePaise = rupeesToPaise(ticketPriceRupees);
    const seatsRaw = availableSeats.trim();
    const seatsNum = /^\d+$/.test(seatsRaw) ? Number(seatsRaw) : NaN;

    if (!normalizedCode) errors.eventCode = 'Event code is required';
    if (!trimmedName) errors.name = 'Event name is required';
    if (!trimmedVenue) errors.venue = 'Venue is required';
    if (!trimmedCategory) errors.category = 'Category is required';
    if (!isoDatetime) errors.eventDatetime = 'Valid date and time is required';
    if (pricePaise === null) {
      errors.ticketPrice = 'Enter a valid non-negative rupee amount (up to 2 decimals)';
    }
    if (!Number.isInteger(seatsNum) || seatsNum < 0 || !Number.isSafeInteger(seatsNum)) {
      errors.availableSeats = 'Available seats must be a non-negative whole number';
    }

    if (Object.keys(errors).length > 0 || !isoDatetime || pricePaise === null) {
      return { payload: null, errors };
    }

    return {
      payload: {
        eventCode: normalizedCode,
        name: trimmedName,
        venue: trimmedVenue,
        category: trimmedCategory,
        eventDatetime: isoDatetime,
        ticketPrice: pricePaise,
        availableSeats: seatsNum,
      },
      errors: {},
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || isSubmitting) return;

    setServerError(null);
    const { payload, errors } = validate();
    setFieldErrors(errors);
    if (!payload) return;

    setIsSubmitting(true);
    try {
      if (editingEvent) {
        await eventService.updateEvent(token, editingEvent.id, payload);
        showToast(`Updated "${payload.name}"`);
      } else {
        await eventService.createEvent(token, payload);
        showToast(`Created "${payload.name}"`);
      }
      onSaved();
      onClose();
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'Unable to save event. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title={editingEvent ? 'Edit Upcoming Event' : 'Create Upcoming Event'}
      description={
        editingEvent
          ? `Updating ${editingEvent.eventCode} using full-update semantics.`
          : 'Schedule a new upcoming event and set initial ticket inventory.'
      }
      maxWidthClass="max-w-xl"
    >
      {editingEvent && (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-indigo-100 bg-indigo-50/70 p-3 text-xs text-indigo-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <span>
            If bookings already exist for this event, changing its date/time or replacing seat
            inventory is restricted by the server. Use <strong>Add Seats</strong> to add inventory.
          </span>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Event code"
            type="text"
            placeholder="EVT-2026-01"
            value={eventCode}
            onChange={(e) => setEventCode(e.target.value)}
            error={fieldErrors.eventCode}
          />
          <Input
            label="Category"
            type="text"
            placeholder="Music, Technology..."
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            error={fieldErrors.category}
          />
        </div>

        <Input
          label="Event name"
          type="text"
          placeholder="Tech Summit 2026"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
        />

        <Input
          label="Venue"
          type="text"
          placeholder="Bengaluru Convention Center"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          error={fieldErrors.venue}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <Input
              label="Ticket price (₹)"
              type="number"
              min="0"
              step="0.01"
              placeholder="499"
              value={ticketPriceRupees}
              onChange={(e) => setTicketPriceRupees(e.target.value)}
              error={fieldErrors.ticketPrice}
            />
          </div>
          <div className="sm:col-span-1">
            <Input
              label="Available seats"
              type="number"
              min="0"
              step="1"
              placeholder="150"
              value={availableSeats}
              onChange={(e) => setAvailableSeats(e.target.value)}
              error={fieldErrors.availableSeats}
            />
          </div>
          <div className="sm:col-span-1">
            <Input
              label="Date and time"
              type="datetime-local"
              value={eventDatetime}
              onChange={(e) => setEventDatetime(e.target.value)}
              error={fieldErrors.eventDatetime}
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save event'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { eventService } from '../../services/eventService';
import { ApiError } from '../../types/api';
import type { EventItem } from '../../types/event';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

export interface AddSeatsModalProps {
  event: EventItem | null;
  onClose: () => void;
  onAdded: () => void;
}

export function AddSeatsModal({ event, onClose, onAdded }: AddSeatsModalProps) {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [seatsInput, setSeatsInput] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setSeatsInput('');
    setFieldError(undefined);
    setServerError(null);
    setIsSubmitting(false);
  }, [event?.id]);

  if (!event) {
    return null;
  }

  const parsedSeats = /^\d+$/.test(seatsInput.trim()) ? Number(seatsInput.trim()) : NaN;
  const projectedTotal =
    Number.isInteger(parsedSeats) && parsedSeats > 0
      ? event.availableSeats + parsedSeats
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || isSubmitting) return;

    setFieldError(undefined);
    setServerError(null);

    if (!Number.isInteger(parsedSeats) || parsedSeats <= 0 || !Number.isSafeInteger(parsedSeats)) {
      setFieldError('Enter a positive whole number of seats to add');
      return;
    }

    if (!Number.isSafeInteger(event.availableSeats + parsedSeats)) {
      setFieldError('Seat total exceeds safe integer limit');
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = await eventService.addSeats(token, event.id, parsedSeats);
      showToast(`Added ${parsedSeats} seats to "${updated.name}" (${updated.availableSeats} available)`);
      onAdded();
      onClose();
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'Unable to add seats right now.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(event)}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Add Seat Inventory"
      description={`${event.name} (${event.eventCode})`}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <span className="text-slate-600">Current available seats</span>
          <span className="font-semibold text-slate-900">{event.availableSeats}</span>
        </div>

        <Input
          label="Seats to add"
          type="number"
          min="1"
          step="1"
          placeholder="50"
          value={seatsInput}
          onChange={(e) => {
            setSeatsInput(e.target.value);
            setFieldError(undefined);
          }}
          error={fieldError}
        />

        {projectedTotal !== null && Number.isSafeInteger(projectedTotal) && (
          <p className="text-xs font-medium text-indigo-700">
            Updated available inventory will be {projectedTotal} seats.
          </p>
        )}

        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isSubmitting ? 'Adding...' : 'Confirm add seats'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
